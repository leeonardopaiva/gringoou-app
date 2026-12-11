-- CreateEnum
CREATE TYPE "FeedbackPriority" AS ENUM ('LOW', 'NORMAL', 'HIGH', 'URGENT');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "SuggestionCategory" ADD VALUE 'BUG';
ALTER TYPE "SuggestionCategory" ADD VALUE 'USABILITY';
ALTER TYPE "SuggestionCategory" ADD VALUE 'PERFORMANCE';
ALTER TYPE "SuggestionCategory" ADD VALUE 'DIFFICULTY';
ALTER TYPE "SuggestionCategory" ADD VALUE 'GENERAL';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "SuggestionStatus" ADD VALUE 'IN_PROGRESS';
ALTER TYPE "SuggestionStatus" ADD VALUE 'RESOLVED';
ALTER TYPE "SuggestionStatus" ADD VALUE 'DISMISSED';

-- AlterTable
ALTER TABLE "Suggestion" ADD COLUMN     "assigneeId" TEXT,
ADD COLUMN     "context" JSONB,
ADD COLUMN     "duplicateOfId" TEXT,
ADD COLUMN     "internalNotes" TEXT,
ADD COLUMN     "module" TEXT,
ADD COLUMN     "priority" "FeedbackPriority" NOT NULL DEFAULT 'NORMAL',
ADD COLUMN     "sentryEventId" TEXT,
ADD COLUMN     "sentryIssueId" TEXT,
ADD COLUMN     "title" TEXT;

-- CreateTable
CREATE TABLE "AccessPolicyRevision" (
    "id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "denials" JSONB NOT NULL,
    "changes" JSONB NOT NULL,
    "note" TEXT,
    "actorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccessPolicyRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminAuditLog" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "result" TEXT NOT NULL DEFAULT 'success',
    "reason" TEXT,
    "meta" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IntegrationConfig" (
    "provider" TEXT NOT NULL,
    "active" JSONB,
    "candidate" JSONB,
    "previous" JSONB,
    "disabled" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 0,
    "candidateTestOk" BOOLEAN,
    "lastTestAt" TIMESTAMP(3),
    "lastTestOk" BOOLEAN,
    "lastTestMessage" TEXT,
    "updatedById" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IntegrationConfig_pkey" PRIMARY KEY ("provider")
);

-- CreateIndex
CREATE UNIQUE INDEX "AccessPolicyRevision_version_key" ON "AccessPolicyRevision"("version");

-- CreateIndex
CREATE INDEX "AdminAuditLog_createdAt_idx" ON "AdminAuditLog"("createdAt");

-- CreateIndex
CREATE INDEX "AdminAuditLog_action_createdAt_idx" ON "AdminAuditLog"("action", "createdAt");

-- CreateIndex
CREATE INDEX "AdminAuditLog_actorId_createdAt_idx" ON "AdminAuditLog"("actorId", "createdAt");

-- CreateIndex
CREATE INDEX "Suggestion_sentryIssueId_idx" ON "Suggestion"("sentryIssueId");

