// Pruebas del diagnóstico DEBUG_CLIENT_IP (GET /api/health) y del aviso de TRUST_PROXY=0 al
// arrancar. Sin BD ni .env: config/env y db se sustituyen en require.cache. Ejecutar: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const express = require('express');

const { trustProxyWarning } = require('../utils/trust-proxy');

const ENV_PATH = require.resolve('../config/env');
const DB_PATH = require.resolve('../db');
const HEALTH_PATH = require.resolve('../routes/health.routes');

function fakeModule(filename, exports) {
  require.cache[filename] = { id: filename, filename, loaded: true, exports, path: path.dirname(filename) };
}

// La ruta real de /api/health con DEBUG_CLIENT_IP activado o no, montada como en app.js:
// app.set('trust proxy', n) antes de la ruta
function loadHealthApp({ debugClientIp, trustProxy }) {
  fakeModule(ENV_PATH, { debugClientIp });
  fakeModule(DB_PATH, { query: async () => ({ rows: [{ '?column?': 1 }] }) });
  delete require.cache[HEALTH_PATH];

  const app = express();
  app.set('trust proxy', trustProxy);
  app.use('/api/health', require('../routes/health.routes'));
  return app;
}

// Arranca la app en un puerto libre, hace la petición y devuelve la respuesta y las líneas
// [debug-ip] que se escribieron en el log
async function requestHealth(app, headers) {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const lines = [];
  const originalLog = console.log;
  console.log = (...args) => lines.push(args.join(' '));

  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/health`, { headers });
    return { status: response.status, body: await response.json(), lines: lines.filter((line) => line.startsWith('[debug-ip]')) };
  } finally {
    console.log = originalLog;
    await new Promise((resolve) => server.close(resolve));
  }
}

function parseLine(line) {
  return JSON.parse(line.slice('[debug-ip] '.length));
}

test.after(() => {
  delete require.cache[ENV_PATH];
  delete require.cache[DB_PATH];
  delete require.cache[HEALTH_PATH];
});

test('DEBUG_CLIENT_IP desactivado: /api/health responde igual y no escribe nada', async () => {
  const app = loadHealthApp({ debugClientIp: false, trustProxy: 1 });
  const { status, body, lines } = await requestHealth(app, { 'X-Forwarded-For': '203.0.113.7' });

  assert.equal(status, 200);
  assert.deepEqual(body, { status: 'ok' });
  assert.deepEqual(lines, []);
});

test('DEBUG_CLIENT_IP=1 con trust proxy 1: una línea con la IP real que ve Express', async () => {
  const app = loadHealthApp({ debugClientIp: true, trustProxy: 1 });
  const { status, body, lines } = await requestHealth(app, { 'X-Forwarded-For': '198.51.100.9, 203.0.113.7' });

  assert.equal(status, 200);
  assert.deepEqual(body, { status: 'ok' });
  assert.equal(lines.length, 1);
  // Con 1 proxy de confianza, la IP es la última de X-Forwarded-For (la que añadió ese proxy)
  assert.deepEqual(parseLine(lines[0]), {
    ip: '203.0.113.7',
    ips: ['203.0.113.7'],
    xForwardedFor: '198.51.100.9, 203.0.113.7',
  });
});

test('DEBUG_CLIENT_IP=1 con trust proxy 0: la IP es la de la conexión (el proxy) e ips va vacía', async () => {
  const app = loadHealthApp({ debugClientIp: true, trustProxy: 0 });
  const { lines } = await requestHealth(app, { 'X-Forwarded-For': '203.0.113.7' });

  const logged = parseLine(lines[0]);
  assert.match(logged.ip, /127\.0\.0\.1$/);
  assert.deepEqual(logged.ips, []);
  assert.equal(logged.xForwardedFor, '203.0.113.7');
});

test('DEBUG_CLIENT_IP=1: sin X-Forwarded-For escribe null, y nunca cookies ni otras cabeceras', async () => {
  const app = loadHealthApp({ debugClientIp: true, trustProxy: 1 });
  const { lines } = await requestHealth(app, {
    Cookie: 'access_token=secreto-de-prueba',
    'User-Agent': 'agente-de-prueba',
  });

  assert.equal(lines.length, 1);
  assert.deepEqual(Object.keys(parseLine(lines[0])), ['ip', 'ips', 'xForwardedFor']);
  assert.equal(parseLine(lines[0]).xForwardedFor, null);
  assert.ok(!lines[0].includes('secreto-de-prueba'));
  assert.ok(!lines[0].includes('agente-de-prueba'));
});

test('aviso de TRUST_PROXY: solo en producción y con 0', () => {
  const warning = trustProxyWarning({ isProduction: true, trustProxy: 0 });
  assert.match(warning, /TRUST_PROXY=0 en producción/);
  assert.match(warning, /compartirán/);

  assert.equal(trustProxyWarning({ isProduction: true, trustProxy: 1 }), null);
  assert.equal(trustProxyWarning({ isProduction: false, trustProxy: 0 }), null);
  assert.equal(trustProxyWarning({ isProduction: false, trustProxy: 2 }), null);
});
