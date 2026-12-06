-- Permanent financial record of confirmed ad payments.
-- It has NO foreign keys on purpose: deleting a campaign, an ads account, a business or a user never removes it.
CREATE TABLE "public"."PaymentRecord" (
    "id" TEXT NOT NULL,
    "adPaymentId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "providerSessionId" TEXT,
    "providerPaymentId" TEXT,
    "mode" TEXT NOT NULL,
    "status" "public"."AdPaymentStatus" NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "paidAt" TIMESTAMP(3),
    "refundedAt" TIMESTAMP(3),
    "campaignName" TEXT,
    "adAccountId" TEXT,
    "adAccountName" TEXT,
    "payerName" TEXT,
    "payerEmail" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentRecord_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PaymentRecord_adPaymentId_key" ON "public"."PaymentRecord"("adPaymentId");
CREATE INDEX "PaymentRecord_providerSessionId_idx" ON "public"."PaymentRecord"("providerSessionId");
CREATE INDEX "PaymentRecord_providerPaymentId_idx" ON "public"."PaymentRecord"("providerPaymentId");
CREATE INDEX "PaymentRecord_mode_paidAt_idx" ON "public"."PaymentRecord"("mode", "paidAt");

-- Backfill from the payments that already exist (paid or refunded, not courtesy). Idempotent.
-- Checkout sessions say their mode in the id; payment intents (pi_) are resolved later by the reconcile script.
INSERT INTO "public"."PaymentRecord" (
    "id", "adPaymentId", "provider", "providerSessionId", "providerPaymentId", "mode", "status", "amountCents", "currency",
    "paidAt", "refundedAt", "campaignName", "adAccountId", "adAccountName", "payerName", "payerEmail", "createdAt", "updatedAt"
)
SELECT
    'pr_' || p."id", p."id", p."provider", p."providerSessionId", p."providerPaymentId",
    CASE
        WHEN p."providerSessionId" LIKE 'cs\_live\_%' OR p."providerPaymentId" LIKE 'cs\_live\_%' THEN 'live'
        WHEN p."providerSessionId" LIKE 'cs\_test\_%' OR p."providerPaymentId" LIKE 'cs\_test\_%' THEN 'test'
        ELSE 'unknown'
    END,
    p."status", p."amountCents", p."currency",
    COALESCE(p."paidAt", p."createdAt"),
    CASE WHEN p."status" = 'REFUNDED' THEN p."updatedAt" ELSE NULL END,
    COALESCE(b."headline", b."name"), a."id", a."name", u."name", u."email", p."createdAt", CURRENT_TIMESTAMP
FROM "public"."AdPayment" p
JOIN "public"."Banner" b ON b."id" = p."bannerId"
LEFT JOIN "public"."AdAccount" a ON a."id" = b."adAccountId"
LEFT JOIN "public"."User" u ON u."id" = b."createdById"
WHERE p."status" IN ('PAID', 'REFUNDED') AND p."provider" <> 'COURTESY'
ON CONFLICT ("adPaymentId") DO NOTHING;
