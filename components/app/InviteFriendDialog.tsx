'use client';

import { useState } from 'react';
import { Check, Share2, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { getClientAppBaseUrl } from '@/lib/client-app-url';

/**
 * "Indique o Gringoou para alguém": convite opcional no fim do setup inicial. Não bloqueia nada, aparece uma vez e
 * "Agora não" está sempre visível. Sem backend: "Compartilhar convite" usa a Web Share API com o link público do
 * site e, sem suporte, copia o link para a área de transferência e confirma. Não envia e-mail nem SMS, não guarda
 * contatos e não depende da flag NEXT_PUBLIC_REFERRAL_INVITE.
 */
export function InviteFriendDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { tx } = useLanguage();
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const link = getClientAppBaseUrl();

  const share = async () => {
    setFailed(false);
    const data = { title: tx('Gringoou'), text: tx('Conheça o Gringoou, a rede social do imigrante brasileiro.'), url: link };
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share(data);
        onClose();
      } catch {
        // Quem cancela o compartilhamento do sistema continua no card, sem erro.
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setFailed(true);
    }
  };

  const close = () => {
    setCopied(false);
    setFailed(false);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title={tx('Indique o Gringoou para alguém')}
      footer={
        <>
          <Button variant="ghost" onClick={close}>{copied ? tx('Fechar') : tx('Agora não')}</Button>
          {copied ? null : (
            <Button variant="strong" iconLeft={<Share2 size={16} aria-hidden="true" />} onClick={() => void share()}>{tx('Compartilhar convite')}</Button>
          )}
        </>
      }
    >
      <div className="flex flex-col items-center gap-3 py-2 text-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-brand-100 text-brand-600">
          {copied ? <Check size={26} aria-hidden="true" /> : <UserPlus size={26} aria-hidden="true" />}
        </span>
        <p className="text-body-sm leading-6 text-slate-600">
          {tx('Conhece alguém que mora fora do Brasil? Convide essa pessoa para fazer parte da comunidade.')}
        </p>
        {copied ? <p role="status" className="text-body-sm font-semibold text-brand-600">{tx('Link copiado! Cole na conversa com quem você quer convidar.')}</p> : null}
        {failed ? (
          <p role="alert" className="break-all text-body-sm text-slate-600">
            {tx('Não foi possível copiar. Copie o link manualmente:')} <span className="font-semibold">{link}</span>
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
