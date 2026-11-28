'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ShieldCheck } from 'lucide-react';
import { CODE_LENGTH, CodeBoxes } from '@/components/app/VerifyPhoneForm';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { Button } from '@/components/ui';
import { sanitizeUserMessage } from '@/lib/user-error';

type Status = { required: boolean; verified: boolean; phoneMasked: string | null };

/**
 * Segunda etapa do painel de administração: quando ADMIN_MFA_REQUIRED está ligado no servidor, o
 * administrador confirma um código enviado por SMS antes de ver o painel. O servidor é quem barra as
 * rotas; esta tela só conduz a pessoa pelo passo.
 */
export default function AdminMfaGate({ children }: { children: ReactNode }) {
  const { tx } = useLanguage();
  const [status, setStatus] = useState<Status | null>(null);
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/admin/mfa', { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      // Se a consulta falhar, deixa o painel abrir: as rotas continuam protegidas no servidor.
      .then((payload: Status | null) => { if (!cancelled) setStatus(payload ?? { required: false, verified: true, phoneMasked: null }); })
      .catch(() => { if (!cancelled) setStatus({ required: false, verified: true, phoneMasked: null }); });
    return () => { cancelled = true; };
  }, []);

  const call = useCallback(async (body: Record<string, unknown>) => {
    const response = await fetch('/api/admin/mfa', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const payload = await response.json().catch(() => null);
    if (!response.ok) throw new Error(sanitizeUserMessage(payload?.error, 'Não foi possível concluir a verificação.'));
    return payload;
  }, []);

  const sendCode = async () => {
    setBusy(true);
    setError(null);
    try {
      const payload = await call({ action: 'start' });
      setSent(true);
      setStatus((current) => (current ? { ...current, phoneMasked: payload?.phoneMasked ?? current.phoneMasked } : current));
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : tx('Não foi possível enviar o código.'));
    } finally {
      setBusy(false);
    }
  };

  const confirm = async (value: string) => {
    setBusy(true);
    setError(null);
    try {
      await call({ action: 'check', code: value });
      setStatus((current) => (current ? { ...current, verified: true } : current));
    } catch (checkError) {
      setCode('');
      setError(checkError instanceof Error ? checkError.message : tx('Código incorreto ou expirado.'));
    } finally {
      setBusy(false);
    }
  };

  if (!status) return <div className="mx-auto max-w-md p-8"><div className="h-40 animate-pulse rounded-3xl bg-slate-100" /></div>;
  if (!status.required || status.verified) return <>{children}</>;

  return (
    <div className="mx-auto max-w-md p-5 sm:p-8">
      <div className="rounded-[32px] border border-slate-100 bg-surface p-6 shadow-sm">
        <div className="inline-flex h-14 w-14 items-center justify-center rounded-3xl bg-brand-50 text-brand-600"><ShieldCheck size={28} /></div>
        <h1 className="mt-5 text-h2 font-bold text-foreground">{tx('Confirme sua identidade')}</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          {tx('Por segurança, o painel de administração pede um código enviado por SMS para o telefone da sua conta.')}
          {status.phoneMasked ? <> <strong>{status.phoneMasked}</strong></> : null}
        </p>

        {sent ? (
          <div className="mt-5 space-y-4">
            <CodeBoxes value={code} invalid={Boolean(error)} disabled={busy} onChange={(value) => { setCode(value); if (error) setError(null); if (value.length === CODE_LENGTH) void confirm(value); }} />
            <button type="button" onClick={() => void sendCode()} disabled={busy} className="text-sm font-semibold text-brand-600 hover:underline disabled:opacity-50">{tx('Enviar um novo código')}</button>
          </div>
        ) : (
          <div className="mt-5"><Button onClick={() => void sendCode()} loading={busy} className="w-full">{tx('Enviar código por SMS')}</Button></div>
        )}

        {error ? <p role="alert" className="mt-4 text-sm font-semibold text-red-600">{error}</p> : null}
      </div>
    </div>
  );
}
