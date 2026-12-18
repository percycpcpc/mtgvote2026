-- Phase 3: Board Roast Notebook (BoardNote)
-- Purely additive migration (safe for rolling deploys, zero destructive DDL)

CREATE TABLE IF NOT EXISTS "BoardNote" (
    "id" TEXT NOT NULL,
    "boardId" TEXT NOT NULL,
    "seasonId" TEXT,
    "entryId" TEXT,
    "authorUserId" TEXT,
    "authorMemberId" TEXT,
    "text" TEXT NOT NULL,
    "isPinned" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BoardNote_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "BoardNote_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Board"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "BoardNote_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "BoardNote_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "Entry"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "BoardNote_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "BoardNote_authorMemberId_fkey" FOREIGN KEY ("authorMemberId") REFERENCES "Member"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "BoardNote_boardId_isPinned_createdAt_idx"
    ON "BoardNote"("boardId", "isPinned", "createdAt");

CREATE INDEX IF NOT EXISTS "BoardNote_boardId_entryId_createdAt_idx"
    ON "BoardNote"("boardId", "entryId", "createdAt");

CREATE INDEX IF NOT EXISTS "BoardNote_boardId_seasonId_createdAt_idx"
    ON "BoardNote"("boardId", "seasonId", "createdAt");
