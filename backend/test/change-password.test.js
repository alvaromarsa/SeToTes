// Pruebas de PUT /api/auth/me/password (cambiar la contraseña con sesión iniciada) contra un
// PostgreSQL DESECHABLE con schema.sql, nunca la BD de desarrollo ni la de producción:
//   TEST_DATABASE_URL=postgres://… npm test
// Sin TEST_DATABASE_URL se saltan (el resto de npm test sigue igual). Cómo levantar esa BD: README,
// «Pruebas del backend».
//
// backend/.env NO se carga nunca: config/env, db y el servicio de email se sustituyen en
// require.cache, y dotenv queda sustituido por uno que falla si alguien lo llama.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const DATABASE_URL = process.env.TEST_DATABASE_URL;
const skip = DATABASE_URL ? false : 'sin TEST_DATABASE_URL (PostgreSQL desechable): ver README, «Pruebas del backend»';

function fakeModule(filename, exports) {
  require.cache[filename] = { id: filename, filename, loaded: true, exports, path: path.dirname(filename) };
}

// Email simulado: guarda lo enviado; con failNext, el siguiente envío falla (SMTP caído).
// sendEmailInBackground usa el runInBackground real, como el servicio de verdad
const sentEmails = [];
let failNextEmail = false;
let pool;
let app;
let server;
let baseUrl;
let jwt;
let argon2;

async function sendEmail(message) {
  if (failNextEmail) {
    failNextEmail = false;
    throw new Error('SMTP caído (simulado)');
  }
  sentEmails.push(message);
}

test.before(async () => {
  if (skip) return;

  fakeModule(require.resolve('dotenv'), {
    config() { throw new Error('Las pruebas no deben cargar backend/.env'); },
  });
  process.env.JWT_SECRET = 'secreto-solo-para-pruebas-de-cambio-de-contrasena';

  const { Pool } = require('pg');
  pool = new Pool({ connectionString: DATABASE_URL, max: 4 });
  const { runInBackground } = require('../utils/background');

  fakeModule(require.resolve('../config/env'), { frontendUrl: 'http://localhost:4200' });
  fakeModule(require.resolve('../db'), pool);
  fakeModule(require.resolve('../services/email'), {
    sendEmail,
    sendEmailInBackground: (message, context) => runInBackground(() => sendEmail(message), `email: ${context}`),
  });

  const express = require('express');
  const cookieParser = require('cookie-parser');
  jwt = require('jsonwebtoken');
  argon2 = require('argon2');

  app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/auth', require('../routes/auth.routes'));

  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}/api/auth`;
});

test.after(async () => {
  if (skip) return;
  await new Promise((resolve) => server.close(resolve));
  await pool.query("DELETE FROM users WHERE email LIKE '%@cambio-contrasena.test'");
  await pool.end();
});

let userCounter = 0;

// Usuario nuevo con la contraseña dada y una sesión emitida hace 10 s (así el cambio, aunque
// caiga en el mismo segundo, siempre es POSTERIOR a ella)
async function createUser(password = 'actual-segura-1') {
  userCounter += 1;
  const email = `u${Date.now()}-${userCounter}@cambio-contrasena.test`;
  const { rows } = await pool.query(
    `INSERT INTO users (full_name, phone, email, password_hash)
     VALUES ('Persona de prueba', '600000000', $1, $2) RETURNING id`,
    [email, await argon2.hash(password)]
  );
  const iat = Math.floor(Date.now() / 1000) - 10;
  const token = jwt.sign({ sub: String(rows[0].id), iat }, process.env.JWT_SECRET, { algorithm: 'HS256', expiresIn: 3600 });
  return { id: rows[0].id, email, password, cookie: `access_token=${token}` };
}

async function changePassword(cookie, body) {
  const response = await fetch(`${baseUrl}/me/password`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json(), setCookie: response.headers.get('set-cookie') };
}

async function me(cookie) {
  return (await fetch(`${baseUrl}/me`, { headers: { Cookie: cookie } })).status;
}

async function login(email, password) {
  const response = await fetch(`${baseUrl}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  return response.status;
}

async function passwordHashOf(userId) {
  return (await pool.query('SELECT password_hash FROM users WHERE id = $1', [userId])).rows[0].password_hash;
}

const waitForBackground = () => new Promise((resolve) => setTimeout(resolve, 50));

// Sin BD: el iat de la cookie nueva nunca es anterior al cambio (reloj de la BD por delante)
test('sessionIssuedAtAfter: el iat nunca es anterior a password_changed_at', () => {
  const { sessionIssuedAtAfter } = require('../utils/session');
  const now = Date.UTC(2026, 11, 2, 10, 0, 0, 0);

  assert.equal(sessionIssuedAtAfter(new Date(now - 3000), now), now / 1000, 'BD por detrás: ahora');
  assert.equal(sessionIssuedAtAfter(new Date(now + 2700), now), now / 1000 + 2, 'BD por delante: el segundo del cambio');
  assert.equal(sessionIssuedAtAfter(new Date(now + 400), now + 900), now / 1000, 'mismo segundo');
});

test('sin sesión: 401', { skip }, async () => {
  const { status } = await changePassword(null, { currentPassword: 'x', newPassword: 'nueva-segura-1' });
  assert.equal(status, 401);
});

test('contraseña actual incorrecta: 400 WRONG_CURRENT_PASSWORD y la contraseña no cambia', { skip }, async () => {
  const user = await createUser();
  const before = await passwordHashOf(user.id);

  const { status, body, setCookie } = await changePassword(user.cookie, { currentPassword: 'no-es-esta', newPassword: 'nueva-segura-1' });

  assert.equal(status, 400);
  assert.equal(body.code, 'WRONG_CURRENT_PASSWORD');
  assert.equal(body.message, 'La contraseña actual no es correcta');
  assert.equal(setCookie, null);
  assert.equal(await passwordHashOf(user.id), before);
  assert.equal(await me(user.cookie), 200, 'la sesión sigue valiendo');
});

test('nueva demasiado corta o demasiado larga: 400 sin code', { skip }, async () => {
  const user = await createUser();

  for (const newPassword of ['corta12', 'x'.repeat(129)]) {
    const { status, body } = await changePassword(user.cookie, { currentPassword: user.password, newPassword });
    assert.equal(status, 400);
    assert.equal(body.code, undefined);
    assert.match(body.message, /entre 8 y 128 caracteres/);
  }
});

test('nueva igual a la actual (y la actual correcta): 400 «debe ser distinta»', { skip }, async () => {
  const user = await createUser();
  const { status, body } = await changePassword(user.cookie, { currentPassword: user.password, newPassword: user.password });

  assert.equal(status, 400);
  assert.equal(body.code, undefined);
  assert.equal(body.message, 'La nueva contraseña debe ser distinta de la actual');
});

test('nueva igual a la «actual» escrita pero la actual INCORRECTA: WRONG_CURRENT_PASSWORD (no delata nada)', { skip }, async () => {
  const user = await createUser();
  const { status, body } = await changePassword(user.cookie, { currentPassword: 'otra-cualquiera', newPassword: 'otra-cualquiera' });

  assert.equal(status, 400);
  assert.equal(body.code, 'WRONG_CURRENT_PASSWORD');
});

test('éxito: 200, cookie nueva válida, la anterior 401, login con la nueva sí y con la antigua no, enlaces gastados, email', { skip }, async () => {
  const user = await createUser();
  await pool.query(
    "INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '1 hour')",
    [user.id, `hash-de-prueba-${user.id}`]
  );

  const { status, body, setCookie } = await changePassword(user.cookie, { currentPassword: user.password, newPassword: 'nueva-segura-1' });
  assert.equal(status, 200);
  assert.equal(body.message, 'Contraseña cambiada. Hemos cerrado tus demás sesiones.');

  // Cookie nueva: httpOnly y válida en GET /me
  assert.match(setCookie, /^access_token=[^;]+;.*HttpOnly/i);
  const newCookie = setCookie.split(';')[0];
  assert.notEqual(newCookie, user.cookie);
  assert.equal(await me(newCookie), 200);

  // La sesión anterior (emitida antes del cambio) ya no vale
  assert.equal(await me(user.cookie), 401);

  assert.equal(await login(user.email, 'nueva-segura-1'), 200);
  assert.equal(await login(user.email, user.password), 401);

  const { rows } = await pool.query('SELECT used_at FROM password_reset_tokens WHERE user_id = $1', [user.id]);
  assert.equal(rows.length, 1);
  assert.notEqual(rows[0].used_at, null, 'el enlace pendiente queda gastado');

  await waitForBackground();
  const email = sentEmails.find((message) => message.to === user.email);
  assert.ok(email, 'se envía el aviso');
  assert.equal(email.subject, 'Tu contraseña ha sido cambiada');
  assert.match(email.text, /hemos cerrado las demás sesiones abiertas/);
});

test('el SMTP falla: la contraseña cambia igual (200) y el log solo lleva el id de usuario', { skip }, async () => {
  const user = await createUser();
  const errors = [];
  const originalError = console.error;
  console.error = (...args) => errors.push(args.join(' '));
  failNextEmail = true;

  try {
    const { status } = await changePassword(user.cookie, { currentPassword: user.password, newPassword: 'nueva-segura-2' });
    assert.equal(status, 200);
    await waitForBackground();
  } finally {
    console.error = originalError;
  }

  assert.equal(await login(user.email, 'nueva-segura-2'), 200);
  assert.equal(sentEmails.some((message) => message.to === user.email), false);
  assert.equal(errors.length, 1);
  assert.match(errors[0], new RegExp(`aviso de contraseña cambiada \\(usuario ${user.id}\\)`));
  assert.ok(!errors[0].includes(user.email), 'sin el email en el log');
});

test('límite: el 11.º intento fallido de un usuario da 429; otro usuario (misma IP) no se ve afectado', { skip }, async () => {
  const attacker = await createUser();
  const other = await createUser();

  for (let attempt = 1; attempt <= 10; attempt += 1) {
    const { status } = await changePassword(attacker.cookie, { currentPassword: `intento-${attempt}`, newPassword: 'nueva-segura-1' });
    assert.equal(status, 400, `intento ${attempt}`);
  }

  const blocked = await changePassword(attacker.cookie, { currentPassword: attacker.password, newPassword: 'nueva-segura-1' });
  assert.equal(blocked.status, 429);
  assert.match(blocked.body.message, /^Has hecho demasiados intentos\. Espera 15 minutos/);
  assert.equal(await login(attacker.email, attacker.password), 200, 'bloqueado incluso con la correcta: sigue la antigua');

  const otherResult = await changePassword(other.cookie, { currentPassword: other.password, newPassword: 'nueva-segura-1' });
  assert.equal(otherResult.status, 200);
});

test('los cambios correctos no cuentan para el límite', { skip }, async () => {
  const user = await createUser();
  let cookie = user.cookie;
  let current = user.password;

  // 10 fallos + 1 acierto = 11 peticiones: si el acierto contase, la última daría 429
  for (let attempt = 1; attempt <= 9; attempt += 1) {
    assert.equal((await changePassword(cookie, { currentPassword: `mal-${attempt}`, newPassword: 'nueva-segura-9' })).status, 400);
  }
  const ok = await changePassword(cookie, { currentPassword: current, newPassword: 'nueva-segura-9' });
  assert.equal(ok.status, 200);
  cookie = ok.setCookie.split(';')[0];
  current = 'nueva-segura-9';
  assert.equal((await changePassword(cookie, { currentPassword: 'mal-10', newPassword: 'otra-segura-10' })).status, 400);
});
