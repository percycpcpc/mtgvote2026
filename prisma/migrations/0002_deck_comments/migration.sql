-- CreateTable
CREATE TABLE "DeckComment" (
    "id" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "authorId" TEXT,
    "kind" TEXT NOT NULL DEFAULT 'comment',
    "isAnonymous" BOOLEAN NOT NULL DEFAULT false,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeckComment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "DeckComment_kind_check" CHECK ("kind" IN ('comment', 'funny', 'memorable'))
);

-- CreateIndex
CREATE INDEX "DeckComment_entryId_createdAt_idx" ON "DeckComment"("entryId", "createdAt");

-- AddForeignKey
ALTER TABLE "DeckComment" ADD CONSTRAINT "DeckComment_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "Entry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeckComment" ADD CONSTRAINT "DeckComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "Member"("id") ON DELETE SET NULL ON UPDATE CASCADE;
