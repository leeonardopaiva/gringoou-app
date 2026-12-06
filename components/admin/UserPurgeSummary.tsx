'use client';

import { ChevronRight, CreditCard } from 'lucide-react';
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

type Names = Array<{ label: string; note?: string }>;
type Branch = { id: string; title: string; count: number; items: Array<{ key: string; label: string; count: number }>; names: Names };

/** Cada grupo é um ramo da árvore: o item principal (se houver) e o que depende dele. */
const GROUPS: Array<{ id: string; title: string; parent?: string; children: string[] }> = [
  { id: 'access', title: 'Conta e acesso', children: ['account', 'session', 'verificationToken', 'passwordResetToken', 'emailChangeToken', 'phoneVerificationCode', 'waitlistEntry'] },
  { id: 'business', title: 'Negócios', parent: 'business', children: ['businessMember', 'businessRating', 'businessFavorite', 'businessSlugRedirect'] },
  { id: 'event', title: 'Eventos', parent: 'event', children: ['eventRating', 'eventFavorite'] },
  { id: 'job', title: 'Vagas', parent: 'job', children: ['jobComment'] },
  { id: 'housing', title: 'Moradias', parent: 'housing', children: ['housingComment'] },
  { id: 'marketplace', title: 'Marketplace', parent: 'marketplaceItem', children: ['marketplaceConversation', 'marketplaceMessage', 'conversationState', 'messageReport', 'marketplaceFavorite', 'marketplaceModerationLog'] },
  { id: 'group', title: 'Grupos', parent: 'communityGroup', children: ['communityGroupMember', 'communityGroupReport'] },
  { id: 'post', title: 'Posts', parent: 'communityPost', children: ['postComment', 'postReaction', 'postReport', 'communityPostPreference'] },
  { id: 'news', title: 'Notícias', children: ['newsComment', 'newsArticleLike', 'newsCommentReport'] },
  { id: 'people', title: 'Relacionamentos', children: ['friendRequest', 'userBlock', 'userMute', 'suggestion', 'invite', 'inviteUsage'] },
  { id: 'ads', title: 'Anúncios', parent: 'adAccount', children: ['adAccountUser', 'banner', 'adPayment', 'adCharge', 'adImpression', 'bannerRegistration', 'adNotification', 'adCouponRedemption'] },
];

const LABEL_OF = new Map<string, string>(TOTAL_LABELS.map(({ key, label }) => [key, label]));
const GROUPED = new Set(GROUPS.flatMap((group) => [...(group.parent ? [group.parent] : []), ...group.children]));

function buildBranches(totals: PurgePreview['totals'], names: Record<string, Names> = {}): Branch[] {
  const count = (key: string) => (totals[key as keyof typeof totals] as number | undefined) ?? 0;
  const itemsOf = (keys: string[]) => keys.filter((key) => count(key) > 0).map((key) => ({ key, label: LABEL_OF.get(key) ?? key, count: count(key) }));
  const branches: Branch[] = GROUPS.map((group) => ({
    id: group.id,
    title: group.title,
    count: group.parent ? count(group.parent) : 0,
    items: itemsOf(group.children),
    names: names[group.id] ?? [],
  }));
  // O que não coube em nenhum ramo (ex.: eventos de análise) não pode ficar de fora da lista.
  const rest = itemsOf(TOTAL_LABELS.map(({ key }) => key as string).filter((key) => !GROUPED.has(key)));
  if (rest.length) branches.push({ id: 'other', title: 'Outros dados', count: 0, items: rest, names: [] });
  return branches.filter((branch) => branch.count || branch.items.length || branch.names.length);
}

const Badge = ({ children, danger }: { children: React.ReactNode; danger?: boolean }) => (
  <span className={`rounded-full px-2 py-0.5 text-xs font-extrabold ${danger ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-700'}`}>{children}</span>
);

/** Lista em cascata: cada ramo abre e fecha, e o que depende dele aparece recuado logo abaixo. */
function Tree({ branches, danger }: { branches: Branch[]; danger?: boolean }) {
  const { tx } = useLanguage();
  const tick = 'relative before:absolute before:-left-4 before:top-3 before:h-px before:w-3 before:bg-slate-200';
  return (
    <ul className="mt-3 space-y-1">
      {branches.map((branch) => (
        <li key={branch.id}>
          <details open className="group">
            <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-1 py-1.5 hover:bg-slate-50 [&::-webkit-details-marker]:hidden">
              <ChevronRight size={14} className="shrink-0 text-slate-400 transition-transform group-open:rotate-90" />
              <strong className="text-sm text-slate-900">{tx(branch.title)}</strong>
              {branch.count ? <Badge danger={danger}>{branch.count}</Badge> : null}
            </summary>
            <ul className="ml-[11px] space-y-0.5 border-l border-slate-200 pl-4">
              {branch.names.map((name) => (
                <li key={name.label} className={`${tick} py-1 text-sm text-slate-800`}>
                  <span className="font-semibold">{name.label}</span>
                  {name.note ? <span className="text-slate-500"> · {name.note}</span> : null}
                </li>
              ))}
              {branch.items.map((item) => (
                <li key={item.key} className={`${tick} flex items-center gap-2 py-1 text-sm text-slate-600`}>
                  <span>{tx(item.label)}</span>
                  <Badge danger={danger}>{item.count}</Badge>
                </li>
              ))}
            </ul>
          </details>
        </li>
      ))}
    </ul>
  );
}

const SectionTitle = ({ children, danger }: { children: React.ReactNode; danger?: boolean }) => (
  <p className={`text-[11px] font-extrabold uppercase tracking-wider ${danger ? 'text-red-500' : 'text-slate-400'}`}>{children}</p>
);

type PaymentSummary = PurgePreview['paidPayments'][number];
const money = (cents: number, currency: string) => new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100);

/** Pagamentos confirmados e checkouts em aberto de um conteúdo que será apagado, com a trava de produção. */
export function PaymentsPanel({ payments, openCheckouts, confirmed, onConfirm, blockedMessage }: {
  payments: PaymentSummary[];
  openCheckouts: number;
  confirmed: boolean;
  onConfirm: (checked: boolean) => void;
  blockedMessage: string;
}) {
  const { tx } = useLanguage();
  const paidTotal = payments.reduce((total, payment) => total + payment.amountCents, 0);
  const blocked = payments.filter((payment) => payment.blocked).length;
  const real = payments.filter((payment) => payment.real).length;
  return (
    <>
      {openCheckouts ? <p className="text-xs leading-5 text-slate-500">{openCheckouts} {tx('pagamento(s) não concluído(s) serão encerrados no provedor de pagamentos antes da exclusão. Se algum não puder ser encerrado, nada é apagado.')}</p> : null}

      {payments.length ? (
        <section className="space-y-3 rounded-2xl border border-red-200 bg-red-50 p-4">
          <div className="flex items-center gap-2"><CreditCard size={18} className="shrink-0 text-red-600" /><p className="text-sm font-bold text-red-900">{payments.length} {tx('pagamento(s) confirmado(s)')} · {money(paidTotal, payments[0].currency)}</p></div>
          <ul className="max-h-40 space-y-1.5 overflow-y-auto text-xs text-red-900">
            {payments.map((payment) => (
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
            <p className="rounded-xl bg-red-100 p-3 text-xs font-bold leading-5 text-red-900" role="alert">{blocked} {blockedMessage}</p>
          ) : null}
          {real ? <p className="rounded-xl bg-white/70 p-3 text-xs leading-5 text-red-900">{real} {tx('pagamento(s) real(is): o registro financeiro permanente é mantido (valor, data, identificadores do Stripe, nome da campanha e de quem pagou) mesmo após a exclusão. Nada é estornado.')}</p> : null}
          {blocked < payments.length ? <AckCheckbox checked={confirmed} onChange={onConfirm} title={real ? tx('Estou ciente: o registro financeiro é mantido e nada é estornado') : tx('São pagamentos de teste, pode apagar')} description={real ? tx('Os pagamentos saem do painel de anúncios, mas continuam no registro financeiro.') : tx('O registro desses pagamentos some do painel. Nada é estornado.')} /> : null}
        </section>
      ) : null}
    </>
  );
}

/** Prévia da exclusão total, em cascata: o que some, o que passa para outras pessoas e o que muda para quem fica. */
export function UserPurgeSummary({ preview, deleteBusinessIds, onToggleBusiness, canChoose, paymentsConfirmed, onConfirmPayments, busy }: {
  preview: PurgePreview;
  deleteBusinessIds: string[];
  onToggleBusiness: (businessId: string, checked: boolean) => void;
  /** Falso quando há transferência: aí tudo passa para quem recebe e não há o que escolher. */
  canChoose: boolean;
  paymentsConfirmed: boolean;
  onConfirmPayments: (checked: boolean) => void;
  busy?: boolean;
}) {
  const { tx } = useLanguage();
  const deleting = buildBranches(preview.totals, {
    business: preview.deletedBusinesses.map((item) => ({ label: item.name })),
    group: preview.deletedGroups.map((item) => ({ label: item.name })),
    ads: preview.deletedAdAccounts.map((item) => ({ label: item.name, note: item.reason === 'BUSINESS_DELETED' ? tx('negócio apagado') : tx('sem outros membros') })),
  });
  const others = buildBranches(preview.others);
  // O que é preservado e quem passa a cuidar: o admin não precisa decidir nada aqui.
  // Negócios criados pelo usuário e com outro dono: passam para ele, a menos que o admin marque para apagar também.
  const sharedBusinesses = canChoose
    ? [
        ...preview.preservedBusinesses.map((business) => ({ id: business.id, name: business.name, owner: business.heirLabel })),
        ...preview.deletedBusinesses.filter((business) => business.sharedOwner).map((business) => ({ id: business.id, name: business.name, owner: business.sharedOwner as string })),
      ].sort((a, b) => a.name.localeCompare(b.name))
    : [];
  const allMarked = sharedBusinesses.length > 0 && sharedBusinesses.every((business) => deleteBusinessIds.includes(business.id));
  const kept: Branch[] = [
    ...(canChoose ? [] : [{ id: 'business', title: 'Negócios com outro dono', names: preview.preservedBusinesses.map((item) => ({ label: item.name, note: `${tx('passa para')} ${item.heirLabel}` })) }]),
    { id: 'group', title: 'Grupos preservados', names: preview.preservedGroups.map((item) => ({ label: item.name, note: `${tx('passa para')} ${item.heirLabel}` })) },
    { id: 'ads', title: 'Contas Ads mantidas', names: preview.keptAdAccounts.map((item) => ({ label: item.name, note: item.promoteLabel ? `${tx('novo administrador principal:')} ${item.promoteLabel}` : undefined })) },
  ].filter((branch) => branch.names.length).map((branch) => ({ ...branch, count: branch.names.length, items: [] }));

  return (
    <div className="space-y-5">
      <section>
        <SectionTitle>{tx('O que será apagado')}</SectionTitle>
        {deleting.length ? <Tree branches={deleting} /> : <p className="mt-2 text-sm text-slate-500">{tx('Nenhum conteúdo dependente encontrado.')}</p>}
        <p className="mt-2 text-xs leading-5 text-slate-500">{tx('O número ao lado de cada item soma tudo o que está ligado a ele. Imagens do usuário também são removidas. Notícias, regras de UTM, planos, cupons genéricos e o histórico de moderação sobre conteúdo de outras pessoas são preservados, sem o vínculo.')}</p>
      </section>

      {sharedBusinesses.length ? (
        <section>
          <SectionTitle>{tx('Negócios com outro dono')}</SectionTitle>
          <p className="mt-1 text-xs leading-5 text-slate-500">{tx('O outro dono assume o negócio automaticamente. Se o usuário era o dono principal e você quiser apagar também, marque abaixo.')}</p>
          {sharedBusinesses.length > 1 ? (
            <div className="mt-3 flex items-center gap-3 border-b border-slate-100 pb-2 text-sm">
              <TableCheckbox
                checked={allMarked}
                disabled={busy}
                label={tx('Apagar todos os negócios')}
                onChange={(checked) => sharedBusinesses.forEach((business) => {
                  if (deleteBusinessIds.includes(business.id) !== checked) onToggleBusiness(business.id, checked);
                })}
              />
              <span className="font-bold text-slate-800">{tx('Apagar todos os negócios')}</span>
            </div>
          ) : null}
          <ul className="mt-2 space-y-0.5 border-l border-slate-200 pl-4">
            {sharedBusinesses.map((business) => (
              <li key={business.id} className="relative flex items-center gap-3 py-1 text-sm before:absolute before:-left-4 before:top-3 before:h-px before:w-3 before:bg-slate-200">
                <TableCheckbox checked={deleteBusinessIds.includes(business.id)} disabled={busy} label={`${tx('Apagar também')} ${business.name}`} onChange={(checked) => onToggleBusiness(business.id, checked)} />
                <span className="min-w-0 text-slate-700"><strong>{business.name}</strong> · {deleteBusinessIds.includes(business.id) ? tx('será apagado') : `${tx('passa para')} ${business.owner}`}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {kept.length ? (
        <section>
          <SectionTitle>{tx('O que fica com outras pessoas')}</SectionTitle>
          <p className="mt-1 text-xs leading-5 text-slate-500">{tx('Quando há outro dono, passa para ele automaticamente.')}</p>
          <Tree branches={kept} />
        </section>
      ) : null}

      {others.length || preview.pausedCampaigns || preview.keptAdminReplies ? (
        <section>
          <SectionTitle danger>{tx('Impacto em outras pessoas')}</SectionTitle>
          {others.length ? <Tree branches={others} danger /> : null}
          {preview.pausedCampaigns ? <p className="mt-2 text-xs leading-5 text-slate-600">{preview.pausedCampaigns} {tx('campanha(s) de outras contas apontam para anúncios apagados e serão pausadas.')}</p> : null}
          {preview.keptAdminReplies ? <p className="mt-2 text-xs leading-5 text-slate-600">{preview.keptAdminReplies} {tx('resposta(s) de administradores serão mantidas como comentário principal.')}</p> : null}
        </section>
      ) : null}

      <PaymentsPanel
        payments={preview.paidPayments}
        openCheckouts={preview.openCheckouts}
        confirmed={paymentsConfirmed}
        onConfirm={onConfirmPayments}
        blockedMessage={tx('pagamento(s) de produção ou de origem não confirmada: a exclusão total deste usuário está bloqueada.')}
      />
    </div>
  );
}
