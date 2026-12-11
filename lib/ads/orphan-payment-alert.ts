import * as Sentry from '@sentry/nextjs';
import { UserRole } from '@prisma/client';
import { isBreakerOpen } from '@/lib/breakers';
import { sendTransactionalEmail } from '@/lib/email-auth';
import { escapeEmailHtml, renderEmailLayout, type EmailModel } from '@/lib/email-layout';
import { getEmailModel } from '@/lib/email-model';
import { prisma } from '@/lib/prisma';

type OrphanPayment = { bannerId: string; reference: string; amountCents: number; currency: string };

/** Assunto, texto e HTML do e-mail enviado aos administradores (também usado na prévia do painel). */
export function buildOrphanPaymentAlertEmail(payment: OrphanPayment, model?: EmailModel) {
  const amount = `${(payment.amountCents / 100).toFixed(2)} ${payment.currency.toUpperCase()}`;
  const subject = `ALERTA: pagamento de ${amount} para campanha apagada`;
  const intro = 'O provedor de pagamentos confirmou um pagamento real para uma campanha que não existe mais no Gringoou.';
  const action = 'Nada foi recriado. Confira o pagamento no painel do provedor e faça o estorno, se for o caso.';
  const text = [intro, action, '', `Valor: ${amount}`, `Referência: ${payment.reference}`, `Campanha: ${payment.bannerId}`].join('\n');
  const row = (label: string, value: string) => `<tr><td style="padding:6px 14px 6px 0;color:#6b7075;">${label}</td><td style="padding:6px 0;font-weight:700;color:#23272b;">${escapeEmailHtml(value)}</td></tr>`;
  const html = renderEmailLayout({
    model,
    title: 'Alerta de pagamento',
    preheader: `Pagamento de ${amount} para uma campanha apagada.`,
    paragraphs: [intro, action],
    bodyHtml: `<table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center" style="margin:10px auto 0;font-size:15px;line-height:22px;text-align:left;">${row('Valor', amount)}${row('Referência', payment.reference)}${row('Campanha', payment.bannerId)}</table>`,
    footnote: 'Aviso interno do sistema, enviado aos administradores.',
  });
  return { subject, text, html };
}

/**
 * Alerta de dinheiro de verdade recebido para uma campanha que não existe mais: precisa de uma pessoa para
 * conferir e, se for o caso, estornar. Vai para o log, o monitoramento e o e-mail dos administradores.
 * Nunca lança erro, para o webhook não falhar.
 */
export async function alertPaymentForDeletedCampaign(payment: OrphanPayment) {
  const amount = `${(payment.amountCents / 100).toFixed(2)} ${payment.currency.toUpperCase()}`;
  console.error('[ALERTA] Pagamento real recebido para campanha apagada.', { ...payment, amount });

  try {
    Sentry.captureMessage('Pagamento real recebido para campanha apagada', { level: 'fatal', extra: { ...payment, amount } });
    await Sentry.flush(2_000);
  } catch (error) {
    console.error('[ALERTA] Monitoramento indisponível.', error instanceof Error ? error.message : 'unknown');
  }

  try {
    if (await isBreakerOpen('email.payment-alert')) {
      console.warn('[breaker] e-mail do alerta de pagamento pulado (disjuntor pausado); o log e o monitoramento seguem.');
      return;
    }
    const admins = await prisma.user.findMany({ where: { role: UserRole.ADMIN, email: { not: null } }, select: { email: true } });
    const { subject, text, html } = buildOrphanPaymentAlertEmail(payment, await getEmailModel());
    const sent = await Promise.allSettled(admins.map((admin) => sendTransactionalEmail({ to: admin.email as string, subject, text, html, devLabel: 'Alerta de pagamento' })));
    if (!sent.some((result) => result.status === 'fulfilled')) {
      console.error('[ALERTA] Nenhum administrador recebeu o e-mail do alerta.', { reference: payment.reference });
    }
  } catch (error) {
    console.error('[ALERTA] Não foi possível enviar o e-mail do alerta.', error instanceof Error ? error.message : 'unknown');
  }
}
