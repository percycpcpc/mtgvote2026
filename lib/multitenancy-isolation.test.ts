import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { hashToken } from "./host-auth";

const ALPHA_BOARD_ID = "aaaa0000-0000-4000-8000-000000000001";
const BETA_BOARD_ID = "bbbb0000-0000-4000-8000-000000000002";
const ALPHA_SEASON_ID = "aaaa0000-0000-4000-8000-000000000011";
const BETA_SEASON_ID = "bbbb0000-0000-4000-8000-000000000022";
const ALPHA_AWARD_ID = "aaaa0000-0000-4000-8000-000000000101";
const BETA_AWARD_ID = "bbbb0000-0000-4000-8000-000000000202";
const ALPHA_MEMBER_1 = "aaaa0000-0000-4000-8000-000000001001";
const ALPHA_MEMBER_2 = "aaaa0000-0000-4000-8000-000000001002";
const BETA_MEMBER_1 = "bbbb0000-0000-4000-8000-000000002001";
const ALPHA_ENTRY_1 = "aaaa0000-0000-4000-8000-000000010001";
const BETA_ENTRY_1 = "bbbb0000-0000-4000-8000-000000020001";

interface StoreState {
  boards: Array<{
    id: string;
    slug: string;
    name: string;
    ownerUserId: string;
    visibility: string;
    joinMode: string;
    isDefault: boolean;
    disabledAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    billing: {
      boardId: string;
      source: string;
      effectiveStatus: string;
      trialEndsAt: Date | null;
      paidThrough: Date | null;
      cancelAtPeriodEnd: boolean;
      firstFailedAt: Date | null;
      graceEndsAt: Date | null;
    } | null;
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
    authorId: string | null;
    kind: string;
    isAnonymous: boolean;
    content: string;
    createdAt: Date;
  }>;
  events: Array<{
    id: string;
    boardId: string;
    seasonId: string;
    awardId: string | null;
    memberId: string | null;
    memberName: string;
    memberColor: string;
    awardTitle: string;
    commanderName: string;
    action: string;
    createdAt: Date;
  }>;
  invites: Array<{
    id: string;
    boardId: string;
    reservedMemberId: string | null;
    tokenHash: string;
    expiresAt: Date | null;
    maxUses: number;
    usedCount: number;
    revokedAt: Date | null;
    createdAt: Date;
  }>;
  playerSessions: Array<{
    id: string;
    boardId: string;
    memberId: string;
    tokenHash: string;
    expiresAt: Date;
    revokedAt: Date | null;
  }>;
  adminBoardId: string | null;
}

const store = vi.hoisted<StoreState>(() => ({
  boards: [],
  seasons: [],
  members: [],
  seasonMembers: [],
  awards: [],
  entries: [],
  ballots: [],
  upvotes: [],
  comments: [],
  events: [],
  invites: [],
  playerSessions: [],
  adminBoardId: null,
}));

function matchWhere<T extends Record<string, unknown>>(
  row: T,
  where?: Record<string, unknown>
): boolean {
  if (!where) return true;
  for (const [key, cond] of Object.entries(where)) {
    if (cond === undefined) continue;
    if (key === "OR" && Array.isArray(cond)) {
      if (!cond.some((sub) => matchWhere(row, sub as Record<string, unknown>))) {
        return false;
      }
      continue;
    }
    const val = row[key];
    if (cond === null) {
      if (val !== null && val !== undefined) return false;
      continue;
    }
    if (typeof cond === "object" && !(cond instanceof Date)) {
      const c = cond as Record<string, unknown>;
      if ("in" in c && Array.isArray(c.in)) {
        if (!c.in.includes(val)) return false;
      }
      if ("equals" in c && typeof c.equals === "string") {
        if (c.mode === "insensitive") {
          if (String(val ?? "").toLowerCase() !== c.equals.toLowerCase()) return false;
        } else if (val !== c.equals) {
          return false;
        }
      }
      if ("gt" in c && c.gt instanceof Date) {
        if (!(val instanceof Date) || val.getTime() <= c.gt.getTime()) return false;
      }
      if ("gte" in c && c.gte instanceof Date) {
        if (!(val instanceof Date) || val.getTime() < c.gte.getTime()) return false;
      }
      if ("lt" in c && typeof c.lt === "number") {
        if (typeof val !== "number" || val >= c.lt) return false;
      }
      continue;
    }
    if (val !== cond) return false;
  }
  return true;
}

const prismaHarness = vi.hoisted(() => {
  const client = {
    board: {
      findFirst: vi.fn(async ({ where }: { where?: Record<string, unknown> } = {}) =>
        store.boards.find((b) => matchWhere(b, where)) ?? null
      ),
      findUnique: vi.fn(async ({ where }: { where: { id?: string; slug?: string } }) =>
        store.boards.find(
          (b) => (where.id ? b.id === where.id : b.slug === where.slug)
        ) ?? null
      ),
    },
    season: {
      findFirst: vi.fn(async ({ where }: { where?: Record<string, unknown> } = {}) =>
        store.seasons.find((s) => matchWhere(s, where)) ?? null
      ),
      findMany: vi.fn(async ({ where }: { where?: Record<string, unknown> } = {}) =>
        store.seasons.filter((s) => matchWhere(s, where))
      ),
      findUnique: vi.fn(
        async ({
          where,
        }: {
          where: { id?: string; boardId_number?: { boardId: string; number: number } };
        }) => {
          if (where.id) return store.seasons.find((s) => s.id === where.id) ?? null;
          if (where.boardId_number) {
            return (
              store.seasons.find(
                (s) =>
                  s.boardId === where.boardId_number!.boardId &&
                  s.number === where.boardId_number!.number
              ) ?? null
            );
          }
          return null;
        }
      ),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: { revision?: { increment: number } };
        }) => {
          const s = store.seasons.find((item) => item.id === where.id)!;
          if (data.revision?.increment) s.revision += data.revision.increment;
          return s;
        }
      ),
    },
    member: {
      findMany: vi.fn(async ({ where }: { where?: Record<string, unknown> } = {}) =>
        store.members.filter((m) => matchWhere(m, where))
      ),
      findFirst: vi.fn(async ({ where }: { where?: Record<string, unknown> } = {}) =>
        store.members.find((m) => matchWhere(m, where)) ?? null
      ),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        store.members.find((m) => m.id === where.id) ?? null
      ),
      create: vi.fn(
        async ({ data }: { data: { boardId: string; name: string; color: string } }) => {
          const m = {
            id: `00000000-0000-4000-8000-${String(store.members.length + 100).padStart(12, "0")}`,
            boardId: data.boardId,
            name: data.name,
            color: data.color,
            retiredAt: null,
            createdAt: new Date(),
          };
          store.members.push(m);
          return m;
        }
      ),
      count: vi.fn(async ({ where }: { where?: Record<string, unknown> } = {}) =>
        store.members.filter((m) => matchWhere(m, where)).length
      ),
    },
    seasonMember: {
      findMany: vi.fn(async ({ where }: { where?: Record<string, unknown> } = {}) =>
        store.seasonMembers.filter((sm) => matchWhere(sm, where))
      ),
      findFirst: vi.fn(async ({ where }: { where?: Record<string, unknown> } = {}) =>
        store.seasonMembers.find((sm) => matchWhere(sm, where)) ?? null
      ),
      create: vi.fn(async ({ data }: { data: StoreState["seasonMembers"][number] }) => {
        const row = { ...data, createdAt: new Date() };
        store.seasonMembers.push(row);
        return row;
      }),
      upsert: vi.fn(
        async ({
          where,
          create,
        }: {
          where: {
            boardId_seasonId_memberId: {
              boardId: string;
              seasonId: string;
              memberId: string;
            };
          };
          create: Omit<StoreState["seasonMembers"][number], "createdAt">;
        }) => {
          const k = where.boardId_seasonId_memberId;
          const existing = store.seasonMembers.find(
            (sm) =>
              sm.boardId === k.boardId &&
              sm.seasonId === k.seasonId &&
              sm.memberId === k.memberId
          );
          if (existing) return existing;
          const row = { ...create, createdAt: new Date() };
          store.seasonMembers.push(row);
          return row;
        }
      ),
    },
    award: {
      findMany: vi.fn(async ({ where }: { where?: Record<string, unknown> } = {}) =>
        store.awards
          .filter((a) => matchWhere(a, where))
          .sort((a, b) => a.sortOrder - b.sortOrder)
      ),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        store.awards.find((a) => a.id === where.id) ?? null
      ),
    },
    entry: {
      findMany: vi.fn(async ({ where }: { where?: Record<string, unknown> } = {}) =>
        store.entries
          .filter((e) => matchWhere(e, where))
          .map((e) => ({
            ...e,
            owner: store.members.find((m) => m.id === e.ownerId)!,
            submittedBy: store.members.find((m) => m.id === e.submittedById)!,
            _count: {
              comments: store.comments.filter((c) => c.entryId === e.id).length,
            },
          }))
      ),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        store.entries.find((e) => e.id === where.id) ?? null
      ),
      count: vi.fn(async ({ where }: { where?: Record<string, unknown> } = {}) =>
        store.entries.filter((e) => matchWhere(e, where)).length
      ),
    },
    ballot: {
      findMany: vi.fn(async ({ where }: { where?: Record<string, unknown> } = {}) =>
        store.ballots.filter((b) => matchWhere(b, where))
      ),
      deleteMany: vi.fn(async ({ where }: { where?: Record<string, unknown> } = {}) => {
        const before = store.ballots.length;
        store.ballots = store.ballots.filter((b) => !matchWhere(b, where));
        return { count: before - store.ballots.length };
      }),
      createMany: vi.fn(
        async ({
          data,
        }: {
          data: Array<Omit<StoreState["ballots"][number], "id">>;
        }) => {
          for (const d of data) {
            store.ballots.push({ id: `bal-${store.ballots.length + 1}`, ...d });
          }
          return { count: data.length };
        }
      ),
    },
    upvote: {
      findMany: vi.fn(async ({ where }: { where?: Record<string, unknown> } = {}) =>
        store.upvotes.filter((u) => matchWhere(u, where))
      ),
      findUnique: vi.fn(
        async ({
          where,
        }: {
          where: {
            awardId_entryId_memberId: {
              awardId: string;
              entryId: string;
              memberId: string;
            };
          };
        }) => {
          const k = where.awardId_entryId_memberId;
          return (
            store.upvotes.find(
              (u) =>
                u.awardId === k.awardId &&
                u.entryId === k.entryId &&
                u.memberId === k.memberId
            ) ?? null
          );
        }
      ),
      create: vi.fn(
        async ({ data }: { data: Omit<StoreState["upvotes"][number], "id"> }) => {
          const u = { id: `up-${store.upvotes.length + 1}`, ...data };
          store.upvotes.push(u);
          return u;
        }
      ),
      deleteMany: vi.fn(async ({ where }: { where?: Record<string, unknown> } = {}) => {
        const before = store.upvotes.length;
        store.upvotes = store.upvotes.filter((u) => !matchWhere(u, where));
        return { count: before - store.upvotes.length };
      }),
    },
    deckComment: {
      findMany: vi.fn(async ({ where }: { where?: Record<string, unknown> } = {}) =>
        store.comments
          .filter((c) => matchWhere(c, where))
          .map((c) => ({
            ...c,
            author: c.authorId
              ? store.members.find((m) => m.id === c.authorId) ?? null
              : null,
          }))
      ),
      findFirst: vi.fn(async ({ where }: { where?: Record<string, unknown> } = {}) =>
        store.comments.find((c) => matchWhere(c, where)) ?? null
      ),
      create: vi.fn(
        async ({
          data,
        }: {
          data: Omit<StoreState["comments"][number], "id" | "createdAt">;
        }) => {
          const row = {
            id: `cmt-${store.comments.length + 1}`,
            ...data,
            createdAt: new Date(),
          };
          store.comments.push(row);
          return {
            ...row,
            author: row.authorId
              ? store.members.find((m) => m.id === row.authorId) ?? null
              : null,
          };
        }
      ),
    },
    voteEvent: {
      findMany: vi.fn(async ({ where }: { where?: Record<string, unknown> } = {}) =>
        store.events.filter((e) => matchWhere(e, where))
      ),
      createMany: vi.fn(
        async ({
          data,
        }: {
          data: Array<Omit<StoreState["events"][number], "id" | "createdAt">>;
        }) => {
          for (const d of data) {
            store.events.push({
              id: `ev-${store.events.length + 1}`,
              ...d,
              createdAt: new Date(),
            });
          }
          return { count: data.length };
        }
      ),
      create: vi.fn(
        async ({
          data,
        }: {
          data: Omit<StoreState["events"][number], "id" | "createdAt">;
        }) => {
          const ev = {
            id: `ev-${store.events.length + 1}`,
            ...data,
            createdAt: new Date(),
          };
          store.events.push(ev);
          return ev;
        }
      ),
    },
    invite: {
      findUnique: vi.fn(async ({ where }: { where: { tokenHash: string } }) =>
        store.invites.find((i) => i.tokenHash === where.tokenHash) ?? null
      ),
      updateMany: vi.fn(
        async ({
          where,
          data,
        }: {
          where: Record<string, unknown>;
          data: { usedCount: { increment: number } };
        }) => {
          let count = 0;
          for (const inv of store.invites) {
            if (matchWhere(inv, where)) {
              inv.usedCount += data.usedCount.increment;
              count += 1;
            }
          }
          return { count };
        }
      ),
    },
    playerSession: {
      findUnique: vi.fn(async ({ where }: { where: { tokenHash: string } }) =>
        store.playerSessions.find((s) => s.tokenHash === where.tokenHash) ?? null
      ),
      findFirst: vi.fn(async ({ where }: { where?: Record<string, unknown> } = {}) =>
        store.playerSessions.find((s) => matchWhere(s, where)) ?? null
      ),
      findMany: vi.fn(async ({ where }: { where?: Record<string, unknown> } = {}) =>
        store.playerSessions.filter((s) => matchWhere(s, where))
      ),
      create: vi.fn(
        async ({
          data,
        }: {
          data: { boardId: string; memberId: string; tokenHash: string; expiresAt: Date };
        }) => {
          const s = {
            id: `ps-${store.playerSessions.length + 1}`,
            ...data,
            revokedAt: null,
          };
          store.playerSessions.push(s);
          return s;
        }
      ),
      updateMany: vi.fn(
        async ({
          where,
          data,
        }: {
          where?: Record<string, unknown>;
          data: { revokedAt: Date };
        }) => {
          let count = 0;
          for (const s of store.playerSessions) {
            if (matchWhere(s, where)) {
              s.revokedAt = data.revokedAt;
              count += 1;
            }
          }
          return { count };
        }
      ),
    },
    seasonResult: {
      findUnique: vi.fn(async () => null),
    },
  };

  return {
    ...client,
    $transaction: vi.fn(async (cb: (tx: typeof client) => Promise<unknown>) => cb(client)),
  };
});

vi.mock("./prisma", () => ({ prisma: prismaHarness }));
vi.mock("./admin-auth", () => ({
  isAdminAuthenticated: vi.fn(async (boardId?: string) =>
    Boolean(boardId && store.adminBoardId === boardId)
  ),
}));

import { PLAYER_COOKIE_NAME } from "./player-auth";
import { GET as bootstrapGet } from "@/app/api/bootstrap/route";
import { GET as resultsGet } from "@/app/api/awards/[awardId]/results/route";
import { PUT as ballotPut } from "@/app/api/awards/[awardId]/ballot/route";
import { POST as upvotePost } from "@/app/api/awards/[awardId]/upvote/route";
import { GET as commentsGet, POST as commentsPost } from "@/app/api/entries/[id]/comments/route";
import { POST as joinPost } from "@/app/api/b/[slug]/join/route";

function seedTwoBoards() {
  const now = new Date();
  const future = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  store.adminBoardId = null;

  store.boards = [
    {
      id: ALPHA_BOARD_ID,
      slug: "pod-alpha",
      name: "Pod Alpha",
      ownerUserId: "user-alpha",
      visibility: "unlisted",
      joinMode: "open_claim",
      isDefault: false,
      disabledAt: null,
      createdAt: now,
      updatedAt: now,
      billing: {
        boardId: ALPHA_BOARD_ID,
        source: "stripe",
        effectiveStatus: "active",
        trialEndsAt: null,
        paidThrough: future,
        cancelAtPeriodEnd: false,
        firstFailedAt: null,
        graceEndsAt: null,
      },
    },
    {
      id: BETA_BOARD_ID,
      slug: "pod-beta",
      name: "Pod Beta",
      ownerUserId: "user-beta",
      visibility: "unlisted",
      joinMode: "open_claim",
      isDefault: false,
      disabledAt: null,
      createdAt: now,
      updatedAt: now,
      billing: {
        boardId: BETA_BOARD_ID,
        source: "stripe",
        effectiveStatus: "active",
        trialEndsAt: null,
        paidThrough: future,
        cancelAtPeriodEnd: false,
        firstFailedAt: null,
        graceEndsAt: null,
      },
    },
  ];

  store.seasons = [
    {
      id: ALPHA_SEASON_ID,
      boardId: ALPHA_BOARD_ID,
      number: 1,
      title: "Season 1",
      status: "OPEN",
      openedAt: now,
      closedAt: null,
      rulesVersion: 1,
      revision: 1,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: BETA_SEASON_ID,
      boardId: BETA_BOARD_ID,
      number: 1,
      title: "Season 1",
      status: "OPEN",
      openedAt: now,
      closedAt: null,
      rulesVersion: 1,
      revision: 1,
      createdAt: now,
      updatedAt: now,
    },
  ];

  // IDENTICAL member names on BOTH boards!
  store.members = [
    {
      id: ALPHA_MEMBER_1,
      boardId: ALPHA_BOARD_ID,
      name: "Percy",
      color: "#39ecff",
      retiredAt: null,
      createdAt: now,
    },
    {
      id: ALPHA_MEMBER_2,
      boardId: ALPHA_BOARD_ID,
      name: "Dave",
      color: "#c0fc49",
      retiredAt: null,
      createdAt: now,
    },
    {
      id: BETA_MEMBER_1,
      boardId: BETA_BOARD_ID,
      name: "Percy",
      color: "#ff64ac",
      retiredAt: null,
      createdAt: now,
    },
  ];

  store.seasonMembers = [
    {
      boardId: ALPHA_BOARD_ID,
      seasonId: ALPHA_SEASON_ID,
      memberId: ALPHA_MEMBER_1,
      displayName: "Percy",
      color: "#39ecff",
      status: "active",
      createdAt: now,
    },
    {
      boardId: ALPHA_BOARD_ID,
      seasonId: ALPHA_SEASON_ID,
      memberId: ALPHA_MEMBER_2,
      displayName: "Dave",
      color: "#c0fc49",
      status: "active",
      createdAt: now,
    },
    {
      boardId: BETA_BOARD_ID,
      seasonId: BETA_SEASON_ID,
      memberId: BETA_MEMBER_1,
      displayName: "Percy",
      color: "#ff64ac",
      status: "active",
      createdAt: now,
    },
  ];

  // IDENTICAL award titles & sortOrders on BOTH boards!
  store.awards = [
    {
      id: ALPHA_AWARD_ID,
      boardId: ALPHA_BOARD_ID,
      seasonId: ALPHA_SEASON_ID,
      title: "Saltmine Employee of the Month",
      citation: "The deck nobody wants to sit next to ever again.",
      sortOrder: 1,
      templateKey: "saltmine",
      artKey: 1,
      createdAt: now,
    },
    {
      id: BETA_AWARD_ID,
      boardId: BETA_BOARD_ID,
      seasonId: BETA_SEASON_ID,
      title: "Saltmine Employee of the Month",
      citation: "The deck nobody wants to sit next to ever again.",
      sortOrder: 1,
      templateKey: "saltmine",
      artKey: 1,
      createdAt: now,
    },
  ];

  store.entries = [
    {
      id: ALPHA_ENTRY_1,
      boardId: ALPHA_BOARD_ID,
      seasonId: ALPHA_SEASON_ID,
      scryfallId: "scry-alpha",
      commanderName: "Tergrid, God of Fright",
      imageUrl: "https://example.com/a.webp",
      artCropUrl: "https://example.com/a-art.webp",
      displayImageUrl: "https://example.com/a-disp.webp",
      artRefreshedAt: now,
      setCode: "khm",
      colors: ["B"],
      deckName: "Alpha Tergrid",
      tagline: "Alpha salt",
      ownerId: ALPHA_MEMBER_1,
      submittedById: ALPHA_MEMBER_1,
      isDemo: false,
      createdAt: now,
    },
    {
      id: BETA_ENTRY_1,
      boardId: BETA_BOARD_ID,
      seasonId: BETA_SEASON_ID,
      scryfallId: "scry-beta",
      commanderName: "Tergrid, God of Fright",
      imageUrl: "https://example.com/b.webp",
      artCropUrl: "https://example.com/b-art.webp",
      displayImageUrl: "https://example.com/b-disp.webp",
      artRefreshedAt: now,
      setCode: "khm",
      colors: ["B"],
      deckName: "Beta Tergrid",
      tagline: "Beta salt",
      ownerId: BETA_MEMBER_1,
      submittedById: BETA_MEMBER_1,
      isDemo: false,
      createdAt: now,
    },
  ];

  store.ballots = [
    {
      id: "bal-alpha-secret",
      boardId: ALPHA_BOARD_ID,
      seasonId: ALPHA_SEASON_ID,
      awardId: ALPHA_AWARD_ID,
      entryId: ALPHA_ENTRY_1,
      memberId: ALPHA_MEMBER_1,
      rank: 1,
    },
  ];
  store.upvotes = [];
  store.comments = [
    {
      id: "cmt-alpha-anon",
      boardId: ALPHA_BOARD_ID,
      seasonId: ALPHA_SEASON_ID,
      entryId: ALPHA_ENTRY_1,
      authorId: ALPHA_MEMBER_1,
      kind: "funny",
      isAnonymous: true,
      content: "Secret anonymous roast on Alpha",
      createdAt: now,
    },
  ];
  store.events = [];
  store.invites = [];
  store.playerSessions = [
    {
      id: "ps-alpha-1",
      boardId: ALPHA_BOARD_ID,
      memberId: ALPHA_MEMBER_1,
      tokenHash: hashToken("token-alpha-percy"),
      expiresAt: future,
      revokedAt: null,
    },
    {
      id: "ps-beta-1",
      boardId: BETA_BOARD_ID,
      memberId: BETA_MEMBER_1,
      tokenHash: hashToken("token-beta-percy"),
      expiresAt: future,
      revokedAt: null,
    },
  ];
}

describe("Two-board tenant isolation, anti-spoofing, invites & read-only enforcement", () => {
  beforeEach(() => {
    seedTwoBoards();
    vi.clearAllMocks();
  });

  it("strictly isolates bootstrap, results, and private ballots across two boards with identical names & titles", async () => {
    // 1. Bootstrap pod-alpha vs pod-beta never leaks records
    const alphaRes = await bootstrapGet(
      new NextRequest("http://localhost/api/bootstrap?board=pod-alpha")
    );
    expect(alphaRes.status).toBe(200);
    const alphaJson = await alphaRes.json();
    expect(alphaJson.board.slug).toBe("pod-alpha");
    expect(alphaJson.entries.map((e: { id: string }) => e.id)).toEqual([ALPHA_ENTRY_1]);
    expect(alphaJson.awards.map((a: { id: string }) => a.id)).toEqual([ALPHA_AWARD_ID]);

    const betaRes = await bootstrapGet(
      new NextRequest("http://localhost/api/bootstrap?board=pod-beta")
    );
    const betaJson = await betaRes.json();
    expect(betaJson.board.slug).toBe("pod-beta");
    expect(betaJson.entries.map((e: { id: string }) => e.id)).toEqual([BETA_ENTRY_1]);
    expect(betaJson.awards.map((a: { id: string }) => a.id)).toEqual([BETA_AWARD_ID]);

    // 2. Spoofing ?viewerId=<ALPHA_MEMBER_1> without cookie MUST NOT reveal their private ballot
    const spoofResultsRes = await resultsGet(
      new NextRequest(
        `http://localhost/api/awards/${ALPHA_AWARD_ID}/results?board=pod-alpha&viewerId=${ALPHA_MEMBER_1}`
      ),
      { params: Promise.resolve({ awardId: ALPHA_AWARD_ID }) }
    );
    expect(spoofResultsRes.status).toBe(200);
    const spoofResults = await spoofResultsRes.json();
    expect(spoofResults.viewerBallot).toEqual({ "1": null, "2": null, "3": null });

    // 3. Presenting pod-beta's cookie to pod-alpha also MUST NOT reveal pod-alpha's private ballot
    const crossCookieRes = await resultsGet(
      new NextRequest(
        `http://localhost/api/awards/${ALPHA_AWARD_ID}/results?board=pod-alpha`,
        { headers: { cookie: `${PLAYER_COOKIE_NAME}=token-beta-percy` } }
      ),
      { params: Promise.resolve({ awardId: ALPHA_AWARD_ID }) }
    );
    const crossCookieJson = await crossCookieRes.json();
    expect(crossCookieJson.viewerBallot).toEqual({ "1": null, "2": null, "3": null });

    // 4. Presenting pod-alpha's real cookie DOES reveal ALPHA_MEMBER_1's own ballot
    const validCookieRes = await resultsGet(
      new NextRequest(
        `http://localhost/api/awards/${ALPHA_AWARD_ID}/results?board=pod-alpha`,
        { headers: { cookie: `${PLAYER_COOKIE_NAME}=token-alpha-percy` } }
      ),
      { params: Promise.resolve({ awardId: ALPHA_AWARD_ID }) }
    );
    const validCookieJson = await validCookieRes.json();
    expect(validCookieJson.viewerBallot).toEqual({
      "1": ALPHA_ENTRY_1,
      "2": null,
      "3": null,
    });

    // 5. Querying pod-beta's awardId under ?board=pod-alpha returns 404
    const foreignAwardRes = await resultsGet(
      new NextRequest(
        `http://localhost/api/awards/${BETA_AWARD_ID}/results?board=pod-alpha`
      ),
      { params: Promise.resolve({ awardId: BETA_AWARD_ID }) }
    );
    expect(foreignAwardRes.status).toBe(404);
  });

  it("blocks cross-board writes (ballots, upvotes, comments) and never leaks anonymous comment authors across boards", async () => {
    const ballotsBefore = store.ballots.length;

    // Alpha player tries to vote in Beta's award under ?board=pod-alpha -> 404
    const crossAwardWrite = await ballotPut(
      new NextRequest(
        `http://localhost/api/awards/${BETA_AWARD_ID}/ballot?board=pod-alpha`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            cookie: `${PLAYER_COOKIE_NAME}=token-alpha-percy`,
          },
          body: JSON.stringify({ ranks: { "1": BETA_ENTRY_1, "2": null, "3": null } }),
        }
      ),
      { params: Promise.resolve({ awardId: BETA_AWARD_ID }) }
    );
    expect(crossAwardWrite.status).toBe(404);

    // Alpha player tries to put Beta's entryId into Alpha's award ballot -> 400
    const crossEntryWrite = await ballotPut(
      new NextRequest(
        `http://localhost/api/awards/${ALPHA_AWARD_ID}/ballot?board=pod-alpha`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            cookie: `${PLAYER_COOKIE_NAME}=token-alpha-percy`,
          },
          body: JSON.stringify({ ranks: { "1": BETA_ENTRY_1, "2": null, "3": null } }),
        }
      ),
      { params: Promise.resolve({ awardId: ALPHA_AWARD_ID }) }
    );
    expect(crossEntryWrite.status).toBe(400);
    expect(store.ballots.length).toBe(ballotsBefore);

    // Beta admin reading Alpha's comments MUST NOT see anonymous realAuthor
    store.adminBoardId = BETA_BOARD_ID;
    const commentsRes = await commentsGet(
      new NextRequest(
        `http://localhost/api/entries/${ALPHA_ENTRY_1}/comments?board=pod-alpha`
      ),
      { params: Promise.resolve({ id: ALPHA_ENTRY_1 }) }
    );
    expect(commentsRes.status).toBe(200);
    const commentsJson = await commentsRes.json();
    expect(commentsJson.comments).toHaveLength(1);
    expect(commentsJson.comments[0].author).toBeNull();
    expect(commentsJson.comments[0].authorId).toBeUndefined();
    expect(commentsJson.comments[0].realAuthor).toBeUndefined();

    // Reading Alpha's entry under ?board=pod-beta returns 404
    const crossCommentRead = await commentsGet(
      new NextRequest(
        `http://localhost/api/entries/${ALPHA_ENTRY_1}/comments?board=pod-beta`
      ),
      { params: Promise.resolve({ id: ALPHA_ENTRY_1 }) }
    );
    expect(crossCommentRead.status).toBe(404);
  });

  it("enforces revocable invite limits and blocks writes with 403 BOARD_READ_ONLY on lapsed boards and 409 SEASON_CLOSED on closed seasons", async () => {
    const rawInvite = "invite-secret-one-use";
    store.invites.push({
      id: "inv-1",
      boardId: ALPHA_BOARD_ID,
      reservedMemberId: null,
      tokenHash: hashToken(rawInvite),
      expiresAt: new Date(Date.now() + 60_000),
      maxUses: 1,
      usedCount: 0,
      revokedAt: null,
      createdAt: new Date(),
    });

    // First use of 1-use invite succeeds and sets jankies_player cookie
    const join1 = await joinPost(
      new NextRequest("http://localhost/api/b/pod-alpha/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inviteToken: rawInvite, memberId: ALPHA_MEMBER_2 }),
      }),
      { params: Promise.resolve({ slug: "pod-alpha" }) }
    );
    expect(join1.status).toBe(200);
    expect(join1.headers.get("set-cookie")).toContain(`${PLAYER_COOKIE_NAME}=`);

    // Second use of exhausted 1-use invite -> 410
    const join2 = await joinPost(
      new NextRequest("http://localhost/api/b/pod-alpha/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inviteToken: rawInvite, name: "Newcomer" }),
      }),
      { params: Promise.resolve({ slug: "pod-alpha" }) }
    );
    expect(join2.status).toBe(410);

    // Lapse pod-alpha billing (canceled) -> ALL gameplay writes return 403 BOARD_READ_ONLY
    store.boards[0].billing!.effectiveStatus = "canceled";

    const lapsedBallot = await ballotPut(
      new NextRequest(
        `http://localhost/api/awards/${ALPHA_AWARD_ID}/ballot?board=pod-alpha`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            cookie: `${PLAYER_COOKIE_NAME}=token-alpha-percy`,
          },
          body: JSON.stringify({ ranks: { "1": ALPHA_ENTRY_1, "2": null, "3": null } }),
        }
      ),
      { params: Promise.resolve({ awardId: ALPHA_AWARD_ID }) }
    );
    expect(lapsedBallot.status).toBe(403);
    expect((await lapsedBallot.json()).error).toBe("BOARD_READ_ONLY");

    const lapsedUpvote = await upvotePost(
      new NextRequest(
        `http://localhost/api/awards/${ALPHA_AWARD_ID}/upvote?board=pod-alpha`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            cookie: `${PLAYER_COOKIE_NAME}=token-alpha-percy`,
          },
          body: JSON.stringify({ entryId: ALPHA_ENTRY_1 }),
        }
      ),
      { params: Promise.resolve({ awardId: ALPHA_AWARD_ID }) }
    );
    expect(lapsedUpvote.status).toBe(403);
    expect((await lapsedUpvote.json()).error).toBe("BOARD_READ_ONLY");

    const lapsedComment = await commentsPost(
      new NextRequest(
        `http://localhost/api/entries/${ALPHA_ENTRY_1}/comments?board=pod-alpha`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            cookie: `${PLAYER_COOKIE_NAME}=token-alpha-percy`,
          },
          body: JSON.stringify({
            kind: "comment",
            isAnonymous: false,
            content: "Blocked on lapsed board",
          }),
        }
      ),
      { params: Promise.resolve({ id: ALPHA_ENTRY_1 }) }
    );
    expect(lapsedComment.status).toBe(403);
    expect((await lapsedComment.json()).error).toBe("BOARD_READ_ONLY");

    // Closed season -> returns 409 SEASON_CLOSED even if billing becomes active again
    store.boards[0].billing!.effectiveStatus = "active";
    store.seasons[0].status = "CLOSED";

    const closedBallot = await ballotPut(
      new NextRequest(
        `http://localhost/api/awards/${ALPHA_AWARD_ID}/ballot?board=pod-alpha`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            cookie: `${PLAYER_COOKIE_NAME}=token-alpha-percy`,
          },
          body: JSON.stringify({ ranks: { "1": ALPHA_ENTRY_1, "2": null, "3": null } }),
        }
      ),
      { params: Promise.resolve({ awardId: ALPHA_AWARD_ID }) }
    );
    expect(closedBallot.status).toBe(409);
    expect((await closedBallot.json()).error).toBe("SEASON_CLOSED");
  });
});
