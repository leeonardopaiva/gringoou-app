'use client';

import { CreditCard, Users } from 'lucide-react';
import { AckCheckbox, TableCheckbox } from '@/components/admin/AckCheckbox';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import type { UserPurgePreview } from '@/lib/user-purge';

export type PurgePreview = UserPurgePreview;

const TOTAL_LABELS = [
  { key: 'business', label: 'Negócios' }, { key: 'event', label: 'Eventos' }, { key: 'job', label: 'Vagas' },
  { key: 'housing', label: 'Moradias' }, { key: 'marketplaceItem', label: 'Anúncios do marketplace' }, { key: 'communityGroup', label: 'Grupos' },
  { key: 'communityPost', label: 'Posts' }, { key: 'postComment', label: 'Comentários em posts' }, { key: 'postReaction', label: 'Reações' },
  { key: 'postReport', label: 'Denúncias de posts' }, { key: 'communityPostPreference', label: 'Posts salvos ou ocultos' },
  { key: 'jobComment', label: 'Comentários em vagas' }, { key: 'housingComment', label: 'Comentários em moradias' },
  { key: 'newsComment', label: 'Comentários em notícias' }, { key: 'newsArticleLike', label: 'Curtidas em notícias' },
  { key: 'newsCommentReport', label: 'Denúncias de comentários em notícias' },
  { key: 'marketplaceConversation', label: 'Conversas' }, { key: 'marketplaceMessage', label: 'Mensagens' },
  { key: 'conversationState', label: 'Preferências de conversas' }, { key: 'messageReport', label: 'Denúncias de mensagens' },
  { key: 'marketplaceFavorite', label: 'Favoritos no marketplace' }, { key: 'marketplaceModerationLog', label: 'Histórico de moderação dos anúncios' },
  { key: 'businessMember', label: 'Membros de negócios' }, { key: 'businessRating', label: 'Avaliações de negócios' },
  { key: 'businessFavorite', label: 'Favoritos em negócios' }, { key: 'businessSlugRedirect', label: 'Endereços antigos de negócios' },
  { key: 'eventRating', label: 'Avaliações de eventos' }, { key: 'eventFavorite', label: 'Favoritos em eventos' },
  { key: 'communityGroupMember', label: 'Membros de grupos' }, { key: 'communityGroupReport', label: 'Denúncias de grupos' },
  { key: 'friendRequest', label: 'Amizades e pedidos' }, { key: 'userBlock', label: 'Bloqueios' }, { key: 'userMute', label: 'Silenciamentos' },
  { key: 'suggestion', label: 'Sugestões' }, { key: 'invite', label: 'Convites' }, { key: 'inviteUsage', label: 'Usos de convite' },
  { key: 'waitlistEntry', label: 'Lista de espera' },
  { key: 'adAccount', label: 'Contas Ads' }, { key: 'adAccountUser', label: 'Vínculos com contas Ads' },
  { key: 'banner', label: 'Banners e campanhas' }, { key: 'adPayment', label: 'Pagamentos de anúncios' },
  { key: 'adCharge', label: 'Cobranças de anúncios' }, { key: 'adImpression', label: 'Impressões de anúncios' },
  { key: 'bannerRegistration', label: 'Cadastros em banners' }, { key: 'adNotification', label: 'Avisos de anúncios' },
  { key: 'adCouponRedemption', label: 'Usos de cupom' },
  { key: 'analyticsEvent', label: 'Eventos de análise' },
  { key: 'account', label: 'Contas de login' }, { key: 'session', label: 'Sessões' }, { key: 'verificationToken', label: 'Links de acesso' },
  { key: 'passwordResetToken', label: 'Pedidos de nova senha' }, { key: 'emailChangeToken', label: 'Pedidos de troca de e-mail' },
  { key: 'phoneVerificationCode', label: 'Códigos por SMS' },
] as const;

const MODE_LABELS = {
  test: { label: 'Teste', className: 'bg-emerald-100 text-emerald-800' },
  live: { label: 'Produção', className: 'bg-red-100 text-red-800' },
  courtesy: { label: 'Cortesia', className: 'bg-sky-100 text-sky-800' },
  unknown: { label: 'Não identificado', className: 'bg-amber-100 text-amber-800' },
} as const;

type CountItem = { key: string; label: string; count: number };

const countItems = (totals: PurgePreview['totals']): CountItem[] =>
  TOTAL_LABELS.flatMap(({ key, label }) => (totals[key] ? [{ key, label, count: totals[key] as number }] : []));

function CountGrid({ items, danger }: { items: CountItem[]; danger?: boolean }) {
  const { tx } = useLanguage();
  return (
    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
      {items.map((item) => (
        <div key={item.key} className={danger ? 'rounded-xl border border-red-100 bg-red-50 px-3 py-2' : 'rounded-xl bg-slate-50 px-3 py-2'}>
          <strong className={`block text-lg ${danger ? 'text-red-700' : 'text-slate-900'}`}>{item.count}</strong>
          <span className={`text-xs ${danger ? 'text-red-700' : 'text-slate-500'}`}>{tx(item.label)}</span>
        </div>
      ))}
    </div>
  );
}

const SectionTitle = ({ children, danger }: { children: React.ReactNode; danger?: boolean }) => (
  <p className={`text-[11px] font-extrabold uppercase tracking-wider ${danger ? 'text-red-500' : 'text-slate-400'}`}>{children}</p>
);

/** Prévia da exclusão total: o que some, o que muda para outras pessoas e as escolhas que o admin precisa fazer. */
export function UserPurgeSummary({ preview, deleteBusinessIds, onToggleBusiness, paymentsConfirmed, onConfirmPayments, busy }: {
  preview: PurgePreview;
  deleteBusinessIds: string[];
  onToggleBusiness: (businessId: string, checked: boolean) => void;
  paymentsConfirmed: boolean;
  onConfirmPayments: (checked: boolean) => void;
  busy?: boolean;
}) {
  const { tx } = useLanguage();
  const totals = countItems(preview.totals);
  const others = countItems(preview.others);
  // Negócios com outro dono: os preservados e os que o admin marcou para apagar também.
  const sharedBusinesses = [
    ...preview.preservedBusinesses.map((business) => ({ id: business.id, name: business.name, owner: business.heirLabel })),
    ...preview.deletedBusinesses.filter((business) => business.sharedOwner).map((business) => ({ id: business.id, name: business.name, owner: business.sharedOwner as string })),
  ].sort((a, b) => a.name.localeCompare(b.name));
  const money = (cents: number, currency: string) => new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100);
  const paidTotal = preview.paidPayments.reduce((total, payment) => total + payment.amountCents, 0);
  const blocked = preview.paidPayments.filter((payment) => payment.blocked).length;

  return (
    <div className="space-y-5">
      <section>
        <SectionTitle>{tx('O que será apagado')}</SectionTitle>
        {totals.length ? <CountGrid items={totals} /> : <p className="mt-2 text-sm text-slate-500">{tx('Nenhum conteúdo dependente encontrado.')}</p>}
        <p className="mt-2 text-xs leading-5 text-slate-500">{tx('Notícias, regras de UTM, planos, cupons genéricos e o histórico de moderação sobre conteúdo de outras pessoas são preservados, sem o vínculo.')}</p>
      </section>

      {others.length || preview.pausedCampaigns || preview.keptAdminReplies ? (
        <section>
          <SectionTitle danger>{tx('Impacto em outras pessoas')}</SectionTitle>
          {others.length ? <CountGrid items={others} danger /> : null}
          {preview.pausedCampaigns ? <p className="mt-2 text-xs leading-5 text-slate-600">{preview.pausedCampaigns} {tx('campanha(s) de outras contas apontam para anúncios apagados e serão pausadas.')}</p> : null}
          {preview.keptAdminReplies ? <p className="mt-2 text-xs leading-5 text-slate-600">{preview.keptAdminReplies} {tx('resposta(s) de administradores serão mantidas como comentário principal.')}</p> : null}
        </section>
      ) : null}

      {sharedBusinesses.length ? (
        <section className="rounded-2xl border border-slate-200 p-4">
          <div className="flex items-center gap-2"><Users size={18} className="shrink-0 text-slate-500" /><p className="text-sm font-bold text-slate-800">{tx('Negócios com outro dono')}</p></div>
          <p className="mt-1 text-xs leading-5 text-slate-500">{tx('São preservados e passam para o outro dono. Marque para apagar também.')}</p>
          <ul className="mt-3 space-y-2">
            {sharedBusinesses.map((business) => (
              <li key={business.id} className="flex items-center gap-3 text-sm">
                <TableCheckbox checked={deleteBusinessIds.includes(business.id)} disabled={busy} label={`${tx('Apagar também')} ${business.name}`} onChange={(checked) => onToggleBusiness(business.id, checked)} />
                <span className="min-w-0 text-slate-700"><strong>{business.name}</strong> · {deleteBusinessIds.includes(business.id) ? tx('será apagado') : `${tx('fica com')} ${business.owner}`}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {preview.deletedBusinesses.length || preview.deletedGroups.length || preview.preservedGroups.length || preview.deletedAdAccounts.length || preview.keptAdAccounts.length ? (
        <section className="space-y-1 rounded-2xl bg-slate-50 p-4 text-xs leading-5 text-slate-600">
          {preview.deletedBusinesses.length ? <p><strong>{tx('Negócios apagados:')}</strong> {preview.deletedBusinesses.map((item) => item.name).join(', ')}</p> : null}
          {preview.deletedGroups.length ? <p><strong>{tx('Grupos apagados:')}</strong> {preview.deletedGroups.map((item) => item.name).join(', ')}</p> : null}
          {preview.preservedGroups.length ? <p><strong>{tx('Grupos preservados:')}</strong> {preview.preservedGroups.map((item) => `${item.name} (${tx('fica com')} ${item.heirLabel})`).join(', ')}</p> : null}
          {preview.deletedAdAccounts.length ? <p><strong>{tx('Contas Ads apagadas:')}</strong> {preview.deletedAdAccounts.map((item) => item.name).join(', ')}</p> : null}
          {preview.keptAdAccounts.length ? <p><strong>{tx('Contas Ads mantidas:')}</strong> {preview.keptAdAccounts.map((item) => (item.promoteLabel ? `${item.name} (${tx('novo administrador principal:')} ${item.promoteLabel})` : item.name)).join(', ')}</p> : null}
        </section>
      ) : null}

      {preview.openCheckouts ? <p className="text-xs leading-5 text-slate-500">{preview.openCheckouts} {tx('pagamento(s) não concluído(s) serão encerrados no provedor de pagamentos antes da exclusão. Se algum não puder ser encerrado, nada é apagado.')}</p> : null}

      {preview.paidPayments.length ? (
        <section className="space-y-3 rounded-2xl border border-red-200 bg-red-50 p-4">
          <div className="flex items-center gap-2"><CreditCard size={18} className="shrink-0 text-red-600" /><p className="text-sm font-bold text-red-900">{preview.paidPayments.length} {tx('pagamento(s) confirmado(s)')} · {money(paidTotal, preview.paidPayments[0].currency)}</p></div>
          <ul className="max-h-40 space-y-1.5 overflow-y-auto text-xs text-red-900">
            {preview.paidPayments.map((payment) => (
              <li key={payment.id} className="flex flex-wrap items-center gap-2">
                <strong>{money(payment.amountCents, payment.currency)}</strong>
                <span>{new Date(payment.paidAt).toLocaleDateString('pt-BR')}</span>
                <span className="min-w-0 truncate">{payment.campaign}</span>
                {payment.refunded ? <span className="text-[10px] font-extrabold uppercase">{tx('Reembolsado')}</span> : null}
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase ${MODE_LABELS[payment.mode].className}`}>{tx(MODE_LABELS[payment.mode].label)}</span>
              </li>
            ))}
          </ul>
          {blocked ? (
            <p className="rounded-xl bg-red-100 p-3 text-xs font-bold leading-5 text-red-900" role="alert">{blocked} {tx('pagamento(s) de produção ou de origem não confirmada: a exclusão total deste usuário está bloqueada.')}</p>
          ) : null}
          {blocked < preview.paidPayments.length ? <AckCheckbox checked={paymentsConfirmed} onChange={onConfirmPayments} title={tx('São pagamentos de teste, pode apagar')} description={tx('O registro desses pagamentos some do painel. Nada é estornado.')} /> : null}
        </section>
      ) : null}
    </div>
  );
}
