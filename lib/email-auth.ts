import { createTransport } from 'nodemailer';
import type { SendVerificationRequestParams } from 'next-auth/providers/email';
import { isDevAuthEnabled, normalizeMagicLinkEmail, saveDevMagicLink } from '@/lib/dev-magic-links';
import { renderEmailLayout, type EmailModel } from '@/lib/email-layout';
import { getEmailModel } from '@/lib/email-model';
import { consumeRateLimit } from '@/lib/rate-limit';

const emailServerHost = process.env.EMAIL_SERVER_HOST;
const emailServerPort = process.env.EMAIL_SERVER_PORT;
const emailServerUser = process.env.EMAIL_SERVER_USER;
const emailServerPassword = process.env.EMAIL_SERVER_PASSWORD;

export const emailFrom = process.env.EMAIL_FROM || 'Gringoou <noreply@gringoou.local>';

/**
 * Remetente inaceitável em produção: vazio ou de domínio ".local" (o valor padrão de desenvolvimento).
 * Aceita "Nome <endereco@dominio>" ou só o endereço.
 */
export const isInvalidEmailSender = (from: string | undefined | null) => {
  const address = (from ?? '').match(/<([^>]*)>/)?.[1] ?? from ?? '';
  const trimmed = address.trim().toLowerCase();
  return !trimmed || trimmed.endsWith('.local');
};

// Where replies go (the sender is a noreply address). Optional.
const emailReplyTo = process.env.EMAIL_REPLY_TO?.trim() || undefined;

export const isEmailServerConfigured = Boolean(
  emailServerHost &&
    emailServerPort &&
    emailServerUser &&
    emailServerPassword &&
    process.env.EMAIL_FROM,
);

export const isEmailAuthConfigured = Boolean(
  process.env.NEXTAUTH_SECRET && (isEmailServerConfigured || isDevAuthEnabled),
);

export const emailProviderServer = {
  host: emailServerHost || 'localhost',
  port: Number(emailServerPort || 25),
  secure: Number(emailServerPort || 25) === 465,
  auth: {
    user: emailServerUser || '',
    pass: emailServerPassword || '',
  },
};

export const buildMagicLinkEmailText = (url: string) =>
  [
    'Seu acesso à Gringoou',
    '',
    'Recebemos uma solicitação para acessar sua conta.',
    'Use o link abaixo para entrar com segurança:',
    url,
    '',
    'Este link expira em 15 minutos e só pode ser usado uma vez.',
    'Se você não solicitou esse acesso, ignore este e-mail.',
  ].join('\n');

export const buildMagicLinkEmailHtml = (url: string, model?: EmailModel) =>
  renderEmailLayout({
    model,
    title: 'Confirme seu e-mail',
    preheader: 'Seu link seguro para entrar na comunidade Gringoou.',
    paragraphs: ['Recebemos uma solicitação para acessar sua conta na Gringoou. Confirme seu e-mail para continuar.'],
    cta: { label: 'Confirmar e-mail', url },
    note: 'O link expira em 15 minutos e pode ser utilizado apenas uma vez.',
    footnote: 'Se você não solicitou este acesso, ignore este e-mail. Sua conta continuará protegida.',
  });

export const buildPasswordResetEmailText = (url: string) =>
  [
    'Redefina sua senha da Gringoou',
    '',
    'Recebemos uma solicitação para redefinir sua senha.',
    'Use o link abaixo para criar uma nova senha:',
    url,
    '',
    'Este link expira em 30 minutos e só pode ser usado uma vez.',
    'Se você não solicitou a alteração, ignore este e-mail.',
  ].join('\n');

export const buildPasswordResetEmailHtml = (url: string, model?: EmailModel) =>
  renderEmailLayout({
    model,
    title: 'Redefina sua senha',
    preheader: 'Crie uma nova senha para acessar sua conta Gringoou.',
    paragraphs: ['Recebemos uma solicitação para redefinir sua senha. Crie uma nova senha para continuar acessando sua conta.'],
    cta: { label: 'Redefinir senha', url },
    note: 'O link expira em 30 minutos e pode ser utilizado apenas uma vez.',
    footnote: 'Se você não solicitou esta alteração, ignore este e-mail. Sua senha continuará a mesma.',
  });

type TransactionalEmailInput = {
  to: string;
  subject: string;
  text: string;
  html: string;
  devLabel?: string;
  /** Overrides EMAIL_REPLY_TO for this message. */
  replyTo?: string;
  headers?: Record<string, string>;
};

export const sendTransactionalEmail = async ({
  to,
  subject,
  text,
  html,
  devLabel,
  replyTo,
  headers,
}: TransactionalEmailInput) => {
  if (isEmailServerConfigured) {
    if (process.env.VERCEL_ENV === 'production' && isInvalidEmailSender(emailFrom)) {
      console.error('[email] envio recusado: o remetente (EMAIL_FROM) está vazio ou termina em .local.');
      throw new Error('Remetente de e-mail inválido para produção.');
    }
    const transport = createTransport(emailProviderServer);
    const result = await transport.sendMail({
      to,
      from: emailFrom,
      subject,
      text,
      html,
      replyTo: replyTo ?? emailReplyTo,
      headers,
    });

    const failedRecipients = result.rejected.concat(result.pending).filter(Boolean);

    if (failedRecipients.length > 0) {
      throw new Error(`Não foi possível entregar o email para ${failedRecipients.join(', ')}`);
    }

    return;
  }

  if (isDevAuthEnabled) {
    console.log(`[dev-email] ${devLabel || subject} para ${to}`);
    console.log(text);
    return;
  }

  throw new Error(
    'Envio de email indisponível. Configure SMTP ou habilite DEV_AUTH_ENABLED localmente.',
  );
};

export const sendMagicLinkPreviewEmail = async (to: string) => {
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL || 'http://localhost:3000').replace(/\/$/, '');
  const previewUrl = `${appUrl}/login?emailPreview=1`;

  await sendTransactionalEmail({
    to,
    subject: '[TESTE] Confirme seu e-mail no Gringoou',
    text: buildMagicLinkEmailText(previewUrl),
    html: buildMagicLinkEmailHtml(previewUrl, await getEmailModel()),
    devLabel: 'Prévia do magic link',
  });
};

export const sendMagicLinkVerification = async ({
  identifier,
  url,
  expires,
}: SendVerificationRequestParams) => {
  const normalizedEmail = normalizeMagicLinkEmail(identifier);
  const rateLimit = await consumeRateLimit({
    scope: 'auth:magic-link',
    key: `email:${normalizedEmail}`,
    max: 5,
    windowMs: 15 * 60 * 1000,
  });

  if (!rateLimit.allowed) {
    throw new Error('Muitas tentativas de login por email. Aguarde alguns minutos.');
  }

  if (isDevAuthEnabled) {
    saveDevMagicLink(normalizedEmail, url, expires);
    console.log(`[dev-auth] Magic link para ${normalizedEmail}: ${url}`);
    return;
  }

  await sendTransactionalEmail({
    to: normalizedEmail,
    subject: 'Confirme seu e-mail no Gringoou',
    text: buildMagicLinkEmailText(url),
    html: buildMagicLinkEmailHtml(url, await getEmailModel()),
    devLabel: 'Magic link',
  });
};

export const sendPasswordResetEmail = async (to: string, url: string) => {
  await sendTransactionalEmail({
    to,
    subject: 'Redefina sua senha no Gringoou',
    text: buildPasswordResetEmailText(url),
    html: buildPasswordResetEmailHtml(url, await getEmailModel()),
    devLabel: 'Redefinição de senha',
  });
};
