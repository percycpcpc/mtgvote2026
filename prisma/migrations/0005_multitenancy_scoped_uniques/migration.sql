-- Phase 1B: Scoped uniqueness for multi-board & multi-season operation + Member retirement

ALTER TABLE "Member"
    ADD COLUMN IF NOT EXISTS "retiredAt" TIMESTAMP(3);

DROP INDEX IF EXISTS "Member_name_key";
CREATE UNIQUE INDEX IF NOT EXISTS "Member_boardId_name_key" ON "Member"("boardId", "name");

DROP INDEX IF EXISTS "Award_sortOrder_key";
DROP INDEX IF EXISTS "Award_boardId_seasonId_sortOrder_idx";
CREATE UNIQUE INDEX IF NOT EXISTS "Award_boardId_seasonId_sortOrder_key" ON "Award"("boardId", "seasonId", "sortOrder");
