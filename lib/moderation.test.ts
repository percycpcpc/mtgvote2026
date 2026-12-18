import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

interface MockEntry {
  id: string;
  boardId: string;
  seasonId: string;
  scryfallId: string;
  commanderName: string;
  imageUrl: string;
  artCropUrl: string;
  displayImageUrl: string | null;
  artRefreshedAt: Date | null;
  setCode: string;
  colors: string[];
  deckName: string;
  tagline: string;
  ownerId: string;
  submittedById: string;
  isDemo: boolean;
  hiddenAt: Date | null;
  createdAt: Date;
}

interface MockReport {
  id: string;
  boardId: string;
  reporterMemberId: string;
  targetType: string;
  targetId: string;
  reason: string;
  status: string;
  createdAt: Date;
  resolvedAt: Date | null;
}

const OWNER_USER_ID = "u1111111-1111-4111-8111-111111111111";
const OTHER_USER_ID = "u2222222-2222-4222-8222-222222222222";
const BOARD_ID = "b1111111-1111-4111-8111-111111111111";
const FOREIGN_BOARD_ID = "b9999999-9999-4999-8999-999999999999";
const SEASON_ID = "s1111111-1111-4111-8111-111111111111";
const AWARD_ID = "a1111111-1111-4111-8111-111111111111";
const M1 = "m1111111-1111-4111-8111-111111111111";
const M2 = "m2222222-2222-4222-8222-222222222222";
const E_VISIBLE = "e1111111-1111-4111-8111-111111111111";
const E_FLAGGED = "e2222222-2222-4222-8222-222222222222";
const E_FOREIGN = "e9999999-9999-4999-8999-999999999999";

const db = vi.hoisted(() => ({
  board: null as null | {
    id: string;
    slug: string;
    name: string;
    ownerUserId: string;
    visibility: string;
    joinMode: string;
    isDefault: boolean;
    disabledAt: Date | null;
    billing: { source: string; effectiveStatus: string };
  },
  season: null as null | {
    id: string;
    boardId: string;
    number: number;
    title: string;
    status: string;
    openedAt: Date | null;
    closedAt: Date | null;
    rulesVersion: number;
    revision: number;
  },
  members: [] as Array<{ id: string; boardId: string; name: string; color: string; retiredAt: Date | null; createdAt: Date }>,
  awards: [] as Array<{ id: string; boardId: string; seasonId: string; title: string; citation: string; sortOrder: number; templateKey: string | null; artKey: number | null; createdAt: Date }>,
  entries: [] as MockEntry[],
  ballots: [] as Array<{ id: string; boardId: string; seasonId: string; awardId: string; entryId: string; memberId: string; rank: number }>,
  upvotes: [] as Array<{ id: string; boardId: string; seasonId: string; awardId: string; entryId: string; memberId: string }>,
  reports: [] as MockReport[],
}));

const hostSessionMock = vi.hoisted(() => vi.fn());
const playerSessionMock = vi.hoisted(() => vi.fn());

const prismaMock = vi.hoisted(() => {
  const client = {
    board: {
      findUnique: vi.fn(async ({ where }: { where: { slug?: string; id?: string } }) => {
        if (!db.board) return null;
        if (where.slug && db.board.slug === where.slug) return db.board;
        if (where.id && db.board.id === where.id) return db.board;
        return null;
      }),
    },
    season: {
      findFirst: vi.fn(async () => db.season),
      findMany: vi.fn(async () => (db.season ? [db.season] : [])),
      update: vi.fn(async ({ data }: { data: { revision?: { increment: number } } }) => {
        if (db.season && data.revision?.increment) {
          db.season.revision += data.revision.increment;
        }
        return db.season;
      }),
    },
    member: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        db.members.find((m) => m.id === where.id) ?? null
      ),
      findMany: vi.fn(async () => db.members),
      count: vi.fn(async () => db.members.length),
    },
    award: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        db.awards.find((a) => a.id === where.id) ?? null
      ),
      findMany: vi.fn(async () => db.awards),
    },
    entry: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        db.entries.find((e) => e.id === where.id) ?? null
      ),
      findMany: vi.fn(
        async ({
          where,
        }: {
          where?: { boardId?: string; seasonId?: string; hiddenAt?: null; id?: { in: string[] } };
        }) =>
          db.entries
            .filter((e) => {
              if (where?.boardId && e.boardId !== where.boardId) return false;
              if (where?.seasonId && e.seasonId !== where.seasonId) return false;
              if (where?.hiddenAt === null && e.hiddenAt !== null) return false;
              if (where?.id?.in && !where.id.in.includes(e.id)) return false;
              return true;
            })
            .map((e) => ({
              ...e,
              owner: db.members.find((m) => m.id === e.ownerId)!,
              submittedBy: db.members.find((m) => m.id === e.submittedById)!,
              _count: { comments: 0 },
            }))
      ),
      update: vi.fn(
        async ({ where, data }: { where: { id: string }; data: { hiddenAt?: Date | null } }) => {
          const entry = db.entries.find((e) => e.id === where.id)!;
          if ("hiddenAt" in data) entry.hiddenAt = data.hiddenAt ?? null;
          return entry;
        }
      ),
    },
    ballot: {
      findMany: vi.fn(async () => db.ballots),
      deleteMany: vi.fn(async ({ where }: { where: { awardId: string; memberId: string } }) => {
        const before = db.ballots.length;
        db.ballots = db.ballots.filter(
          (b) => !(b.awardId === where.awardId && b.memberId === where.memberId)
        );
        return { count: before - db.ballots.length };
      }),
      createMany: vi.fn(async ({ data }: { data: Array<Omit<typeof db.ballots[number], "id">> }) => {
        for (const d of data) {
          db.ballots.push({ id: `bal-${db.ballots.length + 1}`, ...d });
        }
        return { count: data.length };
      }),
    },
    upvote: {
      findMany: vi.fn(async () => db.upvotes),
      deleteMany: vi.fn(async () => ({ count: 0 })),
    },
    voteEvent: {
      findMany: vi.fn(async () => []),
      createMany: vi.fn(async () => ({ count: 0 })),
    },
    contentReport: {
      findUnique: vi.fn(
        async ({
          where,
        }: {
          where: {
            reporterMemberId_targetType_targetId: {
              reporterMemberId: string;
              targetType: string;
              targetId: string;
            };
          };
        }) => {
          const k = where.reporterMemberId_targetType_targetId;
          return (
            db.reports.find(
              (r) =>
                r.reporterMemberId === k.reporterMemberId &&
                r.targetType === k.targetType &&
                r.targetId === k.targetId
            ) ?? null
          );
        }
      ),
      create: vi.fn(
        async ({
          data,
        }: {
          data: {
            boardId: string;
            reporterMemberId: string;
            targetType: string;
            targetId: string;
            reason: string;
            status: string;
          };
        }) => {
          const row: MockReport = {
            id: `rep-${db.reports.length + 1}`,
            ...data,
            createdAt: new Date(),
            resolvedAt: null,
          };
          db.reports.push(row);
          return row;
        }
      ),
      updateMany: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { boardId: string; targetType: string; targetId: string; status: string };
          data: { status: string; resolvedAt: Date };
        }) => {
          let count = 0;
          for (const r of db.reports) {
            if (
              r.boardId === where.boardId &&
              r.targetType === where.targetType &&
              r.targetId === where.targetId &&
              r.status === where.status
            ) {
              r.status = data.status;
              r.resolvedAt = data.resolvedAt;
              count += 1;
            }
          }
          return { count };
        }
      ),
    },
  };

  return {
    ...client,
    $transaction: vi.fn(async (cb: (tx: typeof client) => Promise<unknown>) => cb(client)),
  };
});

vi.mock("./prisma", () => ({ prisma: prismaMock }));
vi.mock("./admin-auth", () => ({ isAdminAuthenticated: vi.fn(async () => false) }));
vi.mock("./host-auth", async () => {
  const actual = await vi.importActual<typeof import("./host-auth")>("./host-auth");
  return {
    ...actual,
    getHostSession: hostSessionMock,
  };
});
vi.mock("./player-auth", async () => {
  const actual = await vi.importActual<typeof import("./player-auth")>("./player-auth");
  return {
    ...actual,
    getPlayerSession: playerSessionMock,
    getClaimedMemberIds: vi.fn(async () => [M1, M2]),
  };
});

import { POST as reportPost } from "@/app/api/b/[slug]/report/route";
import { POST as hidePost } from "@/app/api/b/[slug]/entries/[entryId]/hide/route";
import { POST as unhidePost } from "@/app/api/b/[slug]/entries/[entryId]/unhide/route";
import { PUT as ballotPut } from "@/app/api/awards/[awardId]/ballot/route";
import { getAwardResultsData, getBootstrapData } from "./queries";

describe("Moderation: report idempotency & owner-only hide/unhide excluding hidden entries from player grids", () => {
  beforeEach(() => {
    const now = new Date("2026-12-18T12:00:00.000Z");
    db.board = {
      id: BOARD_ID,
      slug: "salt-pod",
      name: "Salt Pod",
      ownerUserId: OWNER_USER_ID,
      visibility: "unlisted",
      joinMode: "open_claim",
      isDefault: false,
      disabledAt: null,
      billing: { source: "stripe", effectiveStatus: "active" },
    };
    db.season = {
      id: SEASON_ID,
      boardId: BOARD_ID,
      number: 1,
      title: "Season 1",
      status: "OPEN",
      openedAt: now,
      closedAt: null,
      rulesVersion: 1,
      revision: 1,
    };
    db.members = [
      { id: M1, boardId: BOARD_ID, name: "Alex", color: "#39ecff", retiredAt: null, createdAt: now },
      { id: M2, boardId: BOARD_ID, name: "Maya", color: "#c0fc49", retiredAt: null, createdAt: now },
    ];
    db.awards = [
      {
        id: AWARD_ID,
        boardId: BOARD_ID,
        seasonId: SEASON_ID,
        title: "Saltmine Employee",
        citation: "Most salty.",
        sortOrder: 1,
        templateKey: "saltmine",
        artKey: 1,
        createdAt: now,
      },
    ];
    db.entries = [
      {
        id: E_VISIBLE,
        boardId: BOARD_ID,
        seasonId: SEASON_ID,
        scryfallId: "scry-1",
        commanderName: "Krenko, Mob Boss",
        imageUrl: "https://example.com/1.webp",
        artCropUrl: "https://example.com/1-art.webp",
        displayImageUrl: "https://example.com/1-disp.webp",
        artRefreshedAt: now,
        setCode: "m13",
        colors: ["R"],
        deckName: "Goblin Math",
        tagline: "Tap to double.",
        ownerId: M1,
        submittedById: M1,
        isDemo: false,
        hiddenAt: null,
        createdAt: now,
      },
      {
        id: E_FLAGGED,
        boardId: BOARD_ID,
        seasonId: SEASON_ID,
        scryfallId: "scry-2",
        commanderName: "Tergrid, God of Fright",
        imageUrl: "https://example.com/2.webp",
        artCropUrl: "https://example.com/2-art.webp",
        displayImageUrl: "https://example.com/2-disp.webp",
        artRefreshedAt: now,
        setCode: "khm",
        colors: ["B"],
        deckName: "Offensive Spam Deck",
        tagline: "Reported roast.",
        ownerId: M2,
        submittedById: M2,
        isDemo: false,
        hiddenAt: null,
        createdAt: new Date(now.getTime() + 1000),
      },
      {
        id: E_FOREIGN,
        boardId: FOREIGN_BOARD_ID,
        seasonId: "s-foreign",
        scryfallId: "scry-9",
        commanderName: "Atraxa",
        imageUrl: "https://example.com/9.webp",
        artCropUrl: "https://example.com/9-art.webp",
        displayImageUrl: "https://example.com/9-disp.webp",
        artRefreshedAt: now,
        setCode: "2xm",
        colors: ["W", "U", "B", "G"],
        deckName: "Foreign",
        tagline: "Other board.",
        ownerId: M1,
        submittedById: M1,
        isDemo: false,
        hiddenAt: null,
        createdAt: now,
      },
    ];
    // Existing ballot by M1 on E_FLAGGED before it is hidden
    db.ballots = [
      {
        id: "bal-existing",
        boardId: BOARD_ID,
        seasonId: SEASON_ID,
        awardId: AWARD_ID,
        entryId: E_FLAGGED,
        memberId: M1,
        rank: 1,
      },
    ];
    db.upvotes = [];
    db.reports = [];
    hostSessionMock.mockReset();
    playerSessionMock.mockReset();
    vi.clearAllMocks();
  });

  it("requires player session, enforces board scope, and handles duplicate reports idempotently", async () => {
    // No player session -> 401
    playerSessionMock.mockResolvedValueOnce(null);
    const unauthRes = await reportPost(
      new NextRequest("http://localhost:3000/api/b/salt-pod/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType: "entry",
          targetId: E_FLAGGED,
          reason: "Spam deck",
        }),
      }),
      { params: Promise.resolve({ slug: "salt-pod" }) }
    );
    expect(unauthRes.status).toBe(401);

    // Foreign board entry -> 404
    playerSessionMock.mockResolvedValue(M1);
    const foreignRes = await reportPost(
      new NextRequest("http://localhost:3000/api/b/salt-pod/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType: "entry",
          targetId: E_FOREIGN,
          reason: "Foreign board attempt",
        }),
      }),
      { params: Promise.resolve({ slug: "salt-pod" }) }
    );
    expect(foreignRes.status).toBe(404);

    // First report -> 201 created
    const firstRes = await reportPost(
      new NextRequest("http://localhost:3000/api/b/salt-pod/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType: "entry",
          targetId: E_FLAGGED,
          reason: "Inappropriate or offensive content",
        }),
      }),
      { params: Promise.resolve({ slug: "salt-pod" }) }
    );
    expect(firstRes.status).toBe(201);
    const firstJson = await firstRes.json();
    expect(firstJson).toMatchObject({ ok: true, alreadyReported: false });
    expect(db.reports).toHaveLength(1);

    // Duplicate report by same player on same target -> 200 idempotent, still 1 report row
    const secondRes = await reportPost(
      new NextRequest("http://localhost:3000/api/b/salt-pod/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType: "entry",
          targetId: E_FLAGGED,
          reason: "Inappropriate or offensive content",
        }),
      }),
      { params: Promise.resolve({ slug: "salt-pod" }) }
    );
    expect(secondRes.status).toBe(200);
    const secondJson = await secondRes.json();
    expect(secondJson).toMatchObject({ ok: true, alreadyReported: true });
    expect(db.reports).toHaveLength(1);
  });

  it("enforces owner-only hide/unhide and excludes hidden entries from other players' voting grids and ballot saves", async () => {
    // Seed an open report on E_FLAGGED
    playerSessionMock.mockResolvedValue(M1);
    await reportPost(
      new NextRequest("http://localhost:3000/api/b/salt-pod/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType: "entry",
          targetId: E_FLAGGED,
          reason: "Duplicate spam",
        }),
      }),
      { params: Promise.resolve({ slug: "salt-pod" }) }
    );

    // Unauthenticated hide -> 401
    hostSessionMock.mockResolvedValueOnce(null);
    const unauthHide = await hidePost(
      new NextRequest(`http://localhost:3000/api/b/salt-pod/entries/${E_FLAGGED}/hide`, {
        method: "POST",
      }),
      { params: Promise.resolve({ slug: "salt-pod", entryId: E_FLAGGED }) }
    );
    expect(unauthHide.status).toBe(401);

    // Non-owner host hide -> 403 FORBIDDEN
    hostSessionMock.mockResolvedValueOnce({ user: { id: OTHER_USER_ID, email: "other@pod.gg" } });
    const nonOwnerHide = await hidePost(
      new NextRequest(`http://localhost:3000/api/b/salt-pod/entries/${E_FLAGGED}/hide`, {
        method: "POST",
      }),
      { params: Promise.resolve({ slug: "salt-pod", entryId: E_FLAGGED }) }
    );
    expect(nonOwnerHide.status).toBe(403);

    // Owner hides E_FLAGGED -> sets hiddenAt, bumps revision, marks open report actioned
    hostSessionMock.mockResolvedValue({ user: { id: OWNER_USER_ID, email: "owner@pod.gg" } });
    const hideRes = await hidePost(
      new NextRequest(`http://localhost:3000/api/b/salt-pod/entries/${E_FLAGGED}/hide`, {
        method: "POST",
      }),
      { params: Promise.resolve({ slug: "salt-pod", entryId: E_FLAGGED }) }
    );
    expect(hideRes.status).toBe(200);
    expect(db.entries.find((e) => e.id === E_FLAGGED)?.hiddenAt).not.toBeNull();
    expect(db.reports[0].status).toBe("actioned");

    // Voting grid & bootstrap exclude E_FLAGGED and strip stale viewerBallot on it
    const scope = { boardId: BOARD_ID, seasonId: SEASON_ID };
    const boot = await getBootstrapData(M1, scope);
    expect(boot.entries.map((e) => e.id)).toEqual([E_VISIBLE]);

    const awardData = await getAwardResultsData(AWARD_ID, M1, scope);
    expect(awardData?.entries.map((e) => e.id)).toEqual([E_VISIBLE]);
    expect(awardData?.viewerBallot["1"]).toBeNull();

    // Attempting to save a ballot containing the hidden entry is rejected (400)
    const badBallot = await ballotPut(
      new NextRequest(`http://localhost:3000/api/awards/${AWARD_ID}/ballot?board=salt-pod`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ranks: { "1": E_FLAGGED, "2": null, "3": null },
        }),
      }),
      { params: Promise.resolve({ awardId: AWARD_ID }) }
    );
    expect(badBallot.status).toBe(400);

    // Saving a new ballot with visible entry replaces old hidden ballot cleanly
    const goodBallot = await ballotPut(
      new NextRequest(`http://localhost:3000/api/awards/${AWARD_ID}/ballot?board=salt-pod`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ranks: { "1": E_VISIBLE, "2": null, "3": null },
        }),
      }),
      { params: Promise.resolve({ awardId: AWARD_ID }) }
    );
    expect(goodBallot.status).toBe(200);
    expect(db.ballots.map((b) => b.entryId)).toEqual([E_VISIBLE]);

    // Owner unhides E_FLAGGED -> visible again in voting grid
    const unhideRes = await unhidePost(
      new NextRequest(`http://localhost:3000/api/b/salt-pod/entries/${E_FLAGGED}/unhide`, {
        method: "POST",
      }),
      { params: Promise.resolve({ slug: "salt-pod", entryId: E_FLAGGED }) }
    );
    expect(unhideRes.status).toBe(200);
    expect(db.entries.find((e) => e.id === E_FLAGGED)?.hiddenAt).toBeNull();

    const restoredBoot = await getBootstrapData(M2, scope);
    expect(restoredBoot.entries.map((e) => e.id)).toEqual([E_VISIBLE, E_FLAGGED]);
  });
});
