import { createHash, randomBytes } from 'crypto';
import { isConfiguredAdminEmail } from '@/lib/admin';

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

export const buildEmailChangeHtml = (url: string) => `
  <div style="background:#f6f8fc;padding:32px 16px;font-family:Arial,sans-serif;color:#1f2937;">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:24px;padding:32px;border:1px solid #e5e7eb;">
      <p style="margin:0 0 12px;font-size:12px;letter-spacing:0.18em;text-transform:uppercase;color:#28B8C7;font-weight:700;">
        Gringoou
      </p>
      <h1 style="margin:0 0 12px;font-size:24px;line-height:1.3;color:#0f172a;">
        Confirme seu novo email
      </h1>
      <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#475569;">
        Clique no botão abaixo para concluir a troca do email da sua conta com segurança.
      </p>
      <a
        href="${url}"
        style="display:inline-block;background:#28B8C7;color:#ffffff;text-decoration:none;padding:14px 24px;border-radius:16px;font-weight:700;"
      >
        Confirmar novo email
      </a>
      <p style="margin:24px 0 0;font-size:13px;line-height:1.6;color:#64748b;">
        Se você não solicitou esta alteração, ignore este email e sua conta continuará igual.
      </p>
    </div>
  </div>
`;
