const jwt = require('jsonwebtoken');

const { AUTH_COOKIE_MAX_AGE_MS, setAuthCookie } = require('./auth-cookie');

// Inicio de sesión compartido por el login, el registro y el cambio de contraseña: firma el JWT
// y lo deja en la cookie httpOnly. El token caduca a la vez que la cookie.
// issuedAt (segundos, opcional): iat del token; sin él, el momento actual. Lo usa el cambio de
// contraseña (ver sessionIssuedAtAfter). El login y el registro no lo pasan.
function startSession(response, userId, { issuedAt } = {}) {
  const payload = { sub: String(userId) };

  if (issuedAt !== undefined) {
    payload.iat = issuedAt;
  }

  // Con iat en el payload, jsonwebtoken calcula exp a partir de él
  const token = jwt.sign(payload, process.env.JWT_SECRET, {
    expiresIn: AUTH_COOKIE_MAX_AGE_MS / 1000,
    algorithm: 'HS256',
  });

  setAuthCookie(response, token);
}

// iat de la sesión nueva tras cambiar la contraseña: requireAuth rechaza los tokens con iat
// anterior a password_changed_at (redondeado hacia abajo al segundo). password_changed_at sale
// del reloj de PostgreSQL y el iat del de Node: si la BD fuese por delante, un iat "ahora"
// nacería ya inválido. Por eso nunca es anterior al cambio.
function sessionIssuedAtAfter(changedAt, now = Date.now()) {
  return Math.max(Math.floor(now / 1000), Math.floor(changedAt.getTime() / 1000));
}

// Datos del usuario que se devuelven al iniciar sesión (nunca password_hash)
function formatSessionUser(row) {
  return {
    id: row.id,
    full_name: row.full_name,
    phone: row.phone,
    email: row.email,
    created_at: row.created_at,
    role: row.role,
  };
}

module.exports = { startSession, sessionIssuedAtAfter, formatSessionUser };
