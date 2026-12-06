'use client';

import { useCallback, useEffect, useState } from 'react';
import { Download, Landmark } from 'lucide-react';
import { Card } from '@/components/ui';
import { InfoTip } from '@/components/ui/InfoTip';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { getUserErrorMessage } from '@/lib/user-error';

type Item = {
  id: string; mode: string; status: 'PAID' | 'REFUNDED'; amountCents: number; currency: string; paidAt: string | null;
  campaignName: string | null; adAccountName: string | null; payerName: string | null; payerEmail: string | null;
  providerSessionId: string | null; providerPaymentId: string | null; refundedAt: string | null;
};
type Ledger = { mode: string; totals: { count: number; paidCents: number; refundedCents: number; refundedCount: number }; items: Item[]; truncated: boolean };

const MODES = [
  { value: 'live', label: 'Produção' },
  { value: 'test', label: 'Teste' },
  { value: 'unknown', label: 'Não identificado' },
  { value: 'all', label: 'Todos' },
] as const;

const money = (cents: number, currency = 'USD') => new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100);

/** Registro financeiro permanente: continua aqui mesmo depois de excluir campanhas, contas, negócios ou usuários. */
export default function PaymentLedgerSection() {
  const { tx } = useLanguage();
  const [mode, setMode] = useState<(typeof MODES)[number]['value']>('live');
  const [ledger, setLedger] = useState<Ledger | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const response = await fetch(`/api/admin/payments?mode=${mode}`, { cache: 'no-store' });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error ?? 'Não foi possível carregar os pagamentos.');
      setLedger(payload);
    } catch (loadError) {
      setError(getUserErrorMessage(loadError, 'Não foi possível carregar os pagamentos.'));
    }
  }, [mode]);

  useEffect(() => { void load(); }, [load]);

  return (
    <div className="mx-auto max-w-[1180px] px-4 pb-10 sm:px-7">
      <Card className="rounded-2xl border border-slate-200 shadow-none">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wide text-[#2B5DF5]"><Landmark size={13} />{tx('Financeiro')}<InfoTip text={tx('Registro permanente dos pagamentos confirmados. Continua aqui mesmo depois de excluir campanhas, contas, negócios ou usuários. O Stripe segue sendo a fonte da verdade.')} /></p>
            <h2 className="mt-1 text-lg font-extrabold text-ink">{tx('Pagamentos de anúncios')}</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {MODES.map((item) => (
              <button key={item.value} type="button" onClick={() => setMode(item.value)} className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${mode === item.value ? 'bg-[#2B5DF5] text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>{tx(item.label)}</button>
            ))}
            <a href={`/api/admin/payments?mode=${mode}&format=csv`} className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-600 transition hover:bg-slate-50"><Download size={13} />CSV</a>
          </div>
        </div>

        {error ? <p className="mt-4 rounded-2xl bg-red-50 p-3 text-sm font-semibold text-red-700">{tx(error)}</p> : null}

        {ledger ? (
          <>
            <div className="mt-4 flex flex-wrap gap-6">
              <div><strong className="text-2xl text-emerald-600">{money(ledger.totals.paidCents)}</strong><p className="text-xs text-slate-400">{tx('recebido')}</p></div>
              <div><strong className="text-2xl text-ink">{ledger.totals.count}</strong><p className="text-xs text-slate-400">{tx('pagamentos')}</p></div>
              <div><strong className="text-2xl text-amber-600">{money(ledger.totals.refundedCents)}</strong><p className="text-xs text-slate-400">{ledger.totals.refundedCount} {tx('reembolsado(s)')}</p></div>
            </div>
            {ledger.items.length ? (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead><tr className="border-b border-slate-100 text-[11px] uppercase tracking-wide text-slate-400"><th className="py-2 pr-3">{tx('Data')}</th><th className="pr-3">{tx('Campanha')}</th><th className="pr-3">{tx('Pagador')}</th><th className="pr-3 text-right">{tx('Valor')}</th><th>{tx('Status')}</th></tr></thead>
                  <tbody className="divide-y divide-slate-50">
                    {ledger.items.map((item) => (
                      <tr key={item.id}>
                        <td className="whitespace-nowrap py-2 pr-3 text-slate-500">{item.paidAt ? new Date(item.paidAt).toLocaleDateString('pt-BR') : '-'}</td>
                        <td className="max-w-[220px] truncate pr-3 font-semibold text-ink" title={item.campaignName ?? undefined}>{item.campaignName ?? '-'}<span className="block truncate text-[11px] font-normal text-slate-400">{item.adAccountName ?? ''}</span></td>
                        <td className="max-w-[200px] truncate pr-3 text-slate-600" title={item.payerEmail ?? undefined}>{item.payerName || item.payerEmail || '-'}</td>
                        <td className="whitespace-nowrap pr-3 text-right font-bold">{money(item.amountCents, item.currency)}</td>
                        <td><span className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase ${item.status === 'REFUNDED' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>{item.status === 'REFUNDED' ? tx('Reembolsado') : tx('Pago')}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {ledger.truncated ? <p className="mt-2 text-xs text-slate-400">{tx('Mostrando os 200 mais recentes. Exporte o CSV para ver todos.')}</p> : null}
              </div>
            ) : <p className="mt-4 rounded-2xl bg-slate-50 p-6 text-center text-sm text-slate-400">{tx('Nenhum pagamento neste filtro.')}</p>}
          </>
        ) : null}
      </Card>
    </div>
  );
}
