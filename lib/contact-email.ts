import { escapeEmailHtml, renderEmailLayout, type EmailModel } from '@/lib/email-layout';

/** E-mail que a equipe recebe quando alguém usa o Fale conosco (usado no envio e na prévia do painel). */
export const buildContactEmail = ({ name, email, message, model }: { name: string; email: string; message: string; model?: EmailModel }) => ({
  subject: `Fale conosco: ${name.replace(/[\r\n]+/g, ' ').slice(0, 60)}`,
  text: `Nome: ${name}\nE-mail: ${email}\n\n${message}`,
  html: renderEmailLayout({
    model,
    title: 'Nova mensagem do Fale conosco',
    preheader: `Mensagem de ${name.replace(/[\r\n]+/g, ' ').slice(0, 60)}.`,
    bodyHtml: `<div style="margin:0 auto;max-width:470px;padding:20px 22px;border-radius:16px;background:#ffffff;border:1px solid #e3e6ea;font-size:15px;line-height:24px;color:#23272b;text-align:left;"><p style="margin:0 0 12px;"><strong>Nome:</strong> ${escapeEmailHtml(name)}<br><strong>E-mail:</strong> ${escapeEmailHtml(email)}</p><p style="margin:0;white-space:pre-wrap;">${escapeEmailHtml(message)}</p></div>`,
    footnote: 'Para responder, use o botão de responder do seu e-mail: a resposta vai para a pessoa que escreveu.',
  }),
});
