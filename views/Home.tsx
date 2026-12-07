'use client';
import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Plus,
  Building2,
  House,
  Briefcase,
  Users,
  CalendarDays,
  Newspaper,
  ShoppingBag,
  UserPlus,
} from 'lucide-react';
import { useToast } from '../components/feedback/ToastProvider';
import { useRegionBanners, useRegionCommunityPosts } from '../hooks/useRegionContent';
import { trackAnalyticsEvent } from '../lib/analytics';
import { Button } from '../components/ui/Button';
import { TrendsCarousel, type TrendItem } from '../components/app/TrendsCarousel';
import { STATIC_HOUSING, STATIC_JOBS } from '../lib/static-catalog';
import { BannerAd, Business, EventItem, User } from '../types';
import type { HomeInitialData } from '../lib/content-contracts';
import { ViewableAdSlot } from '../components/ads/ViewableAdSlot';
import { BannerImage } from '../components/ads/BannerImage';
import { BANNER_MIN_WIDTH_PX } from '@/lib/banner-format';
import { ContentColumn } from '../components/ui/ContentColumn';
import { ServiceCard } from '../components/ui/ServiceCard';
import { useActiveRegion } from '../components/RegionContext';
import { withUtm } from '@/lib/utm-client';
import { isValidHttpUrl } from '@/lib/url';
import { getUserErrorMessage, sanitizeUserMessage } from '@/lib/user-error';
import { useLanguage } from '../components/i18n/LanguageProvider';

const Home: React.FC<{ user: User; initialData?: HomeInitialData }> = ({ user, initialData }) => {
  const { tx } = useLanguage();
  const router = useRouter();
  const { showToast } = useToast();
  const { t } = useLanguage();
  const [latestBusiness, setLatestBusiness] = useState<Business | null>(initialData?.latestBusiness ?? null);
  const [latestEvent, setLatestEvent] = useState<EventItem | null>(initialData?.latestEvent ?? null);
  const [activeBannerIndex, setActiveBannerIndex] = useState(0);
  const [submittingBannerId, setSubmittingBannerId] = useState<string | null>(null);
  const activeRegionKey = useActiveRegion() || user.regionKey;
  const { data: banners } = useRegionBanners('home', activeRegionKey);
  const { data: communityPosts } = useRegionCommunityPosts(activeRegionKey, 4);
  const latestPost = communityPosts[0] ?? initialData?.latestPost;
  const latestNews = initialData?.latestNews ?? null;
  const latestJob = STATIC_JOBS[0];
  const latestHousing = STATIC_HOUSING[0];
  const trendItems: TrendItem[] = [
    { href: latestPost ? `/community?post=${encodeURIComponent(latestPost.id)}` : '/community', category: tx('Comunidade'), title: latestPost?.content || tx('Participe das conversas da comunidade'), description: latestPost ? `${tx('Por')} ${latestPost.author.name}` : tx('Veja as publicações mais recentes'), icon: Users, imageUrl: latestPost?.imageUrl },
    { href: latestBusiness?.publicPath || (latestBusiness ? `/businesses/${latestBusiness.slug || latestBusiness.id}` : '/businesses'), category: tx('Negócios'), title: latestBusiness?.name || tx('Descubra negócios brasileiros'), description: latestBusiness?.category || tx('Serviços perto de você'), icon: Building2, imageUrl: latestBusiness?.imageUrl },
    { href: latestEvent?.publicPath || (latestEvent ? `/events/${latestEvent.slug || latestEvent.id}` : '/events'), category: tx('Eventos'), title: latestEvent?.title || tx('Veja os próximos eventos'), description: latestEvent?.venueName || tx('Agenda da sua região'), icon: CalendarDays, imageUrl: latestEvent?.imageUrl },
    { href: '/jobs', category: tx('Vagas'), title: latestJob.title, description: `${latestJob.company} · ${latestJob.salary}`, icon: Briefcase, imageUrl: latestJob.img },
    { href: '/housing', category: tx('Moradia'), title: latestHousing.title, description: `${latestHousing.location} · ${latestHousing.price}`, icon: House, imageUrl: latestHousing.img },
    { href: '/news', category: tx('Notícias'), title: latestNews?.title || tx('Últimas notícias da comunidade'), description: tx('Veja as notícias mais recentes'), icon: Newspaper, imageUrl: latestNews?.imageUrl },
  ];

  // Evita fetch no mount inicial — o servidor já forneceu initialData.
  // A busca client-side só ocorre quando o usuário troca de região.
  const isFirstMount = useRef(true);

  useEffect(() => {
    const controller = new AbortController();
    const regionQuery = activeRegionKey ? `?region=${encodeURIComponent(activeRegionKey)}` : '';

    // Pula o fetch na primeira renderizacao — usa os dados do servidor.
    if (isFirstMount.current) {
      isFirstMount.current = false;
      return;
    }

    void Promise.all([
      fetch(`/api/businesses${regionQuery}`, { signal: controller.signal }).then((response) => response.ok ? response.json() : null),
      fetch(`/api/events${regionQuery}`, { signal: controller.signal, cache: 'no-store' }).then((response) => response.ok ? response.json() : null),
    ]).then(([businessPayload, eventPayload]) => {
      setLatestBusiness(businessPayload?.businesses?.[0] ?? null);
      setLatestEvent(eventPayload?.events?.[0] ?? null);
    }).catch((error) => {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      console.error('Failed to load Home trends:', error);
    });

    return () => controller.abort();
  }, [activeRegionKey]);

  useEffect(() => {
    if (activeBannerIndex <= Math.max(banners.length - 1, 0)) {
      return;
    }

    setActiveBannerIndex(0);
  }, [activeBannerIndex, banners.length]);

  useEffect(() => {
    if (banners.length <= 1) {
      return;
    }

    const intervalId = window.setInterval(() => {
      setActiveBannerIndex((current) => (current + 1) % banners.length);
    }, 3000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [banners.length]);

  const handleDisabledFeatureClick = (targetKey: string, label: string) => {
    showToast(`${label} chega em breve.`, 'info');
    trackAnalyticsEvent({
      type: 'disabled_feature_click',
      targetType: 'feature',
      targetKey,
      label,
      sourcePath: '/',
      sourceSection: 'home_services',
      regionKey: user.regionKey,
    });
  };

  const handleBannerLinkClick = (banner: BannerAd) => {
    if (!banner.targetUrl || !isValidHttpUrl(banner.targetUrl)) {
      showToast(tx('Esse banner ainda não tem um link configurado.'), 'error');
      return;
    }

    trackAnalyticsEvent({
      type: 'banner_click',
      targetType: 'banner',
      targetKey: banner.id,
      label: banner.name,
      sourcePath: '/',
      sourceSection: 'home_banner',
      regionKey: user.regionKey,
    });

    window.open(withUtm('paid_banner_cta', banner.targetUrl, { id: banner.id, campanha: banner.name, posicao: banner.placement }), '_blank', 'noopener,noreferrer');
  };

  const handleBannerRegistration = async (banner: BannerAd) => {
    setSubmittingBannerId(banner.id);

    try {
      const response = await fetch(`/api/banners/${banner.id}/registration`, {
        method: 'POST',
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(sanitizeUserMessage(payload?.error, 'Não foi possível registrar seu interesse.'));
      }

      showToast(payload?.message ?? 'Cadastro registrado.', 'success');
    } catch (error) {
      showToast(
        getUserErrorMessage(error, 'Não foi possível registrar seu interesse.'),
        'error',
      );
    } finally {
      setSubmittingBannerId(null);
    }
  };

  return (
    <ContentColumn size="compact" className="animate-in space-y-5 pb-28 fade-in slide-in-from-bottom-4 duration-500 md:pb-8">
      <div className="flex items-center justify-between">
        <h3 className="text-body-sm font-bold text-text">{t('home.categories')}</h3>
        <button type="button" onClick={() => router.push('/search?browse=1')} className="text-body-sm font-semibold text-brand-500">
          {t('home.seeAll')}
        </button>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <ServiceCard href="/businesses" icon={Building2} label={t('menu.businesses')} onActivate={() => router.push('/businesses')} />
        <ServiceCard href="/community" icon={Users} label={t('menu.community')} onActivate={() => router.push('/community')} />
        <ServiceCard href="/events" icon={CalendarDays} label={t('menu.events')} onActivate={() => router.push('/events')} />
        <ServiceCard
          href="/jobs"
          icon={Briefcase}
          label={t('menu.jobs')}
          onActivate={() => router.push('/jobs')}
        />
        <ServiceCard
          href="/marketplace"
          icon={ShoppingBag}
          label={t('menu.marketplace')}
          onActivate={() => router.push('/marketplace')}
        />
        <ServiceCard
          href="/housing"
          icon={House}
          label={t('menu.housing')}
          onActivate={() => router.push('/housing')}
        />
      </div>

      {banners.length > 0 ? (
        <div className="space-y-3">
          <div className="overflow-hidden rounded-2xl">
            <div
              className="flex transition-transform duration-700 ease-out"
              style={{ transform: `translateX(-${activeBannerIndex * 100}%)` }}
            >
              {banners.map((banner) => (
                <ViewableAdSlot
                  key={banner.id}
                  banner={banner}
                  placement="HOME"
                  className="w-full flex-none"
                >
                  <div className="relative overflow-hidden rounded-2xl bg-surface shadow-sm" style={{ minWidth: BANNER_MIN_WIDTH_PX }}>
                    {banner.type === 'REGISTRATION' ? (
                      <>
                        <BannerImage src={banner.imageUrl} alt={banner.name} placement="HOME" />
                        <div className="flex min-h-[60px] items-center justify-between gap-3 px-4 py-2">
                          <span className="rounded-md bg-navy px-2 py-1 text-caption font-bold uppercase leading-none tracking-wide text-white">{t('home.advertising')}</span>
                          <Button
                            size="sm"
                            iconLeft={<UserPlus size={16} />}
                            onClick={() => void handleBannerRegistration(banner)}
                            loading={submittingBannerId === banner.id}
                          >
                            {banner.ctaLabel || t('home.interested')}
                          </Button>
                        </div>
                      </>
                    ) : (
                      <>
                        {/* A imagem inteira também abre o link (conveniência para quem usa mouse/toque); o teclado e o leitor de tela usam o botão "+". */}
                        <div onClick={() => handleBannerLinkClick(banner)} className="cursor-pointer">
                          <BannerImage src={banner.imageUrl} alt={banner.name} placement="HOME" fit="cover" />
                        </div>
                        <span className="pointer-events-none absolute bottom-3 left-3 rounded-md bg-navy px-2 py-1 text-caption font-bold uppercase leading-none tracking-wide text-white">{t('home.advertising')}</span>
                        <button
                          type="button"
                          onClick={() => handleBannerLinkClick(banner)}
                          aria-label={tx('Abrir site do anunciante')}
                          title={tx('Abrir site do anunciante')}
                          className="absolute bottom-2 right-2 flex h-11 w-11 items-center justify-center rounded-full bg-black/65 text-white shadow-md backdrop-blur-sm transition hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black/60"
                        >
                          <Plus size={22} aria-hidden="true" />
                        </button>
                      </>
                    )}
                  </div>
                </ViewableAdSlot>
              ))}
            </div>
          </div>
          {banners.length > 1 ? (
            <div className="flex items-center justify-center gap-2">
              {banners.map((banner, index) => (
                <button
                  key={banner.id}
                  type="button"
                  onClick={() => setActiveBannerIndex(index)}
                  aria-label={`${tx('Ir para banner')} ${index + 1}`}
                  aria-current={index === activeBannerIndex ? 'true' : undefined}
                  className="flex h-6 items-center justify-center rounded-full px-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-300"
                >
                  <span
                    aria-hidden="true"
                    className={`block h-2.5 rounded-full transition-all ${
                      index === activeBannerIndex ? 'theme-bg w-7' : 'w-2.5 bg-slate-400'
                    }`}
                  />
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      <TrendsCarousel items={trendItems} />

    </ContentColumn>
  );
};

export default Home;
