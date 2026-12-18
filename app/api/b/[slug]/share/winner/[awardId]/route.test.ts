import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { SeasonSnapshotDTO } from "@/lib/types";

interface ShareStore {
  boards: Array<{ id: string; slug: string; name: string; disabledAt: Date | null }>;
  seasons: Array<{
    id: string;
    boardId: string;
    number: number;
    title: string;
    status: string;
    closedAt: Date | null;
  }>;
  awards: Array<{
    id: string;
    boardId: string;
    seasonId: string;
    title: string;
    sortOrder: number;
    artKey: number | null;
  }>;
  seasonResults: Array<{
    boardId: string;
    seasonId: string;
    snapshotJson: SeasonSnapshotDTO;
  }>;
  awardWinners: Array<{
    boardId: string;
    seasonId: string;
    awardId: string;
    awardTitle: string;
    entryCommanderName: string;
    deckName: string;
    totalScore: number;
    ownerMember: { name: string; color: string } | null;
  }>;
}

const db = vi.hoisted<ShareStore>(() => ({
  boards: [],
  seasons: [],
  awards: [],
  seasonResults: [],
  awardWinners: [],
}));

const prismaMock = vi.hoisted(() => ({
  board: {
    findUnique: vi.fn(async ({ where }: { where: { slug: string } }) =>
      db.boards.find((b) => b.slug === where.slug) ?? null
    ),
  },
  award: {
    findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
      db.awards.find((a) => a.id === where.id) ?? null
    ),
  },
  season: {
    findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
      db.seasons.find((s) => s.id === where.id) ?? null
    ),
  },
  seasonResult: {
    findUnique: vi.fn(
      async ({ where }: { where: { boardId_seasonId: { boardId: string; seasonId: string } } }) =>
        db.seasonResults.find(
          (r) =>
            r.boardId === where.boardId_seasonId.boardId &&
            r.seasonId === where.boardId_seasonId.seasonId
        ) ?? null
    ),
  },
  awardWinner: {
    findUnique: vi.fn(
      async ({
        where,
      }: {
        where: { boardId_seasonId_awardId: { boardId: string; seasonId: string; awardId: string } };
      }) =>
        db.awardWinners.find(
          (w) =>
            w.boardId === where.boardId_seasonId_awardId.boardId &&
            w.seasonId === where.boardId_seasonId_awardId.seasonId &&
            w.awardId === where.boardId_seasonId_awardId.awardId
        ) ?? null
    ),
  },
  ballot: {
    findMany: vi.fn(async () => {
      throw new Error("Share route must NEVER query live ballots!");
    }),
  },
  upvote: {
    findMany: vi.fn(async () => {
      throw new Error("Share route must NEVER query live upvotes!");
    }),
  },
}));

vi.mock("@/lib/prisma", () => ({
  prisma: prismaMock,
}));

import { GET } from "./route";

function parsePngDimensions(buf: Buffer): { isPng: boolean; width: number; height: number } {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const isPng = buf.length >= 24 && sig.every((b, idx) => buf[idx] === b);
  const width = isPng ? buf.readUInt32BE(16) : 0;
  const height = isPng ? buf.readUInt32BE(20) : 0;
  return { isPng, width, height };
}

beforeEach(() => {
  db.boards.length = 0;
  db.seasons.length = 0;
  db.awards.length = 0;
  db.seasonResults.length = 0;
  db.awardWinners.length = 0;
  vi.clearAllMocks();

  db.boards.push({
    id: "b-1",
    slug: "salt-pod",
    name: "Friday Night Salt Pod",
    disabledAt: null,
  });

  db.seasons.push(
    {
      id: "s-closed",
      boardId: "b-1",
      number: 1,
      title: "Winter 2026",
      status: "CLOSED",
      closedAt: new Date("2026-12-18T12:00:00Z"),
    },
    {
      id: "s-open",
      boardId: "b-1",
      number: 2,
      title: "Spring 2027",
      status: "OPEN",
      closedAt: null,
    }
  );

  db.awards.push(
    {
      id: "award-bracket-2-closed",
      boardId: "b-1",
      seasonId: "s-closed",
      title: "The \"I Swear It's Bracket 2\" Deck",
      sortOrder: 4,
      artKey: 4,
    },
    {
      id: "award-bracket-2-open",
      boardId: "b-1",
      seasonId: "s-open",
      title: "The \"I Swear It's Bracket 2\" Deck",
      sortOrder: 4,
      artKey: 4,
    }
  );

  const owner = {
    id: "m-alex",
    name: "Alex",
    color: "#39ecff",
    createdAt: "2026-01-01T00:00:00Z",
  };
  const entry = {
    id: "e-urza",
    scryfallId: "scry-urza",
    commanderName: "Urza, Lord High Artificer",
    imageUrl: "https://cards.scryfall.io/grid/front/1/4/urza.webp",
    artCropUrl: "https://cards.scryfall.io/art/front/1/4/urza.webp",
    displayImageUrl: null,
    setCode: "mh1",
    colors: ["U"],
    deckName: "Totally Fair Winter Orb",
    tagline: "Zero tutors, I promise.",
    ownerId: owner.id,
    submittedById: owner.id,
    isDemo: false,
    createdAt: "2026-01-02T00:00:00Z",
    owner,
    submittedBy: owner,
    commentCount: 0,
  };

  db.seasonResults.push({
    boardId: "b-1",
    seasonId: "s-closed",
    snapshotJson: {
      version: 1,
      rulesVersion: 1,
      boardId: "b-1",
      boardSlug: "salt-pod",
      boardName: "Friday Night Salt Pod",
      seasonId: "s-closed",
      seasonNumber: 1,
      seasonTitle: "Winter 2026",
      closedAt: "2026-12-18T12:00:00Z",
      revealThreshold: 3,
      totalMembers: 6,
      activeVoters: 6,
      totalEntries: 8,
      totalEnvelopesSealed: 24,
      overallStandings: [],
      overallSealedCount: 0,
      awards: [
        {
          award: {
            id: "award-bracket-2-closed",
            title: "The \"I Swear It's Bracket 2\" Deck",
            citation: "Biggest power-level liar at the table.",
            sortOrder: 4,
            templateKey: "bracket-2",
            artKey: 4,
            createdAt: "2026-01-01T00:00:00Z",
          },
          standings: [
            {
              entry,
              owner,
              rank1Count: 4,
              rank2Count: 1,
              rank3Count: 0,
              podiumPoints: 14,
              upvoteCount: 3,
              voteCount: 5,
              isRevealed: true,
              totalScore: 17,
              viewerRank: null,
              viewerUpvoted: false,
            },
          ],
          podium: [
            {
              entry,
              owner,
              rank1Count: 4,
              rank2Count: 1,
              rank3Count: 0,
              podiumPoints: 14,
              upvoteCount: 3,
              voteCount: 5,
              isRevealed: true,
              totalScore: 17,
              viewerRank: null,
              viewerUpvoted: false,
            },
          ],
          winner: {
            entry,
            owner,
            rank1Count: 4,
            rank2Count: 1,
            rank3Count: 0,
            podiumPoints: 14,
            upvoteCount: 3,
            voteCount: 5,
            isRevealed: true,
            totalScore: 17,
            viewerRank: null,
            viewerUpvoted: false,
          },
          sealedCount: 0,
          voterCount: 6,
          totalPoints: 17,
        },
      ],
    },
  });
});

describe("GET /api/b/[slug]/share/winner/[awardId]", () => {
  it(
    "returns a 1200x630 image/png for a crowned closed-season award and a distinct non-leaking 1200x630 PNG for an open season",
    async () => {
      const crownedReq = new NextRequest(
        "http://localhost:3000/api/b/salt-pod/share/winner/award-bracket-2-closed"
      );
      const crownedRes = await GET(crownedReq, {
        params: Promise.resolve({ slug: "salt-pod", awardId: "award-bracket-2-closed" }),
      });

      expect(crownedRes.status).toBe(200);
      expect(crownedRes.headers.get("content-type")).toContain("image/png");
      expect(crownedRes.headers.get("cache-control")).toContain("public");

      const crownedBuf = Buffer.from(await crownedRes.arrayBuffer());
      const crownedMeta = parsePngDimensions(crownedBuf);
      expect(crownedMeta).toEqual({ isPng: true, width: 1200, height: 630 });
      expect(prismaMock.ballot.findMany).not.toHaveBeenCalled();
      expect(prismaMock.upvote.findMany).not.toHaveBeenCalled();

      // Open season: MUST NOT query seasonResult, awardWinner, ballot, or upvote!
      vi.clearAllMocks();
      const openReq = new NextRequest(
        "http://localhost:3000/api/b/salt-pod/share/winner/award-bracket-2-open"
      );
      const openRes = await GET(openReq, {
        params: Promise.resolve({ slug: "salt-pod", awardId: "award-bracket-2-open" }),
      });

      expect(openRes.status).toBe(200);
      expect(openRes.headers.get("content-type")).toContain("image/png");
      expect(openRes.headers.get("cache-control")).toContain("no-store");
      expect(prismaMock.seasonResult.findUnique).not.toHaveBeenCalled();
      expect(prismaMock.awardWinner.findUnique).not.toHaveBeenCalled();
      expect(prismaMock.ballot.findMany).not.toHaveBeenCalled();
      expect(prismaMock.upvote.findMany).not.toHaveBeenCalled();

      const openBuf = Buffer.from(await openRes.arrayBuffer());
      const openMeta = parsePngDimensions(openBuf);
      expect(openMeta).toEqual({ isPng: true, width: 1200, height: 630 });
      expect(Buffer.compare(crownedBuf, openBuf)).not.toBe(0);
    },
    30_000
  );

  it("returns 404 when award does not belong to the requested board", async () => {
    db.awards.push({
      id: "award-foreign",
      boardId: "b-other",
      seasonId: "s-other",
      title: "Foreign Award",
      sortOrder: 1,
      artKey: 1,
    });

    const res = await GET(
      new NextRequest("http://localhost:3000/api/b/salt-pod/share/winner/award-foreign"),
      { params: Promise.resolve({ slug: "salt-pod", awardId: "award-foreign" }) }
    );
    expect(res.status).toBe(404);
  });
});
