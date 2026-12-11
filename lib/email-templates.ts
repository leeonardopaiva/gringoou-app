import 'server-only';

import { buildAccessGrantedEmail, buildAccessInviteUrl } from '@/lib/access-email';
import { buildAdModerationEmail } from '@/lib/ads/moderation-email';
import { buildOrphanPaymentAlertEmail } from '@/lib/ads/orphan-payment-alert';
import { buildContactEmail } from '@/lib/contact-email';
import {
  buildMagicLinkEmailHtml,
  buildMagicLinkEmailText,
  buildPasswordResetEmailHtml,
  buildPasswordResetEmailText,
} from '@/lib/email-auth';
import { buildEmailChangeHtml, buildEmailChangeText } from '@/lib/email-change';
import type { EmailModel } from '@/lib/email-layout';

/**
 * Catálogo dos e-mails que o sistema envia, para o painel do administrador raiz (Admin > E-mails).
 * Cada item usa o MESMO construtor do envio real, com dados de exemplo; assim a prévia e o teste mostram
 * exatamente o que as pessoas recebem. Links e códigos de exemplo não funcionam de verdade.
 */

export type EmailTemplateGroup = 'access' | 'account' | 'ads' | 'internal';

export type EmailTemplateDefinition = {
  id: string;
  group: EmailTemplateGroup;
  name: string;
  /** Quando o sistema dispara este e-mail. */
  trigger: string;
  /** Quem recebe no uso real. */
  audience: string;
  /** true = disparado sozinho pelo sistema (sem ação manual de um administrador no momento do envio). */
  automatic: boolean;
  /** Onde o texto está no código (para pedir ajustes). */
  source: string;
  render: (model?: EmailModel) => { subject: string; text: string; html: string };
};

const SAMPLE_BASE = 'https://www.gringoou.com';
const SAMPLE_EMAIL = 'maria.exemplo@email.com';

export const EMAIL_TEMPLATE_GROUP_LABEL: Record<EmailTemplateGroup, string> = {
  access: 'Liberação de acesso',
  account: 'Conta e segurança',
  ads: 'Anúncios e pagamentos',
  internal: 'Avisos para a equipe',
};

export const EMAIL_TEMPLATES: EmailTemplateDefinition[] = [
  {
    id: 'access-granted',
    group: 'access',
    name: 'Acesso liberado (lista de espera)',
    trigger: 'Quando você libera o acesso de alguém da lista de espera (Admin > Convites > Lista de espera). O convite individual vai no botão.',
    audience: 'Pessoa da lista de espera',
    automatic: true,
    source: 'lib/access-email.ts',
    render: (model) =>
      buildAccessGrantedEmail({
        name: 'Maria Silva',
        url: buildAccessInviteUrl('CODIGO-DE-EXEMPLO', SAMPLE_EMAIL),
        expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
        model,
      }),
  },
  {
    id: 'magic-link',
    group: 'account',
    name: 'Confirmação de e-mail (link de acesso)',
    trigger: 'Quando a pessoa pede para entrar ou criar a conta pelo e-mail. O link expira em 15 minutos.',
    audience: 'Quem está entrando',
    automatic: true,
    source: 'lib/email-auth.ts',
    render: (model) => ({
      subject: 'Confirme seu e-mail no Gringoou',
      text: buildMagicLinkEmailText(`${SAMPLE_BASE}/api/auth/callback/email?token=EXEMPLO`),
      html: buildMagicLinkEmailHtml(`${SAMPLE_BASE}/api/auth/callback/email?token=EXEMPLO`, model),
    }),
  },
  {
    id: 'password-reset',
    group: 'account',
    name: 'Redefinição de senha',
    trigger: 'Quando a pessoa pede para redefinir a senha. O link expira em 30 minutos.',
    audience: 'Dona(o) da conta',
    automatic: true,
    source: 'lib/email-auth.ts',
    render: (model) => ({
      subject: 'Redefina sua senha no Gringoou',
      text: buildPasswordResetEmailText(`${SAMPLE_BASE}/reset-password?token=EXEMPLO`),
      html: buildPasswordResetEmailHtml(`${SAMPLE_BASE}/reset-password?token=EXEMPLO`, model),
    }),
  },
  {
    id: 'email-change',
    group: 'account',
    name: 'Troca de e-mail da conta',
    trigger: 'Quando a pessoa pede para trocar o e-mail no perfil. Vai para o NOVO endereço.',
    audience: 'Novo e-mail informado',
    automatic: true,
    source: 'lib/email-change.ts',
    render: (model) => ({
      subject: 'Confirme seu novo email na Gringoou',
      text: buildEmailChangeText(`${SAMPLE_BASE}/profile/email/confirm?token=EXEMPLO`),
      html: buildEmailChangeHtml(`${SAMPLE_BASE}/profile/email/confirm?token=EXEMPLO`, model),
    }),
  },
  {
    id: 'ad-approved',
    group: 'ads',
    name: 'Anúncio aprovado',
    trigger: 'Quando um anúncio é aprovado na moderação de anúncios pagos.',
    audience: 'Anunciante',
    automatic: true,
    source: 'lib/ads/moderation-email.ts',
    render: (model) =>
      buildAdModerationEmail({ recipientName: 'Maria', campaignName: 'Restaurante Sabor do Brasil', adsUrl: `${SAMPLE_BASE}/ads/overview`, outcome: 'APPROVED', model }),
  },
  {
    id: 'ad-rejected',
    group: 'ads',
    name: 'Anúncio com ajustes necessários',
    trigger: 'Quando um anúncio é recusado na moderação; leva o motivo escrito por quem moderou.',
    audience: 'Anunciante',
    automatic: true,
    source: 'lib/ads/moderation-email.ts',
    render: (model) =>
      buildAdModerationEmail({
        recipientName: 'Maria',
        campaignName: 'Restaurante Sabor do Brasil',
        adsUrl: `${SAMPLE_BASE}/ads/overview`,
        outcome: 'REJECTED',
        rejectionReason: 'A imagem tem pouco texto legível. Envie uma versão com a oferta em destaque.',
        model,
      }),
  },
  {
    id: 'orphan-payment',
    group: 'internal',
    name: 'Alerta: pagamento para campanha apagada',
    trigger: 'Quando o provedor de pagamentos confirma um pagamento real de uma campanha que não existe mais.',
    audience: 'Todos os administradores',
    automatic: true,
    source: 'lib/ads/orphan-payment-alert.ts',
    render: (model) => buildOrphanPaymentAlertEmail({ bannerId: 'campanha-exemplo', reference: 'pi_EXEMPLO', amountCents: 4900, currency: 'usd' }, model),
  },
  {
    id: 'contact',
    group: 'internal',
    name: 'Fale conosco (mensagem recebida)',
    trigger: 'Quando alguém envia o formulário em /landing/contact. Chega para a equipe, com o e-mail da pessoa em "responder para".',
    audience: 'Equipe (CONTACT_EMAIL)',
    automatic: true,
    source: 'lib/contact-email.ts',
    render: (model) =>
      buildContactEmail({
        name: 'Maria Silva',
        email: SAMPLE_EMAIL,
        message: 'Assunto: Empresas e publicidade\nPaís: Estados Unidos\n\nGostaria de conhecer as opções de divulgação para o meu negócio.',
        model,
      }),
  },
];

export const findEmailTemplate = (id: string) => EMAIL_TEMPLATES.find((template) => template.id === id);
