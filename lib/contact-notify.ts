import 'server-only';

import { sendTransactionalEmail } from '@/lib/email-auth';
import { CONTACT_EMAIL } from '@/lib/contact';
import { buildContactEmail } from '@/lib/contact-email';
import { getEmailModel } from '@/lib/email-model';
import { markNotifyResult } from '@/lib/form-submission';
import { prisma } from '@/lib/prisma';

/** Destinatário: CONTACT_EMAIL, se definida, senão o endereço padrão. Definida mas vazia/inválida = configuração errada. */
export const resolveContactRecipient = () => {
  const configured = process.env.CONTACT_EMAIL;
  const recipient = (configured === undefined ? CONTACT_EMAIL : configured).trim();
  return /^\S+@\S+\.\S+$/.test(recipient) ? recipient : null;
};

/**
 * Avisa a equipe por e-mail sobre uma mensagem do Fale conosco JÁ gravada e registra o resultado na própria
 * submissão (SENT ou FAILED). Nunca lança: a mensagem continua gravada e visível no painel, com "Reenviar".
 */
export async function notifyContactSubmission(id: string): Promise<{ ok: boolean }> {
  try {
    const submission = await prisma.formSubmission.findUnique({ where: { id }, select: { formKey: true, email: true, payload: true } });
    if (!submission || submission.formKey !== 'contact') return { ok: false };
    const payload = (submission.payload ?? {}) as Record<string, unknown>;
    const name = typeof payload.name === 'string' ? payload.name : '';
    const message = typeof payload.message === 'string' ? payload.message : '';
    const email = submission.email ?? '';

    const recipient = resolveContactRecipient();
    if (!recipient) {
      console.error('[contact] aviso não enviado: CONTACT_EMAIL vazio ou inválido');
      await markNotifyResult(id, { ok: false, error: 'Destinatário do aviso não configurado.' });
      return { ok: false };
    }

    try {
      await sendTransactionalEmail({
        to: recipient,
        ...buildContactEmail({ name, email, message, model: await getEmailModel() }),
        devLabel: 'Fale conosco',
        replyTo: email || undefined,
      });
    } catch (error) {
      console.error('[contact] falha ao enviar o aviso por e-mail', error);
      await markNotifyResult(id, { ok: false, error: error instanceof Error ? error.message : 'Falha no envio.' });
      return { ok: false };
    }

    await markNotifyResult(id, { ok: true });
    return { ok: true };
  } catch (error) {
    console.error('[contact] não foi possível registrar o resultado do aviso', error);
    return { ok: false };
  }
}
