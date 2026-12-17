-- AlterTable
ALTER TABLE "Entry"
    ADD COLUMN IF NOT EXISTS "displayImageUrl" TEXT,
    ADD COLUMN IF NOT EXISTS "artRefreshedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Entry_scryfallId_idx" ON "Entry"("scryfallId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Upvote_memberId_idx" ON "Upvote"("memberId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Ballot_awardId_memberId_idx" ON "Ballot"("awardId", "memberId");
