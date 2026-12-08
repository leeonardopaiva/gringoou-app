const escapeHtml = (value: string) =>
  value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** E-mail que a equipe recebe quando alguém usa o Fale conosco (usado no envio e na prévia do painel). */
export const buildContactEmail = ({ name, email, message }: { name: string; email: string; message: string }) => ({
  subject: `Fale conosco: ${name.replace(/[\r\n]+/g, ' ').slice(0, 60)}`,
  text: `Nome: ${name}\nE-mail: ${email}\n\n${message}`,
  html: `<p><strong>Nome:</strong> ${escapeHtml(name)}<br><strong>E-mail:</strong> ${escapeHtml(email)}</p><p style="white-space:pre-wrap">${escapeHtml(message)}</p>`,
});
