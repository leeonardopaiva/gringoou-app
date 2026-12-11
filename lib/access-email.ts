import 'server-only';

import { sendTransactionalEmail } from '@/lib/email-auth';
import { renderEmailLayout, type EmailModel } from '@/lib/email-layout';
import { getEmailModel } from '@/lib/email-model';

/**
 * E-mail de "seu acesso foi liberado", enviado a quem está na lista de espera.
 * Curto, com um único botão (o convite já vai no link) e o motivo de a pessoa estar recebendo.
 */

const getAppUrl = () =>
  (process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL || 'http://localhost:3000').replace(/\/$/, '');

export const buildAccessInviteUrl = (code: string, email: string) =>
  `${getAppUrl()}/login?invite=${encodeURIComponent(code)}&email=${encodeURIComponent(email)}`;

const firstName = (name?: string | null) => name?.trim().split(/\s+/)[0] || null;

const formatDate = (date: Date) => date.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });

export const buildAccessGrantedEmail = ({ name, url, expiresAt, model }: { name?: string | null; url: string; expiresAt?: Date | null; model?: EmailModel }) => {
  const first = firstName(name);
  const title = first ? `${first}, temos boas notícias\nseu acesso foi liberado!` : 'Temos boas notícias\nseu acesso foi liberado!';
  const note = expiresAt ? `Este convite é só seu, mas expira dia ${formatDate(expiresAt)}, aproveite :)` : 'Este convite é só seu, aproveite :)';
  const body = 'Você já pode entrar na comunidade brasileira da sua região. Encontre notícias, vagas, eventos e gente de confiança por perto.';
  const footnote = 'Você recebeu este email porque entrou na lista de espera para ter acesso ao Gringoou. Caso não tenha solicitado, ignore este email.';

  const text = [title.replace('\n', ', ') , '', body, '', `Criar minha conta: ${url}`, '', note, '', footnote].join('\n');
  const html = renderEmailLayout({
    model,
    title,
    preheader: 'Entre agora na comunidade brasileira da sua região.',
    paragraphs: [body],
    cta: { label: 'Criar minha conta', url },
    note,
    footnote,
  });

  return { subject: 'Seu acesso ao Gringoou foi liberado', text, html };
};

export const sendAccessGrantedEmail = async ({
  to,
  name,
  code,
  expiresAt,
}: {
  to: string;
  name?: string | null;
  code: string;
  expiresAt?: Date | null;
}) => {
  const message = buildAccessGrantedEmail({ name, url: buildAccessInviteUrl(code, to), expiresAt, model: await getEmailModel() });
  await sendTransactionalEmail({ to, ...message, devLabel: 'Acesso liberado' });
};
