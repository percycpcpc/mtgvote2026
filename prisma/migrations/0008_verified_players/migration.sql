-- Phase 4: Verified player login (Discord OAuth / email magic link) for boards
-- Purely additive migration (safe for rolling deploys, zero destructive DDL)
-- Note: User("id") is TEXT in 0004_multitenancy_expand (Prisma String @id @default(uuid())),
-- so FK columns referencing User("id") use TEXT to match Postgres column types.

ALTER TABLE "Board"
    ADD COLUMN IF NOT EXISTS "requireVerifiedPlayers" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Member"
    ADD COLUMN IF NOT EXISTS "claimedByUserId" TEXT;

ALTER TABLE "PlayerSession"
    ADD COLUMN IF NOT EXISTS "userId" TEXT;

ALTER TABLE "LoginToken"
    ADD COLUMN IF NOT EXISTS "redirectPath" TEXT;

CREATE INDEX IF NOT EXISTS "Member_boardId_claimedByUserId_idx"
    ON "Member"("boardId", "claimedByUserId");

CREATE INDEX IF NOT EXISTS "PlayerSession_userId_idx"
    ON "PlayerSession"("userId");

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'Member_claimedByUserId_fkey'
    ) THEN
        ALTER TABLE "Member"
            ADD CONSTRAINT "Member_claimedByUserId_fkey"
            FOREIGN KEY ("claimedByUserId") REFERENCES "User"("id")
            ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END
$$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'PlayerSession_userId_fkey'
    ) THEN
        ALTER TABLE "PlayerSession"
            ADD CONSTRAINT "PlayerSession_userId_fkey"
            FOREIGN KEY ("userId") REFERENCES "User"("id")
            ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END
$$;
