'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { signOut } from 'next-auth/react';
import { BriefcaseBusiness, Check, ChevronDown, ExternalLink, LogOut, Settings, ShieldCheck, Store } from 'lucide-react';
import { Avatar } from '@/components/ui';
import { Popover } from '@/components/ui/Popover';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { MessagePrivacyModal } from '@/components/profile/MessagePrivacySection';
import { useLanguage } from '@/components/i18n/LanguageProvider';

type ManagedBusiness = {
  id: string;
  name: string;
  imageUrl: string | null;
  publicPath: string | null;
  managementPath: string;
  adAccountId: string | null;
  adsOnly?: boolean;
};

type CommunityAccountMenuProps = {
  user: { name: string; avatar: string; email?: string | null };
  profileHref: string;
  knownBusinesses?: Array<{
    id: string;
    name: string;
    slug?: string | null;
    imageUrl?: string | null;
    publicPath?: string | null;
  }>;
};

function mapKnownBusinesses(businesses: NonNullable<CommunityAccountMenuProps['knownBusinesses']>): ManagedBusiness[] {
  return businesses.map((business) => {
    const publicPath = business.publicPath || `/businesses/${business.slug || business.id}`;
    return {
      id: business.id,
      name: business.name,
      imageUrl: business.imageUrl || null,
      publicPath,
      managementPath: `${publicPath}/gerenciar`,
      adAccountId: null,
    };
  });
}

// Stable reference: an inline `= []` default creates a new array on every render,
// which recreates `loadBusinesses` and re-triggers its effects in a loop.
const NO_KNOWN_BUSINESSES: NonNullable<CommunityAccountMenuProps['knownBusinesses']> = [];

export function CommunityAccountMenu({ user, profileHref, knownBusinesses = NO_KNOWN_BUSINESSES }: CommunityAccountMenuProps) {
  const { tx } = useLanguage();
  const router = useRouter();
  const { t } = useLanguage();
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  /** Negócio que ainda não tem painel: pedimos confirmação antes de ativá-lo pela primeira vez. */
  const [activating, setActivating] = useState<ManagedBusiness | null>(null);
  const [activatingBusy, setActivatingBusy] = useState(false);
  const [businesses, setBusinesses] = useState<ManagedBusiness[]>(() => mapKnownBusinesses(knownBusinesses));
  const [isLoadingBusinesses, setIsLoadingBusinesses] = useState(true);
  /** Depois da primeira resposta do servidor, só ele diz quais negócios existem (a lista inicial pode estar velha). */
  const serverLoadedRef = useRef(false);

  const loadBusinesses = useCallback(async () => {
    setIsLoadingBusinesses(true);
    try {
      const [adsPayload, businessesPayload] = await Promise.all([
      fetch('/api/ads/accounts', { cache: 'no-store' }).then((response) => response.ok ? response.json() : null),
      fetch('/api/businesses?mine=1', { cache: 'no-store' }).then((response) => response.ok ? response.json() : null),
      ]);
      const accounts = Array.isArray(adsPayload?.accounts) ? adsPayload.accounts : [];
      const accountsByBusinessId = new Map(accounts.filter((account: { businessId?: string | null }) => account.businessId).map((account: { businessId: string; id: string }) => [account.businessId, account.id]));
      const businessesFromProfile = Array.isArray(businessesPayload?.businesses)
        ? businessesPayload.businesses.map((business: { id: string; slug?: string | null; name: string; imageUrl?: string | null }) => ({
            id: business.id,
            name: business.name,
            imageUrl: business.imageUrl || null,
            publicPath: `/businesses/${business.slug || business.id}`,
            managementPath: `/businesses/${business.slug || business.id}/gerenciar`,
            adAccountId: accountsByBusinessId.get(business.id) || null,
          }))
        : [];
      // Older deployments of the Ads endpoint do not expose `businesses`, but
      // every Ads account already contains its linked business id and public URL.
      // This keeps the community header in sync with the Ads account selector.
      // Conta de anúncios sem negócio (businessId nulo) é o que sobra quando o negócio é apagado: não listar.
      const businessesFromAccounts: ManagedBusiness[] = accounts
        .filter((account: { businessId?: string | null }) => Boolean(account.businessId))
        .map((account: { id: string; businessId?: string | null; name: string; logoUrl?: string | null; publicPath?: string | null }) => {
          const publicPath = account.publicPath || (account.businessId ? `/businesses/${account.businessId}` : null);
          return {
            id: account.businessId || `ads:${account.id}`,
            name: account.name,
            imageUrl: account.logoUrl || null,
            publicPath,
            managementPath: publicPath ? `${publicPath}/gerenciar` : '/ads/overview',
            adAccountId: account.id,
            adsOnly: !account.businessId,
          };
        });
      const businessesFromAds = Array.isArray(adsPayload?.businesses) ? adsPayload.businesses : [];
      const serverOk = Boolean(businessesPayload) && Boolean(adsPayload);
      const mergedBusinesses = [...(serverOk ? [] : mapKnownBusinesses(knownBusinesses)), ...businessesFromProfile, ...businessesFromAccounts, ...businessesFromAds]
        .filter((business): business is ManagedBusiness => Boolean(business?.id && business?.name))
        .reduce<ManagedBusiness[]>((merged, business) => {
          const existing = merged.find((candidate) => candidate.id === business.id);
          if (!existing) return [...merged, business];
          return merged.map((candidate) => (candidate.id === business.id
            ? { ...candidate, adAccountId: candidate.adAccountId || business.adAccountId, adsOnly: candidate.adsOnly ?? business.adsOnly, imageUrl: candidate.imageUrl || business.imageUrl, publicPath: candidate.publicPath || business.publicPath }
            : candidate));
        }, []);
      if (serverOk) serverLoadedRef.current = true;
      setBusinesses(mergedBusinesses);
    } catch {
      if (!serverLoadedRef.current) setBusinesses(mapKnownBusinesses(knownBusinesses));
    } finally {
      setIsLoadingBusinesses(false);
    }
  }, [knownBusinesses]);

  useEffect(() => {
    if (serverLoadedRef.current) return;
    const availableBusinesses = mapKnownBusinesses(knownBusinesses);
    if (!availableBusinesses.length) return;
    setBusinesses((current) => {
      const byId = new Map(current.map((business) => [business.id, business]));
      availableBusinesses.forEach((business) => {
        if (!byId.has(business.id)) byId.set(business.id, business);
      });
      return [...byId.values()];
    });
  }, [knownBusinesses]);

  useEffect(() => {
    void loadBusinesses();
  }, [loadBusinesses]);

  useEffect(() => {
    if (open) void loadBusinesses();
  }, [loadBusinesses, open]);

  async function openBusiness(accountId: string) {
    await fetch('/api/ads/accounts/select', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ adAccountId: accountId }),
    });
    setOpen(false);
    router.push('/ads/overview');
  }

  async function openBusinessManagement(business: ManagedBusiness, confirmed = false) {
    if (!confirmed && !business.adsOnly && !business.adAccountId) {
      setOpen(false);
      setActivating(business);
      return;
    }
    try {
      if (business.adsOnly && business.adAccountId) {
        await openBusiness(business.adAccountId);
        return;
      }
      const response = await fetch('/api/ads/accounts/open', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ businessId: business.id }),
      });
      if (response.ok) {
        setOpen(false);
        router.push('/ads/overview');
        return;
      }
    } catch {
      /* cai para a página de gestão abaixo */
    }
    // Sem painel disponível (ex.: página ainda em análise): abre a gestão da página.
    setOpen(false);
    router.push(business.managementPath);
  }

  return (
    <div ref={rootRef} className="relative">
      <button type="button" aria-label={t('account.open')} aria-expanded={open} onClick={() => setOpen((value) => !value)} className="flex h-10 items-center gap-1 rounded-full p-0 transition hover:bg-slate-100">
        <Avatar src={user.avatar} name={user.name} size="sm" />
        <ChevronDown size={14} className="hidden text-slate-400 sm:block" />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} anchorRef={rootRef} align="end" side="bottom" className="w-[340px] overflow-hidden border border-slate-200 bg-surface shadow-xl shadow-slate-950/10">
        <div>
          <div className="p-2">
            <div className="flex items-center gap-3 px-3 py-2">
              <Avatar src={user.avatar} name={user.name} size="sm" />
              <span className="min-w-0 flex-1"><strong className="block truncate text-sm text-slate-900">{user.name}</strong><span className="block truncate text-xs text-slate-500">{user.email || t('account.personal')}</span></span>
            </div>
            {[
              { label: t('account.editProfile'), icon: <Settings size={16} />, href: '/profile?edit=profile' },
              { label: t('account.publicProfile'), icon: <ExternalLink size={16} />, href: profileHref },
              { label: t('account.privacy'), icon: <ShieldCheck size={16} />, href: null },
            ].map((item) => (
              <button key={item.label} type="button" onClick={() => { setOpen(false); if (item.href) router.push(item.href); else setPrivacyOpen(true); }} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50"><span className="text-slate-400">{item.icon}</span>{tx(item.label)}</button>
            ))}
          </div>
          <div className="border-t border-slate-100 px-4 py-3">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{t('account.myBusinesses')}</p>
            {isLoadingBusinesses ? (
              <div className="mt-3 h-12 animate-pulse rounded-xl bg-slate-100" aria-label={tx('Carregando negócios')} />
            ) : businesses.length ? <>
              <div className="mt-2 max-h-56 space-y-1.5 overflow-y-auto pr-1">
                {businesses.map((business) => (
                  <div key={business.id} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-slate-50">
                    <Avatar src={business.imageUrl} name={business.name} size="sm" />
                    <strong className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-800" title={business.name}>{business.name}</strong>
                    <button type="button" onClick={() => void openBusinessManagement(business)} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-600 transition hover:bg-brand-100" aria-label={`${tx('Abrir painel de')} ${business.name}`} title={tx('Painel do negócio')}><Settings size={16} /></button>
                    {business.publicPath ? <button type="button" onClick={() => { setOpen(false); router.push(business.publicPath!); }} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:bg-surface hover:text-brand-600" aria-label={`${tx('Ver página de')} ${business.name}`} title={tx('Ver página')}><ExternalLink size={15} /></button> : null}
                    {business.adsOnly ? <button type="button" onClick={() => { setOpen(false); router.push(`/businesses?create=1&adAccountId=${encodeURIComponent(business.adAccountId || '')}`); }} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:bg-surface hover:text-brand-600" aria-label={`${tx('Criar página para')} ${business.name}`} title={tx('Criar página')}><Store size={15} /></button> : null}
                  </div>
                ))}
              </div>
              <button type="button" onClick={() => { setOpen(false); router.push('/businesses?create=1'); }} className="mt-2 flex w-full items-center gap-3 rounded-xl border border-dashed border-brand-200 p-3 text-left text-sm font-bold text-brand-600 hover:bg-brand-50"><BriefcaseBusiness size={18} />{tx('Cadastrar negócio')}</button>
            </> : (
              <button type="button" onClick={() => { setOpen(false); router.push('/businesses?create=1'); }} className="mt-2 flex w-full items-center gap-3 rounded-xl p-3 text-left text-sm font-bold text-brand-600 hover:bg-brand-50">
                <BriefcaseBusiness size={18} /> {tx('Cadastrar negócio gratuitamente')}
              </button>
            )}
          </div>
          <div className="border-t border-slate-100 p-2">
            {/* "Gerenciar anúncios" oculto por enquanto (não é o primeiro momento do lançamento). */}
            <button type="button" onClick={() => void signOut({ callbackUrl: '/login?switchAccount=1' })} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-50"><LogOut size={17} />{t('account.signOut')}</button>
          </div>
        </div>
      </Popover>
      <MessagePrivacyModal open={privacyOpen} onClose={() => setPrivacyOpen(false)} />
      <Modal
        open={Boolean(activating)}
        onClose={() => (activatingBusy ? undefined : setActivating(null))}
        title={tx('Ativar o painel do negócio')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setActivating(null)} disabled={activatingBusy}>{tx('Agora não')}</Button>
            <Button
              loading={activatingBusy}
              onClick={async () => {
                if (!activating) return;
                setActivatingBusy(true);
                await openBusinessManagement(activating, true);
                setActivatingBusy(false);
                setActivating(null);
              }}
            >
              {tx('Ativar e abrir')}
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">{tx('Você vai ativar o painel de')} <strong className="text-slate-900">{activating?.name ?? tx('seu negócio')}</strong>.</p>
        <ul className="mt-4 space-y-3">
          {[
            ['Mensagens', 'Veja e responda quem escreveu para o seu negócio.'],
            ['Campanhas', 'Crie e acompanhe anúncios para a sua região.'],
            ['Relatórios', 'Acompanhe resultados e gastos.'],
          ].map(([title, text]) => (
            <li key={title} className="flex gap-3">
              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-600"><Check size={13} /></span>
              <span className="text-sm leading-5"><strong className="block text-slate-900">{title}</strong><span className="text-slate-500">{text}</span></span>
            </li>
          ))}
        </ul>
        <p className="mt-4 rounded-xl bg-slate-50 px-3 py-2.5 text-xs leading-5 text-slate-500">{tx('Ativar é')} <strong className="text-slate-700">{tx('gratuito')}</strong>{tx('. Você só paga se decidir criar uma campanha.')}</p>
      </Modal>
    </div>
  );
}
