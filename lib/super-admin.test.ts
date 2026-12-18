import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

interface MockUserRow {
  id: string;
  email: string;
  name: string | null;
  imageUrl: string | null;
  googleSubject: string | null;
  discordSubject: string | null;
  trialUsedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

interface MockUserSessionRow {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
}

interface MockBoardBillingRow {
  boardId: string;
  source: string;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  priceId: string | null;
  rawStatus: string | null;
  effectiveStatus: string;
  trialEndsAt: Date | null;
  paidThrough: Date | null;
  cancelAtPeriodEnd: boolean;
  firstFailedAt: Date | null;
  graceEndsAt: Date | null;
  lastSyncedAt: Date | null;
  updatedAt: Date;
}

interface MockBoardRow {
  id: string;
  slug: string;
  name: string;
  ownerUserId: string;
  visibility: string;
  joinMode: string;
  requireVerifiedPlayers: boolean;
  isDefault: boolean;
  disabledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

interface MockSeasonRow {
  id: string;
  boardId: string;
  number: number;
  title: string;
  status: string;
  openedAt: Date | null;
  closedAt: Date | null;
}

interface MockMemberRow {
  id: string;
  boardId: string;
  name: string;
  color: string;
  claimedByUserId: string | null;
  retiredAt: Date | null;
  createdAt: Date;
}

interface MockPlayerSessionRow {
  id: string;
  boardId: string;
  memberId: string;
  userId: string | null;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
}

interface MockVoteEventRow {
  id: string;
  boardId: string;
  action: string;
  memberName: string;
  awardTitle: string;
  commanderName: string;
  createdAt: Date;
}

interface MockDeckCommentRow {
  id: string;
  boardId: string;
  seasonId: string;
  entryId: string;
  authorId: string | null;
  isAnonymous: boolean;
  content: string;
  createdAt: Date;
}

interface MockContentReportRow {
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

const db = vi.hoisted(() => ({
  users: [] as MockUserRow[],
  userSessions: [] as MockUserSessionRow[],
  boards: [] as MockBoardRow[],
  billings: [] as MockBoardBillingRow[],
  seasons: [] as MockSeasonRow[],
  members: [] as MockMemberRow[],
  playerSessions: [] as MockPlayerSessionRow[],
  voteEvents: [] as MockVoteEventRow[],
  deckComments: [] as MockDeckCommentRow[],
  contentReports: [] as MockContentReportRow[],
  counts: {
    awards: new Map<string, number>(),
    entriesByBoard: new Map<string, number>(),
    entriesBySeason: new Map<string, number>(),
    ballotsByBoard: new Map<string, number>(),
    ballotsBySeason: new Map<string, number>(),
    upvotesByBoard: new Map<string, number>(),
    upvotesBySeason: new Map<string, number>(),
    invitesByBoard: new Map<string, number>(),
    notesByBoard: new Map<string, number>(),
  },
}));

const prismaMock = vi.hoisted(() => {
  const buildBoardCounts = (boardId: string, now: Date) => ({
    seasons: db.seasons.filter((s) => s.boardId === boardId).length,
    members: db.members.filter((m) => m.boardId === boardId).length,
    entries: db.counts.entriesByBoard.get(boardId) ?? 0,
    ballots: db.counts.ballotsByBoard.get(boardId) ?? 0,
    upvotes: db.counts.upvotesByBoard.get(boardId) ?? 0,
    deckComments: db.deckComments.filter((c) => c.boardId === boardId).length,
    invites: db.counts.invitesByBoard.get(boardId) ?? 0,
    playerSessions: db.playerSessions.filter(
      (ps) =>
        ps.boardId === boardId &&
        ps.revokedAt === null &&
        ps.expiresAt.getTime() > now.getTime()
    ).length,
    boardNotes: db.counts.notesByBoard.get(boardId) ?? 0,
    contentReports: db.contentReports.filter(
      (r) => r.boardId === boardId && r.status === "open"
    ).length,
  });

  const hydrateBoard = (board: MockBoardRow) => {
    const now = new Date();
    const owner = db.users.find((u) => u.id === board.ownerUserId)!;
    const billing = db.billings.find((b) => b.boardId === board.id) ?? null;
    const seasons = db.seasons
      .filter((s) => s.boardId === board.id)
      .sort((a, b) => b.number - a.number);
    return {
      ...board,
      owner: { id: owner.id, email: owner.email, name: owner.name },
      billing,
      seasons,
      _count: buildBoardCounts(board.id, now),
    };
  };

  const client = {
    userSession: {
      findUnique: vi.fn(async ({ where }: { where: { tokenHash: string } }) => {
        const sess = db.userSessions.find((s) => s.tokenHash === where.tokenHash);
        if (!sess) return null;
        const user = db.users.find((u) => u.id === sess.userId)!;
        return { ...sess, user };
      }),
    },
    user: {
      findMany: vi.fn(async () => {
        return [...db.users]
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .map((u) => ({
            ...u,
            ownedBoards: db.boards
              .filter((b) => b.ownerUserId === u.id)
              .sort((a, b) => {
                if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
                return b.createdAt.getTime() - a.createdAt.getTime();
              })
              .map((b) => {
                const counts = buildBoardCounts(b.id, new Date());
                return {
                  id: b.id,
                  slug: b.slug,
                  name: b.name,
                  isDefault: b.isDefault,
                  disabledAt: b.disabledAt,
                  billing: db.billings.find((bl) => bl.boardId === b.id) ?? null,
                  _count: {
                    seasons: counts.seasons,
                    members: counts.members,
                    entries: counts.entries,
                    ballots: counts.ballots,
                    deckComments: counts.deckComments,
                  },
                };
              }),
          }));
      }),
      upsert: vi.fn(
        async ({
          where,
          create,
        }: {
          where: { email: string };
          update: Record<string, never>;
          create: { email: string };
        }) => {
          let found = db.users.find((u) => u.email === where.email);
          if (!found) {
            const now = new Date();
            found = {
              id: `user-${db.users.length + 1}`,
              email: create.email,
              name: null,
              imageUrl: null,
              googleSubject: null,
              discordSubject: null,
              trialUsedAt: null,
              createdAt: now,
              updatedAt: now,
            };
            db.users.push(found);
          }
          return { id: found.id, email: found.email, name: found.name };
        }
      ),
    },
    board: {
      findMany: vi.fn(
        async (args?: { where?: { ownerUserId?: string; disabledAt?: null } }) => {
          let list = [...db.boards];
          if (args?.where?.ownerUserId) {
            list = list.filter((b) => b.ownerUserId === args.where!.ownerUserId);
          }
          if (args?.where && "disabledAt" in args.where && args.where.disabledAt === null) {
            list = list.filter((b) => b.disabledAt === null);
          }
          list.sort((a, b) => {
            if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
            return b.createdAt.getTime() - a.createdAt.getTime();
          });
          return list.map(hydrateBoard);
        }
      ),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        const board = db.boards.find((b) => b.id === where.id);
        if (!board) return null;
        return hydrateBoard(board);
      }),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Partial<MockBoardRow>;
        }) => {
          const board = db.boards.find((b) => b.id === where.id);
          if (!board) throw new Error("Board not found");
          Object.assign(board, data, { updatedAt: new Date() });
          return hydrateBoard(board);
        }
      ),
    },
    boardBilling: {
      upsert: vi.fn(
        async ({
          where,
          create,
          update,
        }: {
          where: { boardId: string };
          create: Partial<MockBoardBillingRow> & { boardId: string; source: string };
          update: Partial<MockBoardBillingRow>;
        }) => {
          const existing = db.billings.find((b) => b.boardId === where.boardId);
          if (existing) {
            Object.assign(existing, update, { updatedAt: new Date() });
            return existing;
          }
          const created: MockBoardBillingRow = {
            boardId: create.boardId,
            source: create.source,
            stripeCustomerId: null,
            stripeSubscriptionId: null,
            priceId: null,
            rawStatus: null,
            effectiveStatus: create.effectiveStatus ?? "active",
            trialEndsAt: create.trialEndsAt ?? null,
            paidThrough: create.paidThrough ?? null,
            cancelAtPeriodEnd: create.cancelAtPeriodEnd ?? false,
            firstFailedAt: create.firstFailedAt ?? null,
            graceEndsAt: create.graceEndsAt ?? null,
            lastSyncedAt: create.lastSyncedAt ?? null,
            updatedAt: new Date(),
          };
          db.billings.push(created);
          return created;
        }
      ),
    },
    season: {
      count: vi.fn(async ({ where }: { where?: { status?: string } } = {}) => {
        return db.seasons.filter((s) =>
          where?.status ? s.status === where.status : true
        ).length;
      }),
      findMany: vi.fn(async ({ where }: { where: { boardId: string } }) => {
        return db.seasons
          .filter((s) => s.boardId === where.boardId)
          .sort((a, b) => b.number - a.number)
          .map((s) => ({
            ...s,
            _count: {
              awards: db.counts.awards.get(s.id) ?? 0,
              entries: db.counts.entriesBySeason.get(s.id) ?? 0,
              ballots: db.counts.ballotsBySeason.get(s.id) ?? 0,
              upvotes: db.counts.upvotesBySeason.get(s.id) ?? 0,
              deckComments: db.deckComments.filter((c) => c.seasonId === s.id).length,
            },
          }));
      }),
    },
    member: {
      count: vi.fn(async () => db.members.length),
      findMany: vi.fn(
        async (args?: {
          where?: {
            boardId?: string | { not: null };
            claimedByUserId?: { not: null };
          };
        }) => {
          const now = new Date();
          let list = [...db.members];
          if (typeof args?.where?.boardId === "string") {
            list = list.filter((m) => m.boardId === args.where!.boardId);
          }
          if (args?.where?.claimedByUserId?.not === null) {
            list = list.filter((m) => m.claimedByUserId !== null);
          }
          return list.map((m) => {
            const user = m.claimedByUserId
              ? db.users.find((u) => u.id === m.claimedByUserId) ?? null
              : null;
            return {
              ...m,
              claimedByUser: user ? { email: user.email } : null,
              _count: {
                playerSessions: db.playerSessions.filter(
                  (ps) =>
                    ps.memberId === m.id &&
                    ps.revokedAt === null &&
                    ps.expiresAt.getTime() > now.getTime()
                ).length,
              },
            };
          });
        }
      ),
    },
    playerSession: {
      findMany: vi.fn(
        async ({
          where,
        }: {
          where: { revokedAt: null; expiresAt: { gt: Date } };
        }) => {
          return db.playerSessions
            .filter(
              (ps) =>
                ps.revokedAt === null &&
                ps.expiresAt.getTime() > where.expiresAt.gt.getTime()
            )
            .map((ps) => ({ boardId: ps.boardId, memberId: ps.memberId }));
        }
      ),
      updateMany: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { boardId: string; revokedAt: null };
          data: { revokedAt: Date };
        }) => {
          let count = 0;
          for (const ps of db.playerSessions) {
            if (ps.boardId === where.boardId && ps.revokedAt === null) {
              ps.revokedAt = data.revokedAt;
              count += 1;
            }
          }
          return { count };
        }
      ),
    },
    entry: {
      count: vi.fn(async () => {
        let sum = 0;
        for (const v of db.counts.entriesByBoard.values()) sum += v;
        return sum;
      }),
    },
    ballot: {
      count: vi.fn(async () => {
        let sum = 0;
        for (const v of db.counts.ballotsByBoard.values()) sum += v;
        return sum;
      }),
    },
    upvote: {
      count: vi.fn(async () => {
        let sum = 0;
        for (const v of db.counts.upvotesByBoard.values()) sum += v;
        return sum;
      }),
    },
    invite: {
      count: vi.fn(async () => {
        let sum = 0;
        for (const v of db.counts.invitesByBoard.values()) sum += v;
        return sum;
      }),
    },
    voteEvent: {
      groupBy: vi.fn(async () => {
        const latest = new Map<string, Date>();
        for (const ev of db.voteEvents) {
          const prev = latest.get(ev.boardId);
          if (!prev || ev.createdAt.getTime() > prev.getTime()) {
            latest.set(ev.boardId, ev.createdAt);
          }
        }
        return Array.from(latest.entries()).map(([boardId, createdAt]) => ({
          boardId,
          _max: { createdAt },
        }));
      }),
      findMany: vi.fn(
        async ({ where, take }: { where: { boardId: string }; take?: number }) => {
          return db.voteEvents
            .filter((ev) => ev.boardId === where.boardId)
            .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
            .slice(0, take ?? 20);
        }
      ),
    },
    deckComment: {
      count: vi.fn(async () => db.deckComments.length),
      groupBy: vi.fn(async () => {
        const latest = new Map<string, Date>();
        for (const c of db.deckComments) {
          const prev = latest.get(c.boardId);
          if (!prev || c.createdAt.getTime() > prev.getTime()) {
            latest.set(c.boardId, c.createdAt);
          }
        }
        return Array.from(latest.entries()).map(([boardId, createdAt]) => ({
          boardId,
          _max: { createdAt },
        }));
      }),
      findFirst: vi.fn(async ({ where }: { where: { boardId: string } }) => {
        const found = db.deckComments
          .filter((c) => c.boardId === where.boardId)
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
        return found ? { createdAt: found.createdAt } : null;
      }),
    },
    contentReport: {
      count: vi.fn(async ({ where }: { where?: { status?: string } } = {}) => {
        return db.contentReports.filter((r) =>
          where?.status ? r.status === where.status : true
        ).length;
      }),
      findMany: vi.fn(
        async ({ where, take }: { where: { boardId: string }; take?: number }) => {
          return db.contentReports
            .filter((r) => r.boardId === where.boardId)
            .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
            .slice(0, take ?? 10)
            .map((r) => ({
              id: r.id,
              targetType: r.targetType,
              reason: r.reason,
              status: r.status,
              createdAt: r.createdAt,
              resolvedAt: r.resolvedAt,
            }));
        }
      ),
    },
  };

  return {
    ...client,
    $transaction: vi.fn(async (cb: (tx: typeof client) => Promise<unknown>) =>
      cb(client)
    ),
  };
});

vi.mock("./prisma", () => ({
  prisma: prismaMock,
}));

import { HOST_COOKIE_NAME, hashToken } from "./host-auth";
import {
  classifyBoardBillingBucket,
  computeExtendedTrialEndsAt,
  getSuperAdminEmails,
  getSuperAdminSession,
  isSuperAdminEmail,
  requireSuperAdminApi,
  serializeSuperClient,
} from "./super-admin";
import { GET as getOverview } from "@/app/api/super/overview/route";
import { GET as getBoards } from "@/app/api/super/boards/route";
import { GET as getBoardDetail } from "@/app/api/super/boards/[boardId]/route";
import { POST as transferBoard } from "@/app/api/super/boards/[boardId]/transfer/route";
import { POST as updateBilling } from "@/app/api/super/boards/[boardId]/billing/route";
import { POST as updateBoardStatus } from "@/app/api/super/boards/[boardId]/status/route";
import { GET as getHostBoards } from "@/app/api/host/boards/route";

const SUPER_RAW_TOKEN = "super-admin-raw-session-token-1234567890";
const REGULAR_RAW_TOKEN = "regular-host-raw-session-token-1234567890";

function makeRequest(
  url: string,
  options?: {
    method?: string;
    cookieToken?: string | null;
    body?: unknown;
  }
): NextRequest {
  const headers = new Headers();
  if (options?.cookieToken) {
    headers.set("cookie", `${HOST_COOKIE_NAME}=${options.cookieToken}`);
  }
  if (options?.body !== undefined) {
    headers.set("content-type", "application/json");
  }
  return new NextRequest(url, {
    method: options?.method ?? "GET",
    headers,
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
}

function seedFixture() {
  const now = new Date();
  const future = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const past = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);

  db.users = [
    {
      id: "user-legacy",
      email: "owner@jankies.local",
      name: "Legacy Owner",
      imageUrl: null,
      googleSubject: null,
      discordSubject: null,
      trialUsedAt: null,
      createdAt: new Date("2026-01-01T00:00:00Z"),
      updatedAt: new Date("2026-01-01T00:00:00Z"),
    },
    {
      id: "user-percy",
      email: "percycpcpc@gmail.com",
      name: "Percy",
      imageUrl: "https://example.com/percy.png",
      googleSubject: "google-secret-sub-999",
      discordSubject: "discord-secret-sub-888",
      trialUsedAt: new Date("2026-02-01T00:00:00Z"),
      createdAt: new Date("2026-02-01T00:00:00Z"),
      updatedAt: new Date("2026-02-01T00:00:00Z"),
    },
    {
      id: "user-host",
      email: "host@podnight.gg",
      name: "Maya",
      imageUrl: null,
      googleSubject: null,
      discordSubject: "discord-sub-host-1",
      trialUsedAt: null,
      createdAt: new Date("2026-03-01T00:00:00Z"),
      updatedAt: new Date("2026-03-01T00:00:00Z"),
    },
  ];

  db.userSessions = [
    {
      id: "sess-super",
      userId: "user-percy",
      tokenHash: hashToken(SUPER_RAW_TOKEN),
      expiresAt: future,
      revokedAt: null,
      createdAt: now,
    },
    {
      id: "sess-regular",
      userId: "user-host",
      tokenHash: hashToken(REGULAR_RAW_TOKEN),
      expiresAt: future,
      revokedAt: null,
      createdAt: now,
    },
  ];

  db.boards = [
    {
      id: "board-default",
      slug: "2026-jankies",
      name: "The 2026 Jankies",
      ownerUserId: "user-legacy",
      visibility: "public",
      joinMode: "open_claim",
      requireVerifiedPlayers: false,
      isDefault: true,
      disabledAt: null,
      createdAt: new Date("2026-01-02T00:00:00Z"),
      updatedAt: new Date("2026-04-01T12:00:00Z"),
    },
    {
      id: "board-lgs",
      slug: "percylgs",
      name: "Percy LGS Friday Pod",
      ownerUserId: "user-percy",
      visibility: "unlisted",
      joinMode: "verified",
      requireVerifiedPlayers: true,
      isDefault: false,
      disabledAt: null,
      createdAt: new Date("2026-03-10T00:00:00Z"),
      updatedAt: new Date("2026-04-02T12:00:00Z"),
    },
    {
      id: "board-expired",
      slug: "old-salt-pod",
      name: "Old Salt Pod",
      ownerUserId: "user-host",
      visibility: "unlisted",
      joinMode: "open_claim",
      requireVerifiedPlayers: false,
      isDefault: false,
      disabledAt: null,
      createdAt: new Date("2026-03-12T00:00:00Z"),
      updatedAt: new Date("2026-03-20T00:00:00Z"),
    },
  ];

  db.billings = [
    {
      boardId: "board-default",
      source: "internal",
      stripeCustomerId: null,
      stripeSubscriptionId: null,
      priceId: null,
      rawStatus: null,
      effectiveStatus: "active",
      trialEndsAt: null,
      paidThrough: null,
      cancelAtPeriodEnd: false,
      firstFailedAt: null,
      graceEndsAt: null,
      lastSyncedAt: now,
      updatedAt: now,
    },
    {
      boardId: "board-lgs",
      source: "trial",
      stripeCustomerId: null,
      stripeSubscriptionId: null,
      priceId: null,
      rawStatus: null,
      effectiveStatus: "trialing",
      trialEndsAt: future,
      paidThrough: null,
      cancelAtPeriodEnd: false,
      firstFailedAt: null,
      graceEndsAt: null,
      lastSyncedAt: now,
      updatedAt: now,
    },
    {
      boardId: "board-expired",
      source: "trial",
      stripeCustomerId: null,
      stripeSubscriptionId: null,
      priceId: null,
      rawStatus: null,
      effectiveStatus: "trialing",
      trialEndsAt: past,
      paidThrough: null,
      cancelAtPeriodEnd: false,
      firstFailedAt: null,
      graceEndsAt: null,
      lastSyncedAt: now,
      updatedAt: now,
    },
  ];

  db.seasons = [
    {
      id: "season-default-1",
      boardId: "board-default",
      number: 1,
      title: "2026 Season",
      status: "OPEN",
      openedAt: new Date("2026-01-03T00:00:00Z"),
      closedAt: null,
    },
    {
      id: "season-lgs-1",
      boardId: "board-lgs",
      number: 1,
      title: "Spring Pod",
      status: "OPEN",
      openedAt: new Date("2026-03-11T00:00:00Z"),
      closedAt: null,
    },
    {
      id: "season-expired-1",
      boardId: "board-expired",
      number: 1,
      title: "Winter Salt",
      status: "OPEN",
      openedAt: new Date("2026-03-13T00:00:00Z"),
      closedAt: null,
    },
  ];

  db.members = [
    {
      id: "member-1",
      boardId: "board-default",
      name: "Percy",
      color: "#48e3f5",
      claimedByUserId: "user-percy",
      retiredAt: null,
      createdAt: new Date("2026-01-03T00:00:00Z"),
    },
    {
      id: "member-2",
      boardId: "board-default",
      name: "Alex",
      color: "#ff65a5",
      claimedByUserId: null,
      retiredAt: null,
      createdAt: new Date("2026-01-04T00:00:00Z"),
    },
    {
      id: "member-3",
      boardId: "board-lgs",
      name: "Maya",
      color: "#c3fb56",
      claimedByUserId: "user-host",
      retiredAt: null,
      createdAt: new Date("2026-03-11T00:00:00Z"),
    },
  ];

  db.playerSessions = [
    {
      id: "ps-1",
      boardId: "board-default",
      memberId: "member-2",
      userId: null,
      tokenHash: "secret-player-token-hash-1",
      expiresAt: future,
      revokedAt: null,
    },
    {
      id: "ps-2",
      boardId: "board-lgs",
      memberId: "member-3",
      userId: "user-host",
      tokenHash: "secret-player-token-hash-2",
      expiresAt: future,
      revokedAt: null,
    },
  ];

  db.voteEvents = [
    {
      id: "ev-1",
      boardId: "board-default",
      action: "ranked",
      memberName: "Percy",
      awardTitle: "Saltiest Deck",
      commanderName: "Tergrid, God of Fright",
      createdAt: new Date("2026-04-05T15:30:00Z"),
    },
  ];

  db.deckComments = [
    {
      id: "comment-secret-1",
      boardId: "board-default",
      seasonId: "season-default-1",
      entryId: "entry-1",
      authorId: "secret-anonymous-author-id-999",
      isAnonymous: true,
      content: "TOP SECRET ANONYMOUS ROAST CONTENT",
      createdAt: new Date("2026-04-06T18:00:00Z"),
    },
  ];

  db.contentReports = [
    {
      id: "rep-1",
      boardId: "board-default",
      reporterMemberId: "member-2",
      targetType: "comment",
      targetId: "comment-secret-1",
      reason: "Too spicy for table talk",
      status: "open",
      createdAt: new Date("2026-04-06T19:00:00Z"),
      resolvedAt: null,
    },
  ];

  db.counts.awards = new Map([
    ["season-default-1", 11],
    ["season-lgs-1", 3],
  ]);
  db.counts.entriesByBoard = new Map([
    ["board-default", 26],
    ["board-lgs", 8],
    ["board-expired", 4],
  ]);
  db.counts.entriesBySeason = new Map([
    ["season-default-1", 26],
    ["season-lgs-1", 8],
  ]);
  db.counts.ballotsByBoard = new Map([
    ["board-default", 120],
    ["board-lgs", 19],
    ["board-expired", 6],
  ]);
  db.counts.ballotsBySeason = new Map([
    ["season-default-1", 120],
    ["season-lgs-1", 19],
  ]);
  db.counts.upvotesByBoard = new Map([
    ["board-default", 42],
    ["board-lgs", 7],
  ]);
  db.counts.upvotesBySeason = new Map([
    ["season-default-1", 42],
    ["season-lgs-1", 7],
  ]);
  db.counts.invitesByBoard = new Map([
    ["board-default", 2],
    ["board-lgs", 4],
  ]);
  db.counts.notesByBoard = new Map([["board-default", 3]]);
}

describe("Phase 5: Super Admin Console & Board Ownership Transfer", () => {
  const originalSuperAdmins = process.env.SUPER_ADMIN_EMAILS;
  const originalOwnerEmail = process.env.OWNER_EMAIL;

  beforeEach(() => {
    vi.clearAllMocks();
    seedFixture();
    process.env.SUPER_ADMIN_EMAILS = "  PercyCPCPC@gmail.com , ops@jankies.gg ";
    delete process.env.OWNER_EMAIL;
  });

  afterEach(() => {
    if (originalSuperAdmins === undefined) {
      delete process.env.SUPER_ADMIN_EMAILS;
    } else {
      process.env.SUPER_ADMIN_EMAILS = originalSuperAdmins;
    }
    if (originalOwnerEmail === undefined) {
      delete process.env.OWNER_EMAIL;
    } else {
      process.env.OWNER_EMAIL = originalOwnerEmail;
    }
  });

  describe("Super Admin authorization helpers", () => {
    it("normalizes comma-separated SUPER_ADMIN_EMAILS and requires exact match", () => {
      expect(getSuperAdminEmails()).toEqual([
        "percycpcpc@gmail.com",
        "ops@jankies.gg",
      ]);
      expect(isSuperAdminEmail("percycpcpc@gmail.com")).toBe(true);
      expect(isSuperAdminEmail("  PERCYCPCPC@GMAIL.COM  ")).toBe(true);
      expect(isSuperAdminEmail("ops@jankies.gg")).toBe(true);
      expect(isSuperAdminEmail("percycpcpc@gmail.com.evil.test")).toBe(false);
      expect(isSuperAdminEmail("host@podnight.gg")).toBe(false);
      expect(isSuperAdminEmail("")).toBe(false);
      expect(isSuperAdminEmail(null)).toBe(false);
      expect(isSuperAdminEmail(undefined)).toBe(false);
    });

    it("falls back to OWNER_EMAIL when SUPER_ADMIN_EMAILS is unset or blank", () => {
      process.env.SUPER_ADMIN_EMAILS = " ,  ";
      process.env.OWNER_EMAIL = "  FallbackOwner@Example.COM ";

      expect(getSuperAdminEmails()).toEqual(["fallbackowner@example.com"]);
      expect(isSuperAdminEmail("fallbackowner@example.com")).toBe(true);
      expect(isSuperAdminEmail("percycpcpc@gmail.com")).toBe(false);

      delete process.env.SUPER_ADMIN_EMAILS;
      delete process.env.OWNER_EMAIL;
      expect(getSuperAdminEmails()).toEqual([]);
      expect(isSuperAdminEmail("fallbackowner@example.com")).toBe(false);
    });

    it("enforces 401 when signed out and 403 when signed in as non-super-admin", async () => {
      const signedOutReq = makeRequest("http://localhost:3000/api/super/overview");
      const signedOutRes = await requireSuperAdminApi(signedOutReq);
      expect(signedOutRes).toBeInstanceOf(NextResponse);
      expect((signedOutRes as NextResponse).status).toBe(401);
      expect((signedOutRes as NextResponse).headers.get("Cache-Control")).toBe(
        "private, no-store"
      );
      expect(await (signedOutRes as NextResponse).json()).toEqual({
        error: "Super admin sign-in required.",
      });
      expect(await getSuperAdminSession(signedOutReq)).toBeNull();

      const regularReq = makeRequest("http://localhost:3000/api/super/overview", {
        cookieToken: REGULAR_RAW_TOKEN,
      });
      const regularRes = await requireSuperAdminApi(regularReq);
      expect(regularRes).toBeInstanceOf(NextResponse);
      expect((regularRes as NextResponse).status).toBe(403);
      expect(await (regularRes as NextResponse).json()).toEqual({
        error: "Super admin access required.",
      });
      expect(await getSuperAdminSession(regularReq)).toBeNull();

      const superReq = makeRequest("http://localhost:3000/api/super/overview", {
        cookieToken: SUPER_RAW_TOKEN,
      });
      const superAuth = await requireSuperAdminApi(superReq);
      expect(superAuth).not.toBeInstanceOf(NextResponse);
      expect((superAuth as { session: { user: { email: string } } }).session.user.email).toBe(
        "percycpcpc@gmail.com"
      );
      const session = await getSuperAdminSession(superReq);
      expect(session?.user.email).toBe("percycpcpc@gmail.com");
    });

    it("exposes isSuperAdmin flag on GET /api/host/boards", async () => {
      const superRes = await getHostBoards(
        makeRequest("http://localhost:3000/api/host/boards", {
          cookieToken: SUPER_RAW_TOKEN,
        })
      );
      expect(superRes.status).toBe(200);
      const superBody = await superRes.json();
      expect(superBody.isSuperAdmin).toBe(true);

      const regularRes = await getHostBoards(
        makeRequest("http://localhost:3000/api/host/boards", {
          cookieToken: REGULAR_RAW_TOKEN,
        })
      );
      expect(regularRes.status).toBe(200);
      const regularBody = await regularRes.json();
      expect(regularBody.isSuperAdmin).toBe(false);
    });
  });

  describe("POST /api/super/boards/[boardId]/transfer", () => {
    it("upserts target user, reassigns Board.ownerUserId, and is idempotent", async () => {
      const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});

      const firstRes = await transferBoard(
        makeRequest("http://localhost:3000/api/super/boards/board-default/transfer", {
          method: "POST",
          cookieToken: SUPER_RAW_TOKEN,
          body: { targetEmail: "  NEW-OWNER@Example.COM " },
        }),
        { params: Promise.resolve({ boardId: "board-default" }) }
      );
      expect(firstRes.status).toBe(200);
      expect(firstRes.headers.get("Cache-Control")).toBe("private, no-store");
      const firstBody = await firstRes.json();
      expect(firstBody.boardId).toBe("board-default");
      expect(firstBody.owner.email).toBe("new-owner@example.com");

      const updatedBoard = db.boards.find((b) => b.id === "board-default")!;
      expect(updatedBoard.ownerUserId).toBe(firstBody.owner.id);
      expect(db.users.some((u) => u.email === "new-owner@example.com")).toBe(true);

      // Idempotent second call to same owner should succeed without calling board.update again
      prismaMock.board.update.mockClear();
      const secondRes = await transferBoard(
        makeRequest("http://localhost:3000/api/super/boards/board-default/transfer", {
          method: "POST",
          cookieToken: SUPER_RAW_TOKEN,
          body: { targetEmail: "new-owner@example.com" },
        }),
        { params: Promise.resolve({ boardId: "board-default" }) }
      );
      expect(secondRes.status).toBe(200);
      const secondBody = await secondRes.json();
      expect(secondBody.owner.id).toBe(firstBody.owner.id);
      expect(prismaMock.board.update).not.toHaveBeenCalled();

      expect(infoSpy).toHaveBeenCalledWith(
        "[super-admin] board ownership transferred",
        expect.objectContaining({
          boardId: "board-default",
          slug: "2026-jankies",
          targetEmail: "new-owner@example.com",
          actorEmail: "percycpcpc@gmail.com",
        })
      );
      infoSpy.mockRestore();
    });

    it("rejects invalid email payloads with 400", async () => {
      const res = await transferBoard(
        makeRequest("http://localhost:3000/api/super/boards/board-default/transfer", {
          method: "POST",
          cookieToken: SUPER_RAW_TOKEN,
          body: { targetEmail: "not-an-email" },
        }),
        { params: Promise.resolve({ boardId: "board-default" }) }
      );
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.error).toMatch(/valid/i);
    });
  });

  describe("POST /api/super/boards/[boardId]/status", () => {
    it("refuses disabling the default board with 400", async () => {
      const res = await updateBoardStatus(
        makeRequest("http://localhost:3000/api/super/boards/board-default/status", {
          method: "POST",
          cookieToken: SUPER_RAW_TOKEN,
          body: { disabled: true },
        }),
        { params: Promise.resolve({ boardId: "board-default" }) }
      );
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({
        error: "Cannot disable the default board; transfer or unset default first.",
      });
      expect(db.boards.find((b) => b.id === "board-default")!.disabledAt).toBeNull();
    });

    it("disables a non-default board, revokes active player sessions, and re-enables cleanly", async () => {
      const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});

      const disableRes = await updateBoardStatus(
        makeRequest("http://localhost:3000/api/super/boards/board-lgs/status", {
          method: "POST",
          cookieToken: SUPER_RAW_TOKEN,
          body: { disabled: true },
        }),
        { params: Promise.resolve({ boardId: "board-lgs" }) }
      );
      expect(disableRes.status).toBe(200);
      const disableBody = await disableRes.json();
      expect(disableBody.disabled).toBe(true);
      expect(disableBody.disabledAt).toBeTruthy();
      expect(disableBody.revokedPlayerSessions).toBe(1);

      // Board-lgs player session revoked; default board session untouched
      expect(db.playerSessions.find((ps) => ps.id === "ps-2")!.revokedAt).not.toBeNull();
      expect(db.playerSessions.find((ps) => ps.id === "ps-1")!.revokedAt).toBeNull();

      // Re-enable clears disabledAt
      const enableRes = await updateBoardStatus(
        makeRequest("http://localhost:3000/api/super/boards/board-lgs/status", {
          method: "POST",
          cookieToken: SUPER_RAW_TOKEN,
          body: { disabled: false },
        }),
        { params: Promise.resolve({ boardId: "board-lgs" }) }
      );
      expect(enableRes.status).toBe(200);
      const enableBody = await enableRes.json();
      expect(enableBody.disabled).toBe(false);
      expect(enableBody.disabledAt).toBeNull();
      expect(db.boards.find((b) => b.id === "board-lgs")!.disabledAt).toBeNull();

      infoSpy.mockRestore();
    });
  });

  describe("POST /api/super/boards/[boardId]/billing", () => {
    it("computes extend_trial from max(now, existing trialEndsAt) + days without mutating user.trialUsedAt", async () => {
      const now = new Date("2026-05-01T00:00:00Z");
      const futureEnd = new Date("2026-05-05T00:00:00Z");
      const pastEnd = new Date("2026-04-20T00:00:00Z");

      expect(computeExtendedTrialEndsAt(futureEnd, 7, now).toISOString()).toBe(
        "2026-05-12T00:00:00.000Z"
      );
      expect(computeExtendedTrialEndsAt(pastEnd, 7, now).toISOString()).toBe(
        "2026-05-08T00:00:00.000Z"
      );

      const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
      const beforeBillingCount = db.billings.length;
      const beforeTrialUsedAt = db.users.find((u) => u.id === "user-host")!.trialUsedAt;

      const extendRes = await updateBilling(
        makeRequest("http://localhost:3000/api/super/boards/board-expired/billing", {
          method: "POST",
          cookieToken: SUPER_RAW_TOKEN,
          body: { action: "extend_trial", days: 14 },
        }),
        { params: Promise.resolve({ boardId: "board-expired" }) }
      );
      expect(extendRes.status).toBe(200);
      const extendBody = await extendRes.json();
      expect(extendBody.billing.source).toBe("trial");
      expect(extendBody.billing.effectiveStatus).toBe("trialing");
      expect(extendBody.billingBucket).toBe("trialing");

      // Preserves BoardBilling PK uniqueness (upsert updates existing row)
      expect(db.billings.length).toBe(beforeBillingCount);
      // Does NOT touch user.trialUsedAt
      expect(db.users.find((u) => u.id === "user-host")!.trialUsedAt).toBe(
        beforeTrialUsedAt
      );

      const compRes = await updateBilling(
        makeRequest("http://localhost:3000/api/super/boards/board-expired/billing", {
          method: "POST",
          cookieToken: SUPER_RAW_TOKEN,
          body: { action: "comp_internal" },
        }),
        { params: Promise.resolve({ boardId: "board-expired" }) }
      );
      expect(compRes.status).toBe(200);
      const compBody = await compRes.json();
      expect(compBody.billing.source).toBe("internal");
      expect(compBody.billing.effectiveStatus).toBe("active");
      expect(compBody.billing.trialEndsAt).toBeNull();
      expect(compBody.billing.graceEndsAt).toBeNull();
      expect(compBody.billingBucket).toBe("internal");
      expect(db.billings.length).toBe(beforeBillingCount);

      // Rejects out-of-range days
      const badDaysRes = await updateBilling(
        makeRequest("http://localhost:3000/api/super/boards/board-expired/billing", {
          method: "POST",
          cookieToken: SUPER_RAW_TOKEN,
          body: { action: "extend_trial", days: 120 },
        }),
        { params: Promise.resolve({ boardId: "board-expired" }) }
      );
      expect(badDaysRes.status).toBe(400);

      infoSpy.mockRestore();
    });
  });

  describe("Overview, Boards & Detail privacy and serialization", () => {
    it("computes overview totals/buckets and never leaks tokenHash, OAuth subjects, or anonymous comment authors", async () => {
      const overviewRes = await getOverview(
        makeRequest("http://localhost:3000/api/super/overview", {
          cookieToken: SUPER_RAW_TOKEN,
        })
      );
      expect(overviewRes.status).toBe(200);
      expect(overviewRes.headers.get("Cache-Control")).toBe("private, no-store");
      const overview = await overviewRes.json();
      const overviewText = JSON.stringify(overview);

      expect(overview.totals).toMatchObject({
        userCount: 3,
        boardCount: 3,
        disabledBoardCount: 0,
        openSeasonCount: 3,
        memberCount: 3,
        entryCount: 38,
        ballotCount: 145,
        upvoteCount: 49,
        commentCount: 1,
        inviteCount: 6,
        openReportCount: 1,
      });
      expect(overview.billingBuckets).toEqual({
        internal: 1,
        trialing: 1,
        active: 0,
        past_due: 0,
        readOnly: 1,
        disabled: 0,
      });

      const percyClient = overview.clients.find(
        (c: { email: string }) => c.email === "percycpcpc@gmail.com"
      );
      expect(percyClient.googleLinked).toBe(true);
      expect(percyClient.discordLinked).toBe(true);
      expect(percyClient.boardCount).toBe(1);

      // Privacy assertions across overview, boards list, and board detail
      const boardsRes = await getBoards(
        makeRequest("http://localhost:3000/api/super/boards", {
          cookieToken: SUPER_RAW_TOKEN,
        })
      );
      expect(boardsRes.status).toBe(200);
      const boardsJson = await boardsRes.json();
      const boardsText = JSON.stringify(boardsJson);

      const defaultBoard = boardsJson.boards.find(
        (b: { slug: string }) => b.slug === "2026-jankies"
      );
      expect(defaultBoard.counts.members).toBe(2);
      expect(defaultBoard.counts.verifiedMembers).toBe(1);
      expect(defaultBoard.counts.claimedMembers).toBe(2);
      // Latest activity should pick DeckComment at 2026-04-06T18:00:00Z over VoteEvent and board.updatedAt
      expect(defaultBoard.lastActivityAt).toBe("2026-04-06T18:00:00.000Z");

      const detailRes = await getBoardDetail(
        makeRequest("http://localhost:3000/api/super/boards/board-default", {
          cookieToken: SUPER_RAW_TOKEN,
        }),
        { params: Promise.resolve({ boardId: "board-default" }) }
      );
      expect(detailRes.status).toBe(200);
      const detailJson = await detailRes.json();
      const detailText = JSON.stringify(detailJson);

      expect(detailJson.seasons).toHaveLength(1);
      expect(detailJson.members).toHaveLength(2);
      expect(detailJson.recentEvents).toHaveLength(1);
      expect(detailJson.recentReports).toHaveLength(1);
      expect(detailJson.recentReports[0]).not.toHaveProperty("reporterMemberId");

      for (const blob of [overviewText, boardsText, detailText]) {
        expect(blob).not.toContain("tokenHash");
        expect(blob).not.toContain("password");
        expect(blob).not.toContain("google-secret-sub-999");
        expect(blob).not.toContain("discord-secret-sub-888");
        expect(blob).not.toContain("secret-player-token-hash");
        expect(blob).not.toContain("secret-anonymous-author-id-999");
        expect(blob).not.toContain("TOP SECRET ANONYMOUS ROAST CONTENT");
      }
    });

    it("classifies all 6 billing buckets accurately and serializes client safely", () => {
      const now = new Date("2026-06-01T00:00:00Z");
      expect(
        classifyBoardBillingBucket(
          { disabledAt: now, billing: { source: "internal", effectiveStatus: "active" } },
          now
        )
      ).toBe("disabled");
      expect(
        classifyBoardBillingBucket(
          { disabledAt: null, billing: { source: "internal", effectiveStatus: "active" } },
          now
        )
      ).toBe("internal");
      expect(
        classifyBoardBillingBucket(
          {
            disabledAt: null,
            billing: {
              source: "trial",
              effectiveStatus: "trialing",
              trialEndsAt: new Date("2026-06-08T00:00:00Z"),
            },
          },
          now
        )
      ).toBe("trialing");
      expect(
        classifyBoardBillingBucket(
          {
            disabledAt: null,
            billing: { source: "stripe", effectiveStatus: "active" },
          },
          now
        )
      ).toBe("active");
      expect(
        classifyBoardBillingBucket(
          {
            disabledAt: null,
            billing: { source: "stripe", effectiveStatus: "past_due" },
          },
          now
        )
      ).toBe("past_due");
      expect(
        classifyBoardBillingBucket(
          {
            disabledAt: null,
            billing: {
              source: "trial",
              effectiveStatus: "trialing",
              trialEndsAt: new Date("2026-05-20T00:00:00Z"),
            },
          },
          now
        )
      ).toBe("readOnly");

      const serialized = serializeSuperClient(
        {
          id: "u1",
          email: "test@example.com",
          name: "Test",
          imageUrl: null,
          createdAt: now,
          trialUsedAt: null,
          googleSubject: "secret-g",
          discordSubject: null,
          ownedBoards: [],
        },
        now
      );
      expect(serialized.googleLinked).toBe(true);
      expect(serialized.discordLinked).toBe(false);
      expect("googleSubject" in serialized).toBe(false);
      expect("discordSubject" in serialized).toBe(false);
    });
  });
});
