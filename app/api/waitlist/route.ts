import { NextResponse } from 'next/server';
import { breakerBlock } from '@/lib/breakers';
import { prisma } from '@/lib/prisma';
import { buildRateLimitHeaders, consumeRateLimit, getRateLimitKey } from '@/lib/rate-limit';
import { recordFormSubmission } from '@/lib/form-submission';
import { normalizeWaitlistSource, type FormKey } from '@/lib/form-submission-shared';
import { BUSINESS_CONSENT_TEXT, waitlistSchema } from '@/lib/waitlist';
import { LEGAL_VERSION } from '@/lib/legal/company';
import { getContactCaptchaSecret, verifyContactCaptcha } from '@/lib/contact-captcha';
import { isBrazilCountry } from '@/lib/brazil-landing';

export const runtime = 'nodejs';

const SUCCESS_MESSAGE = 'Pronto! Você está na lista. Avisaremos por email assim que liberarmos o seu acesso.';

export async function POST(request: Request) {
  const paused = await breakerBlock('signup.waitlist', { headers: { 'Retry-After': '300' } });
  if (paused) return paused;

  const rateLimit = await consumeRateLimit({
    scope: 'waitlist:create',
    key: getRateLimitKey(request),
    max: 5,
    windowMs: 60 * 60 * 1000,
  });

  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' },
      { status: 429, headers: buildRateLimitHeaders(rateLimit) },
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = waitlistSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Dados inválidos.' },
      { status: 400 },
    );
  }

  // Bot filled the honeypot: pretend success without storing anything.
  if (parsed.data.website) {
    return NextResponse.json({ ok: true, message: SUCCESS_MESSAGE });
  }

  // Origem fixa de cada landing. Valor fora da lista permitida vira "sem origem", sem erro.
  const { email, name, country, business } = parsed.data;
  const source = business ? 'business' : normalizeWaitlistSource((body as { source?: unknown } | null)?.source);
  const formKey: FormKey = source ? `waitlist_${source}` : 'waitlist';

  // Captcha da versão Brasil: obrigatório no cadastro empresarial e em envios feitos do Brasil.
  const { captchaToken, captchaAnswer } = (body ?? {}) as { captchaToken?: unknown; captchaAnswer?: unknown };
  if (business || captchaToken !== undefined || isBrazilCountry(request.headers.get('x-vercel-ip-country'))) {
    if (!getContactCaptchaSecret()) {
      console.error('[waitlist] NEXTAUTH_SECRET ausente em produção (captcha)');
      return NextResponse.json({ error: 'Não foi possível salvar seu cadastro agora. Tente novamente em instantes.' }, { status: 503 });
    }
    if (!verifyContactCaptcha(String(captchaToken ?? ''), String(captchaAnswer ?? ''))) {
      return NextResponse.json({ error: 'Resposta incorreta. Tente a nova soma.', captcha: 'retry' }, { status: 400 });
    }
  }

  // GRAVAR: a entrada da lista (única por e-mail) e a submissão (sempre uma linha nova, nunca descartada) na mesma
  // transação. O mesmo e-mail voltando por outra landing acumula a origem em vez de ser ignorado.
  try {
    await prisma.$transaction(async (tx) => {
      const entry = await tx.waitlistEntry.upsert({
        where: { email },
        create: { email, name, country, sources: source ? [source] : [] },
        update: {},
        select: { id: true },
      });

      // Entradas antigas foram salvas sem nome ou país: completa quando a pessoa volta.
      await tx.waitlistEntry.updateMany({ where: { id: entry.id, name: null }, data: { name } });
      await tx.waitlistEntry.updateMany({ where: { id: entry.id, country: null }, data: { country } });
      if (source) {
        await tx.waitlistEntry.updateMany({ where: { id: entry.id, NOT: { sources: { has: source } } }, data: { sources: { push: source } } });
      }

      await recordFormSubmission(
        {
          formKey,
          source,
          email,
          payload: {
            name,
            country,
            ...(business ? { company: business.company, whatsapp: business.whatsapp, profile: business.profile, segment: business.segment } : {}),
          },
          consent: business ? { text: BUSINESS_CONSENT_TEXT, version: LEGAL_VERSION } : null,
          request,
          notifyStatus: 'SKIPPED',
          waitlistEntryId: entry.id,
        },
        tx,
      );
    });
  } catch (error) {
    console.error('[waitlist] falha ao gravar o cadastro', error);
    return NextResponse.json({ error: 'Não foi possível salvar seu cadastro agora. Tente novamente em instantes.' }, { status: 500 });
  }

  return NextResponse.json({ ok: true, message: SUCCESS_MESSAGE });
}
