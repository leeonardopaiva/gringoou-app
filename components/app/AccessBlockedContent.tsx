'use client';

import { BlockedPage } from '@/components/ui/BlockedPage';
import { useLanguage } from '@/components/i18n/LanguageProvider';

/**
 * Tela de acesso bloqueado. O NextAuth manda para cá com ?error=AccessDenied quando o login é recusado
 * (por exemplo, e-mail Google sem conta e sem convite). Nesse caso explicamos o que fazer; sem o
 * parâmetro, é a conta que está realmente bloqueada.
 */
export function AccessBlockedContent({ noAccountYet }: { noAccountYet: boolean }) {
  const { tx } = useLanguage();

  if (noAccountYet) {
    return (
      <BlockedPage
        title={tx('Ainda não temos um acesso para você')}
        description={tx('Não encontramos uma conta liberada para este e-mail. Novas contas entram por convite: se você já está na lista de interesse, aguarde o e-mail de liberação.')}
        actions={[
          { label: tx('Entrar na lista de interesse'), href: '/#lista' },
          { label: tx('Tentar com outra conta Google'), href: '/login?switchAccount=1', variant: 'secondary' },
          { label: tx('Já tenho conta: voltar ao login'), href: '/login', variant: 'secondary' },
        ]}
      />
    );
  }

  return (
    <BlockedPage
      title={tx('Acesso bloqueado')}
      description={tx('Sua conta não está liberada para acessar o aplicativo neste momento. Se acredita que é um engano, entre em contato com o suporte.')}
      actions={[
        { label: tx('Voltar ao login'), href: '/login' },
        { label: tx('Trocar conta Google'), href: '/login?switchAccount=1', variant: 'secondary' },
      ]}
    />
  );
}
