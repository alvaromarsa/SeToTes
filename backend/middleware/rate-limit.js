const { rateLimit } = require('express-rate-limit');

const { RATE_LIMITS } = require('../config/constants');

// Límite de intentos para las rutas de autenticación (respuesta 429).
//
// IP real: se usa request.ip. Si algún día el backend va detrás de un proxy o balanceador
// (Nginx, Render, Heroku…), request.ip sería la del proxy y todos los clientes compartirían
// contador. Entonces hay que configurar en app.js app.set('trust proxy', <nº de proxies>),
// nunca "true" a ciegas: permitiría falsear la IP con la cabecera X-Forwarded-For.
//
// El contador vive en la memoria del proceso: se reinicia al reiniciar el backend y no se
// comparte entre varias instancias (para eso haría falta un almacén compartido, p. ej. Redis).
function createLimiter({ windowMinutes, max }, options = {}) {
  return rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit: max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
      message: `Has hecho demasiados intentos. Espera ${windowMinutes} minutos y vuelve a probar.`,
    },
    ...options,
  });
}

const loginLimiter = createLimiter(RATE_LIMITS.login);
const registerLimiter = createLimiter(RATE_LIMITS.register);
const forgotPasswordLimiter = createLimiter(RATE_LIMITS.forgotPassword);
const resetPasswordLimiter = createLimiter(RATE_LIMITS.resetPassword);

// Cambiar la contraseña con sesión iniciada: va DETRÁS de requireAuth y cuenta por id de
// usuario, no por IP. Protege la cuenta de quien tenga una cookie robada e intente adivinar la
// contraseña actual, y no depende de TRUST_PROXY. Solo cuentan los intentos fallidos (>= 400)
const changePasswordLimiter = createLimiter(RATE_LIMITS.changePassword, {
  keyGenerator: (request) => `user:${request.authenticatedUserId}`,
  skipSuccessfulRequests: true,
});

module.exports = {
  loginLimiter,
  registerLimiter,
  forgotPasswordLimiter,
  resetPasswordLimiter,
  changePasswordLimiter,
};
