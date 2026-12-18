import { describe, expect, it } from "vitest";
import {
  DEFAULT_BOARD_SLUG,
  DEFAULT_OWNER_EMAIL,
  inferAwardTemplateKey,
  runBackfill,
} from "./backfill-boards.mjs";

interface MockStore {
  users: Array<{ id: string; email: string; name: string | null }>;
  boards: Array<{
    id: string;
    slug: string;
    name: string;
    ownerUserId: string;
    visibility: string;
    joinMode: string;
    isDefault: boolean;
  }>;
  billings: Array<{
    boardId: string;
    source: string;
    effectiveStatus: string;
  }>;
  seasons: Array<{
    id: string;
    boardId: string;
    number: number;
    title: string;
    status: string;
    openedAt: Date | null;
    rulesVersion: number;
    revision: number;
  }>;
  members: Array<{
    id: string;
    boardId: string | null;
    name: string;
    color: string;
    createdAt: Date;
  }>;
  seasonMembers: Array<{
    boardId: string;
    seasonId: string;
    memberId: string;
    displayName: string;
    color: string;
    status: string;
  }>;
  awards: Array<{
    id: string;
    boardId: string | null;
    seasonId: string | null;
    title: string;
    citation: string;
    sortOrder: number;
    artKey: number | null;
    templateKey: string | null;
    createdAt: Date;
  }>;
  entries: Array<{
    id: string;
    boardId: string | null;
    seasonId: string | null;
    createdAt: Date;
  }>;
  ballots: Array<{
    id: string;
    boardId: string | null;
    seasonId: string | null;
  }>;
  upvotes: Array<{
    id: string;
    boardId: string | null;
    seasonId: string | null;
  }>;
  deckComments: Array<{
    id: string;
    boardId: string | null;
    seasonId: string | null;
  }>;
  voteEvents: Array<{
    id: string;
    boardId: string | null;
    seasonId: string | null;
    awardId: string | null;
    awardTitle: string;
  }>;
}

function cloneStore(store: MockStore): MockStore {
  return structuredClone(store);
}

function matchesWhere(row: Record<string, unknown>, where?: Record<string, unknown>): boolean {
  if (!where) return true;
  for (const [key, cond] of Object.entries(where)) {
    if (key === "OR" && Array.isArray(cond)) {
      if (!cond.some((branch) => matchesWhere(row, branch as Record<string, unknown>))) {
        return false;
      }
      continue;
    }
    if (row[key] !== cond) return false;
  }
  return true;
}

function createMockPrisma(initialStore: MockStore) {
  let committed = cloneStore(initialStore);
  let idSeq = 1;
  const nextId = (prefix: string) => `${prefix}-${idSeq++}`;

  function buildDelegates(db: MockStore) {
    const makeTableDelegate = <T extends Record<string, unknown>>(getRows: () => T[]) => ({
      count: async ({ where }: { where?: Record<string, unknown> } = {}) =>
        getRows().filter((r) => matchesWhere(r, where)).length,
      findMany: async ({
        where,
      }: { where?: Record<string, unknown> } = {}) =>
        getRows()
          .filter((r) => matchesWhere(r, where))
          .map((r) => ({ ...r })),
      findFirst: async ({
        where,
        orderBy,
      }: {
        where?: Record<string, unknown>;
        orderBy?: { createdAt?: "asc" | "desc" };
      } = {}) => {
        const filtered = getRows().filter((r) => matchesWhere(r, where));
        if (orderBy?.createdAt) {
          filtered.sort((a, b) => {
            const ta = (a.createdAt as Date).getTime();
            const tb = (b.createdAt as Date).getTime();
            return orderBy.createdAt === "asc" ? ta - tb : tb - ta;
          });
        }
        return filtered[0] ? { ...filtered[0] } : null;
      },
      updateMany: async ({
        where,
        data,
      }: {
        where?: Record<string, unknown>;
        data: Record<string, unknown>;
      }) => {
        let count = 0;
        for (const r of getRows()) {
          if (matchesWhere(r, where)) {
            Object.assign(r, data);
            count += 1;
          }
        }
        return { count };
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Record<string, unknown>;
      }) => {
        const target = getRows().find((r) => r.id === where.id);
        if (!target) throw new Error(`Not found: ${where.id}`);
        Object.assign(target, data);
        return { ...target };
      },
    });

    return {
      user: {
        upsert: async ({
          where,
          update,
          create,
        }: {
          where: { email: string };
          update: Record<string, unknown>;
          create: { email: string; name?: string | null };
        }) => {
          const existing = db.users.find((u) => u.email === where.email);
          if (existing) {
            Object.assign(existing, update);
            return { ...existing };
          }
          const created = {
            id: nextId("user"),
            email: create.email,
            name: create.name ?? null,
          };
          db.users.push(created);
          return { ...created };
        },
      },
      board: {
        upsert: async ({
          where,
          update,
          create,
        }: {
          where: { slug: string };
          update: Record<string, unknown>;
          create: Omit<MockStore["boards"][number], "id">;
        }) => {
          const existing = db.boards.find((b) => b.slug === where.slug);
          if (existing) {
            Object.assign(existing, update);
            return { ...existing };
          }
          const created = { id: nextId("board"), ...create };
          db.boards.push(created);
          return { ...created };
        },
      },
      boardBilling: {
        upsert: async ({
          where,
          update,
          create,
        }: {
          where: { boardId: string };
          update: Record<string, unknown>;
          create: MockStore["billings"][number];
        }) => {
          const existing = db.billings.find((b) => b.boardId === where.boardId);
          if (existing) {
            Object.assign(existing, update);
            return { ...existing };
          }
          const created = { ...create };
          db.billings.push(created);
          return { ...created };
        },
      },
      season: {
        upsert: async ({
          where,
          update,
          create,
        }: {
          where: { boardId_number: { boardId: string; number: number } };
          update: Record<string, unknown>;
          create: Omit<MockStore["seasons"][number], "id">;
        }) => {
          const existing = db.seasons.find(
            (s) =>
              s.boardId === where.boardId_number.boardId &&
              s.number === where.boardId_number.number
          );
          if (existing) {
            Object.assign(existing, update);
            return { ...existing };
          }
          const created = { id: nextId("season"), ...create };
          db.seasons.push(created);
          return { ...created };
        },
      },
      seasonMember: {
        count: async () => db.seasonMembers.length,
        createMany: async ({
          data,
          skipDuplicates,
        }: {
          data: MockStore["seasonMembers"];
          skipDuplicates?: boolean;
        }) => {
          let count = 0;
          for (const item of data) {
            const exists = db.seasonMembers.some(
              (sm) =>
                sm.boardId === item.boardId &&
                sm.seasonId === item.seasonId &&
                sm.memberId === item.memberId
            );
            if (exists) {
              if (skipDuplicates) continue;
              throw new Error("Duplicate SeasonMember PK");
            }
            db.seasonMembers.push({ ...item });
            count += 1;
          }
          return { count };
        },
      },
      member: makeTableDelegate(() => db.members),
      award: makeTableDelegate(() => db.awards),
      entry: makeTableDelegate(() => db.entries),
      ballot: makeTableDelegate(() => db.ballots),
      upvote: makeTableDelegate(() => db.upvotes),
      deckComment: makeTableDelegate(() => db.deckComments),
      voteEvent: makeTableDelegate(() => db.voteEvents),
    };
  }

  return {
    getStore: () => committed,
    $transaction: async <T>(cb: (tx: ReturnType<typeof buildDelegates>) => Promise<T>) => {
      const workingCopy = cloneStore(committed);
      const tx = buildDelegates(workingCopy);
      const result = await cb(tx);
      committed = workingCopy;
      return result;
    },
  };
}

function buildLegacyStore(): MockStore {
  return {
    users: [],
    boards: [],
    billings: [],
    seasons: [],
    members: [
      {
        id: "m-1",
        boardId: null,
        name: "Percy",
        color: "#39ecff",
        createdAt: new Date("2026-12-01T00:00:00.000Z"),
      },
      {
        id: "m-2",
        boardId: null,
        name: "Dave",
        color: "#c0fc49",
        createdAt: new Date("2026-12-01T00:05:00.000Z"),
      },
    ],
    seasonMembers: [],
    awards: [
      {
        id: "a-1",
        boardId: null,
        seasonId: null,
        title: "Saltmine Employee of the Month",
        citation: "Nobody wants to sit next to it.",
        sortOrder: 1,
        artKey: null,
        templateKey: null,
        createdAt: new Date("2026-12-01T00:00:00.000Z"),
      },
      {
        id: "a-2",
        boardId: null,
        seasonId: null,
        title: '"Wait, That\'s Legal?"',
        citation: "Rules abuse.",
        sortOrder: 2,
        artKey: null,
        templateKey: null,
        createdAt: new Date("2026-12-01T00:01:00.000Z"),
      },
      {
        id: "a-11",
        boardId: null,
        seasonId: null,
        title: "The Longest Turn Deck",
        citation: "Check one more line.",
        sortOrder: 11,
        artKey: null,
        templateKey: null,
        createdAt: new Date("2026-12-01T00:11:00.000Z"),
      },
    ],
    entries: [
      {
        id: "e-2",
        boardId: null,
        seasonId: null,
        createdAt: new Date("2026-12-03T12:00:00.000Z"),
      },
      {
        id: "e-1",
        boardId: null,
        seasonId: null,
        createdAt: new Date("2026-12-02T08:30:00.000Z"),
      },
    ],
    ballots: [{ id: "b-1", boardId: null, seasonId: null }],
    upvotes: [{ id: "u-1", boardId: null, seasonId: null }],
    deckComments: [{ id: "c-1", boardId: null, seasonId: null }],
    voteEvents: [
      {
        id: "ev-1",
        boardId: null,
        seasonId: null,
        awardId: null,
        awardTitle: "Saltmine Employee of the Month",
      },
      {
        id: "ev-2",
        boardId: null,
        seasonId: null,
        awardId: null,
        awardTitle: "Historical Renamed Award",
      },
    ],
  };
}

const silentLogger = { log: () => {}, warn: () => {}, error: () => {} };

describe("inferAwardTemplateKey", () => {
  it("maps known built-in 1-11 titles, live banner titles, and custom titles deterministically", () => {
    expect(inferAwardTemplateKey({ title: "Saltmine Employee of the Month", sortOrder: 1 })).toBe(
      "saltmine"
    );
    expect(inferAwardTemplateKey({ title: '"Wait, That\'s Legal?"', sortOrder: 2 })).toBe(
      "thats-legal"
    );
    expect(inferAwardTemplateKey({ title: "The Longest Turn Deck", sortOrder: 11 })).toBe(
      "longest-turn"
    );
    expect(inferAwardTemplateKey({ title: "All Removal Tribal", sortOrder: 3 })).toBe(
      "all-removal"
    );
    expect(inferAwardTemplateKey({ title: "Totally Custom Renamed Slot 7", sortOrder: 7 })).toBe(
      "mana-screw"
    );
    expect(inferAwardTemplateKey({ title: "Best Turn-1 Sol Ring Excuse!", sortOrder: 12 })).toBe(
      "best-turn-1-sol-ring-excuse"
    );
  });
});

describe("runBackfill (dry-run rollback + live idempotency)", () => {
  it("rolls back all changes in --dry-run while verifying exact counts and zero null scopes", async () => {
    const mockPrisma = createMockPrisma(buildLegacyStore());
    const snapshotBefore = cloneStore(mockPrisma.getStore());

    const result = await runBackfill({
      prisma: mockPrisma,
      dryRun: true,
      logger: silentLogger,
    });

    expect(result.dryRun).toBe(true);
    expect(result.rolledBack).toBe(true);
    expect(result.owner.email).toBe(DEFAULT_OWNER_EMAIL);
    expect(result.board.slug).toBe(DEFAULT_BOARD_SLUG);
    expect(result.billing).toEqual({ source: "internal", effectiveStatus: "active" });
    expect(result.season.status).toBe("OPEN");
    expect(result.season.openedAt).toBe("2026-12-02T08:30:00.000Z");

    expect(result.before.member.nullBoardId).toBe(2);
    expect(result.after.member.nullBoardId).toBe(0);
    expect(result.after.award.nullBoardId).toBe(0);
    expect(result.after.award.nullSeasonId).toBe(0);
    expect(result.after.entry.nullSeasonId).toBe(0);
    expect(result.after.ballot.nullSeasonId).toBe(0);
    expect(result.after.upvote.nullSeasonId).toBe(0);
    expect(result.after.deckComment.nullSeasonId).toBe(0);
    expect(result.after.voteEvent.nullSeasonId).toBe(0);
    expect(result.after.seasonMember.total).toBe(2);
    expect(result.updated.voteEvents.awardIdsLinked).toBe(1);

    // Underlying store must remain 100% untouched after dry-run rollback
    expect(mockPrisma.getStore()).toEqual(snapshotBefore);
  });

  it("commits cleanly in live mode and produces identical state with zero updates when run twice", async () => {
    const mockPrisma = createMockPrisma(buildLegacyStore());

    const first = await runBackfill({
      prisma: mockPrisma,
      dryRun: false,
      ownerEmail: "Percy@Example.com",
      logger: silentLogger,
    });

    expect(first.dryRun).toBe(false);
    expect(first.owner.email).toBe("percy@example.com");
    expect(first.updated.membersBoardId).toBe(2);
    expect(first.updated.seasonMembersCreated).toBe(2);
    expect(first.updated.awardsUpdated).toBe(3);
    expect(first.updated.voteEvents.awardIdsLinked).toBe(1);

    const storeAfterFirst = cloneStore(mockPrisma.getStore());
    expect(storeAfterFirst.boards).toHaveLength(1);
    expect(storeAfterFirst.billings).toHaveLength(1);
    expect(storeAfterFirst.seasons).toHaveLength(1);
    expect(storeAfterFirst.seasonMembers).toHaveLength(2);
    expect(storeAfterFirst.awards[0].artKey).toBe(1);
    expect(storeAfterFirst.awards[0].templateKey).toBe("saltmine");
    expect(storeAfterFirst.awards[2].artKey).toBe(11);
    expect(storeAfterFirst.awards[2].templateKey).toBe("longest-turn");
    expect(storeAfterFirst.voteEvents[0].awardId).toBe("a-1");
    expect(storeAfterFirst.voteEvents[1].awardId).toBeNull();

    // Run a second time: completely idempotent!
    const second = await runBackfill({
      prisma: mockPrisma,
      dryRun: false,
      ownerEmail: "Percy@Example.com",
      logger: silentLogger,
    });

    expect(second.owner.id).toBe(first.owner.id);
    expect(second.board.id).toBe(first.board.id);
    expect(second.season.id).toBe(first.season.id);
    expect(second.updated.membersBoardId).toBe(0);
    expect(second.updated.seasonMembersCreated).toBe(0);
    expect(second.updated.awardsUpdated).toBe(0);
    expect(second.updated.entries).toEqual({ boardUpdated: 0, seasonUpdated: 0 });
    expect(second.updated.ballots).toEqual({ boardUpdated: 0, seasonUpdated: 0 });
    expect(second.updated.upvotes).toEqual({ boardUpdated: 0, seasonUpdated: 0 });
    expect(second.updated.deckComments).toEqual({ boardUpdated: 0, seasonUpdated: 0 });
    expect(second.updated.voteEvents).toEqual({
      boardUpdated: 0,
      seasonUpdated: 0,
      awardIdsLinked: 0,
    });
    expect(mockPrisma.getStore()).toEqual(storeAfterFirst);
  });
});
