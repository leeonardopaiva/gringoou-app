import 'server-only';

import { prisma } from '@/lib/prisma';

/**
 * Registra que a pessoa provou ser dona do e-mail (entrando por Google ou pelo link enviado ao e-mail).
 *
 * Se a conta ainda NÃO tinha o e-mail confirmado, quem criou a senha pode ter sido outra pessoa (cadastro feito
 * com o e-mail alheio). Nesse caso a senha antiga é apagada e os acessos ligados a ela são encerrados, para
 * que só o dono do e-mail controle a conta. Conta já confirmada antes mantém a senha.
 */
export async function confirmEmailOwnership(userId: string) {
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { id: userId }, select: { emailVerified: true, passwordHash: true } });
    if (!user) return { found: false as const, passwordCleared: false };

    const wasUnverified = !user.emailVerified;
    await tx.user.update({
      where: { id: userId },
      data: {
        emailVerified: user.emailVerified ?? new Date(),
        emailVerificationRequired: false,
        ...(wasUnverified ? { passwordHash: null } : {}),
      },
    });

    if (wasUnverified) {
      await tx.session.deleteMany({ where: { userId } });
      await tx.passwordResetToken.deleteMany({ where: { userId } });
    }

    return { found: true as const, passwordCleared: wasUnverified && Boolean(user.passwordHash) };
  });
}

/**
 * O e-mail desta entrada foi comprovado? Google (campo email_verified) e link enviado ao e-mail comprovam na hora;
 * senha só vale com o e-mail já confirmado no cadastro. Usado antes de promover alguém a ADMIN por ADMIN_EMAILS.
 */
export async function hasProvenEmail(input: { provider?: string | null; userId: string; googleEmailVerified?: boolean }) {
  if (input.provider === 'google') return input.googleEmailVerified === true;
  if (input.provider === 'email') return true;
  const user = await prisma.user.findUnique({ where: { id: input.userId }, select: { emailVerified: true } });
  return Boolean(user?.emailVerified);
}
