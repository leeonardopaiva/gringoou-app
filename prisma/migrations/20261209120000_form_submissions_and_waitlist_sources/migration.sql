-- CreateEnum
CREATE TYPE "FormSubmissionStatus" AS ENUM ('NEW', 'IN_PROGRESS', 'HANDLED', 'SPAM');

-- CreateEnum
CREATE TYPE "FormNotifyStatus" AS ENUM ('PENDING', 'SENT', 'FAILED', 'SKIPPED');

-- AlterTable
ALTER TABLE "WaitlistEntry" ADD COLUMN     "sources" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "FormSubmission" (
    "id" TEXT NOT NULL,
    "formKey" TEXT NOT NULL,
    "source" TEXT,
    "payload" JSONB NOT NULL,
    "email" TEXT,
    "locale" TEXT,
    "consentText" TEXT,
    "consentVersion" TEXT,
    "consentAt" TIMESTAMP(3),
    "ipHash" TEXT,
    "userAgent" TEXT,
    "referrer" TEXT,
    "utm" JSONB,
    "status" "FormSubmissionStatus" NOT NULL DEFAULT 'NEW',
    "notifyStatus" "FormNotifyStatus" NOT NULL DEFAULT 'PENDING',
    "notifyError" TEXT,
    "notifiedAt" TIMESTAMP(3),
    "handledById" TEXT,
    "handledAt" TIMESTAMP(3),
    "note" TEXT,
    "waitlistEntryId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FormSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FormSubmission_formKey_createdAt_idx" ON "FormSubmission"("formKey", "createdAt");

-- CreateIndex
CREATE INDEX "FormSubmission_status_createdAt_idx" ON "FormSubmission"("status", "createdAt");

-- CreateIndex
CREATE INDEX "FormSubmission_notifyStatus_createdAt_idx" ON "FormSubmission"("notifyStatus", "createdAt");

-- CreateIndex
CREATE INDEX "FormSubmission_email_idx" ON "FormSubmission"("email");

-- CreateIndex
CREATE INDEX "FormSubmission_waitlistEntryId_idx" ON "FormSubmission"("waitlistEntryId");

