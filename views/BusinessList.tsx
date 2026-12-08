import React, { startTransition, useDeferredValue, useEffect, useState } from 'react';
import { EmptyNotice } from '@/components/ui/EmptyNotice';
import Link from 'next/link';
import { PLACEHOLDER_IMAGE } from '@/lib/placeholder-image';
import { useRouter, useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { useToast } from '../components/feedback/ToastProvider';
import StarRating from '../components/engagement/StarRating';
import CloudinaryImageField from '../components/forms/CloudinaryImageField';
import FieldErrorMessage from '../components/forms/FieldErrorMessage';
import AddressAutocomplete from '../components/forms/AddressAutocomplete';
import { BadgeCheck, Heart, MapPin, Megaphone, Plus } from 'lucide-react';
import RegionSelector from '../components/RegionSelector';
import { formatLoosePhoneInput } from '../lib/forms/phone';
import {
  type FieldErrors,
  hasFieldErrors,
  normalizeUrlFieldValue,
  requiredFieldError,
  validateOptionalUrlField,
  validatePhoneField,
} from '../lib/forms/validation';
import { Business, PersonaMode, ProfessionalProfileIdentity } from '../types';
import type { BusinessesInitialData } from '../lib/content-contracts';
import { ContentColumn } from '../components/ui/ContentColumn';
import { FeedCard } from '../components/ui/FeedCard';
import { Badge } from '../components/ui/Badge';
import { Button, buttonClassName } from '../components/ui/Button';
import { CloseButton } from '../components/ui/CloseButton';
import { CharacterCounter } from '../components/ui/CharacterCounter';
import PageHeader from '../components/navigation/PageHeader';
import { SubHeader } from '../components/ui/SubHeader';
import { useActiveRegion } from '../components/RegionContext';
import { sanitizeUserMessage } from '@/lib/user-error';
import { useLanguage } from '@/components/i18n/LanguageProvider';

const emptyForm = {
  name: '',
  category: 'Restaurante',
  description: '',
  address: '',
  regionKey: '',
  phone: '',
  whatsapp: '',
  website: '',
  instagram: '',
  imageUrl: '',
};

type BusinessField =
  | 'name'
  | 'phone'
  | 'address'
  | 'regionKey'
  | 'description'
  | 'website'
  | 'imageUrl';

type BusinessListProps = {
  personaMode?: PersonaMode;
  professionalIdentity?: ProfessionalProfileIdentity | null;
  initialData?: BusinessesInitialData;
};

const BusinessList: React.FC<BusinessListProps> = ({
  personaMode = 'personal',
  professionalIdentity = null,
  initialData,
}) => {
  const { tx } = useLanguage();
  const { data: session, update } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { showToast } = useToast();
  const [businesses, setBusinesses] = useState<Business[]>(initialData?.businesses ?? []);
  const [activeFilter, setActiveFilter] = useState('Todos');
  const [resultScope, setResultScope] = useState<'local' | 'global'>(initialData?.scope ?? 'local');
  const initialPageConsumedRef = React.useRef(false);
  const prefetchedAdAccountRef = React.useRef<string | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [createForm, setCreateForm] = useState(emptyForm);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<BusinessField>>({});
  const isProfessionalMode = personaMode === 'professional' && Boolean(professionalIdentity);
  const legacyAdAccountId = searchParams?.get('adAccountId') || '';
  const contextRegionKey = useActiveRegion();
  const activeRegionKey = isProfessionalMode
    ? professionalIdentity?.regionKey || contextRegionKey || session?.user?.regionKey || ''
    : contextRegionKey || session?.user?.regionKey || '';

  const clearFieldError = (field: BusinessField) => {
    setFieldErrors((current) => {
      if (!current[field]) {
        return current;
      }

      return {
        ...current,
        [field]: undefined,
      };
    });
  };

  useEffect(() => {
    if (searchParams?.get('create') === '1') {
      setShowCreateForm(true);
    }
  }, [searchParams]);

  useEffect(() => {
    if (session?.user?.regionKey) {
      setCreateForm((current) =>
        current.regionKey ? current : { ...current, regionKey: session.user.regionKey || '' },
      );
    }
  }, [session?.user?.regionKey]);

  useEffect(() => {
    if (!legacyAdAccountId || prefetchedAdAccountRef.current === legacyAdAccountId) return;
    prefetchedAdAccountRef.current = legacyAdAccountId;
    void fetch('/api/ads/accounts', { cache: 'no-store' })
      .then(async (response) => response.ok ? response.json() : null)
      .then((payload) => {
        const account = Array.isArray(payload?.accounts)
          ? payload.accounts.find((item: { id: string }) => item.id === legacyAdAccountId)
          : null;
        if (!account || account.businessId) return;
        setCreateForm((current) => ({
          ...current,
          name: account.name || current.name,
          phone: account.phone || current.phone,
          address: account.businessAddress || current.address,
          website: account.websiteUrl || current.website,
          imageUrl: account.logoUrl || current.imageUrl,
        }));
      })
      .catch(() => undefined);
  }, [legacyAdAccountId]);

  useEffect(() => {
    if (
      !initialPageConsumedRef.current &&
      initialData?.regionKey === activeRegionKey &&
      activeFilter === 'Todos' &&
      refreshKey === 0
    ) {
      initialPageConsumedRef.current = true;
      return;
    }

    let ignore = false;

    const fetchBusinesses = async () => {
      try {
        const params = new URLSearchParams();
        if (activeFilter && activeFilter !== 'Todos') {
          params.set('category', activeFilter);
        }
        if (activeRegionKey) {
          params.set('region', activeRegionKey);
        }

        const response = await fetch(`/api/businesses?${params.toString()}`);
        const payload = await response.json().catch(() => null);

        if (!response.ok) {
          throw new Error(sanitizeUserMessage(payload?.error, 'Não foi possível carregar negócios.'));
        }

        if (!ignore) {
          startTransition(() => {
            setBusinesses(payload.businesses ?? []);
            setResultScope(payload.scope === 'global' ? 'global' : 'local');
          });
        }
      } catch (error) {
        console.error('Failed to load businesses:', error);
        if (!ignore) {
          setBusinesses([]);
          setResultScope('local');
        }
      }
    };

    fetchBusinesses();

    return () => {
      ignore = true;
    };
  }, [activeFilter, activeRegionKey, initialData?.regionKey, refreshKey]);

  const handleCreateBusiness = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const nextErrors: FieldErrors<BusinessField> = {};

    if (!createForm.name.trim()) {
      nextErrors.name = requiredFieldError('o nome do negócio');
    } else if (createForm.name.trim().length < 2) {
      nextErrors.name = 'O nome do negócio precisa ter pelo menos 2 caracteres.';
    }

    if (!createForm.phone.trim()) {
      nextErrors.phone = requiredFieldError('o telefone');
    } else {
      const phoneError = validatePhoneField(createForm.phone, 'O telefone');
      if (phoneError) {
        nextErrors.phone = phoneError;
      }
    }

    if (!createForm.address.trim()) {
      nextErrors.address = requiredFieldError('o endereço');
    } else if (createForm.address.trim().length < 5) {
      nextErrors.address = 'Informe o endereço completo (rua, número e cidade).';
    }

    if (!createForm.regionKey.trim()) {
      nextErrors.regionKey = requiredFieldError('uma região');
    }

    if (!createForm.description.trim()) {
      nextErrors.description = requiredFieldError('a descrição');
    } else if (createForm.description.trim().length < 10) {
      nextErrors.description = 'Descreva o negócio com pelo menos 10 caracteres.';
    }

    const websiteError = validateOptionalUrlField(createForm.website, 'O website');
    if (websiteError) {
      nextErrors.website = websiteError;
    }

    const imageUrlError = validateOptionalUrlField(createForm.imageUrl, 'O link da imagem');
    if (imageUrlError) {
      nextErrors.imageUrl = imageUrlError;
    }

    setFieldErrors(nextErrors);

    if (hasFieldErrors(nextErrors)) {
      return;
    }

    setSubmitting(true);

    try {
      const response = await fetch('/api/businesses', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ...createForm,
          adAccountId: legacyAdAccountId || undefined,
          website: normalizeUrlFieldValue(createForm.website),
          imageUrl: normalizeUrlFieldValue(createForm.imageUrl),
        }),
      });

      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        showToast(sanitizeUserMessage(payload?.error, 'Não foi possível enviar seu negócio.'), 'error');
        return;
      }

      showToast(
        legacyAdAccountId
          ? 'Página criada e vinculada. Aguarde a aprovação para anunciar.'
          : 'Seu negócio foi enviado para aprovação.',
        'success',
      );
      await update();
      setCreateForm(emptyForm);
      setShowCreateForm(false);
      setRefreshKey((current) => current + 1);
      if (legacyAdAccountId) router.push('/ads/overview');
    } catch (error) {
      console.error('Failed to create business:', error);
      showToast(tx('Não foi possível enviar seu negócio.'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFavoriteToggle = async (business: Business) => {
    try {
      const response = await fetch(`/api/businesses/${business.slug || business.id}/favorite`, {
        method: business.isFavorite ? 'DELETE' : 'POST',
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        showToast(sanitizeUserMessage(payload?.error, 'Não foi possível atualizar seus favoritos.'), 'error');
        return;
      }

      setBusinesses((current) =>
        current.map((item) =>
          item.id === business.id
            ? {
                ...item,
                isFavorite: Boolean(payload?.isFavorite),
              }
            : item,
        ),
      );
    } catch (error) {
      console.error('Failed to toggle business favorite from list:', error);
      showToast(tx('Não foi possível atualizar seus favoritos.'), 'error');
    }
  };

  return (
    <ContentColumn size="compact" className="space-y-6 pb-20 animate-in fade-in duration-500">
      <div className="space-y-4">
        <PageHeader title={tx('Negócios')} action={
          <Button size="sm" variant="neutral" iconLeft={<Plus size={16} />} onClick={() => setShowCreateForm(true)}>
            {tx('Criar negócio')}
          </Button>
        } />
      </div>
      {showCreateForm ? (
        <div className="fixed inset-0 z-[90] flex items-center justify-center overflow-y-auto bg-scrim/45 p-4 sm:p-6">
          <div className="my-auto max-h-[85dvh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-slate-200 bg-surface p-4 shadow-2xl sm:p-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-lg font-bold theme-text">{tx('Cadastrar negócio')}</h3>
              <CloseButton onClick={() => setShowCreateForm(false)} />
            </div>
            <form onSubmit={handleCreateBusiness} className="space-y-3">
              <input required value={createForm.name} onChange={(event) => setCreateForm((current) => ({ ...current, name: event.target.value }))} onInput={() => clearFieldError('name')} aria-invalid={Boolean(fieldErrors.name)} placeholder={tx('Nome do negócio')} className="theme-outline-ring w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm outline-none" />
              <FieldErrorMessage message={fieldErrors.name} />
              <div className="grid grid-cols-2 gap-3">
                <select value={createForm.category} onChange={(event) => setCreateForm((current) => ({ ...current, category: event.target.value }))} className="theme-outline-ring h-11 w-full appearance-none rounded-full border-2 border-border bg-surface px-4 text-body-sm text-foreground outline-none">
                  {['Restaurante', 'Mercado', 'Beleza', 'Saude'].map((category) => <option key={category} value={category}>{category}</option>)}
                </select>
                <input required value={createForm.phone} onChange={(event) => setCreateForm((current) => ({ ...current, phone: formatLoosePhoneInput(event.target.value) }))} onInput={() => clearFieldError('phone')} aria-invalid={Boolean(fieldErrors.phone)} placeholder={tx('Telefone')} className="theme-outline-ring w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm outline-none" />
              </div>
              <FieldErrorMessage message={fieldErrors.phone} />
              <AddressAutocomplete value={createForm.address} onChange={(address) => { setCreateForm((current) => ({ ...current, address })); clearFieldError('address'); }} placeholder={tx('Pesquise rua, número, cidade e estado')} />
              <FieldErrorMessage message={fieldErrors.address} />
              <RegionSelector value={createForm.regionKey} onChange={(region) => { clearFieldError('regionKey'); setCreateForm((current) => ({ ...current, regionKey: region.key })); }} hint={tx('Escolha uma região existente para padronizar a publicação.')} />
              <FieldErrorMessage message={fieldErrors.regionKey} />
              <textarea required rows={3} maxLength={600} value={createForm.description} onChange={(event) => setCreateForm((current) => ({ ...current, description: event.target.value }))} onInput={() => clearFieldError('description')} aria-invalid={Boolean(fieldErrors.description)} placeholder={tx('Descrição do negócio')} className="theme-outline-ring w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm outline-none" />
              <div className="flex justify-end"><CharacterCounter current={createForm.description.length} max={600} /></div>
              <FieldErrorMessage message={fieldErrors.description} />
              <div className="grid grid-cols-2 gap-3">
                <input value={createForm.website} onChange={(event) => setCreateForm((current) => ({ ...current, website: event.target.value }))} onInput={() => clearFieldError('website')} aria-invalid={Boolean(fieldErrors.website)} placeholder={tx('Website')} className="theme-outline-ring w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm outline-none" />
                <input value={createForm.instagram} onChange={(event) => setCreateForm((current) => ({ ...current, instagram: event.target.value }))} placeholder={tx('Instagram')} className="theme-outline-ring w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm outline-none" />
              </div>
              <FieldErrorMessage message={fieldErrors.website} />
              <CloudinaryImageField role="cover" value={createForm.imageUrl} onChange={(value) => setCreateForm((current) => ({ ...current, imageUrl: value }))} onClearError={() => clearFieldError('imageUrl')} error={fieldErrors.imageUrl} folder="businesses" cropAspect={2} placeholder={tx('Imagem de capa')} hint={tx('Envie a imagem de capa.')} />
              <button type="submit" disabled={submitting || !createForm.regionKey} className="theme-bg theme-bg-hover w-full rounded-2xl px-4 py-3 text-sm font-bold text-white shadow-md disabled:opacity-60">
                {submitting ? tx('Enviando...') : tx('Enviar para aprovação')}
              </button>
            </form>
          </div>
        </div>
      ) : null}

      <SubHeader
        tabsLabel={tx('Categorias de negócios')}
        tabs={['Todos', 'Restaurante', 'Mercado', 'Beleza', 'Saude'].map((category) => ({ id: category, label: category }))}
        activeTab={activeFilter}
        onTabChange={setActiveFilter}
      />

      <div className="space-y-4 pb-20">
        {resultScope === 'global' && businesses.length > 0 ? (
          <div className="rounded-2xl border border-amber-100 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-700">
            {tx('Ainda não há negócios publicados na sua região. Mostrando resultados de outras regiões.')}
          </div>
        ) : null}
        {businesses.length === 0 ? (
          <EmptyNotice
            icon="business"
            title={tx('Nenhum negócio por aqui ainda')}
            description={tx('Quando negócios da sua região forem publicados, eles aparecem aqui.')}
            action={<button type="button" onClick={() => setShowCreateForm(true)} className="inline-flex items-center gap-2 rounded-full bg-brand-strong px-4 py-2 text-xs font-bold text-white transition hover:bg-brand-strong-hover"><Plus size={16} aria-hidden="true" /> {tx('Cadastre o seu negócio')}</button>}
          />
        ) : null}
        {businesses.map((business) => {
          const isPendingReview = business.status === 'PENDING_REVIEW' || business.isPendingReview;

          return (
          <FeedCard.Root
            key={business.id}
            variant="business"
            className={isPendingReview ? 'bg-slate-50 opacity-65 grayscale' : ''}
          >
            <FeedCard.Header
              avatarUrl={business.imageUrl || PLACEHOLDER_IMAGE}
              avatarAlt={business.name}
              title={business.name}
              subtitle={`${business.category} · ${business.locationLabel || business.address}`}
              href={`/businesses/${business.slug || business.id}`}
              badge={isPendingReview ? <Badge tone="destaque">{tx('Em análise')}</Badge> : business.isVerified ? <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[11px] font-semibold text-emerald-700"><BadgeCheck size={14} aria-hidden="true" />{tx('Empresa verificada')}</span> : undefined}
              action={!isPendingReview ? (
                <button
                  type="button"
                  onClick={() => void handleFavoriteToggle(business)}
                  className={`rounded-full p-2 transition ${business.isFavorite ? 'bg-rose-50 text-rose-600' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}
                  aria-label={business.isFavorite ? tx('Remover dos favoritos') : tx('Favoritar negócio')}
                >
                  <Heart size={16} fill={business.isFavorite ? 'currentColor' : 'none'} />
                </button>
              ) : undefined}
            />
            {business.description ? <FeedCard.Content text={business.description} /> : null}
            <Link href={`/businesses/${business.slug || business.id}`} aria-label={`${tx('Abrir')} ${business.name}`}>
              <FeedCard.Media
                src={business.imageUrl || PLACEHOLDER_IMAGE}
                alt={business.name}
              />
            </Link>
            <FeedCard.Footer className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <StarRating average={business.ratingAverage ?? 0} count={business.ratingCount ?? 0} compact emptyMode="invite" />
                <p className="mt-1 flex items-center gap-1 truncate text-[11px] text-muted-foreground">
                  <MapPin size={12} /> {business.address}
                </p>
              </div>
              <Link
                href={business.canEdit ? `/businesses/${business.slug || business.id}/gerenciar` : `/businesses/${business.slug || business.id}`}
                className={buttonClassName('neutral', 'xs', 'shrink-0')}
              >
                {business.canEdit ? tx('Meus negócios') : tx('Ver negócio')}
              </Link>
            </FeedCard.Footer>
          </FeedCard.Root>
          );
        })}
      </div>
    </ContentColumn>
  );
};

export default BusinessList;

