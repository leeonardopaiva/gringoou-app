import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getStoredUserRole } from '@/lib/admin';
import { ADMIN_MFA_COOKIE, ADMIN_MFA_TTL_SECONDS, createAdminMfaToken, hasAdminMfa, isAdminMfaRequired, maskPhone } from '@/lib/admin-mfa';
import { getServerAuthSession } from '@/lib/auth';
import { guardPhoneCodeRequest, phoneSendErrorResponse } from '@/lib/phone-code-guard';
import { checkPhoneVerificationCode, isPhoneVerificationConfigured, sendPhoneVerificationCode, toE164Phone } from '@/lib/phone-verification';
import { prisma } from '@/lib/prisma';
import { buildRateLimitHeaders, consumeRateLimit, getRateLimitKey, getRequestIp } from '@/lib/rate-limit';

export const runtime = 'nodejs';

const bodySchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('start') }),
  z.object({ action: z.literal('check'), code: z.string().trim().regex(/^\d{6}$/) }),
]);

/** Administradores e moderadores: esta rota não passa por requireAdminSession justamente para poder concluir a segunda etapa. */
const getAdmin = async () => {
  const session = await getServerAuthSession();
  if (!session?.user?.id) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) } as const;
  const role = await getStoredUserRole(session.user.id);
  if (role !== 'ADMIN' && role !== 'MODERATOR') return { error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) } as const;
  const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: { id: true, phone: true, phoneVerifiedAt: true } });
  return { userId: session.user.id, phone: user?.phoneVerifiedAt && user.phone ? user.phone : null } as const;
};

const toPhone = (phone: string) => (phone.startsWith('+') ? phone : toE164Phone(phone));

export async function GET() {
  const admin = await getAdmin();
  if ('error' in admin) return admin.error;

  const required = isAdminMfaRequired();
  return NextResponse.json({
    required,
    verified: !required || (await hasAdminMfa(admin.userId)),
    phoneMasked: admin.phone ? maskPhone(admin.phone) : null,
  });
}

export async function POST(request: Request) {
  const admin = await getAdmin();
  if ('error' in admin) return admin.error;
  if (!isAdminMfaRequired()) return NextResponse.json({ ok: true });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Código inválido.' }, { status: 400 });

  if (!isPhoneVerificationConfigured) {
    return NextResponse.json({ error: 'O envio de SMS não está disponível agora.' }, { status: 503 });
  }

  const phone = admin.phone ? toPhone(admin.phone) : null;
  if (!phone) {
    return NextResponse.json(
      { error: 'Sua conta de administrador precisa de um telefone confirmado. Confirme o telefone no seu perfil.' },
      { status: 409 },
    );
  }

  if (parsed.data.action === 'start') {
    const refusal = await guardPhoneCodeRequest({ request, phoneE164: phone, identity: admin.userId });
    if (refusal) return refusal;
    try {
      await sendPhoneVerificationCode({ userId: admin.userId, phoneE164: phone, deviceIp: getRequestIp(request) });
    } catch (error) {
      return phoneSendErrorResponse(error);
    }
    return NextResponse.json({ ok: true, phoneMasked: maskPhone(phone) });
  }

  const rateLimit = await consumeRateLimit({ scope: 'admin:mfa-check', key: getRateLimitKey(request, admin.userId), max: 8, windowMs: 10 * 60 * 1000 });
  if (!rateLimit.allowed) {
    return NextResponse.json({ error: 'Muitas tentativas. Aguarde alguns minutos.' }, { status: 429, headers: buildRateLimitHeaders(rateLimit) });
  }

  let approved = false;
  try {
    approved = await checkPhoneVerificationCode({ userId: admin.userId, phoneE164: phone, code: parsed.data.code });
  } catch (error) {
    console.error('[admin-mfa] falha ao conferir código', error);
    return NextResponse.json({ error: 'Não foi possível conferir o código agora. Tente novamente.' }, { status: 502 });
  }
  if (!approved) return NextResponse.json({ error: 'Código incorreto ou expirado.' }, { status: 400 });

  console.info('[admin-mfa] segunda etapa concluída', { userId: admin.userId });
  const response = NextResponse.json({ ok: true });
  response.cookies.set(ADMIN_MFA_COOKIE, createAdminMfaToken(admin.userId), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: ADMIN_MFA_TTL_SECONDS,
  });
  return response;
}
