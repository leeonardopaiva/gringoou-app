import * as Sentry from '@sentry/nextjs';

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('./sentry.server.config');
    await import('./lib/zod-messages');

    // Sem Upstash o limite de tentativas vira memória local de cada instância (não segura ataque).
    if (process.env.VERCEL_ENV === 'production' && !(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN)) {
      console.error('[segurança] Upstash não configurado em produção: o limite de tentativas (login, SMS, cadastro) não está protegido de verdade.');
    }
    if (process.env.VERCEL_ENV === 'production' && process.env.ADMIN_MFA_REQUIRED !== 'true') {
      console.warn('[segurança] ADMIN_MFA_REQUIRED desligado: o painel admin não pede a segunda etapa por SMS.');
    }
  }
  if (process.env.NEXT_RUNTIME === 'edge') await import('./sentry.edge.config');
}

export const onRequestError = Sentry.captureRequestError;
