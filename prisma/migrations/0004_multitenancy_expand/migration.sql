-- Phase 1A: Additive multi-tenancy expand migration (Board + Season + Auth + Billing)
-- Strictly additive DDL only: no existing columns or unique constraints are modified or dropped.

-- CreateTable
CREATE TABLE IF NOT EXISTS "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "imageUrl" TEXT,
    "googleSubject" TEXT,
    "discordSubject" TEXT,
    "trialUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "UserSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "UserSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "LoginToken" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoginToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Board" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "ownerUserId" TEXT NOT NULL,
    "visibility" TEXT NOT NULL DEFAULT 'unlisted',
    "joinMode" TEXT NOT NULL DEFAULT 'open_claim',
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "disabledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Board_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Board_visibility_check" CHECK ("visibility" IN ('unlisted', 'public', 'private')),
    CONSTRAINT "Board_joinMode_check" CHECK ("joinMode" IN ('open_claim', 'verified'))
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "BoardBilling" (
    "boardId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "stripeCustomerId" TEXT,
    "stripeSubscriptionId" TEXT,
    "priceId" TEXT,
    "rawStatus" TEXT,
    "effectiveStatus" TEXT NOT NULL DEFAULT 'active',
    "trialEndsAt" TIMESTAMP(3),
    "paidThrough" TIMESTAMP(3),
    "cancelAtPeriodEnd" BOOLEAN NOT NULL DEFAULT false,
    "firstFailedAt" TIMESTAMP(3),
    "graceEndsAt" TIMESTAMP(3),
    "lastSyncedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BoardBilling_pkey" PRIMARY KEY ("boardId"),
    CONSTRAINT "BoardBilling_source_check" CHECK ("source" IN ('internal', 'trial', 'stripe'))
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Season" (
    "id" TEXT NOT NULL,
    "boardId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "openedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "rulesVersion" INTEGER NOT NULL DEFAULT 1,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Season_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Season_status_check" CHECK ("status" IN ('DRAFT', 'OPEN', 'CLOSED'))
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "SeasonMember" (
    "boardId" TEXT NOT NULL,
    "seasonId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SeasonMember_pkey" PRIMARY KEY ("boardId", "seasonId", "memberId"),
    CONSTRAINT "SeasonMember_status_check" CHECK ("status" IN ('active', 'retired'))
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Invite" (
    "id" TEXT NOT NULL,
    "boardId" TEXT NOT NULL,
    "reservedMemberId" TEXT,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "maxUses" INTEGER NOT NULL DEFAULT 1,
    "usedCount" INTEGER NOT NULL DEFAULT 0,
    "revokedAt" TIMESTAMP(3),
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Invite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "PlayerSession" (
    "id" TEXT NOT NULL,
    "boardId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "PlayerSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "SeasonResult" (
    "id" TEXT NOT NULL,
    "boardId" TEXT NOT NULL,
    "seasonId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "snapshotJson" JSONB NOT NULL,
    "closedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SeasonResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "AwardWinner" (
    "id" TEXT NOT NULL,
    "boardId" TEXT NOT NULL,
    "seasonId" TEXT NOT NULL,
    "awardId" TEXT,
    "entryId" TEXT,
    "ownerMemberId" TEXT,
    "awardTitle" TEXT NOT NULL,
    "entryCommanderName" TEXT NOT NULL,
    "deckName" TEXT NOT NULL,
    "totalScore" INTEGER NOT NULL,
    "templateKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AwardWinner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "StripeEvent" (
    "id" TEXT NOT NULL,
    "boardId" TEXT,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'received',
    "payload" JSONB NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),

    CONSTRAINT "StripeEvent_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "StripeEvent_status_check" CHECK ("status" IN ('received', 'processed', 'failed'))
);

-- AlterTable (nullable additive columns only)
ALTER TABLE "Member"
    ADD COLUMN IF NOT EXISTS "boardId" TEXT;

ALTER TABLE "Award"
    ADD COLUMN IF NOT EXISTS "boardId" TEXT,
    ADD COLUMN IF NOT EXISTS "seasonId" TEXT,
    ADD COLUMN IF NOT EXISTS "templateKey" TEXT,
    ADD COLUMN IF NOT EXISTS "artKey" INTEGER;

ALTER TABLE "Entry"
    ADD COLUMN IF NOT EXISTS "boardId" TEXT,
    ADD COLUMN IF NOT EXISTS "seasonId" TEXT;

ALTER TABLE "Ballot"
    ADD COLUMN IF NOT EXISTS "boardId" TEXT,
    ADD COLUMN IF NOT EXISTS "seasonId" TEXT;

ALTER TABLE "Upvote"
    ADD COLUMN IF NOT EXISTS "boardId" TEXT,
    ADD COLUMN IF NOT EXISTS "seasonId" TEXT;

ALTER TABLE "VoteEvent"
    ADD COLUMN IF NOT EXISTS "boardId" TEXT,
    ADD COLUMN IF NOT EXISTS "seasonId" TEXT,
    ADD COLUMN IF NOT EXISTS "awardId" TEXT;

ALTER TABLE "DeckComment"
    ADD COLUMN IF NOT EXISTS "boardId" TEXT,
    ADD COLUMN IF NOT EXISTS "seasonId" TEXT;

-- CreateIndex (new tables)
CREATE UNIQUE INDEX IF NOT EXISTS "User_email_key" ON "User"("email");
CREATE UNIQUE INDEX IF NOT EXISTS "User_googleSubject_key" ON "User"("googleSubject");
CREATE UNIQUE INDEX IF NOT EXISTS "User_discordSubject_key" ON "User"("discordSubject");

CREATE UNIQUE INDEX IF NOT EXISTS "UserSession_tokenHash_key" ON "UserSession"("tokenHash");
CREATE INDEX IF NOT EXISTS "UserSession_userId_idx" ON "UserSession"("userId");
CREATE INDEX IF NOT EXISTS "UserSession_expiresAt_idx" ON "UserSession"("expiresAt");

CREATE UNIQUE INDEX IF NOT EXISTS "LoginToken_tokenHash_key" ON "LoginToken"("tokenHash");
CREATE INDEX IF NOT EXISTS "LoginToken_email_idx" ON "LoginToken"("email");
CREATE INDEX IF NOT EXISTS "LoginToken_expiresAt_idx" ON "LoginToken"("expiresAt");

CREATE UNIQUE INDEX IF NOT EXISTS "Board_slug_key" ON "Board"("slug");
CREATE INDEX IF NOT EXISTS "Board_ownerUserId_idx" ON "Board"("ownerUserId");
CREATE INDEX IF NOT EXISTS "Board_isDefault_idx" ON "Board"("isDefault");
CREATE UNIQUE INDEX IF NOT EXISTS "Board_single_default_key" ON "Board"("isDefault") WHERE "isDefault" = true;

CREATE UNIQUE INDEX IF NOT EXISTS "BoardBilling_stripeCustomerId_key" ON "BoardBilling"("stripeCustomerId");
CREATE UNIQUE INDEX IF NOT EXISTS "BoardBilling_stripeSubscriptionId_key" ON "BoardBilling"("stripeSubscriptionId");

CREATE UNIQUE INDEX IF NOT EXISTS "Season_boardId_number_key" ON "Season"("boardId", "number");
CREATE INDEX IF NOT EXISTS "Season_boardId_status_idx" ON "Season"("boardId", "status");
CREATE UNIQUE INDEX IF NOT EXISTS "Season_boardId_active_key" ON "Season"("boardId") WHERE "status" IN ('DRAFT', 'OPEN');

CREATE INDEX IF NOT EXISTS "SeasonMember_seasonId_status_idx" ON "SeasonMember"("seasonId", "status");
CREATE INDEX IF NOT EXISTS "SeasonMember_memberId_idx" ON "SeasonMember"("memberId");

CREATE UNIQUE INDEX IF NOT EXISTS "Invite_tokenHash_key" ON "Invite"("tokenHash");
CREATE INDEX IF NOT EXISTS "Invite_boardId_idx" ON "Invite"("boardId");
CREATE INDEX IF NOT EXISTS "Invite_reservedMemberId_idx" ON "Invite"("reservedMemberId");

CREATE UNIQUE INDEX IF NOT EXISTS "PlayerSession_tokenHash_key" ON "PlayerSession"("tokenHash");
CREATE INDEX IF NOT EXISTS "PlayerSession_boardId_memberId_idx" ON "PlayerSession"("boardId", "memberId");
CREATE INDEX IF NOT EXISTS "PlayerSession_expiresAt_idx" ON "PlayerSession"("expiresAt");

CREATE UNIQUE INDEX IF NOT EXISTS "SeasonResult_boardId_seasonId_key" ON "SeasonResult"("boardId", "seasonId");

CREATE UNIQUE INDEX IF NOT EXISTS "AwardWinner_boardId_seasonId_awardId_key" ON "AwardWinner"("boardId", "seasonId", "awardId");
CREATE INDEX IF NOT EXISTS "AwardWinner_boardId_ownerMemberId_idx" ON "AwardWinner"("boardId", "ownerMemberId");
CREATE INDEX IF NOT EXISTS "AwardWinner_boardId_templateKey_idx" ON "AwardWinner"("boardId", "templateKey");

CREATE INDEX IF NOT EXISTS "StripeEvent_boardId_idx" ON "StripeEvent"("boardId");
CREATE INDEX IF NOT EXISTS "StripeEvent_status_createdAt_idx" ON "StripeEvent"("status", "createdAt");

-- CreateIndex (existing tables scoped indexes)
CREATE INDEX IF NOT EXISTS "Member_boardId_idx" ON "Member"("boardId");

CREATE INDEX IF NOT EXISTS "Award_boardId_seasonId_idx" ON "Award"("boardId", "seasonId");
CREATE INDEX IF NOT EXISTS "Award_boardId_seasonId_sortOrder_idx" ON "Award"("boardId", "seasonId", "sortOrder");

CREATE INDEX IF NOT EXISTS "Entry_boardId_seasonId_idx" ON "Entry"("boardId", "seasonId");

CREATE INDEX IF NOT EXISTS "Ballot_boardId_seasonId_idx" ON "Ballot"("boardId", "seasonId");
CREATE INDEX IF NOT EXISTS "Ballot_boardId_seasonId_awardId_memberId_idx" ON "Ballot"("boardId", "seasonId", "awardId", "memberId");

CREATE INDEX IF NOT EXISTS "Upvote_boardId_seasonId_idx" ON "Upvote"("boardId", "seasonId");
CREATE INDEX IF NOT EXISTS "Upvote_boardId_seasonId_awardId_idx" ON "Upvote"("boardId", "seasonId", "awardId");

CREATE INDEX IF NOT EXISTS "VoteEvent_boardId_seasonId_idx" ON "VoteEvent"("boardId", "seasonId");
CREATE INDEX IF NOT EXISTS "VoteEvent_boardId_seasonId_createdAt_idx" ON "VoteEvent"("boardId", "seasonId", "createdAt");
CREATE INDEX IF NOT EXISTS "VoteEvent_boardId_seasonId_awardId_createdAt_idx" ON "VoteEvent"("boardId", "seasonId", "awardId", "createdAt");

CREATE INDEX IF NOT EXISTS "DeckComment_boardId_seasonId_idx" ON "DeckComment"("boardId", "seasonId");
CREATE INDEX IF NOT EXISTS "DeckComment_boardId_seasonId_entryId_createdAt_idx" ON "DeckComment"("boardId", "seasonId", "entryId", "createdAt");

-- AddForeignKey (new tables)
ALTER TABLE "UserSession" ADD CONSTRAINT "UserSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Board" ADD CONSTRAINT "Board_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "BoardBilling" ADD CONSTRAINT "BoardBilling_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Board"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Season" ADD CONSTRAINT "Season_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Board"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SeasonMember" ADD CONSTRAINT "SeasonMember_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Board"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SeasonMember" ADD CONSTRAINT "SeasonMember_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SeasonMember" ADD CONSTRAINT "SeasonMember_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Invite" ADD CONSTRAINT "Invite_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Board"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Invite" ADD CONSTRAINT "Invite_reservedMemberId_fkey" FOREIGN KEY ("reservedMemberId") REFERENCES "Member"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Invite" ADD CONSTRAINT "Invite_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "PlayerSession" ADD CONSTRAINT "PlayerSession_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Board"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PlayerSession" ADD CONSTRAINT "PlayerSession_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SeasonResult" ADD CONSTRAINT "SeasonResult_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Board"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SeasonResult" ADD CONSTRAINT "SeasonResult_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SeasonResult" ADD CONSTRAINT "SeasonResult_closedByUserId_fkey" FOREIGN KEY ("closedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "AwardWinner" ADD CONSTRAINT "AwardWinner_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Board"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AwardWinner" ADD CONSTRAINT "AwardWinner_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AwardWinner" ADD CONSTRAINT "AwardWinner_awardId_fkey" FOREIGN KEY ("awardId") REFERENCES "Award"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AwardWinner" ADD CONSTRAINT "AwardWinner_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "Entry"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AwardWinner" ADD CONSTRAINT "AwardWinner_ownerMemberId_fkey" FOREIGN KEY ("ownerMemberId") REFERENCES "Member"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "StripeEvent" ADD CONSTRAINT "StripeEvent_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Board"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey (existing tables — NOT VALID so existing rows never fail validation or trigger full-table scans)
ALTER TABLE "Member" ADD CONSTRAINT "Member_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Board"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

ALTER TABLE "Award" ADD CONSTRAINT "Award_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Board"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "Award" ADD CONSTRAINT "Award_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

ALTER TABLE "Entry" ADD CONSTRAINT "Entry_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Board"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "Entry" ADD CONSTRAINT "Entry_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

ALTER TABLE "Ballot" ADD CONSTRAINT "Ballot_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Board"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "Ballot" ADD CONSTRAINT "Ballot_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

ALTER TABLE "Upvote" ADD CONSTRAINT "Upvote_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Board"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "Upvote" ADD CONSTRAINT "Upvote_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

ALTER TABLE "VoteEvent" ADD CONSTRAINT "VoteEvent_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Board"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "VoteEvent" ADD CONSTRAINT "VoteEvent_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "VoteEvent" ADD CONSTRAINT "VoteEvent_awardId_fkey" FOREIGN KEY ("awardId") REFERENCES "Award"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;

ALTER TABLE "DeckComment" ADD CONSTRAINT "DeckComment_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Board"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "DeckComment" ADD CONSTRAINT "DeckComment_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
