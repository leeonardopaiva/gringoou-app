import 'server-only';

import { createHash } from 'node:crypto';
import { buildAccessGrantedEmail, buildAccessInviteUrl } from '@/lib/access-email';
import type { EmailModel } from '@/lib/email-layout';

/**
 * E-mail de "acesso liberado" renderizado com dados de exemplo FIXOS (usado na prévia, no teste e no hash do
 * comprovante). Como os dados não mudam, o hash só muda quando o texto do e-mail muda. O texto vem do mesmo
 * construtor do envio real.
 */
const SAMPLE = {
  name: 'Maria Silva',
  email: 'maria.exemplo@email.com',
  code: 'CODIGO-DE-EXEMPLO',
  expiresAt: new Date('2030-01-31T12:00:00.000Z'),
};

export const renderReleaseSample = (model?: EmailModel) =>
  buildAccessGrantedEmail({ name: SAMPLE.name, url: buildAccessInviteUrl(SAMPLE.code, SAMPLE.email), expiresAt: SAMPLE.expiresAt, model });

export const hashReleaseMessage = (message: { subject: string; text: string; html: string }) =>
  createHash('sha256').update(JSON.stringify([message.subject, message.text, message.html])).digest('hex');

export const releaseTemplateHash = (model?: EmailModel) => hashReleaseMessage(renderReleaseSample(model));
