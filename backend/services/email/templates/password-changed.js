const { escapeHtml } = require('./escape-html');
const { paragraph, renderLayout } = require('./layout');

// closedSessions: 'all' (restablecer con el enlace del email: no queda ninguna sesión) u
// 'others' (cambio con sesión iniciada: la sesión desde la que se cambió sigue abierta)
const SESSIONS_TEXT = {
  all: 'Por seguridad, hemos cerrado todas las sesiones abiertas.',
  others: 'Por seguridad, hemos cerrado las demás sesiones abiertas; la sesión desde la que la cambiaste sigue iniciada.',
};

function passwordChangedEmail({ fullName, closedSessions }) {
  const sessionsText = SESSIONS_TEXT[closedSessions];

  if (!sessionsText) {
    throw new Error('closedSessions debe ser "all" u "others"');
  }

  const title = 'Tu contraseña ha sido cambiada';
  const name = escapeHtml(fullName);
  const changedText = `La contraseña de tu cuenta se ha cambiado correctamente. ${sessionsText}`;
  const warning =
    'Si no has sido tú, contacta con la tienda cuanto antes (encontrarás los datos en el aviso legal de la web): alguien podría haber accedido a tu email.';

  const { html, text } = renderLayout({
    title,
    bodyHtml: [
      paragraph(`Hola, ${name}:`),
      paragraph(changedText),
      paragraph(warning),
    ].join('\n'),
    bodyText: [
      `Hola, ${fullName}:`,
      '',
      changedText,
      warning,
    ].join('\n'),
  });

  return { subject: title, text, html };
}

module.exports = { passwordChangedEmail };
