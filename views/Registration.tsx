import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Globe, MailCheck, RefreshCcw, Shield } from 'lucide-react';
import { Button, Card, Input } from '@heroui/react';
import FieldErrorMessage from '../components/forms/FieldErrorMessage';
import RegionSelector from '../components/RegionSelector';
import { Logo } from '../components/Layout';
import GoogleIcon from '../components/icons/GoogleIcon';
import { GringoouLogo } from '../components/icons/GringoouLogo';
import { CityAutocomplete } from '../components/ui/CityAutocomplete';
import { ProgressBar } from '../components/ui/ProgressBar';
import PhoneNumberField from '../components/forms/PhoneNumberField';
import { findCountryByIso2, splitPhoneNumber } from '../lib/country-calling-codes';
import { buildInternationalPhone } from '../lib/forms/phone';
import { SignupPhoneStep } from '../components/app/SignupPhoneStep';
import {
  type FieldErrors,
  hasFieldErrors,
  isValidEmail,
  requiredFieldError,
  validatePhoneField,
} from '../lib/forms/validation';
import { getPasswordValidationIssues } from '../lib/forms/password';
import { USERNAME_MIN_LENGTH, normalizeUsernameInput, validateUsernameValue } from '../lib/username';
import { getUserErrorMessage, sanitizeUserMessage } from '@/lib/user-error';
import { useLanguage } from '@/components/i18n/LanguageProvider';

type RegistrationMode = 'signin' | 'complete-profile';

type RegistrationValues = {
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
};

interface RegistrationProps {
  mode: RegistrationMode;
  googleEnabled: boolean;
  emailEnabled: boolean;
  passwordEnabled: boolean;
  onGoogleLogin: () => void;
  onGoogleSelectAccount?: () => void;
  mockLoginEnabled?: boolean;
  onMockLogin?: () => void;
  onEmailLogin?: (email: string) => Promise<void>;
  onPasswordLogin?: (values: { email: string; password: string }) => Promise<void>;
  onPasswordRegister?: (values: {
    email: string;
    password: string;
    captchaToken?: string;
    captchaAnswer?: string;
    phoneToken?: string;
    inviteCode?: string;
  }) => Promise<void>;
  onCompleteProfile?: (values: RegistrationValues) => Promise<void>;
  submitting?: boolean;
  error?: string | null;
  notice?: string | null;
  referralUsername?: string | null;
  defaultValues?: RegistrationValues;
  inviteRequired?: boolean;
}

type RegistrationField =
  | 'email'
  | 'name'
  | 'username'
  | 'phone'
  | 'regionKey'
  | 'gender'
  | 'age'
  | 'timeAbroad'
  | 'birthCity'
  | 'password'
  | 'confirmPassword'
  | 'captchaAnswer';

type PasswordAuthView = 'none' | 'signin' | 'signup' | 'forgot' | 'reset';

const fieldLabel = 'text-xs font-semibold uppercase tracking-wide text-slate-500';
const inputClass =
  'h-14 min-h-14 w-full min-w-0 rounded-full border border-input bg-surface px-5 text-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-200';
const secondaryCardClass = 'border border-slate-200 bg-slate-50 shadow-none';

// Link do e-mail de acesso liberado (?invite=...&email=...): já preenche o e-mail ao qual o convite está preso.
const getInviteEmailFromUrl = () => {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  const email = params.get('email')?.trim() ?? '';
  return params.get('invite') && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : '';
};

const Registration: React.FC<RegistrationProps> = ({
  mode,
  googleEnabled,
  emailEnabled,
  passwordEnabled,
  onGoogleLogin,
  onGoogleSelectAccount,
  mockLoginEnabled = false,
  onMockLogin,
  onEmailLogin,
  onPasswordLogin,
  onPasswordRegister,
  onCompleteProfile,
  submitting = false,
  error,
  notice,
  referralUsername,
  defaultValues,
  inviteRequired = false,
}) => {
  const { tx } = useLanguage();
  const initialPhoneState = splitPhoneNumber(defaultValues?.phone);
  const [formValues, setFormValues] = useState<RegistrationValues>({
    name: defaultValues?.name || '',
    username: defaultValues?.username || '',
    email: defaultValues?.email || '',
    phone: initialPhoneState.localNumber,
    regionKey: defaultValues?.regionKey || '',
    gender: defaultValues?.gender || '',
    age: defaultValues?.age || '',
    timeAbroad: defaultValues?.timeAbroad || '',
    birthCity: defaultValues?.birthCity || '',
  });
  const [selectedCountryIso2, setSelectedCountryIso2] = useState(initialPhoneState.country.iso2);
  const [usernameFeedback, setUsernameFeedback] = useState<string | null>(null);
  const [usernameAvailable, setUsernameAvailable] = useState<boolean | null>(null);
  const [checkingUsername, setCheckingUsername] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<RegistrationField>>({});
  const [passwordAuthView, setPasswordAuthView] = useState<PasswordAuthView>('none');
  // Cadastro que começa pelo telefone: só depois do SMS confirmado aparecem e-mail e senha.
  const phoneFirst = process.env.NEXT_PUBLIC_PHONE_VERIFICATION_ENABLED === 'true';
  const [signupPhone, setSignupPhone] = useState<{ phone: string; token: string } | null>(null);
  const needsSignupPhone = phoneFirst && !signupPhone;
  const [passwordSignIn, setPasswordSignIn] = useState({ email: '', password: '' });
  const [passwordSignUp, setPasswordSignUp] = useState({
    email: '',
    password: '',
    confirmPassword: '',
    captchaAnswer: '',
  });
  const [passwordReset, setPasswordReset] = useState({ email: '', password: '', confirmPassword: '', token: '' });
  const [passwordResetMessage, setPasswordResetMessage] = useState<string | null>(null);
  const [passwordResetHasError, setPasswordResetHasError] = useState(false);
  const [passwordResetLoading, setPasswordResetLoading] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [captchaPrompt, setCaptchaPrompt] = useState('');
  const [captchaToken, setCaptchaToken] = useState('');
  const [loadingCaptcha, setLoadingCaptcha] = useState(false);
  const [inviteCode, setInviteCode] = useState('');
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteValidating, setInviteValidating] = useState(false);
  const [inviteValidated, setInviteValidated] = useState(false);

  const isOnboarding = mode === 'complete-profile';
  const normalizedUsername = normalizeUsernameInput(formValues.username);
  const selectedCountry = findCountryByIso2(selectedCountryIso2);
  const passwordIssues = getPasswordValidationIssues(passwordSignUp.password);
  const showGoogleOnlyAuth = googleEnabled && !emailEnabled && !passwordEnabled;
  const isPasswordRecoveryView = passwordAuthView === 'forgot' || passwordAuthView === 'reset';

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const token = params.get('resetToken');
    const email = params.get('email') || '';
    if (token) {
      setPasswordReset((current) => ({ ...current, token, email }));
      setPasswordAuthView('reset');
    }
    const inviteParam = params.get('invite');
    if (inviteParam) {
      setInviteCode(inviteParam.toUpperCase());
    }
  }, []);

  useEffect(() => {
    const nextPhoneState = splitPhoneNumber(defaultValues?.phone);

    setSelectedCountryIso2(nextPhoneState.country.iso2);
    setFormValues({
      name: defaultValues?.name || '',
      username: defaultValues?.username || '',
      email: defaultValues?.email || getInviteEmailFromUrl(),
      phone: nextPhoneState.localNumber,
      regionKey: defaultValues?.regionKey || '',
      gender: defaultValues?.gender || '',
      age: defaultValues?.age || '',
      timeAbroad: defaultValues?.timeAbroad || '',
      birthCity: defaultValues?.birthCity || '',
    });
  }, [
    defaultValues?.email,
    defaultValues?.name,
    defaultValues?.phone,
    defaultValues?.regionKey,
    defaultValues?.username,
    defaultValues?.gender,
    defaultValues?.age,
    defaultValues?.timeAbroad,
    defaultValues?.birthCity,
  ]);

  useEffect(() => {
    if (!isOnboarding) {
      return;
    }

    if (!formValues.username) {
      setUsernameFeedback(null);
      setUsernameAvailable(null);
      setCheckingUsername(false);
      return;
    }

    const validation = validateUsernameValue(formValues.username);

    if (validation.error) {
      setUsernameFeedback(validation.error);
      setUsernameAvailable(false);
      setCheckingUsername(false);
      return;
    }

    let ignore = false;
    const controller = new AbortController();

    setUsernameAvailable(null);
    setUsernameFeedback(`Validando disponibilidade de @${validation.normalized}...`);
    setCheckingUsername(true);

    const timeoutId = window.setTimeout(async () => {
      try {
        const response = await fetch(
          `/api/usernames/check?username=${encodeURIComponent(validation.normalized)}`,
          {
            cache: 'no-store',
            signal: controller.signal,
          },
        );
        const payload = await response.json().catch(() => null);

        if (ignore) {
          return;
        }

        setUsernameAvailable(Boolean(payload?.available));
        setUsernameFeedback(
          payload?.available
            ? `Nome público disponível: @${payload.username}`
            : payload?.reason ?? 'Não foi possível validar o nome público.',
        );
      } catch (usernameError) {
        if (!ignore) {
          console.error('Failed to validate username:', usernameError);
          setUsernameAvailable(false);
          setUsernameFeedback('Não foi possível validar o nome público agora.');
        }
      } finally {
        if (!ignore) {
          setCheckingUsername(false);
        }
      }
    }, 350);

    return () => {
      ignore = true;
      controller.abort();
      window.clearTimeout(timeoutId);
    };
  }, [formValues.username, isOnboarding]);

  const onboardingBlocked =
    isOnboarding &&
    (!formValues.regionKey ||
      !formValues.gender ||
      !formValues.age ||
      !formValues.timeAbroad ||
      !formValues.birthCity.trim() ||
      checkingUsername ||
      usernameAvailable !== true ||
      normalizedUsername.length < USERNAME_MIN_LENGTH);
  // Lists what still blocks the submit button, so the user is not left guessing.
  const onboardingMissing = isOnboarding
    ? [
        !formValues.regionKey && 'região',
        !formValues.gender && 'gênero',
        !formValues.age && 'idade',
        !formValues.timeAbroad && 'tempo no exterior',
        !formValues.birthCity.trim() && 'cidade natal',
        (normalizedUsername.length < USERNAME_MIN_LENGTH || usernameAvailable === false) &&
          'nome público disponível',
        checkingUsername && 'aguarde a validação do nome público',
      ].filter((item): item is string => Boolean(item))
    : [];
  const onboardingRequiredValues = [
    formValues.name,
    formValues.username,
    formValues.regionKey,
    formValues.gender,
    formValues.age,
    formValues.timeAbroad,
    formValues.birthCity,
  ];
  const onboardingProgress = Math.round(
    (onboardingRequiredValues.filter((value) => value.trim()).length / onboardingRequiredValues.length) * 100,
  );

  const clearFieldError = (field: RegistrationField) => {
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

  const loadCaptcha = async () => {
    if (!passwordEnabled) {
      return;
    }

    setLoadingCaptcha(true);

    try {
      const response = await fetch('/api/auth/captcha', { cache: 'no-store' });
      const payload = await response.json().catch(() => null);

      if (!response.ok || !payload?.prompt || !payload?.token) {
        throw new Error('Não foi possível carregar o captcha.');
      }

      setCaptchaPrompt(payload.prompt);
      setCaptchaToken(payload.token);
    } catch (captchaError) {
      console.error('Failed to load captcha:', captchaError);
      setCaptchaPrompt('');
      setCaptchaToken('');
    } finally {
      setLoadingCaptcha(false);
    }
  };

  useEffect(() => {
    if (!isOnboarding && passwordEnabled && passwordAuthView === 'signup' && !phoneFirst && !captchaToken) {
      void loadCaptcha();
    }
  }, [captchaToken, isOnboarding, passwordAuthView, passwordEnabled, phoneFirst]);

  const openPasswordView = (view: Exclude<PasswordAuthView, 'none'>) => {
    setPasswordAuthView(view);
    setFieldErrors((current) => ({
      ...current,
      email: undefined,
      password: undefined,
      confirmPassword: undefined,
      captchaAnswer: undefined,
    }));

    if (view === 'signup' && !phoneFirst) {
      void loadCaptcha();
    }
  };

  // `optional`: ao ENTRAR (Google, link por e-mail) quem já tem conta não precisa de convite; o servidor só
  // exige o código de quem é novo. Ao CRIAR conta o código é obrigatório, antes de qualquer SMS ou formulário.
  const validateInviteCode = async ({ optional = false }: { optional?: boolean } = {}): Promise<boolean> => {
    if (!inviteRequired) return true;
    if (inviteValidated) return true;
    if (optional && !inviteCode.trim()) return true;

    if (!inviteCode.trim()) {
      setInviteError(tx('Informe o código do convite.'));
      return false;
    }

    setInviteValidating(true);
    setInviteError(null);
    try {
      const response = await fetch('/api/invites/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: inviteCode, email: formValues.email || undefined }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        setInviteError(sanitizeUserMessage(payload?.error, 'Código de convite inválido.'));
        return false;
      }
      setInviteValidated(true);
      return true;
    } catch {
      setInviteError(tx('Não foi possível validar o convite agora.'));
      return false;
    } finally {
      setInviteValidating(false);
    }
  };

  const startSignup = async () => {
    if (!(await validateInviteCode())) return;
    openPasswordView('signup');
  };

  const submitGoogleLogin = async () => {
    const ok = await validateInviteCode({ optional: true });
    if (!ok) return;
    setGoogleSubmitting(true);
    onGoogleLogin();
  };

  const submitGoogleSelectAccount = async () => {
    const ok = await validateInviteCode({ optional: true });
    if (!ok) return;
    setGoogleSubmitting(true);
    if (onGoogleSelectAccount) {
      onGoogleSelectAccount();
      return;
    }

    onGoogleLogin();
  };

  const requestPasswordReset = async () => {
    if (!isValidEmail(passwordReset.email)) { setFieldErrors((current) => ({ ...current, email: 'Informe um email válido.' })); return; }
    setPasswordResetLoading(true); setPasswordResetMessage(null); setPasswordResetHasError(false);
    try {
      const response = await fetch('/api/auth/password-reset/request', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: passwordReset.email }) });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(sanitizeUserMessage(payload?.error, 'Não foi possível solicitar a redefinição.'));
      setPasswordResetMessage(payload.message);
    } catch (resetError) { setPasswordResetHasError(true); setPasswordResetMessage(getUserErrorMessage(resetError, 'Não foi possível solicitar a redefinição.')); }
    finally { setPasswordResetLoading(false); }
  };

  const confirmPasswordReset = async () => {
    const issues = getPasswordValidationIssues(passwordReset.password);
    if (issues.length) { setFieldErrors((current) => ({ ...current, password: issues[0] })); return; }
    if (passwordReset.password !== passwordReset.confirmPassword) { setFieldErrors((current) => ({ ...current, confirmPassword: 'As senhas precisam ser iguais.' })); return; }
    setPasswordResetLoading(true); setPasswordResetMessage(null); setPasswordResetHasError(false);
    try {
      const response = await fetch('/api/auth/password-reset/confirm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: passwordReset.token, password: passwordReset.password }) });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(sanitizeUserMessage(payload?.error, 'Não foi possível redefinir a senha.'));
      setPasswordResetMessage(payload.message); setPasswordAuthView('signin'); setPasswordSignIn((current) => ({ ...current, email: passwordReset.email }));
      window.history.replaceState({}, '', '/login');
    } catch (resetError) { setPasswordResetHasError(true); setPasswordResetMessage(getUserErrorMessage(resetError, 'Não foi possível redefinir a senha.')); }
    finally { setPasswordResetLoading(false); }
  };

  const submitEmailLogin = async (email: string) => {
    const normalizedEmail = email.trim();
    const nextErrors: FieldErrors<RegistrationField> = {};

    if (!normalizedEmail) {
      nextErrors.email = requiredFieldError('seu email');
    } else if (!isValidEmail(normalizedEmail)) {
      nextErrors.email = 'Informe um email valido.';
    }

    setFieldErrors(nextErrors);

    if (hasFieldErrors(nextErrors)) {
      return false;
    }

    const ok = await validateInviteCode({ optional: true });
    if (!ok) return false;

    await onEmailLogin?.(normalizedEmail);
    return true;
  };

  if (!isOnboarding) {
    return (
      <div className="min-h-dvh bg-bg px-4 py-8 sm:px-6 sm:py-12">
        <div className="mx-auto flex min-h-[calc(100dvh-4rem)] max-w-xl items-center justify-center">
          <Card
            variant="default"
            className="w-full overflow-hidden rounded-sheet border border-border bg-surface shadow-sm"
          >
            <Card.Content className="px-6 py-12 sm:px-12 sm:py-14 lg:px-14 lg:py-16">
              <div className="flex flex-col items-center text-center">
                <Link href="/" aria-label={tx('Ir para a página inicial do Gringoou')} className="transition hover:opacity-80">
                  <GringoouLogo size={48} />
                </Link>
                <p className="mt-5 max-w-sm text-sm leading-6 text-slate-500 sm:text-base">
                  {tx('A rede social do imigrante brasileiro.')}
                </p>
              </div>

              {inviteRequired ? (
                <div className="mt-8 w-full max-w-[360px] mx-auto">
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {tx('Código de convite (só para criar conta)')}
                  </label>
                  <Input
                    type="text"
                    placeholder={tx('Ex.: ABC123XYZ789')}
                    value={inviteCode}
                    onChange={(event) => {
                      setInviteCode(event.target.value.toUpperCase());
                      setInviteValidated(false);
                      setInviteError(null);
                    }}
                    aria-invalid={Boolean(inviteError)}
                    className={inputClass}
                  />
                  {inviteError ? <FieldErrorMessage message={inviteError} /> : null}
                  {inviteValidated ? (
                    <p className="mt-1 text-xs font-semibold text-emerald-600">{tx('Convite valido.')}</p>
                  ) : null}
                  <p className="mt-2 text-center text-[11px] leading-4 text-slate-500">
                    {tx('Novas contas estão em fase de convite. Quem já tem conta entra normalmente, sem código.')}
                  </p>
                  <p className="mt-1 text-center text-[11px] text-slate-500">
                    {tx('Ainda não tem convite?')}{' '}
                    <a href="/#lista" className="font-semibold text-brand-600 hover:underline">{tx('Entre na lista de interesse')}</a>
                  </p>
                </div>
              ) : null}

              <div className="mt-10 flex flex-col items-center gap-3">
                {googleEnabled ? (
                  <Button
                    type="button"
                    fullWidth
                    size="lg"
                    variant="ghost"
                    isDisabled={submitting}
                    onPress={submitGoogleLogin}
                    className="inline-flex h-14 w-full max-w-[360px] items-center justify-center rounded-full border border-slate-200 bg-surface px-6 text-base font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
                  >
                    <GoogleIcon size={20} className="mr-2" />
                    {googleSubmitting ? tx('Entrando...') : tx('Continuar com Google')}
                  </Button>
                ) : null}

                {googleEnabled ? (
                  <Button
                    type="button"
                    fullWidth
                    size="lg"
                    variant="ghost"
                    isDisabled={submitting}
                    onPress={submitGoogleSelectAccount}
                    className="inline-flex h-12 w-full max-w-[360px] items-center justify-center rounded-full border border-slate-200 bg-surface px-6 text-sm font-semibold text-slate-700 shadow-none hover:bg-slate-50"
                  >
                    <GoogleIcon size={16} className="mr-2" />
                    {tx('Trocar conta Google')}
                  </Button>
                ) : null}

                <div className="flex w-full max-w-[360px] items-center gap-3">
                  <div aria-hidden="true" className="h-px flex-1 bg-slate-200/25" />
                  <span className="text-xs font-medium text-slate-400">{tx('ou')}</span>
                  <div aria-hidden="true" className="h-px flex-1 bg-slate-200/25" />
                </div>

                {mockLoginEnabled ? (
                  <Button
                    type="button"
                    fullWidth
                    size="lg"
                    variant="ghost"
                    isDisabled={submitting}
                    onPress={onMockLogin}
                    className="h-11 w-full max-w-[360px] rounded-full border border-dashed border-slate-300 bg-surface px-6 text-xs font-semibold text-slate-500 shadow-none hover:bg-slate-50"
                  >
                    {tx('Entrar com usuário de teste')}
                  </Button>
                ) : null}

                <Button
                  type="button"
                  fullWidth
                  size="lg"
                  variant="ghost"
                  onPress={() => openPasswordView('signin')}
                  className="h-14 w-full max-w-[360px] rounded-full border border-slate-200 bg-slate-100 px-6 text-sm font-semibold text-slate-400 shadow-none"
                >
                  {tx('Entrar com senha')}
                </Button>

                {passwordEnabled && passwordAuthView === 'none' ? (
                  <Button
                    type="button"
                    fullWidth
                    size="lg"
                    variant="primary"
                    onPress={() => void startSignup()}
                    className="h-14 w-full max-w-[360px] rounded-full bg-brand-500 px-6 text-base font-semibold text-white shadow-sm"
                  >
                    {tx('Criar minha conta')}
                  </Button>
                ) : null}

                {passwordAuthView === 'signin' ? (
                  <form
                    className="w-full max-w-[360px] space-y-4 pt-4"
                    onSubmit={async (event) => {
                      event.preventDefault();

                      const nextErrors: FieldErrors<RegistrationField> = {};

                      if (!passwordSignIn.email.trim()) {
                        nextErrors.email = requiredFieldError('seu email');
                      } else if (!isValidEmail(passwordSignIn.email)) {
                        nextErrors.email = 'Informe um email valido.';
                      }

                      if (passwordEnabled && !passwordSignIn.password.trim()) {
                        nextErrors.password = requiredFieldError('sua senha');
                      }

                      setFieldErrors(nextErrors);

                      if (hasFieldErrors(nextErrors)) {
                        return;
                      }

                      if (passwordEnabled) {
                        await onPasswordLogin?.({
                          email: passwordSignIn.email,
                          password: passwordSignIn.password,
                        });
                        return;
                      }

                      await submitEmailLogin(passwordSignIn.email);
                    }}
                  >
                    <div className="flex items-center justify-between gap-3 pb-1">
                      <p className="text-lg font-semibold leading-snug text-slate-900">
                        {passwordEnabled ? tx('Entrar com senha') : tx('Entrar com email')}
                      </p>
                      <Button
                        type="button"
                        isIconOnly
                        variant="ghost"
                        onPress={() => setPasswordAuthView('none')}
                        aria-label={tx('Voltar ao login')}
                        className="h-8 w-8 min-w-8 rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      >
                        <ArrowLeft size={17} />
                      </Button>
                    </div>
                    <Input
                      type="email"
                      placeholder={tx('Seu email')}
                      value={passwordSignIn.email}
                      onChange={(event) =>
                        setPasswordSignIn((current) => ({ ...current, email: event.target.value }))
                      }
                      onInput={() => clearFieldError('email')}
                      aria-invalid={Boolean(fieldErrors.email)}
                      className={inputClass}
                    />
                    <FieldErrorMessage message={fieldErrors.email} />

                    {passwordEnabled ? (
                      <>
                        <Input
                          type="password"
                          placeholder={tx('Sua senha')}
                          value={passwordSignIn.password}
                          onChange={(event) =>
                            setPasswordSignIn((current) => ({
                              ...current,
                              password: event.target.value,
                            }))
                          }
                          onInput={() => clearFieldError('password')}
                          aria-invalid={Boolean(fieldErrors.password)}
                          className={inputClass}
                        />
                        <FieldErrorMessage message={fieldErrors.password} />
                        <button type="button" onClick={() => { setPasswordReset((current) => ({ ...current, email: passwordSignIn.email })); setPasswordResetMessage(null); setPasswordResetHasError(false); setPasswordAuthView('forgot'); }} className="block w-full text-right text-xs font-semibold text-brand-500 hover:underline">{tx('Esqueci minha senha')}</button>
                      </>
                    ) : null}

                    <Button
                      type="submit"
                      fullWidth
                      size="lg"
                      variant="primary"
                      isDisabled={submitting}
                      className="h-14 w-full justify-center rounded-full bg-brand-500 px-6 text-base font-semibold text-white shadow-sm"
                    >
                      {submitting ? tx('Entrando...') : passwordEnabled ? tx('Entrar') : tx('Receber link')}
                    </Button>
                    <p className="text-center text-[11px] leading-5 text-slate-500">
                      {tx('Ao se cadastrar, você concorda com nossos')} <a href="/terms" className="font-semibold text-brand-500 hover:underline">{tx('Termos de Uso')}</a> e <a href="/privacy" className="font-semibold text-brand-500 hover:underline">{tx('Política de Privacidade')}</a>.
                    </p>

                    {passwordEnabled ? (
                      <div className="flex items-center justify-center pt-2">
                        <Button
                          type="button"
                          variant="ghost"
                          onPress={() => void startSignup()}
                          className="px-0 text-sm font-semibold text-brand-500"
                        >
                          {tx('Criar conta')}
                        </Button>
                      </div>
                    ) : null}
                  </form>
                ) : null}

                {isPasswordRecoveryView ? (
                  <div className="w-full max-w-[360px] space-y-4 pt-2">
                    <div className="flex items-start justify-between gap-4"><div><p className="text-sm font-bold text-slate-900">{passwordAuthView === 'reset' ? tx('Crie uma nova senha') : tx('Recuperar senha')}</p><p className="mt-1 text-xs leading-5 text-slate-500">{passwordAuthView === 'reset' ? tx('Escolha uma senha forte para sua conta.') : tx('Enviaremos um link seguro para o seu e-mail.')}</p></div><Button type="button" isIconOnly variant="ghost" onPress={() => setPasswordAuthView('signin')} aria-label={tx('Voltar ao login')} className="h-8 w-8 min-w-8 rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700"><ArrowLeft size={17} /></Button></div>
                    {passwordAuthView === 'forgot' ? <Input type="email" placeholder={tx('Seu e-mail')} value={passwordReset.email} onChange={(event) => setPasswordReset((current) => ({ ...current, email: event.target.value }))} className={inputClass} /> : <><Input type="password" placeholder={tx('Nova senha')} value={passwordReset.password} onChange={(event) => setPasswordReset((current) => ({ ...current, password: event.target.value }))} className={inputClass} /><FieldErrorMessage message={fieldErrors.password} /><Input type="password" placeholder={tx('Confirme a nova senha')} value={passwordReset.confirmPassword} onChange={(event) => setPasswordReset((current) => ({ ...current, confirmPassword: event.target.value }))} className={inputClass} /><FieldErrorMessage message={fieldErrors.confirmPassword} /></>}
                    <Button type="button" fullWidth size="lg" variant="primary" isDisabled={passwordResetLoading} onPress={() => void (passwordAuthView === 'reset' ? confirmPasswordReset() : requestPasswordReset())} className="h-14 w-full justify-center rounded-full bg-brand-500 px-6 font-semibold">{passwordResetLoading ? tx('Aguarde...') : passwordAuthView === 'reset' ? tx('Salvar nova senha') : tx('Enviar link de recuperação')}</Button>
                    {passwordResetMessage ? <p className={`px-3 text-center text-xs font-medium leading-5 ${passwordResetHasError ? 'text-red-600' : 'text-brand-600'}`}>{passwordResetMessage}</p> : null}
                  </div>
                ) : null}

                {passwordAuthView === 'signup' && needsSignupPhone ? (
                  <SignupPhoneStep onVerified={setSignupPhone} onBack={() => setPasswordAuthView('none')} />
                ) : null}
{passwordAuthView === 'signup' && !needsSignupPhone ? (
                  <form
                    className="w-full max-w-[360px] space-y-3 pt-2"
                    onSubmit={async (event) => {
                      event.preventDefault();

                      const nextErrors: FieldErrors<RegistrationField> = {};

                      if (!passwordSignUp.email.trim()) {
                        nextErrors.email = requiredFieldError('seu email');
                      } else if (!isValidEmail(passwordSignUp.email)) {
                        nextErrors.email = 'Informe um email valido.';
                      }

                      if (!passwordSignUp.password.trim()) {
                        nextErrors.password = requiredFieldError('uma senha forte');
                      } else if (passwordIssues.length > 0) {
                        nextErrors.password = passwordIssues[0];
                      }

                      if (passwordSignUp.confirmPassword !== passwordSignUp.password) {
                        nextErrors.confirmPassword = 'As senhas precisam ser iguais.';
                      }

                      if (!signupPhone && !passwordSignUp.captchaAnswer.trim()) {
                        nextErrors.captchaAnswer = 'Resolva o calculo de verificação.';
                      }

                      setFieldErrors(nextErrors);

                      if (hasFieldErrors(nextErrors) || (!signupPhone && !captchaToken)) {
                        if (!signupPhone && !captchaToken) {
                          await loadCaptcha();
                        }
                        return;
                      }

                      await onPasswordRegister?.({
                        email: passwordSignUp.email,
                        password: passwordSignUp.password,
                        captchaToken: signupPhone ? undefined : captchaToken,
                        captchaAnswer: signupPhone ? undefined : passwordSignUp.captchaAnswer,
                        phoneToken: signupPhone?.token,
                        inviteCode,
                      });
                      // O desafio vence em 10 minutos: após cada envio, gera um novo e limpa a resposta,
                      // para uma nova tentativa nunca usar um captcha vencido.
                      setPasswordSignUp((current) => ({ ...current, captchaAnswer: '' }));
                      void loadCaptcha();
                    }}
                  >
                    <div className="flex items-center justify-between gap-3 pb-1">
                      <p className="text-sm font-bold text-slate-900">{tx('Criar minha conta')}</p>
                      <Button
                        type="button"
                        isIconOnly
                        variant="ghost"
                        onPress={() => setPasswordAuthView('none')}
                        aria-label={tx('Voltar ao login')}
                        className="h-8 w-8 min-w-8 rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      >
                        <ArrowLeft size={17} />
                      </Button>
                    </div>
                    <Input
                      type="email"
                      placeholder={tx('Seu email')}
                      value={passwordSignUp.email}
                      onChange={(event) =>
                        setPasswordSignUp((current) => ({ ...current, email: event.target.value }))
                      }
                      onInput={() => clearFieldError('email')}
                      aria-invalid={Boolean(fieldErrors.email)}
                      className={inputClass}
                    />
                    <FieldErrorMessage message={fieldErrors.email} />

                    <Input
                      type="password"
                      placeholder={tx('Crie uma senha')}
                      value={passwordSignUp.password}
                      onChange={(event) =>
                        setPasswordSignUp((current) => ({
                          ...current,
                          password: event.target.value,
                        }))
                      }
                      onInput={() => clearFieldError('password')}
                      aria-invalid={Boolean(fieldErrors.password)}
                      className={inputClass}
                    />
                    <FieldErrorMessage message={fieldErrors.password} />

                    <Input
                      type="password"
                      placeholder={tx('Confirmar senha')}
                      value={passwordSignUp.confirmPassword}
                      onChange={(event) =>
                        setPasswordSignUp((current) => ({
                          ...current,
                          confirmPassword: event.target.value,
                        }))
                      }
                      onInput={() => clearFieldError('confirmPassword')}
                      aria-invalid={Boolean(fieldErrors.confirmPassword)}
                      className={inputClass}
                    />
                    <FieldErrorMessage message={fieldErrors.confirmPassword} />

                    {!signupPhone ? (
<>
<div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                      <p className="flex-1 text-sm font-medium text-slate-700">
                        {loadingCaptcha
                          ? tx('Carregando captcha...')
                          : captchaPrompt || tx('Captcha temporariamente indisponível')}
                      </p>
                      <Button
                        type="button"
                        isIconOnly
                        variant="ghost"
                        onPress={() => void loadCaptcha()}
                        aria-label={tx('Gerar novo captcha')}
                        className="text-slate-500"
                      >
                        <RefreshCcw size={16} className={loadingCaptcha ? 'animate-spin' : ''} />
                      </Button>
                    </div>

                    <Input
                      type="text"
                      inputMode="numeric"
                      placeholder={tx('Resultado')}
                      value={passwordSignUp.captchaAnswer}
                      onChange={(event) =>
                        setPasswordSignUp((current) => ({
                          ...current,
                          captchaAnswer: event.target.value,
                        }))
                      }
                      onInput={() => clearFieldError('captchaAnswer')}
                      aria-invalid={Boolean(fieldErrors.captchaAnswer)}
                      className={inputClass}
                    />
                    <FieldErrorMessage message={fieldErrors.captchaAnswer} />
</>
) : null}

                    <Button
                      type="submit"
                      fullWidth
                      size="lg"
                      variant="primary"
                      isDisabled={submitting || loadingCaptcha}
                      className="h-14 w-full justify-center rounded-full bg-brand-500 px-6 text-base font-semibold text-white shadow-sm"
                    >
                      {submitting ? tx('Criando conta...') : tx('Criar conta')}
                    </Button>

                    <div className="flex items-center justify-center pt-2">
                      <Button
                        type="button"
                        variant="ghost"
                        onPress={() => setPasswordAuthView('signin')}
                        className="px-0 text-sm font-semibold text-brand-500"
                      >
                        {tx('Entrar')}
                      </Button>
                    </div>
                  </form>
                ) : null}
              </div>

              <div className="mt-8 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                <a href="/terms" className="transition-colors hover:text-slate-600 hover:underline">
                  {tx('Termos de uso')}
                </a>
                <span className="text-slate-300">•</span>
                <a href="/privacy" className="transition-colors hover:text-slate-600 hover:underline">
                  {tx('Política de Privacidade')}
                </a>
              </div>

              {error && !isPasswordRecoveryView ? <p className="mt-6 text-center text-sm text-red-600">{error}</p> : null}
              {notice ? (
                <div className="mx-auto mt-6 flex w-full max-w-[360px] items-center gap-3 rounded-2xl bg-brand-50 px-4 py-3 text-left ring-1 ring-brand-100">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface text-brand-600"><MailCheck size={18} /></span>
                  <p className="text-sm font-semibold leading-5 text-brand-700">{notice}</p>
                </div>
              ) : null}
            </Card.Content>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-bg px-4 py-6 sm:px-6 lg:py-10">
      <div className="mx-auto flex min-h-[calc(100dvh-3rem)] max-w-lg items-center justify-center">
        <div className="hidden">
          <div className="inline-flex w-fit items-center gap-3 rounded-full border border-white/80 bg-surface/70 px-4 py-2 shadow-sm backdrop-blur">
            <GringoouLogo size={22} />
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              {tx('Gringoou')}
            </span>
          </div>

          <div className="max-w-2xl space-y-4">
            <p className="text-sm font-semibold uppercase tracking-wide text-brand-500">
              {tx('Comunidade brasileira no exterior')}
            </p>
            <h1 className="max-w-xl text-5xl font-black leading-[0.96] tracking-tight text-slate-950">
              {isOnboarding
                ? tx('Complete seu perfil')
                : tx('Entre com um fluxo mais limpo, rápido e confiável')}
            </h1>
            <p className="max-w-xl text-base leading-7 text-slate-600">
              {isOnboarding
                ? tx('Precisamos da sua região para liberar comunidade, negócios e eventos locais.')
                : showGoogleOnlyAuth
                  ? tx('Use o Google para acessar sua conta com menos atrito.')
                  : tx('Use Google, email ou senha com uma interface mais clara e menos genérica.')}
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            {[
              ['Confiável', 'Autenticação com callback local pronta para teste.'],
              ['Mais limpa', 'Hierarquia visual forte, menos ruído e foco no essencial.'],
              ['Mais humana', 'A marca aparece com mais presença, sem cara de template.'],
            ].map(([title, text]) => (
              <Card
                key={title}
                variant="secondary"
                className="border border-white/80 bg-surface/75 shadow-sm backdrop-blur"
              >
                <Card.Content className="space-y-2 p-4">
                  <p className="text-sm font-bold text-slate-900">{title}</p>
                  <p className="text-sm leading-6 text-slate-600">{text}</p>
                </Card.Content>
              </Card>
            ))}
          </div>
        </div>

        <Card
          variant="default"
          className="w-full overflow-hidden rounded-sheet border border-border bg-surface shadow-sm"
        >

          <Card.Content className="relative space-y-7 p-5 sm:p-8">
            <div className="flex justify-center">
              <GringoouLogo size={32} />
            </div>

            <div className="space-y-3 text-center">
              {isOnboarding ? <div className="mx-auto h-1.5 w-24 overflow-hidden rounded-full bg-slate-100"><div className="h-full w-1/3 rounded-full bg-brand-500" /></div> : null}
              <h2 className="text-h2 font-bold tracking-tight text-text">
                {isOnboarding ? tx('Para te conectar melhor, precisamos te conhecer!') : tx('Entre na sua conta')}
              </h2>
              <p className="mx-auto max-w-md text-sm leading-6 text-slate-600">
                {isOnboarding
                  ? tx('Precisamos da sua região para liberar comunidade, negócios e eventos locais.')
                  : showGoogleOnlyAuth
                    ? tx('Use o Google para acessar sua conta.')
                    : tx('Use e-mail, Google ou senha para acessar sua conta.')}
              </p>
              {referralUsername ? (
                <div className="mx-auto inline-flex rounded-full border border-blue-100 bg-blue-50 px-4 py-2 text-xs font-semibold text-blue-700">
                  {tx('Você está entrando pelo link de @')}{normalizeUsernameInput(referralUsername)}
                </div>
              ) : null}
            </div>

            {!isOnboarding ? (
              <div className="space-y-6">
                {googleEnabled ? (
                  <Button
                    type="button"
                    fullWidth
                    size="lg"
                    variant="primary"
                    isDisabled={submitting}
                    onPress={submitGoogleLogin}
                    className="rounded-full bg-brand-500 font-semibold shadow-sm"
                  >
                    {googleSubmitting ? tx('Entrando...') : tx('Continuar com Google')}
                  </Button>
                ) : null}

                <div className="flex items-center gap-3">
                  <div aria-hidden="true" className="h-px flex-1 bg-slate-200/25" />
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    {tx('ou')}
                  </span>
                  <div aria-hidden="true" className="h-px flex-1 bg-slate-200/25" />
                </div>

                {emailEnabled ? (
                  <form
                    className="space-y-4"
                    onSubmit={async (event) => {
                      event.preventDefault();

                      const nextErrors: FieldErrors<RegistrationField> = {};

                      if (!formValues.email.trim()) {
                        nextErrors.email = requiredFieldError('seu email');
                      } else if (!isValidEmail(formValues.email)) {
                        nextErrors.email = 'Informe um email valido.';
                      }

                      setFieldErrors(nextErrors);

                      if (hasFieldErrors(nextErrors)) {
                        return;
                      }

                      await onEmailLogin?.(formValues.email);
                    }}
                  >
                    <div className="space-y-2">
                      <p className={fieldLabel}>{tx('Email')}</p>
                      <Input
                        required
                        type="email"
                        placeholder={tx('Seu melhor e-mail')}
                        value={formValues.email}
                        onChange={(event) =>
                          setFormValues((current) => ({ ...current, email: event.target.value }))
                        }
                        onInput={() => clearFieldError('email')}
                        aria-invalid={Boolean(fieldErrors.email)}
                        className={inputClass}
                      />
                      <FieldErrorMessage message={fieldErrors.email} />
                    </div>
                    <Button
                      type="submit"
                      fullWidth
                      size="lg"
                      variant="outline"
                      isDisabled={submitting}
                      className="rounded-2xl border-slate-200 bg-scrim font-semibold text-white shadow-none hover:bg-scrim-2"
                    >
                      {submitting ? tx('Enviando link...') : tx('Continuar com email')}
                    </Button>
                  </form>
                ) : null}

                {passwordEnabled ? (
                  <div className="space-y-4">
                    {passwordAuthView === 'none' ? (
                      <div className="grid gap-3">
                        <Button
                          type="button"
                          fullWidth
                          size="lg"
                          variant="outline"
                          onPress={() => openPasswordView('signin')}
                          className="rounded-2xl border-slate-200 bg-surface font-semibold text-slate-900 shadow-sm"
                        >
                          {tx('Entrar com email e senha')}
                        </Button>
                        <Button
                          type="button"
                          fullWidth
                          size="lg"
                          variant="secondary"
                          onPress={() => void startSignup()}
                          className="rounded-2xl border border-slate-200 bg-slate-50 font-semibold text-slate-900 shadow-none"
                        >
                          {tx('Criar conta por email e senha')}
                        </Button>
                        <p className="px-2 text-center text-xs leading-6 text-slate-500">
                          {tx('Após o cadastro, enviaremos um link para confirmar seu email.')}
                        </p>
                      </div>
                    ) : null}

                    {passwordAuthView === 'signin' ? (
                      <form
                        className="w-full space-y-4"
                        onSubmit={async (event) => {
                          event.preventDefault();

                          const nextErrors: FieldErrors<RegistrationField> = {};

                          if (!passwordSignIn.email.trim()) {
                            nextErrors.email = requiredFieldError('seu email');
                          } else if (!isValidEmail(passwordSignIn.email)) {
                            nextErrors.email = 'Informe um email valido.';
                          }

                          if (!passwordSignIn.password.trim()) {
                            nextErrors.password = requiredFieldError('sua senha');
                          }

                          setFieldErrors(nextErrors);

                          if (hasFieldErrors(nextErrors)) {
                            return;
                          }

                          await onPasswordLogin?.({
                            email: passwordSignIn.email,
                            password: passwordSignIn.password,
                          });
                        }}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <p className="text-sm font-bold text-slate-900">{tx('Entrar com senha')}</p>
                            <p className="text-xs text-slate-500">
                              {tx('Use sua conta temporária de email e senha.')}
                            </p>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onPress={() => setPasswordAuthView('none')}
                            className="text-slate-500"
                          >
                            {tx('Voltar')}
                          </Button>
                        </div>

                        <div className="space-y-2">
                          <p className={fieldLabel}>{tx('Email')}</p>
                          <Input
                            type="email"
                            placeholder={tx('Seu e-mail')}
                            value={passwordSignIn.email}
                            onChange={(event) =>
                              setPasswordSignIn((current) => ({ ...current, email: event.target.value }))
                            }
                            onInput={() => clearFieldError('email')}
                            aria-invalid={Boolean(fieldErrors.email)}
                            className={inputClass}
                          />
                          <FieldErrorMessage message={fieldErrors.email} />
                        </div>

                        <div className="space-y-2">
                          <p className={fieldLabel}>{tx('Senha')}</p>
                          <Input
                            type="password"
                            placeholder={tx('Sua senha')}
                            value={passwordSignIn.password}
                            onChange={(event) =>
                              setPasswordSignIn((current) => ({
                                ...current,
                                password: event.target.value,
                              }))
                            }
                            onInput={() => clearFieldError('password')}
                            aria-invalid={Boolean(fieldErrors.password)}
                            className={inputClass}
                          />
                          <FieldErrorMessage message={fieldErrors.password} />
                        </div>

                        <button type="button" onClick={() => { setPasswordReset((current) => ({ ...current, email: passwordSignIn.email })); setPasswordResetMessage(null); setPasswordResetHasError(false); setPasswordAuthView('forgot'); }} className="block w-full text-right text-xs font-semibold text-brand-500 hover:underline">{tx('Esqueci minha senha')}</button>

                        <Button
                          type="submit"
                          fullWidth
                          size="lg"
                          variant="primary"
                          isDisabled={submitting}
                   className="rounded-full bg-brand-500 font-semibold shadow-sm"
                        >
                          {submitting ? tx('Entrando...') : tx('Entrar com email e senha')}
                        </Button>
                        <p className="text-center text-[11px] leading-5 text-slate-500">
                          {tx('Ao se cadastrar, você concorda com nossos')} <a href="/terms" className="font-semibold text-brand-500 hover:underline">{tx('Termos de Uso')}</a> e <a href="/privacy" className="font-semibold text-brand-500 hover:underline">{tx('Política de Privacidade')}</a>.
                        </p>
                      </form>
                    ) : null}

                    {isPasswordRecoveryView ? (
                      <div className="space-y-4">
                        <div className="flex items-start justify-between gap-3"><div><p className="text-sm font-bold text-slate-900">{passwordAuthView === 'reset' ? tx('Crie uma nova senha') : tx('Recuperar senha')}</p><p className="mt-1 text-xs text-slate-500">{passwordAuthView === 'reset' ? tx('Escolha uma senha forte para sua conta.') : tx('Enviaremos um link seguro para o seu e-mail.')}</p></div><Button type="button" isIconOnly variant="ghost" onPress={() => setPasswordAuthView('signin')} aria-label={tx('Voltar ao login')} className="h-8 w-8 min-w-8 rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700"><ArrowLeft size={17} /></Button></div>
                        {passwordAuthView === 'forgot' ? <Input type="email" placeholder={tx('Seu e-mail')} value={passwordReset.email} onChange={(event) => setPasswordReset((current) => ({ ...current, email: event.target.value }))} className={inputClass} /> : <><Input type="password" placeholder={tx('Nova senha')} value={passwordReset.password} onChange={(event) => setPasswordReset((current) => ({ ...current, password: event.target.value }))} className={inputClass} /><FieldErrorMessage message={fieldErrors.password} /><Input type="password" placeholder={tx('Confirme a nova senha')} value={passwordReset.confirmPassword} onChange={(event) => setPasswordReset((current) => ({ ...current, confirmPassword: event.target.value }))} className={inputClass} /><FieldErrorMessage message={fieldErrors.confirmPassword} /></>}
                        <Button type="button" fullWidth size="lg" variant="primary" isDisabled={passwordResetLoading} onPress={() => void (passwordAuthView === 'reset' ? confirmPasswordReset() : requestPasswordReset())} className="h-14 w-full justify-center rounded-full bg-brand-500 px-6 font-semibold">{passwordResetLoading ? tx('Aguarde...') : passwordAuthView === 'reset' ? tx('Salvar nova senha') : tx('Enviar link de recuperação')}</Button>
                        {passwordResetMessage ? <p className={`px-3 text-center text-xs font-medium leading-5 ${passwordResetHasError ? 'text-red-600' : 'text-brand-600'}`}>{passwordResetMessage}</p> : null}
                      </div>
                    ) : null}

                    {passwordAuthView === 'signup' && needsSignupPhone ? (
                      <SignupPhoneStep onVerified={setSignupPhone} onBack={() => setPasswordAuthView('none')} />
                ) : null}
{passwordAuthView === 'signup' && !needsSignupPhone ? (
                      <form
                        className="space-y-4"
                        onSubmit={async (event) => {
                          event.preventDefault();

                          const nextErrors: FieldErrors<RegistrationField> = {};

                          if (!passwordSignUp.email.trim()) {
                            nextErrors.email = requiredFieldError('seu email');
                          } else if (!isValidEmail(passwordSignUp.email)) {
                            nextErrors.email = 'Informe um email valido.';
                          }

                          if (!passwordSignUp.password.trim()) {
                            nextErrors.password = requiredFieldError('uma senha forte');
                          } else if (passwordIssues.length > 0) {
                            nextErrors.password = passwordIssues[0];
                          }

                          if (passwordSignUp.confirmPassword !== passwordSignUp.password) {
                            nextErrors.confirmPassword = 'As senhas precisam ser iguais.';
                          }

                          if (!signupPhone && !passwordSignUp.captchaAnswer.trim()) {
                            nextErrors.captchaAnswer = 'Resolva o calculo de verificação.';
                          }

                          setFieldErrors(nextErrors);

                          if (hasFieldErrors(nextErrors) || (!signupPhone && !captchaToken)) {
                            if (!signupPhone && !captchaToken) {
                              await loadCaptcha();
                            }
                            return;
                          }

                          await onPasswordRegister?.({
                            email: passwordSignUp.email,
                            password: passwordSignUp.password,
                            captchaToken: signupPhone ? undefined : captchaToken,
                            captchaAnswer: signupPhone ? undefined : passwordSignUp.captchaAnswer,
                            phoneToken: signupPhone?.token,
                            inviteCode,
                          });
                        }}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <p className="text-sm font-bold text-slate-900">{tx('Criar sua conta')}</p>
                            <p className="text-xs text-slate-500">
                              {tx('Cadastro por email e senha sem verificação por email.')}
                            </p>
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onPress={() => setPasswordAuthView('none')}
                            className="text-slate-500"
                          >
                            {tx('Voltar')}
                          </Button>
                        </div>

                        <Card variant="secondary" className={`${secondaryCardClass} border-amber-100 bg-amber-50`}>
                          <Card.Content className="p-4 text-xs leading-6 text-amber-800">
                            {tx('Após o cadastro, confirme seu email pelo link antes de entrar com a senha.')}
                          </Card.Content>
                        </Card>

                        <div className="space-y-2">
                          <p className={fieldLabel}>{tx('Email')}</p>
                          <Input
                            type="email"
                            placeholder={tx('Seu e-mail')}
                            value={passwordSignUp.email}
                            onChange={(event) =>
                              setPasswordSignUp((current) => ({ ...current, email: event.target.value }))
                            }
                            onInput={() => clearFieldError('email')}
                            aria-invalid={Boolean(fieldErrors.email)}
                            className={inputClass}
                          />
                          <FieldErrorMessage message={fieldErrors.email} />
                        </div>

                        <div className="space-y-2">
                          <p className={fieldLabel}>{tx('Senha')}</p>
                          <Input
                            type="password"
                            placeholder={tx('Crie uma senha')}
                            value={passwordSignUp.password}
                            onChange={(event) =>
                              setPasswordSignUp((current) => ({
                                ...current,
                                password: event.target.value,
                              }))
                            }
                            onInput={() => clearFieldError('password')}
                            aria-invalid={Boolean(fieldErrors.password)}
                            className={inputClass}
                          />
                          <FieldErrorMessage message={fieldErrors.password} />
                        </div>

                        {passwordSignUp.password ? (
                          <Card variant="secondary" className={`${secondaryCardClass} border-slate-200`}>
                            <Card.Content className="p-4 text-xs leading-6 text-slate-600">
                              {passwordIssues.length === 0 ? (
                                <p className="font-semibold text-emerald-700">{tx('Senha forte.')}</p>
                              ) : (
                                <div className="space-y-1">
                                  {passwordIssues.map((issue) => (
                                    <p key={issue}>{issue}</p>
                                  ))}
                                </div>
                              )}
                            </Card.Content>
                          </Card>
                        ) : null}

                        <div className="space-y-2">
                          <p className={fieldLabel}>{tx('Confirmar senha')}</p>
                          <Input
                            type="password"
                            placeholder={tx('Confirme sua senha')}
                            value={passwordSignUp.confirmPassword}
                            onChange={(event) =>
                              setPasswordSignUp((current) => ({
                                ...current,
                                confirmPassword: event.target.value,
                              }))
                            }
                            onInput={() => clearFieldError('confirmPassword')}
                            aria-invalid={Boolean(fieldErrors.confirmPassword)}
                            className={inputClass}
                          />
                          <FieldErrorMessage message={fieldErrors.confirmPassword} />
                        </div>

                        {!signupPhone ? (
<>
<Card variant="secondary" className={`${secondaryCardClass} border-slate-200`}>
                          <Card.Content className="space-y-4 p-4">
                            <div className="flex items-center justify-between gap-3">
                              <p className="text-sm font-semibold text-slate-700">
                                {loadingCaptcha
                                  ? tx('Carregando captcha...')
                                  : captchaPrompt || tx('Captcha temporariamente indisponível')}
                              </p>
                              <Button
                                type="button"
                                isIconOnly
                                variant="ghost"
                                onPress={() => void loadCaptcha()}
                                aria-label={tx('Gerar novo captcha')}
                                className="text-slate-500"
                              >
                                <RefreshCcw size={16} className={loadingCaptcha ? 'animate-spin' : ''} />
                              </Button>
                            </div>
                            <div className="space-y-2">
                              <p className={fieldLabel}>{tx('Resultado')}</p>
                              <Input
                                type="text"
                                inputMode="numeric"
                                placeholder={tx('Resultado')}
                                value={passwordSignUp.captchaAnswer}
                                onChange={(event) =>
                                  setPasswordSignUp((current) => ({
                                    ...current,
                                    captchaAnswer: event.target.value,
                                  }))
                                }
                                onInput={() => clearFieldError('captchaAnswer')}
                                aria-invalid={Boolean(fieldErrors.captchaAnswer)}
                                className={inputClass}
                              />
                              <FieldErrorMessage message={fieldErrors.captchaAnswer} />
                            </div>
                          </Card.Content>
                        </Card>
</>
) : null}

                        <Button
                          type="submit"
                          fullWidth
                          size="lg"
                          variant="primary"
                          isDisabled={submitting || loadingCaptcha}
                          className="rounded-full bg-brand-500 font-semibold shadow-sm"
                        >
                          {submitting ? tx('Criando conta...') : tx('Criar conta com email')}
                        </Button>
                      </form>
                    ) : null}
                  </div>
                ) : null}

                <Card variant="secondary" className={`${secondaryCardClass} border-slate-200`}>
                  <Card.Content className="p-4 text-center text-xs leading-6 text-slate-500">
                    {showGoogleOnlyAuth
                      ? tx('Google cria ou reutiliza sua conta automaticamente.')
                      : emailEnabled
                        ? tx('Email envia um magic link. Google cria ou reutiliza sua conta automaticamente.')
                        : tx('Google ou email e senha liberam o acesso, e o perfil é concluído no próximo passo.')}
                  </Card.Content>
                </Card>
              </div>
            ) : (
              <form
                className="mx-auto w-full max-w-[460px] space-y-5"
                onSubmit={async (event) => {
                  event.preventDefault();

                  const nextErrors: FieldErrors<RegistrationField> = {};

                  if (!formValues.name.trim()) {
                    nextErrors.name = requiredFieldError('seu nome');
                  }

                  if (!formValues.username.trim()) {
                    nextErrors.username = requiredFieldError('seu nome público');
                  } else if (usernameAvailable !== true) {
                    nextErrors.username = usernameFeedback || 'Escolha um nome público disponível.';
                  }

                  if (!formValues.regionKey.trim()) {
                    nextErrors.regionKey = requiredFieldError('uma região');
                  }

                  if (!formValues.gender) nextErrors.gender = requiredFieldError('seu gênero');
                  const parsedAge = Number(formValues.age);
                  if (!formValues.age) nextErrors.age = requiredFieldError('sua idade');
                  else if (!Number.isInteger(parsedAge) || parsedAge < 18 || parsedAge > 120) nextErrors.age = 'Informe uma idade entre 18 e 120 anos.';
                  if (!formValues.timeAbroad) nextErrors.timeAbroad = requiredFieldError('seu tempo no exterior');
                  if (formValues.birthCity.trim().length < 2) nextErrors.birthCity = requiredFieldError('sua cidade natal');

                  const phoneError = validatePhoneField(formValues.phone, 'O telefone');

                  if (phoneError) {
                    nextErrors.phone = phoneError;
                  }

                  setFieldErrors(nextErrors);

                  if (hasFieldErrors(nextErrors)) {
                    return;
                  }

                  await onCompleteProfile?.({
                    ...formValues,
                    phone: buildInternationalPhone(selectedCountry.iso2, formValues.phone),
                    referralUsername,
                  });
                }}
              >
                <ProgressBar value={onboardingProgress} label={tx('Conclusão do perfil')} className="sticky top-0 z-20 -mx-1 rounded-2xl bg-surface/95 p-3 backdrop-blur" />
                <div className="space-y-4">
                  <div className="space-y-2">
                    <p className={fieldLabel}>{tx('Nome completo')}</p>
                    <Input
                      required
                      type="text"
                      placeholder={tx('Nome completo')}
                      value={formValues.name}
                      onChange={(event) =>
                        setFormValues((current) => ({ ...current, name: event.target.value }))
                      }
                      onInput={() => clearFieldError('name')}
                      aria-invalid={Boolean(fieldErrors.name)}
                      className={inputClass}
                    />
                    <FieldErrorMessage message={fieldErrors.name} />
                  </div>

                  <div className="space-y-2">
                    <p className={fieldLabel}>{tx('Nome público')}</p>
                    <Input
                      required
                      type="text"
                      placeholder={tx('Nome público (ex: joao-em-boston)')}
                      value={formValues.username}
                      onChange={(event) =>
                        setFormValues((current) => ({
                          ...current,
                          username: normalizeUsernameInput(event.target.value),
                        }))
                      }
                      onInput={() => clearFieldError('username')}
                      aria-invalid={Boolean(fieldErrors.username)}
                      className={inputClass}
                    />
                    <p className="px-1 text-[11px] leading-5 text-slate-500">
                      {tx('Esse nome vai identificar seu perfil público e futuros links como')}{' '}
                      <span className="font-semibold text-slate-700">
                        {'gringoou.com/'}{normalizedUsername || 'joao'}
                      </span>
                    </p>
                    {usernameFeedback ? (
                      <Card
                        variant="secondary"
                        className={`shadow-none ${
                          usernameAvailable
                            ? 'border-emerald-100 bg-emerald-50'
                            : 'border-amber-100 bg-amber-50'
                        }`}
                      >
                        <Card.Content
                          className={`p-4 text-sm font-medium ${
                            usernameAvailable ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {checkingUsername ? tx('Validando nome público...') : usernameFeedback}
                        </Card.Content>
                      </Card>
                    ) : null}
                    <FieldErrorMessage
                      message={
                        fieldErrors.username && fieldErrors.username !== usernameFeedback
                          ? fieldErrors.username
                          : null
                      }
                    />
                  </div>

                  <div className="space-y-2">
                    <PhoneNumberField
                      countryIso2={selectedCountryIso2}
                      onCountryChange={(iso2) => {
                        setSelectedCountryIso2(iso2);
                        clearFieldError('phone');
                      }}
                      value={formValues.phone}
                      onValueChange={(phone) => setFormValues((current) => ({ ...current, phone }))}
                      onInteract={() => clearFieldError('phone')}
                      placeholder={tx('WhatsApp')}
                      invalid={Boolean(fieldErrors.phone)}
                    />
                    <FieldErrorMessage message={fieldErrors.phone} />
                    <p className="px-1 text-[11px] leading-5 text-slate-500">
                      {tx('O número será salvo com código internacional (')}{selectedCountry.dialCode}).
                    </p>
                  </div>

                  <div className="space-y-2">
                    <p className={fieldLabel}>{tx('Email')}</p>
                    <Input
                      required
                      type="email"
                      placeholder={tx('Seu melhor e-mail')}
                      value={formValues.email}
                      disabled
                      className="h-14 w-full rounded-2xl border border-slate-200 bg-slate-100 px-5 text-sm text-slate-500 shadow-sm placeholder:text-slate-400"
                    />
                  </div>

                  <RegionSelector
                    value={formValues.regionKey}
                    citySearch
                    label={tx('Cidade atual')}
                    autoDetect
                    onChange={(region) => {
                      clearFieldError('regionKey');
                      setFormValues((current) => ({
                        ...current,
                        regionKey: region.key,
                      }));
                    }}
                    hint={
                      formValues.regionKey
                        ? tx('Sua região inicial foi sugerida pela geolocalização, mas você pode trocar.')
                        : tx('Busque sua cidade ou escolha uma região para receber conteúdo local.')
                    }
                  />
                  <FieldErrorMessage message={fieldErrors.regionKey} />

                  <div className="space-y-4">
                    <div className="space-y-2">
                      <p className={fieldLabel}>{tx('Gênero')}</p>
                      <select
                        value={formValues.gender}
                        onChange={(event) => {
                          clearFieldError('gender');
                          setFormValues((current) => ({ ...current, gender: event.target.value }));
                        }}
                        aria-invalid={Boolean(fieldErrors.gender)}
                        className={inputClass}
                      >
                        <option value="">{tx('Selecione')}</option>
                        <option value="MALE">{tx('Masculino')}</option>
                        <option value="FEMALE">{tx('Feminino')}</option>
                        <option value="OTHER">{tx('Outro')}</option>
                        <option value="PREFER_NOT_TO_SAY">{tx('Prefiro não informar')}</option>
                      </select>
                      <FieldErrorMessage message={fieldErrors.gender} />
                    </div>
                    <div className="space-y-2">
                      <p className={fieldLabel}>{tx('Idade')}</p>
                      <Input
                        type="number"
                        min={18}
                        max={120}
                        value={formValues.age}
                        onChange={(event) => {
                          clearFieldError('age');
                          setFormValues((current) => ({ ...current, age: event.target.value }));
                        }}
                        aria-invalid={Boolean(fieldErrors.age)}
                        className={inputClass}
                      />
                      <FieldErrorMessage message={fieldErrors.age} />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <p className={fieldLabel}>{tx('Tempo no exterior')}</p>
                    <select
                      value={formValues.timeAbroad}
                      onChange={(event) => {
                        clearFieldError('timeAbroad');
                        setFormValues((current) => ({ ...current, timeAbroad: event.target.value }));
                      }}
                      aria-invalid={Boolean(fieldErrors.timeAbroad)}
                      className={inputClass}
                    >
                      <option value="">{tx('Selecione')}</option>
                      <option value="LESS_THAN_ONE_YEAR">{tx('Menos de 1 ano')}</option>
                      <option value="ONE_TO_THREE_YEARS">{tx('1 a 3 anos')}</option>
                      <option value="THREE_TO_FIVE_YEARS">{tx('3 a 5 anos')}</option>
                      <option value="MORE_THAN_FIVE_YEARS">{tx('Mais de 5 anos')}</option>
                    </select>
                    <FieldErrorMessage message={fieldErrors.timeAbroad} />
                  </div>

                  <div className="space-y-2">
                    <p className={fieldLabel}>{tx('Cidade onde nasceu')}</p>
                    <CityAutocomplete
                      value={formValues.birthCity}
                      scope="world"
                      placeholder={tx('Digite sua cidade natal (qualquer país)')}
                      error={fieldErrors.birthCity}
                      onChange={(birthCity) => {
                        clearFieldError('birthCity');
                        setFormValues((current) => ({ ...current, birthCity }));
                      }}
                    />
                  </div>
                </div>

                {onboardingBlocked && onboardingMissing.length > 0 && (
                  <p className="px-2 text-center text-[12px] font-semibold text-amber-700">
                    {tx('Falta preencher:')} {onboardingMissing.join(', ')}.
                  </p>
                )}
                <Button
                  type="submit"
                  fullWidth
                  size="lg"
                  variant="primary"
                  isDisabled={submitting || onboardingBlocked}
                  className="h-14 w-full justify-center rounded-full bg-brand-500 px-6 text-base font-semibold text-white shadow-sm"
                >
                  {submitting
                    ? tx('Salvando...')
                    : checkingUsername
                      ? tx('Validando nome...')
                       : tx('Continuar')}
                </Button>
                <p className="px-2 text-center text-[11px] leading-5 text-slate-500">
                  {tx('Ao se cadastrar, você concorda com nossos')}{' '}
                  <a href="/terms" className="font-semibold text-brand-500 hover:underline">{tx('Termos de Uso')}</a>
                  {' '}e{' '}
                  <a href="/privacy" className="font-semibold text-brand-500 hover:underline">{tx('Política de Privacidade')}</a>.
                </p>
              </form>
            )}

            {error && !isPasswordRecoveryView ? (
              <Card variant="secondary" className="border border-red-100 bg-red-50 shadow-none">
                <Card.Content className="p-4 text-sm font-medium text-red-600">{error}</Card.Content>
              </Card>
            ) : null}

            {notice ? (
              <div className="flex items-center gap-3 rounded-2xl bg-brand-50 px-4 py-3 ring-1 ring-brand-100">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface text-brand-600"><MailCheck size={18} /></span>
                <p className="text-sm font-semibold leading-5 text-brand-700">{notice}</p>
              </div>
            ) : null}

            <Card variant="secondary" className={`${secondaryCardClass} border-slate-200`}>
              <Card.Content className="flex items-center gap-3 p-4">
                <Shield size={18} className="flex-shrink-0 text-brand-500" />
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  {tx('Ambiente seguro, com autenticação e conteúdo local.')}
                </p>
              </Card.Content>
            </Card>
          </Card.Content>
        </Card>
      </div>
    </div>
  );
};

export default Registration;
