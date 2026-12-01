// Diagnóstico TEMPORAL de TRUST_PROXY (DEBUG_CLIENT_IP=1): escribe en el log cómo ve Express la
// IP del cliente, para saber cuántos proxies hay delante del backend (ver README, «TRUST_PROXY»).
// Solo request.ip, request.ips y X-Forwarded-For: ni cookies ni otras cabeceras. La IP es un dato
// personal: la variable se quita en cuanto se ha medido.
const DEBUG_CLIENT_IP_PREFIX = '[debug-ip]';

// JSON.stringify: X-Forwarded-For la escribe el cliente; así no puede meter saltos de línea ni
// falsear otras líneas del log
function clientIpDebugLine(request) {
  return `${DEBUG_CLIENT_IP_PREFIX} ${JSON.stringify({
    ip: request.ip,
    ips: request.ips,
    xForwardedFor: request.get('x-forwarded-for') ?? null,
  })}`;
}

// Desactivado, no hace nada. Va dentro de la ruta (después de app.set('trust proxy')), así que
// request.ip es exactamente la que usan los limitadores
function createClientIpDebug({ enabled, log = (line) => console.log(line) }) {
  return function clientIpDebug(request, response, next) {
    if (enabled) {
      log(clientIpDebugLine(request));
    }

    return next();
  };
}

module.exports = { DEBUG_CLIENT_IP_PREFIX, clientIpDebugLine, createClientIpDebug };
