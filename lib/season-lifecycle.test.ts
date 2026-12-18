import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SeasonSnapshotDTO } from "./types";

interface LifecycleStore {
  users: Array<{ id: string; email: string; trialUsedAt: Date | null }>;
  boards: Array<{
    id: string;
    slug: string;
    name: string;
    ownerUserId: string;
    isDefault: boolean;
    disabledAt: Date | null;
    visibility: string;
    joinMode: string;
    requireVerifiedPlayers: boolean;
    createdAt: Date;
    updatedAt: Date;
  }>;
  billings: Array<{
    boardId: string;
    source: string;
    effectiveStatus: string;
    trialEndsAt: Date | null;
    paidThrough: Date | null;
    cancelAtPeriodEnd: boolean;
    firstFailedAt: Date | null;
    graceEndsAt: Date | null;
    lastSyncedAt: Date | null;
  }>;
  seasons: Array<{
    id: string;
    boardId: string;
    number: number;
    title: string;
    status: string;
    openedAt: Date | null;
    closedAt: Date | null;
    rulesVersion: number;
    revision: number;
    createdAt: Date;
    updatedAt: Date;
  }>;
  members: Array<{
    id: string;
    boardId: string;
    name: string;
    color: string;
    retiredAt: Date | null;
    createdAt: Date;
  }>;
  seasonMembers: Array<{
    boardId: string;
    seasonId: string;
    memberId: string;
    displayName: string;
    color: string;
    status: string;
    createdAt: Date;
  }>;
  awards: Array<{
    id: string;
    boardId: string;
    seasonId: string;
    title: string;
    citation: string;
    sortOrder: number;
    templateKey: string | null;
    artKey: number | null;
    createdAt: Date;
  }>;
  entries: Array<{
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
    createdAt: Date;
  }>;
  ballots: Array<{
    id: string;
    boardId: string;
    seasonId: string;
    awardId: string;
    entryId: string;
    memberId: string;
    rank: number;
  }>;
  upvotes: Array<{
    id: string;
    boardId: string;
    seasonId: string;
    awardId: string;
    entryId: string;
    memberId: string;
  }>;
  comments: Array<{
    id: string;
    boardId: string;
    seasonId: string;
    entryId: string;
    content: string;
  }>;
  voteEvents: Array<{
    id: string;
    boardId: string;
    seasonId: string;
  }>;
  seasonResults: Array<{
    id: string;
    boardId: string;
    seasonId: string;
    version: number;
    snapshotJson: unknown;
    closedByUserId: string | null;
  }>;
  awardWinners: Array<{
    id: string;
    boardId: string;
    seasonId: string;
    awardId: string | null;
    entryId: string | null;
    ownerMemberId: string | null;
    awardTitle: string;
    entryCommanderName: string;
    deckName: string;
    totalScore: number;
    templateKey: string | null;
  }>;
}

const db = vi.hoisted<LifecycleStore>(() => ({
  users: [],
  boards: [],
  billings: [],
  seasons: [],
  members: [],
  seasonMembers: [],
  awards: [],
  entries: [],
  ballots: [],
  upvotes: [],
  comments: [],
  voteEvents: [],
  seasonResults: [],
  awardWinners: [],
}));

let idSeq = 1;
const nextUuid = (prefix: string) =>
  `${prefix}0000-0000-4000-8000-${String(idSeq++).padStart(12, "0")}`;

const prismaMock = vi.hoisted(() => {
  const client = {
    $queryRaw: vi.fn(async () => [{ ok: 1 }]),
    user: {
      updateMany: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string; trialUsedAt: null };
          data: { trialUsedAt: Date };
        }) => {
          let count = 0;
          for (const u of db.users) {
            if (u.id === where.id && u.trialUsedAt === null) {
              u.trialUsedAt = data.trialUsedAt;
              count += 1;
            }
          }
          return { count };
        }
      ),
    },
    board: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        const b = db.boards.find((item) => item.id === where.id);
        if (!b) return null;
        const billing = db.billings.find((bl) => bl.boardId === b.id) ?? null;
        return { ...b, billing };
      }),
    },
    boardBilling: {
      upsert: vi.fn(
        async ({
          where,
          update,
          create,
        }: {
          where: { boardId: string };
          update: Partial<LifecycleStore["billings"][number]>;
          create: Partial<LifecycleStore["billings"][number]> & {
            boardId: string;
            source: string;
            effectiveStatus: string;
            trialEndsAt: Date | null;
            lastSyncedAt: Date | null;
          };
        }) => {
          const existing = db.billings.find((b) => b.boardId === where.boardId);
          if (existing) {
            Object.assign(existing, update);
            return existing;
          }
          const created: LifecycleStore["billings"][number] = {
            cancelAtPeriodEnd: false,
            firstFailedAt: null,
            graceEndsAt: null,
            paidThrough: null,
            ...create,
          };
          db.billings.push(created);
          return created;
        }
      ),
    },
    season: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        db.seasons.find((s) => s.id === where.id) ?? null
      ),
      findMany: vi.fn(async ({ where }: { where: { boardId: string } }) =>
        db.seasons
          .filter((s) => s.boardId === where.boardId)
          .sort((a, b) => b.number - a.number)
      ),
      create: vi.fn(
        async ({
          data,
        }: {
          data: {
            boardId: string;
            number: number;
            title: string;
            status: string;
            rulesVersion: number;
            revision: number;
          };
        }) => {
          const now = new Date();
          const row = {
            id: nextUuid("2222"),
            ...data,
            openedAt: null,
            closedAt: null,
            createdAt: now,
            updatedAt: now,
          };
          db.seasons.push(row);
          return row;
        }
      ),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: {
            status?: string;
            openedAt?: Date;
            closedAt?: Date;
            revision?: { increment: number };
          };
        }) => {
          const s = db.seasons.find((item) => item.id === where.id)!;
          if (data.status !== undefined) s.status = data.status;
          if (data.openedAt !== undefined) s.openedAt = data.openedAt;
          if (data.closedAt !== undefined) s.closedAt = data.closedAt;
          if (data.revision?.increment) s.revision += data.revision.increment;
          return s;
        }
      ),
    },
    member: {
      findMany: vi.fn(
        async ({ where }: { where: { boardId: string; retiredAt?: null } }) =>
          db.members.filter(
            (m) =>
              m.boardId === where.boardId &&
              (where.retiredAt === null ? m.retiredAt === null : true)
          )
      ),
      count: vi.fn(
        async ({ where }: { where: { boardId: string; retiredAt?: null } }) =>
          db.members.filter(
            (m) =>
              m.boardId === where.boardId &&
              (where.retiredAt === null ? m.retiredAt === null : true)
          ).length
      ),
      create: vi.fn(
        async ({ data }: { data: { boardId: string; name: string; color: string } }) => {
          const row = {
            id: nextUuid("3333"),
            boardId: data.boardId,
            name: data.name,
            color: data.color,
            retiredAt: null,
            createdAt: new Date(),
          };
          db.members.push(row);
          return row;
        }
      ),
    },
    seasonMember: {
      findMany: vi.fn(
        async ({ where }: { where: { boardId: string; seasonId: string } }) =>
          db.seasonMembers.filter(
            (sm) => sm.boardId === where.boardId && sm.seasonId === where.seasonId
          )
      ),
      createMany: vi.fn(
        async ({
          data,
        }: {
          data: Array<Omit<LifecycleStore["seasonMembers"][number], "createdAt">>;
        }) => {
          let count = 0;
          for (const d of data) {
            const exists = db.seasonMembers.some(
              (sm) =>
                sm.boardId === d.boardId &&
                sm.seasonId === d.seasonId &&
                sm.memberId === d.memberId
            );
            if (!exists) {
              db.seasonMembers.push({ ...d, createdAt: new Date() });
              count += 1;
            }
          }
          return { count };
        }
      ),
      count: vi.fn(
        async ({ where }: { where: { boardId: string; seasonId: string } }) =>
          db.seasonMembers.filter(
            (sm) => sm.boardId === where.boardId && sm.seasonId === where.seasonId
          ).length
      ),
    },
    award: {
      findMany: vi.fn(
        async ({ where }: { where: { boardId: string; seasonId: string } }) =>
          db.awards
            .filter(
              (a) => a.boardId === where.boardId && a.seasonId === where.seasonId
            )
            .sort((a, b) => a.sortOrder - b.sortOrder)
      ),
      createMany: vi.fn(
        async ({
          data,
        }: {
          data: Array<Omit<LifecycleStore["awards"][number], "id" | "createdAt">>;
        }) => {
          for (const d of data) {
            db.awards.push({
              id: nextUuid("4444"),
              ...d,
              createdAt: new Date(),
            });
          }
          return { count: data.length };
        }
      ),
    },
    entry: {
      findMany: vi.fn(
        async ({ where }: { where: { boardId: string; seasonId: string } }) =>
          db.entries
            .filter(
              (e) => e.boardId === where.boardId && e.seasonId === where.seasonId
            )
            .map((e) => ({
              ...e,
              owner: db.members.find((m) => m.id === e.ownerId)!,
              submittedBy: db.members.find((m) => m.id === e.submittedById)!,
              _count: {
                comments: db.comments.filter((c) => c.entryId === e.id).length,
              },
            }))
      ),
    },
    ballot: {
      findMany: vi.fn(
        async ({ where }: { where: { boardId: string; seasonId: string } }) =>
          db.ballots.filter(
            (b) => b.boardId === where.boardId && b.seasonId === where.seasonId
          )
      ),
    },
    upvote: {
      findMany: vi.fn(
        async ({ where }: { where: { boardId: string; seasonId: string } }) =>
          db.upvotes.filter(
            (u) => u.boardId === where.boardId && u.seasonId === where.seasonId
          )
      ),
    },
    voteEvent: {
      findMany: vi.fn(async () => []),
    },
    seasonResult: {
      findUnique: vi.fn(
        async ({
          where,
        }: {
          where: { boardId_seasonId: { boardId: string; seasonId: string } };
        }) =>
          db.seasonResults.find(
            (r) =>
              r.boardId === where.boardId_seasonId.boardId &&
              r.seasonId === where.boardId_seasonId.seasonId
          ) ?? null
      ),
      create: vi.fn(
        async ({
          data,
        }: {
          data: Omit<LifecycleStore["seasonResults"][number], "id">;
        }) => {
          const row = { id: nextUuid("5555"), ...data };
          db.seasonResults.push(row);
          return row;
        }
      ),
    },
    awardWinner: {
      createMany: vi.fn(
        async ({
          data,
        }: {
          data: Array<Omit<LifecycleStore["awardWinners"][number], "id">>;
        }) => {
          for (const d of data) {
            db.awardWinners.push({ id: nextUuid("6666"), ...d });
          }
          return { count: data.length };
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
vi.mock("./player-auth", () => ({ getClaimedMemberIds: vi.fn(async () => []) }));

import {
  SeasonLifecycleError,
  TRIAL_DURATION_MS,
  closeSeasonAndCrownWinners,
  openSeason,
  startNextSeason,
} from "./season-lifecycle";
import { getCeremonyData } from "./queries";

const HOST_USER_ID = "u1111111-1111-4111-8111-111111111111";
const BOARD_1_ID = "b1111111-1111-4111-8111-111111111111";
const BOARD_2_ID = "b2222222-2222-4222-8222-222222222222";
const SEASON_1_ID = "s1111111-1111-4111-8111-111111111111";
const SEASON_B2_ID = "s2222222-2222-4222-8222-222222222222";
const AWARD_QUALIFIED_ID = "a1111111-1111-4111-8111-111111111111";
const AWARD_BELOW_THRESHOLD_ID = "a2222222-2222-4222-8222-222222222222";
const M1 = "m1111111-1111-4111-8111-111111111111";
const M2 = "m2222222-2222-4222-8222-222222222222";
const M3 = "m3333333-3333-4333-8333-333333333333";
const M_RETIRED = "m4444444-4444-4444-8444-444444444444";
const E1 = "e1111111-1111-4111-8111-111111111111";
const E2 = "e2222222-2222-4222-8222-222222222222";

function seedLifecycleDb() {
  idSeq = 1;
  const now = new Date("2026-12-18T10:00:00.000Z");
  db.users = [{ id: HOST_USER_ID, email: "host@pod.gg", trialUsedAt: null }];
  db.boards = [
    {
      id: BOARD_1_ID,
      slug: "friday-pod",
      name: "Friday Pod",
      ownerUserId: HOST_USER_ID,
      isDefault: false,
      disabledAt: null,
      visibility: "unlisted",
      joinMode: "open_claim",
      requireVerifiedPlayers: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: BOARD_2_ID,
      slug: "sunday-pod",
      name: "Sunday Pod",
      ownerUserId: HOST_USER_ID,
      isDefault: false,
      disabledAt: null,
      visibility: "unlisted",
      joinMode: "open_claim",
      requireVerifiedPlayers: false,
      createdAt: now,
      updatedAt: now,
    },
  ];
  db.billings = [
    {
      boardId: BOARD_1_ID,
      source: "trial",
      effectiveStatus: "pending",
      trialEndsAt: null,
      paidThrough: null,
      cancelAtPeriodEnd: false,
      firstFailedAt: null,
      graceEndsAt: null,
      lastSyncedAt: null,
    },
    {
      boardId: BOARD_2_ID,
      source: "trial",
      effectiveStatus: "pending",
      trialEndsAt: null,
      paidThrough: null,
      cancelAtPeriodEnd: false,
      firstFailedAt: null,
      graceEndsAt: null,
      lastSyncedAt: null,
    },
  ];
  db.seasons = [
    {
      id: SEASON_1_ID,
      boardId: BOARD_1_ID,
      number: 1,
      title: "Winter 2026",
      status: "DRAFT",
      openedAt: null,
      closedAt: null,
      rulesVersion: 1,
      revision: 1,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: SEASON_B2_ID,
      boardId: BOARD_2_ID,
      number: 1,
      title: "Sunday S1",
      status: "DRAFT",
      openedAt: null,
      closedAt: null,
      rulesVersion: 1,
      revision: 1,
      createdAt: now,
      updatedAt: now,
    },
  ];
  db.members = [
    { id: M1, boardId: BOARD_1_ID, name: "Alex", color: "#39ecff", retiredAt: null, createdAt: now },
    { id: M2, boardId: BOARD_1_ID, name: "Maya", color: "#c0fc49", retiredAt: null, createdAt: now },
    { id: M3, boardId: BOARD_1_ID, name: "Kenji", color: "#ff64ac", retiredAt: null, createdAt: now },
    {
      id: M_RETIRED,
      boardId: BOARD_1_ID,
      name: "OldPilot",
      color: "#fbbf24",
      retiredAt: now,
      createdAt: now,
    },
  ];
  db.seasonMembers = [];
  db.awards = [
    {
      id: AWARD_QUALIFIED_ID,
      boardId: BOARD_1_ID,
      seasonId: SEASON_1_ID,
      title: "Saltmine Employee of the Month",
      citation: "The deck nobody wants to sit next to.",
      sortOrder: 1,
      templateKey: "saltmine",
      artKey: 1,
      createdAt: now,
    },
    {
      id: AWARD_BELOW_THRESHOLD_ID,
      boardId: BOARD_1_ID,
      seasonId: SEASON_1_ID,
      title: '"I Swear It\'s a Casual 7"',
      citation: "Biggest power-level liar.",
      sortOrder: 2,
      templateKey: "casual-7",
      artKey: 5,
      createdAt: now,
    },
  ];
  db.entries = [
    {
      id: E1,
      boardId: BOARD_1_ID,
      seasonId: SEASON_1_ID,
      scryfallId: "scry-1",
      commanderName: "Tergrid, God of Fright",
      imageUrl: "https://example.com/1.webp",
      artCropUrl: "https://example.com/1-art.webp",
      displayImageUrl: "https://example.com/1-disp.webp",
      artRefreshedAt: now,
      setCode: "khm",
      colors: ["B"],
      deckName: "Our Deck, Comrade",
      tagline: "Discard everything.",
      ownerId: M1,
      submittedById: M1,
      isDemo: false,
      createdAt: now,
    },
    {
      id: E2,
      boardId: BOARD_1_ID,
      seasonId: SEASON_1_ID,
      scryfallId: "scry-2",
      commanderName: "Atraxa, Praetors' Voice",
      imageUrl: "https://example.com/2.webp",
      artCropUrl: "https://example.com/2-art.webp",
      displayImageUrl: "https://example.com/2-disp.webp",
      artRefreshedAt: now,
      setCode: "2xm",
      colors: ["W", "U", "B", "G"],
      deckName: "Totally Fair 7",
      tagline: "No infect, promise.",
      ownerId: M2,
      submittedById: M2,
      isDemo: false,
      createdAt: new Date(now.getTime() + 1000),
    },
  ];

  // Award 1: E1 has 3 distinct supporters (M1 rank 1, M2 rank 1, M3 upvote) -> qualifies!
  // Award 2: E2 has ONLY 2 distinct supporters (M1 rank 1, M2 rank 1) -> below threshold ("No winner")!
  db.ballots = [
    { id: "b1", boardId: BOARD_1_ID, seasonId: SEASON_1_ID, awardId: AWARD_QUALIFIED_ID, entryId: E1, memberId: M1, rank: 1 },
    { id: "b2", boardId: BOARD_1_ID, seasonId: SEASON_1_ID, awardId: AWARD_QUALIFIED_ID, entryId: E1, memberId: M2, rank: 1 },
    { id: "b3", boardId: BOARD_1_ID, seasonId: SEASON_1_ID, awardId: AWARD_BELOW_THRESHOLD_ID, entryId: E2, memberId: M1, rank: 1 },
    { id: "b4", boardId: BOARD_1_ID, seasonId: SEASON_1_ID, awardId: AWARD_BELOW_THRESHOLD_ID, entryId: E2, memberId: M2, rank: 1 },
  ];
  db.upvotes = [
    { id: "u1", boardId: BOARD_1_ID, seasonId: SEASON_1_ID, awardId: AWARD_QUALIFIED_ID, entryId: E1, memberId: M3 },
  ];
  db.comments = [
    { id: "c1", boardId: BOARD_1_ID, seasonId: SEASON_1_ID, entryId: E1, content: "Season 1 roast" },
  ];
  db.voteEvents = [{ id: "ev1", boardId: BOARD_1_ID, seasonId: SEASON_1_ID }];
  db.seasonResults = [];
  db.awardWinners = [];
}

describe("Season Lifecycle: 7-day trial open, paid close idempotency, 3-supporter rule & Start Next Season", () => {
  const T0 = new Date("2026-12-18T12:00:00.000Z");

  beforeEach(() => {
    seedLifecycleDb();
    vi.clearAllMocks();
  });

  it("starts 7-day no-card trial on first board open, locks roster snapshot, and blocks second board without paid plan (402)", async () => {
    const opened = await openSeason({
      boardId: BOARD_1_ID,
      seasonId: SEASON_1_ID,
      userId: HOST_USER_ID,
      now: T0,
    });

    expect(opened.trialStarted).toBe(true);
    expect(opened.season.status).toBe("OPEN");
    expect(opened.season.revision).toBe(2);
    expect(opened.billing.source).toBe("trial");
    expect(opened.billing.effectiveStatus).toBe("trialing");
    expect(opened.billing.trialEndsAt?.getTime()).toBe(T0.getTime() + TRIAL_DURATION_MS);
    expect(db.users[0].trialUsedAt?.getTime()).toBe(T0.getTime());
    // Active roster snapshotted (3 active members; retired member excluded)
    expect(db.seasonMembers).toHaveLength(3);
    expect(db.seasonMembers.map((sm) => sm.memberId).sort()).toEqual([M1, M2, M3].sort());

    // Opening a second board by the same user without active paid subscription -> 402 PAYMENT_REQUIRED
    await expect(
      openSeason({
        boardId: BOARD_2_ID,
        seasonId: SEASON_B2_ID,
        userId: HOST_USER_ID,
        now: T0,
      })
    ).rejects.toMatchObject({
      status: 402,
      code: "PAYMENT_REQUIRED",
    });
  });

  it("opens Season 1 when Stripe Checkout trial already marked User.trialUsedAt, while Crown still requires conversion to paid", async () => {
    // Simulate Checkout-before-open: webhook recorded the 7-day Stripe trial and consumed the user's one-time trial flag
    db.users[0].trialUsedAt = T0;
    db.billings[0].source = "stripe";
    db.billings[0].effectiveStatus = "trialing";
    db.billings[0].trialEndsAt = new Date(T0.getTime() + TRIAL_DURATION_MS);

    const opened = await openSeason({
      boardId: BOARD_1_ID,
      seasonId: SEASON_1_ID,
      userId: HOST_USER_ID,
      now: T0,
    });

    expect(opened.season.status).toBe("OPEN");
    expect(opened.trialStarted).toBe(false);
    expect(opened.billing.source).toBe("stripe");
    expect(opened.billing.effectiveStatus).toBe("trialing");
    expect(db.seasonMembers).toHaveLength(3);

    // Crown Winners must still require upgrading from the Stripe trial to an active paid subscription
    await expect(
      closeSeasonAndCrownWinners({
        boardId: BOARD_1_ID,
        seasonId: SEASON_1_ID,
        userId: HOST_USER_ID,
        confirmTitle: "Winter 2026",
        now: T0,
      })
    ).rejects.toMatchObject({ status: 402, code: "PAYMENT_REQUIRED" });
  });

  it("blocks trial user from closing (402), crowns qualified awards while keeping 3-supporter rule after close, and is strictly idempotent", async () => {
    await openSeason({
      boardId: BOARD_1_ID,
      seasonId: SEASON_1_ID,
      userId: HOST_USER_ID,
      now: T0,
    });

    // Trial user MUST receive 402 with exact upgrade message
    await expect(
      closeSeasonAndCrownWinners({
        boardId: BOARD_1_ID,
        seasonId: SEASON_1_ID,
        userId: HOST_USER_ID,
        confirmTitle: "Winter 2026",
        now: T0,
      })
    ).rejects.toMatchObject({
      status: 402,
      code: "PAYMENT_REQUIRED",
      message: "Upgrade to Crown Winners and lock your Hall of Fame.",
    });

    // Simulate upgrading board to active Stripe subscription
    db.billings[0].source = "stripe";
    db.billings[0].effectiveStatus = "active";
    db.billings[0].paidThrough = new Date(T0.getTime() + 30 * 24 * 60 * 60 * 1000);

    // Wrong confirm title -> 400
    await expect(
      closeSeasonAndCrownWinners({
        boardId: BOARD_1_ID,
        seasonId: SEASON_1_ID,
        userId: HOST_USER_ID,
        confirmTitle: "Wrong Title",
        now: T0,
      })
    ).rejects.toBeInstanceOf(SeasonLifecycleError);

    // Valid close -> writes immutable SeasonResult + AwardWinner rows in one transaction
    const closed1 = await closeSeasonAndCrownWinners({
      boardId: BOARD_1_ID,
      seasonId: SEASON_1_ID,
      userId: HOST_USER_ID,
      confirmTitle: "Winter 2026",
      now: T0,
    });

    expect(closed1.alreadyClosed).toBe(false);
    expect(closed1.season.status).toBe("CLOSED");
    expect(closed1.winnersCount).toBe(1);
    expect(db.seasonResults).toHaveLength(1);
    expect(db.awardWinners).toHaveLength(1);

    // Award 1 (3 supporters: 3+3+1 = 7 pts) crowned!
    const snapAward1 = closed1.snapshot.awards.find(
      (a) => a.award.id === AWARD_QUALIFIED_ID
    )!;
    expect(snapAward1.winner?.entry.id).toBe(E1);
    expect(snapAward1.winner?.totalScore).toBe(7);

    // Award 2 (only 2 supporters) -> "No winner" even after close!
    const snapAward2 = closed1.snapshot.awards.find(
      (a) => a.award.id === AWARD_BELOW_THRESHOLD_ID
    )!;
    expect(snapAward2.winner).toBeNull();
    expect(snapAward2.standings).toEqual([]);

    // AwardWinner row matches Award 1
    expect(db.awardWinners[0]).toMatchObject({
      boardId: BOARD_1_ID,
      seasonId: SEASON_1_ID,
      awardId: AWARD_QUALIFIED_ID,
      entryId: E1,
      ownerMemberId: M1,
      totalScore: 7,
      templateKey: "saltmine",
    });

    // Idempotent retry: returns EXACT same snapshot & does not duplicate AwardWinner rows
    const closed2 = await closeSeasonAndCrownWinners({
      boardId: BOARD_1_ID,
      seasonId: SEASON_1_ID,
      userId: HOST_USER_ID,
      confirmTitle: "Winter 2026",
      now: new Date(T0.getTime() + 5000),
    });
    expect(closed2.alreadyClosed).toBe(true);
    expect(closed2.snapshot).toEqual(closed1.snapshot as SeasonSnapshotDTO);
    expect(db.seasonResults).toHaveLength(1);
    expect(db.awardWinners).toHaveLength(1);

    // Ceremony query reads directly from SeasonResult.snapshotJson when CLOSED
    const ceremony = await getCeremonyData(
      null,
      { boardId: BOARD_1_ID, seasonId: SEASON_1_ID },
      {
        board: { ...db.boards[0], billing: db.billings[0] as never },
        season: db.seasons[0],
      }
    );
    expect(ceremony.isSnapshot).toBe(true);
    expect(ceremony.seasonStatus).toBe("CLOSED");
    expect(ceremony.closedAt).toBe(T0.toISOString());
    expect(ceremony.awards[0].winner?.entry.id).toBe(E1);
    expect(ceremony.awards[1].winner).toBeNull();
  });

  it("Start Next Season carries over active roster and clones awards with new UUIDs, same templateKey/artKey/sortOrder, and zero votes/entries/comments", async () => {
    // Open, upgrade, and close Season 1
    await openSeason({
      boardId: BOARD_1_ID,
      seasonId: SEASON_1_ID,
      userId: HOST_USER_ID,
      now: T0,
    });
    db.billings[0].source = "stripe";
    db.billings[0].effectiveStatus = "active";
    db.billings[0].paidThrough = new Date(T0.getTime() + 30 * 24 * 60 * 60 * 1000);

    // Cannot start next season while Season 1 is still OPEN (409)
    await expect(
      startNextSeason({
        boardId: BOARD_1_ID,
        userId: HOST_USER_ID,
        title: "Spring 2027",
        now: T0,
      })
    ).rejects.toMatchObject({ status: 409, code: "ACTIVE_SEASON_EXISTS" });

    await closeSeasonAndCrownWinners({
      boardId: BOARD_1_ID,
      seasonId: SEASON_1_ID,
      userId: HOST_USER_ID,
      confirmTitle: "Winter 2026",
      now: T0,
    });

    // Start Season 2 with copyAwards: true + a new member "Zoe"
    const s2 = await startNextSeason({
      boardId: BOARD_1_ID,
      userId: HOST_USER_ID,
      title: "Spring 2027",
      copyAwards: true,
      newMemberNames: ["Zoe"],
      now: T0,
    });

    expect(s2.season.number).toBe(2);
    expect(s2.season.title).toBe("Spring 2027");
    expect(s2.season.status).toBe("DRAFT");
    expect(s2.rosterCount).toBe(4); // 3 active + Zoe (retired OldPilot excluded)
    expect(s2.awardsCount).toBe(2);

    const s2Awards = db.awards
      .filter((a) => a.seasonId === s2.season.id)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    expect(s2Awards).toHaveLength(2);
    // New UUIDs, same templateKey, artKey, sortOrder!
    expect(s2Awards[0].id).not.toBe(AWARD_QUALIFIED_ID);
    expect(s2Awards[0]).toMatchObject({
      title: "Saltmine Employee of the Month",
      templateKey: "saltmine",
      artKey: 1,
      sortOrder: 1,
    });
    expect(s2Awards[1].id).not.toBe(AWARD_BELOW_THRESHOLD_ID);
    expect(s2Awards[1]).toMatchObject({
      title: '"I Swear It\'s a Casual 7"',
      templateKey: "casual-7",
      artKey: 5,
      sortOrder: 2,
    });

    // ZERO entries, ballots, upvotes, comments, or events copied into Season 2!
    expect(db.entries.filter((e) => e.seasonId === s2.season.id)).toHaveLength(0);
    expect(db.ballots.filter((b) => b.seasonId === s2.season.id)).toHaveLength(0);
    expect(db.upvotes.filter((u) => u.seasonId === s2.season.id)).toHaveLength(0);
    expect(db.comments.filter((c) => c.seasonId === s2.season.id)).toHaveLength(0);
    expect(db.voteEvents.filter((e) => e.seasonId === s2.season.id)).toHaveLength(0);
  });
});
