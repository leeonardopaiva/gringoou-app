import { createHash, randomBytes } from 'crypto';
import { isConfiguredAdminEmail } from '@/lib/admin';
import { renderEmailLayout, type EmailModel } from '@/lib/email-layout';

const EMAIL_CHANGE_TOKEN_TTL_MS = 30 * 60 * 1000;

export const createEmailChangeToken = () => randomBytes(32).toString('hex');

export const hashEmailChangeToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');

export const getEmailChangeExpiry = () => new Date(Date.now() + EMAIL_CHANGE_TOKEN_TTL_MS);

export const normalizeEmail = (value: string) => value.trim().toLowerCase();

export const canSelfServeEmailChange = (email: string, isAdmin = false) =>
  isAdmin || !isConfiguredAdminEmail(normalizeEmail(email));

export const buildEmailChangeText = (url: string) =>
  [
    'Confirmação de troca de email na Gringoou',
    '',
    'Recebemos um pedido para alterar o email da sua conta.',
    'Use o link abaixo para confirmar a mudança:',
    url,
    '',
    'Se você não solicitou essa troca, ignore este email.',
  ].join('\n');

export const buildEmailChangeHtml = (url: string, model?: EmailModel) =>
  renderEmailLayout({
    model,
    title: 'Confirme seu novo e-mail',
    preheader: 'Conclua a troca do e-mail da sua conta Gringoou.',
    paragraphs: ['Clique no botão abaixo para concluir a troca do e-mail da sua conta com segurança.'],
    cta: { label: 'Confirmar novo e-mail', url },
    note: 'O link expira em 30 minutos e pode ser utilizado apenas uma vez.',
    footnote: 'Se você não solicitou esta alteração, ignore este e-mail e sua conta continuará igual.',
  });
