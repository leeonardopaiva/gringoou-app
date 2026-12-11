import 'server-only';

import { isBreakerOpen } from '@/lib/breakers';
import { sendTransactionalEmail } from '@/lib/email-auth';
import { escapeEmailHtml, renderEmailLayout, type EmailModel } from '@/lib/email-layout';
import { getEmailModel } from '@/lib/email-model';
import { prisma } from '@/lib/prisma';

/** Assunto, texto e HTML do e-mail de moderação de anúncio (usado no envio e na prévia do painel). */
export function buildAdModerationEmail({ recipientName, campaignName, adsUrl, outcome, rejectionReason, model }: { recipientName: string; campaignName: string; adsUrl: string; outcome: 'APPROVED' | 'REJECTED'; rejectionReason?: string; model?: EmailModel }) {
  const approved = outcome === 'APPROVED';
  const subject = approved ? `Anúncio aprovado: ${campaignName}` : `Ajustes necessários: ${campaignName}`;
  const reasonText = rejectionReason?.trim() || 'O criativo precisa ser ajustado para atender as diretrizes de publicidade.';
  const text = approved
    ? `Olá, ${recipientName}. Seu anúncio "${campaignName}" foi aprovado e já pode ser veiculado. Acompanhe em ${adsUrl}`
    : `Olá, ${recipientName}. Seu anúncio "${campaignName}" precisa de ajustes. Motivo: ${reasonText}. Corrija o criativo e envie novamente em ${adsUrl}`;
  const html = renderEmailLayout({
    model,
    title: approved ? 'Seu anúncio foi aprovado' : 'Seu anúncio precisa de ajustes',
    preheader: approved ? `${campaignName} já pode ser veiculado.` : `Ajustes necessários em ${campaignName}.`,
    paragraphs: [{ html: `Olá, ${escapeEmailHtml(recipientName)}. Revisamos <strong>${escapeEmailHtml(campaignName)}</strong>.` }],
    bodyHtml: approved ? '' : `<div style="margin:6px auto 0;max-width:470px;padding:16px 18px;border-radius:16px;background:#fff4e5;color:#9a3412;font-size:15px;line-height:24px;text-align:left;"><strong>Motivo:</strong> ${escapeEmailHtml(reasonText)}</div>`,
    cta: { label: 'Ver meus anúncios', url: adsUrl },
    footnote: 'Você recebeu este e-mail porque é responsável por esta campanha no Gringoou Ads.',
  });
  return { subject, text, html };
}

export async function sendAdModerationEmail(
  bannerId: string,
  outcome: 'APPROVED' | 'REJECTED',
  rejectionReason?: string,
) {
  // Disjuntor: pausado, pula o e-mail; a moderação em si já foi concluída pelo chamador.
  if (await isBreakerOpen('email.ad-moderation')) {
    console.warn('[breaker] e-mail de moderação de anúncio pulado (disjuntor pausado).');
    return;
  }
  const campaign = await prisma.banner.findUnique({
    where: { id: bannerId },
    select: {
      headline: true,
      name: true,
      createdBy: { select: { email: true, name: true } },
      adAccount: {
        select: {
          name: true,
          users: {
            where: { role: 'BUSINESS_ADMIN' },
            take: 1,
            select: { user: { select: { email: true, name: true } } },
          },
        },
      },
    },
  });

  if (!campaign) return;
  const recipient = campaign.createdBy?.email ?? campaign.adAccount?.users[0]?.user.email;
  if (!recipient) return;

  const recipientName = campaign.createdBy?.name ?? campaign.adAccount?.users[0]?.user.name ?? 'anunciante';
  const campaignName = campaign.headline || campaign.name;
  const adsUrl = `${process.env.NEXTAUTH_URL?.replace(/\/$/, '') || 'https://www.gringoou.com'}/ads/overview`;
  const { subject, text, html } = buildAdModerationEmail({ recipientName, campaignName, adsUrl, outcome, rejectionReason, model: await getEmailModel() });

  await sendTransactionalEmail({ to: recipient, subject, text, html, devLabel: `Moderação de anúncio: ${outcome}` });
}
