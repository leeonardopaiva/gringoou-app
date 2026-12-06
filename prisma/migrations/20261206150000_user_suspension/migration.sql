-- Bloqueio de usuário pela moderação (aditivo, sem backfill: nulo = ativo).
ALTER TABLE "User" ADD COLUMN "suspendedAt" TIMESTAMP(3),
ADD COLUMN "suspendedReason" TEXT,
ADD COLUMN "suspendedById" TEXT;
