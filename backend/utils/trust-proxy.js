// Aviso al arrancar: en producción (Render) siempre hay al menos un proxy delante. Con
// TRUST_PROXY=0, request.ip es la del proxy y todos los visitantes comparten contador en los
// límites de intentos (login, registro, recuperación de contraseña). No impide arrancar: un
// servidor propio sin proxy delante sí usa 0.
function trustProxyWarning({ isProduction, trustProxy }) {
  if (!isProduction || trustProxy !== 0) {
    return null;
  }

  return 'AVISO: TRUST_PROXY=0 en producción. Si hay un proxy o balanceador delante (Render), '
    + 'todos los visitantes compartirán la misma IP y el mismo contador en los límites de intentos '
    + '(login, registro, recuperación de contraseña). Mide el valor correcto con DEBUG_CLIENT_IP=1 '
    + '(ver README, «TRUST_PROXY»).';
}

module.exports = { trustProxyWarning };
