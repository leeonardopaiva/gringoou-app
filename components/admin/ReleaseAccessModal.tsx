'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Mail } from 'lucide-react';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { useToast } from '../feedback/ToastProvider';
import { ReleaseReviewPanel, type ReleaseTestResult } from './ReleaseReviewPanel';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { maskEmail } from '@/lib/mask-email';
import { sanitizeUserMessage } from '@/lib/user-error';

type CountryOption = { country: string | null; count: number };
type ReleaseResult = {
  eligible: number;
  sent: number;
  failed: number;
  skipped: number;
  remainingPending: number;
  failures: Array<{ email: string; error: string }>;
  previewEmails?: string[];
};
type Template = { subject: string; text: string; html: string; templateHash: string; adminEmail: string; delivery: 'smtp' | 'console' | 'unavailable'; breaker?: { open: boolean; reason: string | null } };
type Proof = { token: string; templateHash: string };
type Step = 'select' | 'review';

const NO_COUNTRY = '__none__';
const BATCH = 50;

/**
 * Libera o acesso de quem está na lista de espera em lotes escolhidos pelo admin. Em duas etapas: escolher país e
 * quantidade e, depois, REVISAR o e-mail (prévia, quantidade, destinatários mascarados) e enviar um teste. O botão
 * de envio só habilita depois de um teste enviado de verdade; o servidor confere o comprovante em cada envio.
 * Com `resend`, o mesmo fluxo vale para o reenvio a uma pessoa só (pula direto para a revisão).
 */
export function ReleaseAccessModal({
  open,
  onClose,
  countries,
  initialCountry,
  onDone,
  resend,
}: {
  open: boolean;
  onClose: () => void;
  countries: CountryOption[];
  initialCountry: string;
  onDone: () => void;
  /** Reenvio para uma pessoa: o e-mail é mascarado na tela. */
  resend?: { entryId: string; email: string };
}) {
  const { tx } = useLanguage();
  const { showToast } = useToast();
  const [step, setStep] = useState<Step>('select');
  const [country, setCountry] = useState(initialCountry);
  const [eligible, setEligible] = useState<number | null>(null);
  const [quantity, setQuantity] = useState('');
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [summary, setSummary] = useState<ReleaseResult | null>(null);
  const runningRef = useRef(false);
  const testingRef = useRef(false);

  const [template, setTemplate] = useState<Template | null>(null);
  const [templateError, setTemplateError] = useState(false);
  const [recipients, setRecipients] = useState<string[]>([]);
  const [testEmail, setTestEmail] = useState('');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<ReleaseTestResult>(null);
  const [proof, setProof] = useState<Proof | null>(null);
  // Disjuntor "Acesso liberado" pausado: a prévia e o teste seguem, mas o envio real fica desabilitado.
  const [breakerPaused, setBreakerPaused] = useState(false);
  const [breakerReason, setBreakerReason] = useState<string | null>(null);

  // O objeto `resend` muda a cada renderização do pai: os efeitos olham só para o id.
  const resendId = resend?.entryId;

  const countryLabel = (value: string | null) => (value === null ? tx('Sem país informado') : value);

  // Ao abrir ou trocar o país, consulta quantas pessoas seriam liberadas (sem enviar nada).
  useEffect(() => {
    if (!open || resendId) return;
    let cancelled = false;
    setEligible(null);
    setSummary(null);
    void fetch('/api/admin/waitlist/release', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dryRun: true, limit: 1, country: country || null }),
    })
      .then((response) => response.json())
      .then((payload: Partial<ReleaseResult>) => {
        if (cancelled) return;
        const total = payload.eligible ?? 0;
        setEligible(total);
        setQuantity(String(Math.min(total, 100)));
      })
      .catch(() => {
        if (!cancelled) setEligible(0);
      });
    return () => {
      cancelled = true;
    };
  }, [open, country, resendId]);

  useEffect(() => {
    if (open) setCountry(initialCountry);
  }, [open, initialCountry]);

  // A cada abertura volta ao começo, sem comprovante nem resultado de testes anteriores.
  useEffect(() => {
    if (!open) return;
    setStep(resendId ? 'review' : 'select');
    setSummary(null);
    setTestResult(null);
    setProof(null);
    setRecipients([]);
  }, [open, resendId]);

  const target = resend ? 1 : Math.max(0, Math.min(eligible ?? 0, Math.floor(Number(quantity) || 0)));

  // Na revisão: carrega a prévia do e-mail (dados de exemplo) e os primeiros destinatários mascarados.
  useEffect(() => {
    if (!open || step !== 'review') return;
    let cancelled = false;
    setTemplateError(false);
    void fetch('/api/admin/waitlist/release/test', { cache: 'no-store' })
      .then(async (response) => {
        const payload = await response.json().catch(() => null);
        if (!response.ok || !payload?.html) throw new Error('template');
        if (cancelled) return;
        setTemplate(payload as Template);
        setBreakerPaused(Boolean((payload as Template).breaker?.open));
        setBreakerReason((payload as Template).breaker?.reason ?? null);
        setTestEmail((current) => current || (payload as Template).adminEmail || '');
      })
      .catch(() => {
        if (!cancelled) setTemplateError(true);
      });
    if (!resend) {
      void fetch('/api/admin/waitlist/release', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dryRun: true, limit: Math.max(1, Math.min(BATCH, target)), country: country || null, preview: Math.min(20, target) }),
      })
        .then((response) => response.json())
        .then((payload: Partial<ReleaseResult>) => {
          if (!cancelled) setRecipients(payload.previewEmails ?? []);
        })
        .catch(() => undefined);
    }
    return () => {
      cancelled = true;
    };
    // O alvo e o país não mudam durante a revisão (os campos ficam na etapa anterior).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, step]);

  const proofValid = Boolean(proof && template && proof.templateHash === template.templateHash);

  const sendTest = async () => {
    if (testingRef.current || !template) return;
    testingRef.current = true;
    setTesting(true);
    setTestResult(null);
    try {
      const response = await fetch('/api/admin/waitlist/release/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: testEmail.trim() }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        setProof(null);
        setTestResult({ kind: 'error', message: sanitizeUserMessage(payload?.error, 'Não foi possível enviar o teste.') });
        return;
      }
      if (!payload?.sent) {
        // Modo de desenvolvimento ou SMTP ausente: nada saiu de verdade, então não há comprovante.
        setProof(null);
        setTestResult({ kind: 'nosend', message: sanitizeUserMessage(payload?.message, 'Nada foi enviado de verdade. O envio não será liberado.') });
        return;
      }
      setProof({ token: String(payload.proof), templateHash: String(payload.templateHash) });
      const time = new Date(payload.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setTestResult({ kind: 'success', message: `${tx('Teste enviado para')} ${payload.to} ${tx('às')} ${time}. ${tx('Confira a caixa de entrada e o spam.')}` });
    } catch {
      setProof(null);
      setTestResult({ kind: 'error', message: tx('Não foi possível enviar o teste.') });
    } finally {
      testingRef.current = false;
      setTesting(false);
    }
  };

  const start = async () => {
    if (runningRef.current || target < 1 || !proofValid || !proof || breakerPaused) return;
    runningRef.current = true;
    setRunning(true);
    setSummary(null);
    setProgress({ done: 0, total: target });

    const total: ReleaseResult = { eligible: eligible ?? 0, sent: 0, failed: 0, skipped: 0, remainingPending: 0, failures: [] };
    let handled = 0;
    let rejected = false;
    let paused = false;

    try {
      while (handled < target) {
        const response = await fetch('/api/admin/waitlist/release', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(resend
            ? { entryIds: [resend.entryId], limit: 1, proof: proof.token }
            : { limit: Math.min(BATCH, target - handled), country: country || null, proof: proof.token }),
        });
        const payload = await response.json().catch(() => null);
        if (!response.ok) {
          // Disjuntor pausado enquanto o lote rodava: ninguém foi marcado; avisa e desabilita o envio.
          if (response.status === 409 && payload?.code === 'BREAKER_OPEN') {
            paused = true;
            setBreakerPaused(true);
          }
          // Comprovante recusado (expirou, e-mail mudou...): exige um novo teste antes de tentar de novo.
          if (response.status === 403 || response.status === 503) {
            rejected = true;
            setProof(null);
            setTestResult({ kind: 'error', message: sanitizeUserMessage(payload?.error, 'Envie um novo teste do e-mail.') });
          }
          throw new Error(sanitizeUserMessage(payload?.error, 'Não foi possível enviar agora.'));
        }

        const result = payload as ReleaseResult;
        total.sent += result.sent;
        total.failed += result.failed;
        total.skipped += result.skipped;
        total.remainingPending = result.remainingPending;
        total.failures.push(...result.failures);

        const step = result.sent + result.failed + result.skipped;
        handled += step;
        setProgress({ done: Math.min(handled, target), total: target });
        // Nada mais a processar ou o envio está falhando em tudo: para e mostra o relatório.
        if (step === 0 || (result.sent === 0 && result.failed > 0)) break;
      }
    } catch (error) {
      showToast(error instanceof Error ? error.message : tx('Não foi possível enviar agora.'), 'error');
    } finally {
      runningRef.current = false;
      setRunning(false);
      // Se o servidor recusou o comprovante, volta à revisão em vez de mostrar um relatório vazio.
      if ((!rejected && !paused) || total.sent + total.failed + total.skipped > 0) setSummary(total);
      onDone();
    }
  };

  const handleClose = () => {
    if (running) return;
    setSummary(null);
    onClose();
  };

  const sendLabel = running
    ? `${progress.done} / ${progress.total}`
    : `${tx('Enviar')} ${target} ${target === 1 ? tx('e-mail') : tx('e-mails')}`;

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={step === 'review' && !summary ? tx('Revisar e-mail antes de enviar') : tx('Liberar acesso')}
      description={step === 'review' && !summary ? tx('Confira o e-mail e envie um teste. Só depois o envio aos usuários é liberado.') : tx('Cada pessoa recebe um e-mail com o convite pessoal para criar a conta.')}
      className={step === 'review' && !summary ? '!max-w-2xl' : undefined}
      footer={
        summary ? (
          <div className="flex justify-end">
            <Button onClick={handleClose}>{tx('Fechar')}</Button>
          </div>
        ) : step === 'select' ? (
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={handleClose}>
              {tx('Cancelar')}
            </Button>
            <Button iconLeft={<Mail size={15} />} disabled={target < 1} onClick={() => setStep('review')}>
              {tx('Revisar e-mail')}
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-2 sm:items-end">
            {running ? <p role="status" className="text-xs font-semibold text-amber-800">{tx('Enviando. Não feche esta aba até terminar.')}</p> : null}
            {breakerPaused && !running ? <p id="release-confirm-hint" className="text-xs font-semibold text-amber-800">{tx('A liberação de acessos está pausada. O envio real fica desabilitado.')}</p> : !proofValid && !running ? <p id="release-confirm-hint" className="text-xs text-slate-500">{tx('Envie um teste para liberar o botão de envio.')}</p> : null}
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="ghost" onClick={handleClose} disabled={running}>
                {tx('Cancelar')}
              </Button>
              {!resend ? (
                <Button variant="neutral" onClick={() => setStep('select')} disabled={running}>
                  {tx('Voltar')}
                </Button>
              ) : null}
              <Button iconLeft={<Mail size={15} />} loading={running} disabled={target < 1 || !proofValid || breakerPaused} aria-describedby={!proofValid || breakerPaused ? 'release-confirm-hint' : undefined} onClick={() => void start()}>
                {sendLabel}
              </Button>
            </div>
          </div>
        )
      }
    >
      {summary ? (
        <div className="space-y-3 text-sm">
          <p className="font-bold text-slate-800">
            {summary.sent} {summary.sent === 1 ? tx('e-mail enviado') : tx('e-mails enviados')}
            {summary.failed > 0 ? ` · ${summary.failed} ${tx('com falha')}` : ''}
            {summary.skipped > 0 ? ` · ${summary.skipped} ${tx('já tratados')}` : ''}
          </p>
          <p className="text-slate-500">
            {summary.remainingPending} {tx('pessoas ainda aguardando liberação.')}
          </p>
          {summary.failures.length > 0 ? (
            <div className="rounded-2xl border border-red-100 bg-red-50 p-3 text-xs text-red-700">
              <p className="mb-1 font-bold">{tx('Falhas (essas pessoas continuam aguardando; tente de novo depois):')}</p>
              <ul className="space-y-0.5">
                {summary.failures.map((failure) => (
                  <li key={failure.email} className="break-all">
                    {failure.email}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : step === 'review' ? (
        template ? (
          <>
          {breakerPaused ? (
            <Alert tone="atencao" title={tx('A liberação de acessos está pausada')} description={breakerReason ? `${tx('Motivo')}: ${breakerReason}` : tx('Você ainda pode ver a prévia e enviar um teste, mas nenhum e-mail real será enviado.')} className="mb-3" />
          ) : null}
          <ReleaseReviewPanel
            subject={template.subject}
            html={template.html}
            text={template.text}
            count={target}
            recipients={recipients}
            recipientsLabel={resend ? maskEmail(resend.email) : undefined}
            testEmail={testEmail}
            onTestEmailChange={setTestEmail}
            myEmail={template.adminEmail}
            onSendTest={() => void sendTest()}
            testing={testing}
            result={testResult}
            disabled={running}
          />
          </>
        ) : templateError ? (
          <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-800">{tx('Não foi possível carregar a prévia do e-mail. Feche e tente de novo.')}</p>
        ) : (
          <p role="status" className="text-sm text-slate-500">{tx('Carregando a prévia...')}</p>
        )
      ) : (
        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-600">{tx('País')}</label>
            <select
              value={country}
              onChange={(event) => setCountry(event.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-surface px-3 py-2.5 text-sm"
            >
              <option value="">{tx('Todos os países')}</option>
              {countries.map((item) => (
                <option key={item.country ?? NO_COUNTRY} value={item.country ?? NO_COUNTRY}>
                  {countryLabel(item.country)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-600">{tx('Quantas pessoas liberar')}</label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={eligible ?? 0}
                value={quantity}
                disabled={!eligible}
                onChange={(event) => setQuantity(event.target.value)}
                className="w-32 rounded-xl border border-slate-200 bg-surface px-3 py-2.5 text-sm"
              />
              <button
                type="button"
                disabled={!eligible}
                onClick={() => setQuantity(String(eligible ?? 0))}
                className="rounded-full px-3 py-1.5 text-xs font-bold text-brand-600 hover:bg-brand-50 disabled:opacity-50"
              >
                {tx('Todas')}
              </button>
            </div>
            <p className="mt-1.5 text-xs text-slate-500" aria-live="polite">
              {eligible === null ? tx('Calculando...') : `${eligible} ${tx('pessoas aguardando neste filtro.')}`}
            </p>
          </div>

          {target > 0 ? (
            <p className="rounded-2xl bg-wash-1 p-3 text-xs text-slate-600">
              {tx('Serão enviados')} <strong>{target}</strong> {target === 1 ? tx('e-mail') : tx('e-mails')} {tx('e criados os convites, válidos por 30 dias. Para evitar cair no spam, prefira lotes pequenos nos primeiros envios.')}
            </p>
          ) : null}
        </div>
      )}
    </Modal>
  );
}
