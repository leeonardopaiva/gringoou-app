'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { signIn, signOut, useSession } from 'next-auth/react';
import Layout from './components/Layout';
import { usePublicConfig } from './lib/public-config';
import { PageLoader } from './components/ui/PageLoader';
import AppContent from './components/app/AppContent';
import AuthWorkspace from './components/app/AuthWorkspace';
import { PhoneVerificationGate } from './components/app/PhoneVerificationGate';
import PublicEntry from './components/app/PublicEntry';
import { buildCurrentUser, mapUserRole } from './lib/build-current-user';
import { parseAppRoute } from './lib/app-route';
import { UserRole, type PersonaMode, type ProfessionalProfileBusiness, type ProfessionalProfileIdentity, type User } from './types';
import type { BusinessesInitialData, CommunityInitialData, EventsInitialData, HomeInitialData, JobsInitialData, MarketplaceInitialData, NewsInitialData, ProfileInitialData } from './lib/content-contracts';
import { getUserErrorMessage, sanitizeUserMessage } from '@/lib/user-error';
import { InviteFriendDialog } from './components/app/InviteFriendDialog';
import {
  GOOGLE_AUTH_ENABLED,
  EMAIL_AUTH_ENABLED,
  PASSWORD_AUTH_ENABLED,
  DEV_AUTH_ENABLED,
  MOCK_LOGIN_ENABLED,
  PERSONA_MODE_STORAGE_KEY,
  BUSINESS_PROFILE_STORAGE_KEY,
} from './config/app';
const toProfessionalIdentity = (business: ProfessionalProfileBusiness): ProfessionalProfileIdentity => ({
  id: business.id,
  name: business.name,
  slug: business.slug,
  imageUrl: business.imageUrl,
  locationLabel: business.locationLabel,
  regionKey: business.regionKey,
  publicPath: business.publicPath,
});

const App: React.FC<{
  initialHomeData?: HomeInitialData;
  initialCommunityData?: CommunityInitialData;
  initialBusinessesData?: BusinessesInitialData;
  initialEventsData?: EventsInitialData;
  initialJobsData?: JobsInitialData;
  initialNewsData?: NewsInitialData;
  initialMarketplaceData?: MarketplaceInitialData;
  initialProfileData?: ProfileInitialData;
}> = ({ initialHomeData, initialCommunityData, initialBusinessesData, initialEventsData, initialJobsData, initialNewsData, initialMarketplaceData, initialProfileData }) => {
  const pathname = usePathname() || '/';
  // /profile?edit=... abre o editor de perfil; sem esse parâmetro, /profile leva ao perfil público da pessoa.
  const [profileEditRequested, setProfileEditRequested] = useState(false);
  useEffect(() => {
    setProfileEditRequested(pathname === '/profile' && new URLSearchParams(window.location.search).has('edit'));
  }, [pathname]);
  const router = useRouter();
  const { data: session, status, update } = useSession();
  const [registrationError, setRegistrationError] = useState<string | null>(null);
  const [registrationNotice, setRegistrationNotice] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  // Convite opcional mostrado uma vez, logo depois de concluir o setup inicial do perfil.
  const [invitePromptOpen, setInvitePromptOpen] = useState(false);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [personaMode, setPersonaMode] = useState<PersonaMode>('personal');
  const [personaModeReady, setPersonaModeReady] = useState(false);
  const [professionalIdentity, setProfessionalIdentity] = useState<ProfessionalProfileIdentity | null>(
    initialProfileData?.professionalProfile.identity ?? null,
  );
  const [professionalBusinesses, setProfessionalBusinesses] = useState<ProfessionalProfileBusiness[]>(
    initialProfileData?.professionalProfile.businesses ?? [],
  );
  const [professionalProfileLoaded, setProfessionalProfileLoaded] = useState(Boolean(initialProfileData));
  const {
    referralUsername,
    publicProfileUsername,
    professionalProfileUsername,
    groupSlug,
  } = parseAppRoute(pathname);
  const autoGoogleSelectTriggeredRef = useRef(false);
  const sessionRole = mapUserRole(session?.user?.role);
  const accountDeleted = Boolean(session?.user?.accountDeleted);
  const hasProfessionalBusinesses = professionalBusinesses.length > 0;
  const canUseProfessionalMode =
    sessionRole === UserRole.BUSINESS_OWNER ||
    sessionRole === UserRole.COMPANY ||
    sessionRole === UserRole.ADMIN ||
    hasProfessionalBusinesses;
  const authCallbackUrl = pathname === '/login' ? '/home' : pathname || '/home';
  // Vem do servidor (mesma regra do cadastro), para a tela e o servidor nunca divergirem.
  const { inviteRequired } = usePublicConfig();
  const phoneVerificationEnabled = process.env.NEXT_PUBLIC_PHONE_VERIFICATION_ENABLED === 'true';

  useEffect(() => {
    if (pathname === '/profile' && session?.user?.username && !new URLSearchParams(window.location.search).has('edit')) {
      router.replace(`/perfil/${encodeURIComponent(session.user.username)}`);
    }
  }, [pathname, router, session?.user?.username]);

  useEffect(() => {
    if (accountDeleted) void signOut({ callbackUrl: '/login' });
  }, [accountDeleted]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    window.localStorage.removeItem(PERSONA_MODE_STORAGE_KEY);
    setPersonaMode('personal');
    setPersonaModeReady(true);
  }, [session?.user?.id]);

  useEffect(() => {
    let ignore = false;

    const loadProfessionalIdentity = async () => {
      if (initialProfileData && session?.user?.id) {
        const businesses = initialProfileData.professionalProfile.businesses ?? [];
        const storedBusinessId = window.localStorage.getItem(BUSINESS_PROFILE_STORAGE_KEY);
        const selectedBusiness = businesses.find((business) => business.id === storedBusinessId) ?? businesses[0];
        setProfessionalBusinesses(businesses);
        setProfessionalIdentity(selectedBusiness ? toProfessionalIdentity(selectedBusiness) : null);
        if (businesses.length > 0) {
          setProfessionalProfileLoaded(true);
          return;
        }
      }

      setProfessionalProfileLoaded(false);

      if (!session?.user?.id) {
        setProfessionalBusinesses([]);
        setProfessionalIdentity(null);
        setProfessionalProfileLoaded(true);
        return;
      }

      try {
        const response = await fetch('/api/profile', { cache: 'no-store' });
        const payload = await response.json().catch(() => null);

        if (!response.ok) {
          throw new Error(sanitizeUserMessage(payload?.error, 'Não foi possível carregar o perfil profissional.'));
        }

        if (!ignore) {
          const businesses = (payload?.professionalProfile?.businesses ?? []) as ProfessionalProfileBusiness[];
          const storedBusinessId = window.localStorage.getItem(BUSINESS_PROFILE_STORAGE_KEY);
          const selectedBusiness = businesses.find((business) => business.id === storedBusinessId) ?? businesses[0];
          setProfessionalBusinesses(businesses);
          setProfessionalIdentity(selectedBusiness ? toProfessionalIdentity(selectedBusiness) : null);
        }
      } catch (error) {
        console.error('Failed to load professional identity:', error);
      } finally {
        if (!ignore) {
          setProfessionalProfileLoaded(true);
        }
      }
    };

    void loadProfessionalIdentity();

    return () => {
      ignore = true;
    };
  }, [canUseProfessionalMode, initialProfileData, session?.user?.id, session?.user?.role]);

  useEffect(() => {
    if (
      professionalProfileLoaded &&
      personaMode === 'professional' &&
      !professionalIdentity
    ) {
      setPersonaMode('personal');
    }
  }, [personaMode, professionalIdentity, professionalProfileLoaded]);

  const handlePersonaModeChange = useCallback((mode: PersonaMode) => {
    setPersonaMode(mode);

    if (typeof window !== 'undefined') {
      window.localStorage.setItem(PERSONA_MODE_STORAGE_KEY, mode);
      setPersonaModeReady(true);
    }
  }, []);

  const handleProfessionalBusinessChange = useCallback((businessId: string) => {
    const business = professionalBusinesses.find((item) => item.id === businessId);
    if (!business) return;

    setProfessionalIdentity(toProfessionalIdentity(business));
    setPersonaMode('professional');
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(BUSINESS_PROFILE_STORAGE_KEY, business.id);
      window.localStorage.setItem(PERSONA_MODE_STORAGE_KEY, 'professional');
    }
  }, [professionalBusinesses]);

  const resolveDevMagicLink = async (email: string) => {
    if (!DEV_AUTH_ENABLED) {
      return false;
    }

    const response = await fetch(`/api/dev/magic-link?email=${encodeURIComponent(email)}`, {
      cache: 'no-store',
    });

    if (!response.ok) {
      return false;
    }

    const payload = await response.json().catch(() => null);

    if (!payload?.url) {
      return false;
    }

    window.location.assign(payload.url);
    return true;
  };

  const handleGoogleLogin = async (selectAccount = false) => {
    setRegistrationError(null);
    setRegistrationNotice(null);

    try {
      if (selectAccount) {
        // "Trocar conta" representa troca de identidade, não vinculação de conta.
        // Remover a sessão residual evita o OAuthAccountNotLinked quando o
        // navegador ainda carrega o JWT de outro usuário. No primeiro login
        // (sem sessão prévia) esse signOut é desnecessário e atrasa o
        // handshake OAuth, fazendo a primeira tentativa cair de volta no /login.
        await signOut({ redirect: false });
      }

      const oauthCallbackUrl = new URL(authCallbackUrl, typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000');
      oauthCallbackUrl.searchParams.set('authGrace', '1');

      const result = await signIn(
        'google',
        {
          redirect: false,
          callbackUrl: oauthCallbackUrl.toString()
        },
        selectAccount ? { prompt: 'select_account' } : undefined,
      );

      if (result?.url) {
        window.location.assign(result.url);
      } else if (result?.ok) {
        window.location.assign(authCallbackUrl);
      }
    } catch (error) {
      console.error('Google sign-in failed:', error);
      setRegistrationError(getUserErrorMessage(error, 'Não foi possível entrar com Google agora.'));
    }
  };

  const handleMockLogin = async () => {
    if (!MOCK_LOGIN_ENABLED) {
      return;
    }

    setRegistrationError(null);
    setRegistrationNotice(null);

    try {
      const mockCallbackUrl = new URL(authCallbackUrl, typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000');
      mockCallbackUrl.searchParams.set('authGrace', '1');

      const result = await signIn('mock-dev', {
        redirect: false,
        callbackUrl: mockCallbackUrl.toString()
      });

      if (result?.url) {
        window.location.assign(result.url);
      } else if (result?.ok) {
        window.location.assign(authCallbackUrl);
      }
    } catch (error) {
      console.error('Mock sign-in failed:', error);
      setRegistrationError(getUserErrorMessage(error, 'Não foi possível entrar com o usuário de teste agora.'));
    }
  };

  useEffect(() => {
    if (!session?.user && typeof window !== 'undefined') {
      const switchAccountRequested = new URLSearchParams(window.location.search).get('switchAccount') === '1';

      if (
        switchAccountRequested &&
        !publicProfileUsername &&
        !professionalProfileUsername &&
        !groupSlug &&
        !autoGoogleSelectTriggeredRef.current
      ) {
        autoGoogleSelectTriggeredRef.current = true;
        void handleGoogleLogin(true);
      }
    }

    if (
      session?.user ||
      publicProfileUsername ||
      professionalProfileUsername ||
      groupSlug
    ) {
      return;
    }
  }, [
    groupSlug,
    handleGoogleLogin,
    professionalProfileUsername,
    publicProfileUsername,
    session?.user,
  ]);

  const getMagicLinkErrorMessage = (error?: string | null) => {
    if (error === 'EmailSignin') {
      return 'Sua conta foi criada, mas não conseguimos enviar o e-mail de confirmação agora. Aguarde alguns minutos e tente entrar com e-mail novamente.';
    }

    return 'Não foi possível enviar o link de acesso. Tente novamente em alguns minutos.';
  };

  const requestMagicLink = async (email: string, isLocalTest = false, preserveNotice = false) => {
    const normalizedEmail = email.trim().toLowerCase();

    if (!normalizedEmail) {
      setRegistrationError('Informe um email para continuar.');
      return;
    }

    setRegistrationError(null);
    if (!preserveNotice) setRegistrationNotice(null);
    setAuthSubmitting(true);

    try {
      const result = await signIn('email', {
        email: normalizedEmail,
        redirect: false,
        callbackUrl: authCallbackUrl,
      });

      if (!result || result.error) {
        setRegistrationError(getMagicLinkErrorMessage(result?.error));
        return;
      }

      const redirected = await resolveDevMagicLink(normalizedEmail);

      if (redirected) {
        setRegistrationNotice('Abrindo o acesso local de teste...');
        return;
      }

      setRegistrationNotice(
        isLocalTest
          ? 'Magic link de teste gerado. Se o redirecionamento não abrir, confira o terminal local.'
          : 'Enviamos o link de confirmação no seu email.',
      );
    } catch (error) {
      console.error('Email sign-in failed:', error);
      setRegistrationError(getMagicLinkErrorMessage());
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleEmailLogin = async (email: string) => {
    await requestMagicLink(email);
  };

  const performPasswordLogin = async (email: string, password: string) => {
    const result = await signIn('credentials', {
      email: email.trim().toLowerCase(),
      password,
      redirect: false,
      callbackUrl: authCallbackUrl,
    });

    if (!result || result.error) {
      return {
        ok: false,
        error: result?.error || 'Não foi possível entrar com email e senha.',
      };
    }

    if (result.url) {
      window.location.assign(result.url);
    } else {
      window.location.assign(pathname === '/login' ? '/home' : pathname || '/home');
    }

    return { ok: true };
  };

  const handlePasswordLogin = async (values: { email: string; password: string }) => {
    setRegistrationError(null);
    setRegistrationNotice(null);
    setAuthSubmitting(true);

    try {
      const result = await performPasswordLogin(values.email, values.password);

      if (!result.ok) {
        setRegistrationError('Email ou senha inválidos.');
      }
    } catch (error) {
      console.error('Credentials sign-in failed:', error);
      setRegistrationError(getUserErrorMessage(error, 'Não foi possível entrar com email e senha.'));
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handlePasswordRegister = async (values: {
    email: string;
    password: string;
    captchaToken?: string;
    captchaAnswer?: string;
    phoneToken?: string;
    inviteCode?: string;
  }) => {
    setRegistrationError(null);
    setRegistrationNotice(null);
    setAuthSubmitting(true);

    try {
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(values),
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        if (response.status === 409 && /telefone/i.test(String(payload?.error ?? ''))) {
          setRegistrationError(sanitizeUserMessage(payload?.error, 'Este telefone já está vinculado a uma conta. Entre com ela.'));
        } else if (response.status === 409) {
          setRegistrationError('Já existe uma conta com este e-mail. Entre com a sua conta ou use "Esqueci minha senha" para definir uma nova senha.');
        } else if (response.status === 429) {
          setRegistrationError('Você fez muitas tentativas de cadastro. Aguarde alguns minutos antes de tentar novamente.');
        } else if (response.status === 503) {
          setRegistrationError('Os novos cadastros estão temporariamente indisponíveis. Tente novamente mais tarde.');
        } else {
          setRegistrationError(sanitizeUserMessage(payload?.error, 'Não foi possível criar a conta.'));
        }
        return;
      }

      setRegistrationNotice(payload?.message ?? 'Conta criada. Enviando confirmação...');
      await requestMagicLink(values.email, false, true);
    } catch (error) {
      console.error('Password registration failed:', error);
      setRegistrationError(getUserErrorMessage(error, 'Não foi possível criar a conta.'));
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleProfileCompletion = async (values: {
    name: string;
    username: string;
    email: string;
    phone: string;
    regionKey: string;
    gender: string;
    age: string;
    timeAbroad: string;
    birthCity: string;
    referralUsername?: string | null;
  }) => {
    setRegistrationError(null);
    setRegistrationNotice(null);
    setSavingProfile(true);

    try {
      const onboardingPayload = {
        ...values,
        referralUsername: values.referralUsername ?? undefined,
      };

      const response = await fetch('/api/onboarding', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(onboardingPayload),
      });

      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        setRegistrationError(sanitizeUserMessage(payload?.error, 'Não foi possível salvar seu perfil.'));
        return;
      }

      setInvitePromptOpen(true);
      await update();
    } catch (error) {
      console.error('Profile completion failed:', error);
      setRegistrationError(getUserErrorMessage(error, 'Não foi possível salvar seu perfil.'));
    } finally {
      setSavingProfile(false);
    }
  };

  // Only hide the app before the first session read. A background session refresh
  // must not unmount the profile wizard, which keeps its answers in local state.
  if (status === 'loading' && !session) {
    return <PageLoader />;
  }

  if (accountDeleted) {
    return null;
  }

  const currentUser = session?.user ? buildCurrentUser(session.user) : null;

  if (pathname === '/profile' && session?.user?.username && !profileEditRequested) {
    return null;
  }

  if (pathname === '/login') {
    return (
      <AuthWorkspace
        referralUsername={referralUsername}
        mode={session?.user?.onboardingCompleted && session?.user?.username ? 'signin' : 'signin'}
        googleEnabled={GOOGLE_AUTH_ENABLED}
        emailEnabled={EMAIL_AUTH_ENABLED}
        passwordEnabled={PASSWORD_AUTH_ENABLED}
        onGoogleLogin={() => handleGoogleLogin(false)}
        onGoogleSelectAccount={() => handleGoogleLogin(true)}
        onEmailLogin={handleEmailLogin}
        onPasswordLogin={handlePasswordLogin}
        onPasswordRegister={handlePasswordRegister}
        mockLoginEnabled={MOCK_LOGIN_ENABLED}
        onMockLogin={handleMockLogin}
        submitting={authSubmitting}
        error={registrationError}
        notice={registrationNotice}
        inviteRequired={inviteRequired}
      />
    );
  }

  if (!session?.user) {
    if (publicProfileUsername || professionalProfileUsername || groupSlug) {
      return <PublicEntry pathname={pathname} />;
    }

    return null;
  }

  // Existing accounts without a confirmed phone are held here until they verify. Admins are
  // exempt so the developer can keep maintaining the app from outside the allowed regions.
  if (phoneVerificationEnabled && !session.user.phoneVerified && sessionRole !== UserRole.ADMIN) {
    return <PhoneVerificationGate onVerified={() => void update()} />;
  }

  if (!session.user.onboardingCompleted || !session.user.username) {
    return (
      <AuthWorkspace
        referralUsername={referralUsername}
        mode="complete-profile"
        googleEnabled={GOOGLE_AUTH_ENABLED}
        emailEnabled={EMAIL_AUTH_ENABLED}
        passwordEnabled={PASSWORD_AUTH_ENABLED}
        onGoogleLogin={() => handleGoogleLogin(false)}
        onGoogleSelectAccount={() => handleGoogleLogin(true)}
        onCompleteProfile={handleProfileCompletion}
        submitting={savingProfile}
        error={registrationError}
        notice={registrationNotice}
        inviteRequired={inviteRequired}
        defaultValues={{
          name: session.user.name || '',
          username: session.user.username || '',
          email: session.user.email || '',
          phone: session.user.phone || '',
          regionKey: session.user.regionKey || '',
          gender: '',
          age: '',
          timeAbroad: '',
          birthCity: '',
        }}
      />
    );
  }

  const effectiveCanUseProfessionalMode =
    canUseProfessionalMode && (Boolean(professionalIdentity) || !professionalProfileLoaded);
  const effectivePersonaMode: PersonaMode =
    effectiveCanUseProfessionalMode && personaMode === 'professional' ? 'professional' : 'personal';

  if (publicProfileUsername || professionalProfileUsername || groupSlug) {
    return (
      <PublicEntry
        pathname={pathname}
        currentUser={currentUser!}
        personaMode={effectivePersonaMode}
        canUseProfessionalMode={canUseProfessionalMode}
        professionalIdentity={professionalIdentity}
        professionalBusinesses={professionalBusinesses}
        onProfessionalBusinessChange={handleProfessionalBusinessChange}
        onPersonaModeChange={handlePersonaModeChange}
        onSignOut={() => signOut({ callbackUrl: '/login?switchAccount=1' })}
      />
    );
  }

  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    return (
      <AppContent
        currentUser={currentUser!}
        pathname={pathname}
        personaMode={personaMode}
        effectivePersonaMode={effectivePersonaMode}
        professionalIdentity={professionalIdentity}
        canUseProfessionalMode={canUseProfessionalMode}
        onPersonaModeChange={handlePersonaModeChange}
      />
    );
  }

  return (
    <>
    <Layout
      user={currentUser!}
      personaMode={effectivePersonaMode}
      canUseProfessionalMode={canUseProfessionalMode}
      professionalIdentity={professionalIdentity}
      professionalBusinesses={professionalBusinesses}
      onProfessionalBusinessChange={handleProfessionalBusinessChange}
      onPersonaModeChange={handlePersonaModeChange}
      onSignOut={() => signOut({ callbackUrl: '/login?switchAccount=1' })}
    >
      <AppContent
        currentUser={currentUser!}
        pathname={pathname}
        personaMode={personaMode}
        effectivePersonaMode={effectivePersonaMode}
        professionalIdentity={professionalIdentity}
        canUseProfessionalMode={canUseProfessionalMode}
        onPersonaModeChange={handlePersonaModeChange}
        initialHomeData={initialHomeData}
        initialCommunityData={initialCommunityData}
        initialBusinessesData={initialBusinessesData}
        initialEventsData={initialEventsData}
        initialJobsData={initialJobsData}
        initialNewsData={initialNewsData}
        initialMarketplaceData={initialMarketplaceData}
        initialProfileData={initialProfileData}
      />
    </Layout>
    <InviteFriendDialog open={invitePromptOpen} onClose={() => setInvitePromptOpen(false)} />
    </>
  );
};

export default App;



