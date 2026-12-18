-- Phase 2: Postgres-backed rate limiting buckets, content moderation reports, and soft-hidden entries
-- Purely additive migration (safe for rolling deploys, zero destructive DDL)

ALTER TABLE "Entry"
    ADD COLUMN IF NOT EXISTS "hiddenAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "Entry_boardId_seasonId_hiddenAt_idx"
    ON "Entry"("boardId", "seasonId", "hiddenAt");

CREATE TABLE IF NOT EXISTS "RateLimitBucket" (
    "key" TEXT NOT NULL,
    "windowStart" TIMESTAMP(3) NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "RateLimitBucket_pkey" PRIMARY KEY ("key", "windowStart")
);

CREATE INDEX IF NOT EXISTS "RateLimitBucket_windowStart_idx"
    ON "RateLimitBucket"("windowStart");

CREATE TABLE IF NOT EXISTS "ContentReport" (
    "id" TEXT NOT NULL,
    "boardId" TEXT NOT NULL,
    "reporterMemberId" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "ContentReport_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ContentReport_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Board"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ContentReport_reporterMemberId_fkey" FOREIGN KEY ("reporterMemberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "ContentReport_reporterMemberId_targetType_targetId_key"
    ON "ContentReport"("reporterMemberId", "targetType", "targetId");

CREATE INDEX IF NOT EXISTS "ContentReport_boardId_status_createdAt_idx"
    ON "ContentReport"("boardId", "status", "createdAt");

CREATE INDEX IF NOT EXISTS "ContentReport_boardId_targetType_targetId_idx"
    ON "ContentReport"("boardId", "targetType", "targetId");
