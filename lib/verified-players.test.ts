import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { buildBoardJoinReturnPath, validateSafeReturnPath } from "./safe-return-path";
import {
  buildDiscordStartUrl,
  buildJoinPreviewUrl,
  buildJoinRequestBody,
  buildMagicLinkRequestBody,
  fetchVerifiedPlayerSession,
  resolvePlayerAuthErrorMessage,
  signOutVerifiedPlayer,
} from "./verified-player-client";

interface MockUser {
  id: string;
  email: string;
  name: string | null;
  imageUrl: string | null;
  googleSubject: string | null;
  discordSubject: string | null;
  trialUsedAt: Date | null;
}

interface MockUserSession {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
}

interface MockLoginToken {
  id: string;
  email: string;
  tokenHash: string;
  redirectPath: string | null;
  expiresAt: Date;
  consumedAt: Date | null;
  createdAt: Date;
}

interface MockBoard {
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
}

interface MockSeason {
  id: string;
  boardId: string;
  number: number;
  title: string;
  status: string;
  openedAt?: Date | null;
  closedAt?: Date | null;
  revision?: number;
}

interface MockMember {
  id: string;
  boardId: string;
  name: string;
  color: string;
  claimedByUserId: string | null;
  retiredAt: Date | null;
  createdAt: Date;
}

interface MockInvite {
  id: string;
  boardId: string;
  reservedMemberId: string | null;
  tokenHash: string;
  expiresAt: Date | null;
  maxUses: number;
  usedCount: number;
  revokedAt: Date | null;
  createdAt: Date;
}

interface MockPlayerSession {
  id: string;
  boardId: string;
  memberId: string;
  userId: string | null;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
}

const db = vi.hoisted(() => ({
  users: [] as MockUser[],
  userSessions: [] as MockUserSession[],
  loginTokens: [] as MockLoginToken[],
  boards: [] as MockBoard[],
  seasons: [] as MockSeason[],
  members: [] as MockMember[],
  invites: [] as MockInvite[],
  playerSessions: [] as MockPlayerSession[],
}));

let idSeq = 1;
const nextUuid = () =>
  `aaaa0000-0000-4000-8000-${String(idSeq++).padStart(12, "0")}`;

const prismaMock = vi.hoisted(() => {
  const tx = {
    user: {
      findUnique: vi.fn(
        async ({
          where,
        }: {
          where: {
            id?: string;
            email?: string;
            googleSubject?: string;
            discordSubject?: string;
          };
        }) => {
          return (
            db.users.find(
              (u) =>
                (where.id && u.id === where.id) ||
                (where.email && u.email === where.email) ||
                (where.googleSubject && u.googleSubject === where.googleSubject) ||
                (where.discordSubject && u.discordSubject === where.discordSubject)
            ) ?? null
          );
        }
      ),
      upsert: vi.fn(
        async ({ where, create }: { where: { email: string }; create: { email: string } }) => {
          let found = db.users.find((u) => u.email === where.email);
          if (!found) {
            found = {
              id: nextUuid(),
              email: create.email,
              name: null,
              imageUrl: null,
              googleSubject: null,
              discordSubject: null,
              trialUsedAt: null,
            };
            db.users.push(found);
          }
          return found;
        }
      ),
      create: vi.fn(
        async ({
          data,
        }: {
          data: {
            email: string;
            name?: string | null;
            imageUrl?: string | null;
            googleSubject?: string | null;
            discordSubject?: string | null;
          };
        }) => {
          const row: MockUser = {
            id: nextUuid(),
            email: data.email,
            name: data.name ?? null,
            imageUrl: data.imageUrl ?? null,
            googleSubject: data.googleSubject ?? null,
            discordSubject: data.discordSubject ?? null,
            trialUsedAt: null,
          };
          db.users.push(row);
          return row;
        }
      ),
      update: vi.fn(
        async ({ where, data }: { where: { id: string }; data: Partial<MockUser> }) => {
          const row = db.users.find((u) => u.id === where.id)!;
          Object.assign(row, data);
          return row;
        }
      ),
    },
    userSession: {
      create: vi.fn(
        async ({
          data,
        }: {
          data: { userId: string; tokenHash: string; expiresAt: Date };
        }) => {
          const row: MockUserSession = {
            id: nextUuid(),
            userId: data.userId,
            tokenHash: data.tokenHash,
            expiresAt: data.expiresAt,
            revokedAt: null,
          };
          db.userSessions.push(row);
          return row;
        }
      ),
      findUnique: vi.fn(async ({ where }: { where: { tokenHash: string } }) => {
        const s = db.userSessions.find((x) => x.tokenHash === where.tokenHash);
        if (!s) return null;
        const user = db.users.find((u) => u.id === s.userId)!;
        return { ...s, user };
      }),
    },
    loginToken: {
      create: vi.fn(
        async ({
          data,
        }: {
          data: {
            email: string;
            tokenHash: string;
            expiresAt: Date;
            redirectPath?: string | null;
          };
        }) => {
          const row: MockLoginToken = {
            id: nextUuid(),
            email: data.email,
            tokenHash: data.tokenHash,
            redirectPath: data.redirectPath ?? null,
            expiresAt: data.expiresAt,
            consumedAt: null,
            createdAt: new Date(),
          };
          db.loginTokens.push(row);
          return row;
        }
      ),
      count: vi.fn(
        async ({
          where,
        }: {
          where: { email: string; createdAt: { gte: Date } };
        }) => {
          return db.loginTokens.filter(
            (t) =>
              t.email === where.email &&
              t.createdAt.getTime() >= where.createdAt.gte.getTime()
          ).length;
        }
      ),
      updateMany: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { tokenHash: string; consumedAt: null; expiresAt: { gt: Date } };
          data: { consumedAt: Date };
        }) => {
          let count = 0;
          for (const t of db.loginTokens) {
            if (
              t.tokenHash === where.tokenHash &&
              t.consumedAt === null &&
              t.expiresAt.getTime() > where.expiresAt.gt.getTime()
            ) {
              t.consumedAt = data.consumedAt;
              count += 1;
            }
          }
          return { count };
        }
      ),
      findUnique: vi.fn(async ({ where }: { where: { tokenHash: string } }) => {
        return db.loginTokens.find((t) => t.tokenHash === where.tokenHash) ?? null;
      }),
    },
    board: {
      findUnique: vi.fn(
        async ({ where }: { where: { slug?: string; id?: string } }) => {
          return (
            db.boards.find((b) =>
              where.slug ? b.slug === where.slug : b.id === where.id
            ) ?? null
          );
        }
      ),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: { requireVerifiedPlayers?: boolean; joinMode?: string };
        }) => {
          const b = db.boards.find((x) => x.id === where.id)!;
          if (data.requireVerifiedPlayers !== undefined) {
            b.requireVerifiedPlayers = data.requireVerifiedPlayers;
          }
          if (data.joinMode !== undefined) {
            b.joinMode = data.joinMode;
          }
          return b;
        }
      ),
    },
    season: {
      findFirst: vi.fn(
        async ({ where }: { where: { boardId: string; status?: string } }) => {
          const list = db.seasons.filter(
            (s) =>
              s.boardId === where.boardId &&
              (where.status ? s.status === where.status : true)
          );
          return list.sort((a, b) => b.number - a.number)[0] ?? null;
        }
      ),
      findMany: vi.fn(async ({ where }: { where: { boardId: string } }) => {
        return db.seasons
          .filter((s) => s.boardId === where.boardId)
          .sort((a, b) => b.number - a.number);
      }),
    },
    award: {
      findMany: vi.fn(async () => []),
    },
    entry: {
      findMany: vi.fn(async () => []),
    },
    ballot: {
      findMany: vi.fn(async () => []),
    },
    upvote: {
      findMany: vi.fn(async () => []),
    },
    voteEvent: {
      findMany: vi.fn(async () => []),
    },
    member: {
      findMany: vi.fn(
        async ({
          where,
        }: {
          where?: { boardId?: string; retiredAt?: null };
        }) => {
          return db.members.filter(
            (m) =>
              (!where?.boardId || m.boardId === where.boardId) &&
              (where?.retiredAt === null ? m.retiredAt === null : true)
          );
        }
      ),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        return db.members.find((m) => m.id === where.id) ?? null;
      }),
      findFirst: vi.fn(
        async ({
          where,
        }: {
          where: {
            boardId?: string;
            name?: { equals: string; mode?: string };
            claimedByUserId?: string | null;
            retiredAt?: null;
          };
        }) => {
          const matches = db.members
            .filter(
              (m) =>
                (!where.boardId || m.boardId === where.boardId) &&
                (!where.name ||
                  m.name.toLowerCase() === where.name.equals.toLowerCase()) &&
                (where.claimedByUserId === undefined ||
                  m.claimedByUserId === where.claimedByUserId) &&
                (where.retiredAt === null ? m.retiredAt === null : true)
            )
            .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
          return matches[0] ?? null;
        }
      ),
      create: vi.fn(
        async ({
          data,
        }: {
          data: {
            boardId: string;
            name: string;
            color: string;
            claimedByUserId?: string | null;
          };
        }) => {
          const row: MockMember = {
            id: nextUuid(),
            boardId: data.boardId,
            name: data.name,
            color: data.color,
            claimedByUserId: data.claimedByUserId ?? null,
            retiredAt: null,
            createdAt: new Date(),
          };
          db.members.push(row);
          return row;
        }
      ),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: { claimedByUserId?: string | null };
        }) => {
          const row = db.members.find((m) => m.id === where.id)!;
          if ("claimedByUserId" in data) {
            row.claimedByUserId = data.claimedByUserId ?? null;
          }
          return row;
        }
      ),
    },
    invite: {
      findUnique: vi.fn(async ({ where }: { where: { tokenHash: string } }) => {
        return db.invites.find((i) => i.tokenHash === where.tokenHash) ?? null;
      }),
      updateMany: vi.fn(
        async ({
          where,
        }: {
          where: {
            id: string;
            boardId: string;
            revokedAt: null;
            usedCount: { lt: number };
          };
        }) => {
          const inv = db.invites.find(
            (i) =>
              i.id === where.id &&
              i.boardId === where.boardId &&
              i.revokedAt === null &&
              i.usedCount < where.usedCount.lt
          );
          if (!inv) return { count: 0 };
          inv.usedCount += 1;
          return { count: 1 };
        }
      ),
    },
    playerSession: {
      findUnique: vi.fn(async ({ where }: { where: { tokenHash: string } }) => {
        return db.playerSessions.find((s) => s.tokenHash === where.tokenHash) ?? null;
      }),
      findFirst: vi.fn(
        async ({
          where,
        }: {
          where: {
            boardId: string;
            memberId: string;
            revokedAt: null;
            expiresAt: { gt: Date };
          };
        }) => {
          return (
            db.playerSessions.find(
              (s) =>
                s.boardId === where.boardId &&
                s.memberId === where.memberId &&
                s.revokedAt === null &&
                s.expiresAt.getTime() > where.expiresAt.gt.getTime()
            ) ?? null
          );
        }
      ),
      findMany: vi.fn(
        async ({
          where,
        }: {
          where: {
            boardId: string;
            revokedAt: null;
            expiresAt: { gt: Date };
          };
        }) => {
          return db.playerSessions.filter(
            (s) =>
              s.boardId === where.boardId &&
              s.revokedAt === null &&
              s.expiresAt.getTime() > where.expiresAt.gt.getTime()
          );
        }
      ),
      create: vi.fn(
        async ({
          data,
        }: {
          data: {
            boardId: string;
            memberId: string;
            userId?: string | null;
            tokenHash: string;
            expiresAt: Date;
          };
        }) => {
          const row: MockPlayerSession = {
            id: nextUuid(),
            boardId: data.boardId,
            memberId: data.memberId,
            userId: data.userId ?? null,
            tokenHash: data.tokenHash,
            expiresAt: data.expiresAt,
            revokedAt: null,
          };
          db.playerSessions.push(row);
          return row;
        }
      ),
      updateMany: vi.fn(
        async ({
          where,
          data,
        }: {
          where: {
            boardId?: string;
            memberId?: string;
            tokenHash?: string;
            revokedAt: null;
          };
          data: { revokedAt: Date };
        }) => {
          let count = 0;
          for (const s of db.playerSessions) {
            if (
              s.revokedAt === null &&
              (!where.boardId || s.boardId === where.boardId) &&
              (!where.memberId || s.memberId === where.memberId) &&
              (!where.tokenHash || s.tokenHash === where.tokenHash)
            ) {
              s.revokedAt = data.revokedAt;
              count += 1;
            }
          }
          return { count };
        }
      ),
    },
  };

  return {
    ...tx,
    $transaction: vi.fn(async (cb: (client: typeof tx) => Promise<unknown>) => cb(tx)),
  };
});

vi.mock("./prisma", () => ({ prisma: prismaMock }));

import {
  HOST_COOKIE_NAME,
  hashToken,
  resetMagicLinkRateLimiter,
} from "./host-auth";
import { OAUTH_STATE_COOKIE_NAME, verifyOAuthStateCookie } from "./oauth";
import { PLAYER_COOKIE_NAME } from "./player-auth";
import { GET as joinGet, POST as joinPost } from "@/app/api/b/[slug]/join/route";
import { GET as bootstrapGet } from "@/app/api/bootstrap/route";
import { POST as membersPost } from "@/app/api/members/route";
import { POST as claimLegacyPost } from "@/app/api/b/[slug]/claim-legacy/route";
import { GET as playerSessionGet } from "@/app/api/b/[slug]/auth/session/route";
import { POST as playerAuthRequestPost } from "@/app/api/b/[slug]/auth/request/route";
import { GET as playerDiscordStartGet } from "@/app/api/b/[slug]/auth/discord/start/route";
import { GET as discordCallbackGet } from "@/app/api/host/auth/discord/callback/route";
import { POST as hostVerifyPost } from "@/app/api/host/auth/verify/route";
import { PATCH as patchHostBoard } from "@/app/api/host/boards/[boardId]/route";
import * as joinPageMod from "@/app/b/[slug]/join/page";

const HOST_USER_ID = "11111111-1111-4111-8111-111111111111";
const USER_A_ID = "22222222-2222-4222-8222-222222222222";
const USER_B_ID = "33333333-3333-4333-8333-333333333333";

const VERIFIED_BOARD_ID = "44444444-4444-4444-8444-444444444444";
const OPEN_BOARD_ID = "55555555-5555-4555-8555-555555555555";

const SEAT_ALEX_ID = "66666666-6666-4666-8666-666666666666";
const SEAT_MAYA_ID = "77777777-7777-4777-8777-777777777777";
const OPEN_SEAT_PERCY_ID = "88888888-8888-4888-8888-888888888888";

const HOST_SESSION_TOKEN = "host-session-token-abcdef123456";
const USER_A_SESSION_TOKEN = "user-a-session-token-abcdef123456";
const USER_B_SESSION_TOKEN = "user-b-session-token-abcdef123456";

const SHARED_INVITE_TOKEN = "shared-invite-token-xyz987";
const RESERVED_RECOVERY_TOKEN = "reserved-recovery-token-xyz987";

function reqWith(
  url: string,
  method: string,
  options?: { cookies?: Record<string, string>; body?: unknown }
): NextRequest {
  const cookieHeader = options?.cookies
    ? Object.entries(options.cookies)
        .map(([k, v]) => `${k}=${v}`)
        .join("; ")
    : "";
  return new NextRequest(url, {
    method,
    headers: {
      ...(cookieHeader ? { cookie: cookieHeader } : {}),
      ...(options?.body !== undefined ? { "content-type": "application/json" } : {}),
    },
    ...(options?.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
}

describe("Phase 4: Verified Player Login (Discord / Email Magic Link)", () => {
  const origEnv = { ...process.env };
  const future = new Date("2028-01-01T00:00:00.000Z");

  beforeEach(() => {
    db.users.length = 0;
    db.userSessions.length = 0;
    db.loginTokens.length = 0;
    db.boards.length = 0;
    db.seasons.length = 0;
    db.members.length = 0;
    db.invites.length = 0;
    db.playerSessions.length = 0;
    idSeq = 1;
    resetMagicLinkRateLimiter();
    delete process.env.RESEND_API_KEY;
    delete process.env.DISCORD_CLIENT_ID;
    delete process.env.DISCORD_CLIENT_SECRET;
    process.env.APP_URL = "https://jankies.test";
    vi.clearAllMocks();

    db.users.push(
      {
        id: HOST_USER_ID,
        email: "host@pod.gg",
        name: "Pod Host",
        imageUrl: null,
        googleSubject: null,
        discordSubject: null,
        trialUsedAt: null,
      },
      {
        id: USER_A_ID,
        email: "alex@pod.gg",
        name: "Alex",
        imageUrl: "https://cdn.discordapp.com/avatars/1/a.png",
        googleSubject: null,
        discordSubject: "discord-alex-1",
        trialUsedAt: null,
      },
      {
        id: USER_B_ID,
        email: "maya@pod.gg",
        name: "Maya",
        imageUrl: null,
        googleSubject: null,
        discordSubject: "discord-maya-2",
        trialUsedAt: null,
      }
    );

    db.userSessions.push(
      {
        id: "us-host",
        userId: HOST_USER_ID,
        tokenHash: hashToken(HOST_SESSION_TOKEN),
        expiresAt: future,
        revokedAt: null,
      },
      {
        id: "us-a",
        userId: USER_A_ID,
        tokenHash: hashToken(USER_A_SESSION_TOKEN),
        expiresAt: future,
        revokedAt: null,
      },
      {
        id: "us-b",
        userId: USER_B_ID,
        tokenHash: hashToken(USER_B_SESSION_TOKEN),
        expiresAt: future,
        revokedAt: null,
      }
    );

    db.boards.push(
      {
        id: VERIFIED_BOARD_ID,
        slug: "verified-pod",
        name: "Verified Pod",
        ownerUserId: HOST_USER_ID,
        visibility: "unlisted",
        joinMode: "open_claim",
        requireVerifiedPlayers: true,
        isDefault: false,
        disabledAt: null,
        createdAt: new Date("2026-12-01T00:00:00.000Z"),
        billing: {
          boardId: VERIFIED_BOARD_ID,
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
        id: OPEN_BOARD_ID,
        slug: "2026-jankies",
        name: "2026 Jankies",
        ownerUserId: HOST_USER_ID,
        visibility: "unlisted",
        joinMode: "open_claim",
        requireVerifiedPlayers: false,
        isDefault: true,
        disabledAt: null,
        createdAt: new Date("2026-12-01T00:00:00.000Z"),
        billing: {
          boardId: OPEN_BOARD_ID,
          source: "internal",
          effectiveStatus: "active",
          trialEndsAt: null,
          paidThrough: null,
          cancelAtPeriodEnd: false,
          firstFailedAt: null,
          graceEndsAt: null,
        },
      }
    );

    db.seasons.push(
      {
        id: "s-verified",
        boardId: VERIFIED_BOARD_ID,
        number: 1,
        title: "Season 1",
        status: "OPEN",
        openedAt: new Date("2026-12-01T00:00:00.000Z"),
        closedAt: null,
        revision: 1,
      },
      {
        id: "s-open",
        boardId: OPEN_BOARD_ID,
        number: 1,
        title: "2026 Jankies",
        status: "OPEN",
        openedAt: new Date("2026-12-01T00:00:00.000Z"),
        closedAt: null,
        revision: 1,
      }
    );

    db.members.push(
      {
        id: SEAT_ALEX_ID,
        boardId: VERIFIED_BOARD_ID,
        name: "Alex",
        color: "#48e3f5",
        claimedByUserId: null,
        retiredAt: null,
        createdAt: new Date("2026-12-01T00:00:00.000Z"),
      },
      {
        id: SEAT_MAYA_ID,
        boardId: VERIFIED_BOARD_ID,
        name: "Maya",
        color: "#ff65a5",
        claimedByUserId: null,
        retiredAt: null,
        createdAt: new Date("2026-12-02T00:00:00.000Z"),
      },
      {
        id: OPEN_SEAT_PERCY_ID,
        boardId: OPEN_BOARD_ID,
        name: "Percy",
        color: "#c3fb56",
        claimedByUserId: null,
        retiredAt: null,
        createdAt: new Date("2026-12-01T00:00:00.000Z"),
      }
    );

    db.invites.push(
      {
        id: "inv-shared",
        boardId: VERIFIED_BOARD_ID,
        reservedMemberId: null,
        tokenHash: hashToken(SHARED_INVITE_TOKEN),
        expiresAt: future,
        maxUses: 10,
        usedCount: 0,
        revokedAt: null,
        createdAt: new Date(),
      },
      {
        id: "inv-reserved-alex",
        boardId: VERIFIED_BOARD_ID,
        reservedMemberId: SEAT_ALEX_ID,
        tokenHash: hashToken(RESERVED_RECOVERY_TOKEN),
        expiresAt: future,
        maxUses: 1,
        usedCount: 0,
        revokedAt: null,
        createdAt: new Date(),
      }
    );
  });

  afterEach(() => {
    process.env = { ...origEnv };
    vi.unstubAllGlobals();
  });

  it("enforces 401 PLAYER_VERIFICATION_REQUIRED gate without consuming invite when unauthenticated", async () => {
    const res = await joinPost(
      reqWith("https://jankies.test/api/b/verified-pod/join", "POST", {
        body: { inviteToken: SHARED_INVITE_TOKEN, memberId: SEAT_ALEX_ID },
      }),
      { params: Promise.resolve({ slug: "verified-pod" }) }
    );

    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toBe("PLAYER_VERIFICATION_REQUIRED");
    expect(db.invites[0].usedCount).toBe(0);
    expect(db.playerSessions).toHaveLength(0);
    expect(db.members.find((m) => m.id === SEAT_ALEX_ID)?.claimedByUserId).toBeNull();
  });

  it("binds seat to verified user, blocks cross-user claim (even after toggle OFF), supports same-user multi-device recovery, and allows personal reserved invite rebind", async () => {
    // 1. User A claims Alex's seat on Device 1 -> binds claimedByUserId & PlayerSession.userId
    const claim1 = await joinPost(
      reqWith("https://jankies.test/api/b/verified-pod/join", "POST", {
        cookies: { [HOST_COOKIE_NAME]: USER_A_SESSION_TOKEN },
        body: { inviteToken: SHARED_INVITE_TOKEN, memberId: SEAT_ALEX_ID },
      }),
      { params: Promise.resolve({ slug: "verified-pod" }) }
    );
    expect(claim1.status).toBe(200);
    expect(claim1.headers.get("set-cookie")).toContain(`${PLAYER_COOKIE_NAME}=`);
    expect(db.invites[0].usedCount).toBe(1);
    expect(db.members.find((m) => m.id === SEAT_ALEX_ID)?.claimedByUserId).toBe(USER_A_ID);
    expect(db.playerSessions).toHaveLength(1);
    expect(db.playerSessions[0].userId).toBe(USER_A_ID);
    expect(db.playerSessions[0].revokedAt).toBeNull();

    // 2. GET /api/b/verified-pod/join shows isOwnedByCurrentUser=true for User A and isClaimed=true for User B
    const previewA = await joinGet(
      reqWith(
        `https://jankies.test/api/b/verified-pod/join?inviteToken=${SHARED_INVITE_TOKEN}`,
        "GET",
        { cookies: { [HOST_COOKIE_NAME]: USER_A_SESSION_TOKEN } }
      ),
      { params: Promise.resolve({ slug: "verified-pod" }) }
    );
    const previewAJson = await previewA.json();
    expect(previewAJson.board.requireVerifiedPlayers).toBe(true);
    const alexForA = previewAJson.members.find((m: { id: string }) => m.id === SEAT_ALEX_ID);
    expect(alexForA.isOwnedByCurrentUser).toBe(true);
    expect(alexForA.isClaimed).toBe(false);

    const previewB = await joinGet(
      reqWith(
        `https://jankies.test/api/b/verified-pod/join?inviteToken=${SHARED_INVITE_TOKEN}`,
        "GET",
        { cookies: { [HOST_COOKIE_NAME]: USER_B_SESSION_TOKEN } }
      ),
      { params: Promise.resolve({ slug: "verified-pod" }) }
    );
    const previewBJson = await previewB.json();
    const alexForB = previewBJson.members.find((m: { id: string }) => m.id === SEAT_ALEX_ID);
    expect(alexForB.isOwnedByCurrentUser).toBe(false);
    expect(alexForB.isClaimed).toBe(true);

    // 3. Cross-user claim: User B tries to claim User A's seat -> 409 MEMBER_ALREADY_CLAIMED (invite NOT burned)
    const crossClaim = await joinPost(
      reqWith("https://jankies.test/api/b/verified-pod/join", "POST", {
        cookies: { [HOST_COOKIE_NAME]: USER_B_SESSION_TOKEN },
        body: { inviteToken: SHARED_INVITE_TOKEN, memberId: SEAT_ALEX_ID },
      }),
      { params: Promise.resolve({ slug: "verified-pod" }) }
    );
    expect(crossClaim.status).toBe(409);
    expect((await crossClaim.json()).error).toBe("MEMBER_ALREADY_CLAIMED");
    expect(db.invites[0].usedCount).toBe(1);

    // 4. Same-user multi-device recovery: User A on Device 2 (no player cookie) reclaims own seat -> 200 & revokes Device 1
    const recoverA = await joinPost(
      reqWith("https://jankies.test/api/b/verified-pod/join", "POST", {
        cookies: { [HOST_COOKIE_NAME]: USER_A_SESSION_TOKEN },
        body: { inviteToken: SHARED_INVITE_TOKEN, memberId: SEAT_ALEX_ID },
      }),
      { params: Promise.resolve({ slug: "verified-pod" }) }
    );
    expect(recoverA.status).toBe(200);
    expect(db.playerSessions).toHaveLength(2);
    expect(db.playerSessions[0].revokedAt).not.toBeNull();
    expect(db.playerSessions[1].revokedAt).toBeNull();
    expect(db.playerSessions[1].userId).toBe(USER_A_ID);

    // 5. Even if host later turns requireVerifiedPlayers OFF, User A's bound seat cannot be claimed by unauthenticated/User B
    db.boards[0].requireVerifiedPlayers = false;
    const unauthAfterOff = await joinPost(
      reqWith("https://jankies.test/api/b/verified-pod/join", "POST", {
        body: { memberId: SEAT_ALEX_ID },
      }),
      { params: Promise.resolve({ slug: "verified-pod" }) }
    );
    expect(unauthAfterOff.status).toBe(409);
    expect((await unauthAfterOff.json()).error).toBe("MEMBER_ALREADY_CLAIMED");

    const userBAfterOff = await joinPost(
      reqWith("https://jankies.test/api/b/verified-pod/join", "POST", {
        cookies: { [HOST_COOKIE_NAME]: USER_B_SESSION_TOKEN },
        body: { memberId: SEAT_ALEX_ID },
      }),
      { params: Promise.resolve({ slug: "verified-pod" }) }
    );
    expect(userBAfterOff.status).toBe(409);

    // Turn back ON and test personal reserved invite rebind from User A -> User B
    db.boards[0].requireVerifiedPlayers = true;
    const rebind = await joinPost(
      reqWith("https://jankies.test/api/b/verified-pod/join", "POST", {
        cookies: { [HOST_COOKIE_NAME]: USER_B_SESSION_TOKEN },
        body: { inviteToken: RESERVED_RECOVERY_TOKEN, memberId: SEAT_ALEX_ID },
      }),
      { params: Promise.resolve({ slug: "verified-pod" }) }
    );
    expect(rebind.status).toBe(200);
    expect(db.invites[1].usedCount).toBe(1);
    expect(db.members.find((m) => m.id === SEAT_ALEX_ID)?.claimedByUserId).toBe(USER_B_ID);
    expect(db.playerSessions[1].revokedAt).not.toBeNull();
    expect(db.playerSessions[2].revokedAt).toBeNull();
    expect(db.playerSessions[2].userId).toBe(USER_B_ID);

    // User A can no longer claim Alex's seat now that it was rebound to User B
    const userABlocked = await joinPost(
      reqWith("https://jankies.test/api/b/verified-pod/join", "POST", {
        cookies: { [HOST_COOKIE_NAME]: USER_A_SESSION_TOKEN },
        body: { inviteToken: SHARED_INVITE_TOKEN, memberId: SEAT_ALEX_ID },
      }),
      { params: Promise.resolve({ slug: "verified-pod" }) }
    );
    expect(userABlocked.status).toBe(409);

    // 6. Creating a new-name member on a verified board binds claimedByUserId and PlayerSession.userId
    const newMemberRes = await joinPost(
      reqWith("https://jankies.test/api/b/verified-pod/join", "POST", {
        cookies: { [HOST_COOKIE_NAME]: USER_A_SESSION_TOKEN },
        body: { inviteToken: SHARED_INVITE_TOKEN, name: "Kiora" },
      }),
      { params: Promise.resolve({ slug: "verified-pod" }) }
    );
    expect(newMemberRes.status).toBe(200);
    const createdMember = db.members.find((m) => m.name === "Kiora");
    expect(createdMember?.claimedByUserId).toBe(USER_A_ID);
    expect(db.playerSessions[db.playerSessions.length - 1].userId).toBe(USER_A_ID);
  });

  it("regression eb39564: open-claim free seat reclaim works with 0 lockout when requireVerifiedPlayers is false", async () => {
    // Device 1 claims Percy on open_claim board without any host/user login
    const device1 = await joinPost(
      reqWith("https://jankies.test/api/b/2026-jankies/join", "POST", {
        body: { memberId: OPEN_SEAT_PERCY_ID },
      }),
      { params: Promise.resolve({ slug: "2026-jankies" }) }
    );
    expect(device1.status).toBe(200);
    expect(db.playerSessions).toHaveLength(1);
    expect(db.playerSessions[0].userId).toBeNull();
    expect(db.members.find((m) => m.id === OPEN_SEAT_PERCY_ID)?.claimedByUserId).toBeNull();

    // Device 2 (no cookies at all) taps Percy again -> MUST succeed 200 and revoke Device 1 (never 409)
    const device2 = await joinPost(
      reqWith("https://jankies.test/api/b/2026-jankies/join", "POST", {
        body: { memberId: OPEN_SEAT_PERCY_ID },
      }),
      { params: Promise.resolve({ slug: "2026-jankies" }) }
    );
    expect(device2.status).toBe(200);
    expect(db.playerSessions).toHaveLength(2);
    expect(db.playerSessions[0].revokedAt).not.toBeNull();
    expect(db.playerSessions[1].revokedAt).toBeNull();

    // Legacy claim endpoint also succeeds without 409 lockout when requireVerifiedPlayers === false
    const legacy = await claimLegacyPost(
      reqWith("https://jankies.test/api/b/2026-jankies/claim-legacy", "POST", {
        body: { memberId: OPEN_SEAT_PERCY_ID },
      }),
      { params: Promise.resolve({ slug: "2026-jankies" }) }
    );
    expect(legacy.status).toBe(200);
    expect(db.playerSessions[1].revokedAt).not.toBeNull();
    expect(db.playerSessions[2].revokedAt).toBeNull();
  });

  it("validates safe-return-path and rejects open redirects, traversal, backslashes, and external origins", () => {
    expect(validateSafeReturnPath("/b/my-pod/join")).toBe("/b/my-pod/join");
    expect(validateSafeReturnPath("/b/2026-jankies/join/abc_123-XYZ")).toBe(
      "/b/2026-jankies/join/abc_123-XYZ"
    );
    expect(validateSafeReturnPath("/b/my-pod/join/tok1?authError=oauth_canceled")).toBe(
      "/b/my-pod/join/tok1?authError=oauth_canceled"
    );
    expect(buildBoardJoinReturnPath("my-pod", "tok_99")).toBe("/b/my-pod/join/tok_99");

    const malicious = [
      "",
      null,
      undefined,
      123,
      "/host",
      "//evil.com/b/my-pod/join/tok",
      "https://evil.com/b/my-pod/join/tok",
      "http://evil.com/b/my-pod/join/tok",
      "/b/my-pod/join/..\\admin",
      "/b/my-pod/join/../admin",
      "/b/my-pod/join/tok?next=//evil.com",
      "/b/my-pod/join/tok#fragment",
      "/b/MY-POD/join/tok",
      "/b/my-pod/join/tok\r\nLocation: https://evil.com",
      "/b/my-pod/join/tok with spaces",
      "javascript:alert(1)",
    ];
    for (const bad of malicious) {
      expect(validateSafeReturnPath(bad)).toBeNull();
    }
    expect(buildBoardJoinReturnPath("my-pod", "../evil")).toBeNull();
  });

  it("persists LoginToken.redirectPath on player magic-link request and redirects back to the join page on verify", async () => {
    // Open-claim board (requireVerifiedPlayers=false) rejects player magic link request with 403
    const denied = await playerAuthRequestPost(
      reqWith("https://jankies.test/api/b/2026-jankies/auth/request", "POST", {
        body: { email: "alex@pod.gg", inviteToken: SHARED_INVITE_TOKEN },
      }),
      { params: Promise.resolve({ slug: "2026-jankies" }) }
    );
    expect(denied.status).toBe(403);

    // Verified board issues LoginToken with redirectPath = /b/verified-pod/join/<token>
    const reqRes = await playerAuthRequestPost(
      reqWith("https://jankies.test/api/b/verified-pod/auth/request", "POST", {
        body: { email: "alex@pod.gg", inviteToken: SHARED_INVITE_TOKEN },
      }),
      { params: Promise.resolve({ slug: "verified-pod" }) }
    );
    expect(reqRes.status).toBe(200);
    const reqJson = await reqRes.json();
    expect(reqJson.ok).toBe(true);
    expect(reqJson.devMagicLink).toContain("/api/host/auth/verify?token=");
    expect(db.loginTokens).toHaveLength(1);
    expect(db.loginTokens[0].redirectPath).toBe(
      `/b/verified-pod/join/${SHARED_INVITE_TOKEN}`
    );

    const rawToken = new URL(reqJson.devMagicLink).searchParams.get("token")!;

    // Verify form POST redirects 303 directly to the board join URL (preserving invite token!)
    const verifyRes = await hostVerifyPost(
      new NextRequest("https://jankies.test/api/host/auth/verify", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: rawToken }).toString(),
      })
    );
    expect(verifyRes.status).toBe(303);
    expect(verifyRes.headers.get("location")).toBe(
      `https://jankies.test/b/verified-pod/join/${SHARED_INVITE_TOKEN}`
    );
    expect(verifyRes.headers.get("set-cookie")).toContain(`${HOST_COOKIE_NAME}=`);

    // JSON verify also returns redirectTo pointing at the join page
    const reqRes2 = await playerAuthRequestPost(
      reqWith("https://jankies.test/api/b/verified-pod/auth/request", "POST", {
        body: { email: "maya@pod.gg", inviteToken: SHARED_INVITE_TOKEN },
      }),
      { params: Promise.resolve({ slug: "verified-pod" }) }
    );
    const rawToken2 = new URL((await reqRes2.json()).devMagicLink).searchParams.get("token")!;
    const jsonVerifyRes = await hostVerifyPost(
      reqWith("https://jankies.test/api/host/auth/verify", "POST", {
        body: { token: rawToken2 },
      })
    );
    expect(jsonVerifyRes.status).toBe(200);
    expect((await jsonVerifyRes.json()).redirectTo).toBe(
      `/b/verified-pod/join/${SHARED_INVITE_TOKEN}`
    );
  });

  it("handles player Discord OAuth start/callback with returnPath on both success and cancel, and redirects safely when unconfigured", async () => {
    // 1. Unconfigured Discord -> clean redirect back to join page with authError
    const unconfRes = await playerDiscordStartGet(
      new NextRequest(
        `https://jankies.test/api/b/verified-pod/auth/discord/start?inviteToken=${SHARED_INVITE_TOKEN}`
      ),
      { params: Promise.resolve({ slug: "verified-pod" }) }
    );
    expect(unconfRes.status).toBe(303);
    expect(unconfRes.headers.get("location")).toBe(
      `https://jankies.test/b/verified-pod/join/${SHARED_INVITE_TOKEN}?authError=discord_not_configured`
    );

    // 2. Configured Discord -> redirects to Discord with shared /api/host/auth/discord/callback and signed returnPath
    process.env.DISCORD_CLIENT_ID = "disc-client-123";
    process.env.DISCORD_CLIENT_SECRET = "disc-secret-456";

    const startRes = await playerDiscordStartGet(
      new NextRequest(
        `https://jankies.test/api/b/verified-pod/auth/discord/start?inviteToken=${SHARED_INVITE_TOKEN}`
      ),
      { params: Promise.resolve({ slug: "verified-pod" }) }
    );
    expect(startRes.status).toBe(302);
    const authLoc = new URL(startRes.headers.get("location")!);
    expect(authLoc.origin).toBe("https://discord.com");
    expect(authLoc.searchParams.get("redirect_uri")).toBe(
      "https://jankies.test/api/host/auth/discord/callback"
    );
    const stateCookie = startRes.cookies.get(OAUTH_STATE_COOKIE_NAME)?.value;
    const verifiedCookie = verifyOAuthStateCookie(stateCookie, "discord");
    expect(verifiedCookie?.returnPath).toBe(
      `/b/verified-pod/join/${SHARED_INVITE_TOKEN}`
    );

    // 3. OAuth cancel preserves returnPath with authError=oauth_canceled
    const cancelRes = await discordCallbackGet(
      reqWith(
        `https://jankies.test/api/host/auth/discord/callback?error=access_denied&state=${encodeURIComponent(
          verifiedCookie!.state
        )}`,
        "GET",
        { cookies: { [OAUTH_STATE_COOKIE_NAME]: stateCookie! } }
      )
    );
    expect(cancelRes.status).toBe(303);
    expect(cancelRes.headers.get("location")).toBe(
      `https://jankies.test/b/verified-pod/join/${SHARED_INVITE_TOKEN}?authError=oauth_canceled`
    );

    // 4. OAuth success exchanges code, signs in user, and redirects to returnPath
    const fetchSpy = vi.fn(async (url: string) => {
      if (url === "https://discord.com/api/oauth2/token") {
        return new Response(JSON.stringify({ access_token: "disc-access-token" }), {
          status: 200,
        });
      }
      if (url === "https://discord.com/api/users/@me") {
        return new Response(
          JSON.stringify({
            id: "discord-alex-1",
            email: "alex@pod.gg",
            verified: true,
            global_name: "Alex",
            avatar: "abc",
          }),
          { status: 200 }
        );
      }
      return new Response("not found", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchSpy);

    const okCallbackRes = await discordCallbackGet(
      reqWith(
        `https://jankies.test/api/host/auth/discord/callback?code=authcode123&state=${encodeURIComponent(
          verifiedCookie!.state
        )}`,
        "GET",
        { cookies: { [OAUTH_STATE_COOKIE_NAME]: stateCookie! } }
      )
    );
    expect(okCallbackRes.status).toBe(303);
    expect(okCallbackRes.headers.get("location")).toBe(
      `https://jankies.test/b/verified-pod/join/${SHARED_INVITE_TOKEN}`
    );
    expect(okCallbackRes.headers.get("set-cookie")).toContain(`${HOST_COOKIE_NAME}=`);
  });

  it("exposes player auth session status and enforces owner-only PATCH /api/host/boards/[boardId]", async () => {
    const anonSession = await playerSessionGet(
      reqWith("https://jankies.test/api/b/verified-pod/auth/session", "GET"),
      { params: Promise.resolve({ slug: "verified-pod" }) }
    );
    expect(anonSession.status).toBe(200);
    expect(anonSession.headers.get("cache-control")).toBe("private, no-store");
    expect(await anonSession.json()).toEqual({
      user: null,
      providers: { discord: false, email: false },
    });

    process.env.DISCORD_CLIENT_ID = "id";
    process.env.DISCORD_CLIENT_SECRET = "secret";
    process.env.RESEND_API_KEY = "re_test_key";
    const authedSession = await playerSessionGet(
      reqWith("https://jankies.test/api/b/verified-pod/auth/session", "GET", {
        cookies: { [HOST_COOKIE_NAME]: USER_A_SESSION_TOKEN },
      }),
      { params: Promise.resolve({ slug: "verified-pod" }) }
    );
    expect(authedSession.status).toBe(200);
    expect(await authedSession.json()).toEqual({
      user: {
        id: USER_A_ID,
        email: "alex@pod.gg",
        name: "Alex",
        imageUrl: "https://cdn.discordapp.com/avatars/1/a.png",
      },
      providers: { discord: true, email: true },
    });

    // PATCH board settings: unauthenticated -> 401
    const patch401 = await patchHostBoard(
      reqWith(`https://jankies.test/api/host/boards/${VERIFIED_BOARD_ID}`, "PATCH", {
        body: { requireVerifiedPlayers: false },
      }),
      { params: Promise.resolve({ boardId: VERIFIED_BOARD_ID }) }
    );
    expect(patch401.status).toBe(401);

    // Non-owner -> 404
    const patch404 = await patchHostBoard(
      reqWith(`https://jankies.test/api/host/boards/${VERIFIED_BOARD_ID}`, "PATCH", {
        cookies: { [HOST_COOKIE_NAME]: USER_A_SESSION_TOKEN },
        body: { requireVerifiedPlayers: false },
      }),
      { params: Promise.resolve({ boardId: VERIFIED_BOARD_ID }) }
    );
    expect(patch404.status).toBe(404);

    // Owner with empty payload -> 400
    const patch400 = await patchHostBoard(
      reqWith(`https://jankies.test/api/host/boards/${VERIFIED_BOARD_ID}`, "PATCH", {
        cookies: { [HOST_COOKIE_NAME]: HOST_SESSION_TOKEN },
        body: {},
      }),
      { params: Promise.resolve({ boardId: VERIFIED_BOARD_ID }) }
    );
    expect(patch400.status).toBe(400);

    // Owner toggles requireVerifiedPlayers -> 200
    const patch200 = await patchHostBoard(
      reqWith(`https://jankies.test/api/host/boards/${VERIFIED_BOARD_ID}`, "PATCH", {
        cookies: { [HOST_COOKIE_NAME]: HOST_SESSION_TOKEN },
        body: { requireVerifiedPlayers: false, joinMode: "verified" },
      }),
      { params: Promise.resolve({ boardId: VERIFIED_BOARD_ID }) }
    );
    expect(patch200.status).toBe(200);
    const patchJson = await patch200.json();
    expect(patchJson.board.requireVerifiedPlayers).toBe(false);
    expect(patchJson.board.joinMode).toBe("verified");
  });

  it("0008_verified_players migration SQL is UTF-8 without BOM, LF-only, and strictly additive", () => {
    const sqlPath = path.join(
      process.cwd(),
      "prisma",
      "migrations",
      "0008_verified_players",
      "migration.sql"
    );
    const rawBytes = fs.readFileSync(sqlPath);
    // Must not start with UTF-8 BOM (0xEF 0xBB 0xBF)
    expect(
      rawBytes.length >= 3 &&
        rawBytes[0] === 0xef &&
        rawBytes[1] === 0xbb &&
        rawBytes[2] === 0xbf
    ).toBe(false);

    const sql = rawBytes.toString("utf8");
    // LF line endings only (zero CR bytes)
    expect(sql.includes("\r")).toBe(false);

    // Purely additive: no destructive statements
    expect(sql).not.toMatch(/\bDROP\s+(TABLE|COLUMN|INDEX|CONSTRAINT)\b/i);
    expect(sql).not.toMatch(/\bTRUNCATE\b/i);
    expect(sql).not.toMatch(/\bALTER\s+COLUMN\b/i);

    // Expected additive columns, FKs, and indexes
    expect(sql).toContain('"requireVerifiedPlayers" BOOLEAN NOT NULL DEFAULT false');
    expect(sql).toContain('"claimedByUserId"');
    expect(sql).toContain('"userId"');
    expect(sql).toContain('"redirectPath" TEXT');
    expect(sql).toContain('REFERENCES "User"("id")');
    expect(sql).toContain("ON DELETE SET NULL ON UPDATE CASCADE");
    expect(sql).toContain("Member_boardId_claimedByUserId_idx");
    expect(sql).toContain("PlayerSession_userId_idx");
  });

  it("Phase 4B: supports /b/[slug]/join without invite token (return path, page module, metadata, and API flows)", async () => {
    expect(buildBoardJoinReturnPath("percylgs")).toBe("/b/percylgs/join");
    expect(buildBoardJoinReturnPath("percylgs", "")).toBe("/b/percylgs/join");
    expect(buildBoardJoinReturnPath("percylgs", null)).toBe("/b/percylgs/join");

    // Verify /b/[slug]/join/page.tsx exists and exports component, dynamic flag, and generateMetadata
    expect(typeof joinPageMod.default).toBe("function");
    expect(joinPageMod.dynamic).toBe("force-dynamic");
    expect(typeof joinPageMod.generateMetadata).toBe("function");

    const knownMeta = await joinPageMod.generateMetadata({
      params: Promise.resolve({ slug: "verified-pod" }),
    });
    expect(knownMeta.title).toBe("Join Verified Pod — Jankies");

    const fallbackMeta = await joinPageMod.generateMetadata({
      params: Promise.resolve({ slug: "percylgs" }),
    });
    expect(fallbackMeta.title).toBe("Join percylgs — Jankies");

    // GET /api/b/verified-pod/join without inviteToken returns invite: null and full roster
    const joinNoTokenRes = await joinGet(
      reqWith("https://jankies.test/api/b/verified-pod/join", "GET"),
      { params: Promise.resolve({ slug: "verified-pod" }) }
    );
    expect(joinNoTokenRes.status).toBe(200);
    const joinNoTokenJson = await joinNoTokenRes.json();
    expect(joinNoTokenJson.invite).toBeNull();
    expect(joinNoTokenJson.board.requireVerifiedPlayers).toBe(true);
    expect(joinNoTokenJson.members).toHaveLength(2);

    // POST /api/b/verified-pod/auth/request without inviteToken stores /b/verified-pod/join redirectPath
    const magicNoTokenRes = await playerAuthRequestPost(
      reqWith("https://jankies.test/api/b/verified-pod/auth/request", "POST", {
        body: { email: "lobby-player@pod.gg" },
      }),
      { params: Promise.resolve({ slug: "verified-pod" }) }
    );
    expect(magicNoTokenRes.status).toBe(200);
    expect(db.loginTokens[0]?.redirectPath).toBe("/b/verified-pod/join");

    // GET /api/b/verified-pod/auth/discord/start without inviteToken signs returnPath = /b/verified-pod/join
    process.env.DISCORD_CLIENT_ID = "disc-client-123";
    process.env.DISCORD_CLIENT_SECRET = "disc-secret-456";
    const discordNoTokenRes = await playerDiscordStartGet(
      new NextRequest("https://jankies.test/api/b/verified-pod/auth/discord/start"),
      { params: Promise.resolve({ slug: "verified-pod" }) }
    );
    expect(discordNoTokenRes.status).toBe(302);
    const stateCookie = discordNoTokenRes.cookies.get(OAUTH_STATE_COOKIE_NAME)?.value;
    expect(verifyOAuthStateCookie(stateCookie, "discord")?.returnPath).toBe(
      "/b/verified-pod/join"
    );
  });

  it("Phase 4B: verified-player client helpers build token-optional URLs/bodies, refresh sessions, and sign out both host & player cookies", async () => {
    expect(buildDiscordStartUrl("percylgs")).toBe("/api/b/percylgs/auth/discord/start");
    expect(buildDiscordStartUrl("percylgs", "   ")).toBe(
      "/api/b/percylgs/auth/discord/start"
    );
    expect(buildDiscordStartUrl("percylgs", "tok_123")).toBe(
      "/api/b/percylgs/auth/discord/start?inviteToken=tok_123"
    );

    expect(buildJoinPreviewUrl("percylgs")).toBe("/api/b/percylgs/join");
    expect(buildJoinPreviewUrl("percylgs", "tok_123")).toBe(
      "/api/b/percylgs/join?inviteToken=tok_123"
    );

    expect(buildJoinRequestBody({ memberId: SEAT_ALEX_ID }, "")).toEqual({
      memberId: SEAT_ALEX_ID,
    });
    expect(buildJoinRequestBody({ memberId: SEAT_ALEX_ID }, "tok_123")).toEqual({
      inviteToken: "tok_123",
      memberId: SEAT_ALEX_ID,
    });

    expect(buildMagicLinkRequestBody("alex@pod.gg")).toEqual({
      email: "alex@pod.gg",
    });
    expect(buildMagicLinkRequestBody("alex@pod.gg", "tok_123")).toEqual({
      email: "alex@pod.gg",
      inviteToken: "tok_123",
    });

    expect(resolvePlayerAuthErrorMessage("oauth_canceled")).toContain("canceled");
    expect(resolvePlayerAuthErrorMessage("unknown_code")).toContain("Unable to complete sign-in");
    expect(resolvePlayerAuthErrorMessage(null)).toBeNull();

    // fetchVerifiedPlayerSession normalizes response and handles failures gracefully
    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/b/percylgs/auth/session") {
        expect(init?.cache).toBe("no-store");
        return new Response(
          JSON.stringify({
            user: { id: USER_A_ID, email: "alex@pod.gg", name: "Alex" },
            providers: { discord: true, email: false },
          }),
          { status: 200 }
        );
      }
      if (url === "/api/host/auth/logout" || url === "/api/b/percylgs/logout") {
        expect(init?.method).toBe("POST");
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response("err", { status: 500 });
    });

    const session = await fetchVerifiedPlayerSession("percylgs", mockFetch as typeof fetch);
    expect(session).toEqual({
      user: { id: USER_A_ID, email: "alex@pod.gg", name: "Alex" },
      providers: { discord: true, email: false },
    });

    const failedSession = await fetchVerifiedPlayerSession(
      "broken-board",
      mockFetch as typeof fetch
    );
    expect(failedSession).toBeNull();

    // signOutVerifiedPlayer calls BOTH /api/host/auth/logout AND /api/b/<slug>/logout
    mockFetch.mockClear();
    const logoutRes = await signOutVerifiedPlayer("percylgs", mockFetch as typeof fetch);
    expect(logoutRes).toEqual({ ok: true });
    const calledUrls = mockFetch.mock.calls.map(([url]) => String(url)).sort();
    expect(calledUrls).toEqual(["/api/b/percylgs/logout", "/api/host/auth/logout"]);
  });

  describe("One verified seat per account per board", () => {
    const USER_C_ID = "99999999-9999-4999-8999-999999999999";
    const USER_C_SESSION_TOKEN = "user-c-session-token-abcdef123456";
    const SEAT_SAM_ID = "aaaa1111-1111-4111-8111-111111111111";
    const SEAT_KELLY_ID = "bbbb2222-2222-4222-8222-222222222222";
    const OPEN_SEAT_DAVE_ID = "cccc3333-3333-4333-8333-333333333333";
    const RESERVED_MAYA_TOKEN = "reserved-maya-recovery-token-xyz";

    it("blocks an account bound to seat A from claiming unbound seat B (even after session sign-out) or creating a new player", async () => {
      // User A binds Alex
      const claimAlex = await joinPost(
        reqWith("https://jankies.test/api/b/verified-pod/join", "POST", {
          cookies: { [HOST_COOKIE_NAME]: USER_A_SESSION_TOKEN },
          body: { inviteToken: SHARED_INVITE_TOKEN, memberId: SEAT_ALEX_ID },
        }),
        { params: Promise.resolve({ slug: "verified-pod" }) }
      );
      expect(claimAlex.status).toBe(200);
      expect(db.invites[0].usedCount).toBe(1);

      // Revoke all PlayerSessions for Alex (simulating sign-out of seat while verified account stays signed in)
      for (const s of db.playerSessions) {
        s.revokedAt = new Date();
      }

      // User A attempts to claim unbound seat Maya -> 409 ACCOUNT_ALREADY_BOUND (invite NOT consumed)
      const secondSeatRes = await joinPost(
        reqWith("https://jankies.test/api/b/verified-pod/join", "POST", {
          cookies: { [HOST_COOKIE_NAME]: USER_A_SESSION_TOKEN },
          body: { inviteToken: SHARED_INVITE_TOKEN, memberId: SEAT_MAYA_ID },
        }),
        { params: Promise.resolve({ slug: "verified-pod" }) }
      );
      expect(secondSeatRes.status).toBe(409);
      const secondSeatJson = await secondSeatRes.json();
      expect(secondSeatJson.error).toBe("ACCOUNT_ALREADY_BOUND");
      expect(secondSeatJson.message).toContain("already bound to Alex on this board");
      expect(secondSeatJson.boundMember?.id).toBe(SEAT_ALEX_ID);
      expect(secondSeatJson.boundMember?.name).toBe("Alex");
      expect(db.invites[0].usedCount).toBe(1);
      expect(db.members.find((m) => m.id === SEAT_MAYA_ID)?.claimedByUserId).toBeNull();

      // User A attempts to create a new player via POST /api/b/[slug]/join -> 409 ACCOUNT_ALREADY_BOUND
      const createViaJoinRes = await joinPost(
        reqWith("https://jankies.test/api/b/verified-pod/join", "POST", {
          cookies: { [HOST_COOKIE_NAME]: USER_A_SESSION_TOKEN },
          body: { inviteToken: SHARED_INVITE_TOKEN, name: "Charlie" },
        }),
        { params: Promise.resolve({ slug: "verified-pod" }) }
      );
      expect(createViaJoinRes.status).toBe(409);
      const createViaJoinJson = await createViaJoinRes.json();
      expect(createViaJoinJson.error).toBe("ACCOUNT_ALREADY_BOUND");
      expect(createViaJoinJson.boundMember?.id).toBe(SEAT_ALEX_ID);
      expect(db.invites[0].usedCount).toBe(1);
      expect(db.members.find((m) => m.name === "Charlie")).toBeUndefined();

      // User A attempts to create a new player via POST /api/members -> 409 ACCOUNT_ALREADY_BOUND
      const createViaMembersRes = await membersPost(
        reqWith("https://jankies.test/api/members?board=verified-pod", "POST", {
          cookies: { [HOST_COOKIE_NAME]: USER_A_SESSION_TOKEN },
          body: { name: "Charlie" },
        })
      );
      expect(createViaMembersRes.status).toBe(409);
      const createViaMembersJson = await createViaMembersRes.json();
      expect(createViaMembersJson.error).toBe("ACCOUNT_ALREADY_BOUND");
      expect(createViaMembersJson.boundMember?.id).toBe(SEAT_ALEX_ID);
      expect(db.members.find((m) => m.name === "Charlie")).toBeUndefined();
    });

    it("allows an account bound to seat A to reclaim seat A and issue a fresh PlayerSession even with a stale session for another seat", async () => {
      db.members.find((m) => m.id === SEAT_ALEX_ID)!.claimedByUserId = USER_A_ID;

      // Simulate an existing player cookie previously pointing to a different seat id
      const staleRawToken = "stale-player-session-token-for-maya";
      db.playerSessions.push({
        id: "ps-stale-maya",
        boardId: VERIFIED_BOARD_ID,
        memberId: SEAT_MAYA_ID,
        userId: null,
        tokenHash: hashToken(staleRawToken),
        expiresAt: future,
        revokedAt: null,
      });

      const reclaimRes = await joinPost(
        reqWith("https://jankies.test/api/b/verified-pod/join", "POST", {
          cookies: {
            [HOST_COOKIE_NAME]: USER_A_SESSION_TOKEN,
            [PLAYER_COOKIE_NAME]: staleRawToken,
          },
          body: { memberId: SEAT_ALEX_ID },
        }),
        { params: Promise.resolve({ slug: "verified-pod" }) }
      );
      expect(reclaimRes.status).toBe(200);
      expect(reclaimRes.headers.get("set-cookie")).toContain(`${PLAYER_COOKIE_NAME}=`);
      const reclaimJson = await reclaimRes.json();
      expect(reclaimJson.member.id).toBe(SEAT_ALEX_ID);
      expect(db.members.find((m) => m.id === SEAT_ALEX_ID)?.claimedByUserId).toBe(USER_A_ID);
      const latestSession = db.playerSessions[db.playerSessions.length - 1];
      expect(latestSession.memberId).toBe(SEAT_ALEX_ID);
      expect(latestSession.userId).toBe(USER_A_ID);
      expect(latestSession.revokedAt).toBeNull();
    });

    it("preserves personal reserved recovery-link rebind for an unbound account while rejecting any account already owning a different seat", async () => {
      db.users.push({
        id: USER_C_ID,
        email: "sam@pod.gg",
        name: "Sam",
        imageUrl: null,
        googleSubject: null,
        discordSubject: "discord-sam-3",
        trialUsedAt: null,
      });
      db.userSessions.push({
        id: "us-c",
        userId: USER_C_ID,
        tokenHash: hashToken(USER_C_SESSION_TOKEN),
        expiresAt: future,
        revokedAt: null,
      });
      db.members.push({
        id: SEAT_SAM_ID,
        boardId: VERIFIED_BOARD_ID,
        name: "Sam",
        color: "#fbbf24",
        claimedByUserId: USER_C_ID,
        retiredAt: null,
        createdAt: new Date("2026-12-03T00:00:00.000Z"),
      });
      db.invites.push({
        id: "inv-reserved-maya",
        boardId: VERIFIED_BOARD_ID,
        reservedMemberId: SEAT_MAYA_ID,
        tokenHash: hashToken(RESERVED_MAYA_TOKEN),
        expiresAt: future,
        maxUses: 1,
        usedCount: 0,
        revokedAt: null,
        createdAt: new Date(),
      });

      // User A claims Seat Alex
      const claimAlex = await joinPost(
        reqWith("https://jankies.test/api/b/verified-pod/join", "POST", {
          cookies: { [HOST_COOKIE_NAME]: USER_A_SESSION_TOKEN },
          body: { memberId: SEAT_ALEX_ID },
        }),
        { params: Promise.resolve({ slug: "verified-pod" }) }
      );
      expect(claimAlex.status).toBe(200);

      // User C (already owning Seat Sam) tries to use Alex's personal recovery link -> 409 ACCOUNT_ALREADY_BOUND
      const userCBlocked = await joinPost(
        reqWith("https://jankies.test/api/b/verified-pod/join", "POST", {
          cookies: { [HOST_COOKIE_NAME]: USER_C_SESSION_TOKEN },
          body: { inviteToken: RESERVED_RECOVERY_TOKEN, memberId: SEAT_ALEX_ID },
        }),
        { params: Promise.resolve({ slug: "verified-pod" }) }
      );
      expect(userCBlocked.status).toBe(409);
      const userCJson = await userCBlocked.json();
      expect(userCJson.error).toBe("ACCOUNT_ALREADY_BOUND");
      expect(userCJson.boundMember?.id).toBe(SEAT_SAM_ID);
      expect(db.invites.find((i) => i.id === "inv-reserved-alex")?.usedCount).toBe(0);
      expect(db.members.find((m) => m.id === SEAT_ALEX_ID)?.claimedByUserId).toBe(USER_A_ID);

      // User A (already owning Seat Alex) tries to use Maya's personal recovery link -> 409 ACCOUNT_ALREADY_BOUND
      const userABlocked = await joinPost(
        reqWith("https://jankies.test/api/b/verified-pod/join", "POST", {
          cookies: { [HOST_COOKIE_NAME]: USER_A_SESSION_TOKEN },
          body: { inviteToken: RESERVED_MAYA_TOKEN, memberId: SEAT_MAYA_ID },
        }),
        { params: Promise.resolve({ slug: "verified-pod" }) }
      );
      expect(userABlocked.status).toBe(409);
      expect((await userABlocked.json()).error).toBe("ACCOUNT_ALREADY_BOUND");
      expect(db.invites.find((i) => i.id === "inv-reserved-maya")?.usedCount).toBe(0);
      expect(db.members.find((m) => m.id === SEAT_MAYA_ID)?.claimedByUserId).toBeNull();

      // User B (owns NO seat on this board) uses Alex's personal recovery link -> 200, cleanly transfers ownership A -> B
      const rebindToB = await joinPost(
        reqWith("https://jankies.test/api/b/verified-pod/join", "POST", {
          cookies: { [HOST_COOKIE_NAME]: USER_B_SESSION_TOKEN },
          body: { inviteToken: RESERVED_RECOVERY_TOKEN, memberId: SEAT_ALEX_ID },
        }),
        { params: Promise.resolve({ slug: "verified-pod" }) }
      );
      expect(rebindToB.status).toBe(200);
      expect(db.invites.find((i) => i.id === "inv-reserved-alex")?.usedCount).toBe(1);
      expect(db.members.find((m) => m.id === SEAT_ALEX_ID)?.claimedByUserId).toBe(USER_B_ID);

      // Now that User A no longer owns Alex, User A can claim Maya cleanly
      const userAClaimsMaya = await joinPost(
        reqWith("https://jankies.test/api/b/verified-pod/join", "POST", {
          cookies: { [HOST_COOKIE_NAME]: USER_A_SESSION_TOKEN },
          body: { inviteToken: RESERVED_MAYA_TOKEN, memberId: SEAT_MAYA_ID },
        }),
        { params: Promise.resolve({ slug: "verified-pod" }) }
      );
      expect(userAClaimsMaya.status).toBe(200);
      expect(db.members.find((m) => m.id === SEAT_MAYA_ID)?.claimedByUserId).toBe(USER_A_ID);
    });

    it("keeps unverified board (requireVerifiedPlayers: false) open-claim completely unrestricted", async () => {
      db.members.push({
        id: OPEN_SEAT_DAVE_ID,
        boardId: OPEN_BOARD_ID,
        name: "Dave",
        color: "#ff65a5",
        claimedByUserId: null,
        retiredAt: null,
        createdAt: new Date("2026-12-02T00:00:00.000Z"),
      });

      const claim1 = await joinPost(
        reqWith("https://jankies.test/api/b/2026-jankies/join", "POST", {
          cookies: { [HOST_COOKIE_NAME]: USER_A_SESSION_TOKEN },
          body: { memberId: OPEN_SEAT_PERCY_ID },
        }),
        { params: Promise.resolve({ slug: "2026-jankies" }) }
      );
      expect(claim1.status).toBe(200);

      const claim2 = await joinPost(
        reqWith("https://jankies.test/api/b/2026-jankies/join", "POST", {
          cookies: { [HOST_COOKIE_NAME]: USER_A_SESSION_TOKEN },
          body: { memberId: OPEN_SEAT_DAVE_ID },
        }),
        { params: Promise.resolve({ slug: "2026-jankies" }) }
      );
      expect(claim2.status).toBe(200);

      const createNew = await joinPost(
        reqWith("https://jankies.test/api/b/2026-jankies/join", "POST", {
          cookies: { [HOST_COOKIE_NAME]: USER_A_SESSION_TOKEN },
          body: { name: "Nissa" },
        }),
        { params: Promise.resolve({ slug: "2026-jankies" }) }
      );
      expect(createNew.status).toBe(200);
      expect(db.members.find((m) => m.name === "Nissa")?.claimedByUserId).toBeNull();
    });

    it("exposes safe boundMemberId and isVerifiedOwnedByViewer in GET /api/bootstrap without leaking user IDs or emails", async () => {
      db.members.find((m) => m.id === SEAT_ALEX_ID)!.claimedByUserId = USER_A_ID;
      db.members.find((m) => m.id === SEAT_MAYA_ID)!.claimedByUserId = USER_B_ID;
      db.members.push({
        id: SEAT_KELLY_ID,
        boardId: VERIFIED_BOARD_ID,
        name: "Kelly",
        color: "#c3fb56",
        claimedByUserId: null,
        retiredAt: null,
        createdAt: new Date("2026-12-03T00:00:00.000Z"),
      });

      // Signed in as User A with NO PlayerSession cookie (signed out of seat)
      const authedBoot = await bootstrapGet(
        reqWith("https://jankies.test/api/bootstrap?board=verified-pod", "GET", {
          cookies: { [HOST_COOKIE_NAME]: USER_A_SESSION_TOKEN },
        })
      );
      expect(authedBoot.status).toBe(200);
      const authedJson = await authedBoot.json();
      expect(authedJson.viewerMemberId).toBeNull();
      expect(authedJson.boundMemberId).toBe(SEAT_ALEX_ID);

      const alexRow = authedJson.members.find((m: { id: string }) => m.id === SEAT_ALEX_ID);
      const mayaRow = authedJson.members.find((m: { id: string }) => m.id === SEAT_MAYA_ID);
      const kellyRow = authedJson.members.find((m: { id: string }) => m.id === SEAT_KELLY_ID);
      expect(alexRow.isVerifiedOwnedByViewer).toBe(true);
      expect(mayaRow.isVerifiedOwnedByViewer).toBe(false);
      expect(kellyRow.isVerifiedOwnedByViewer).toBe(false);

      // Must NOT leak raw user IDs, emails, or claimedByUserId in public bootstrap payload
      const rawJson = JSON.stringify(authedJson);
      expect(rawJson).not.toContain("claimedByUserId");
      expect(rawJson).not.toContain(USER_A_ID);
      expect(rawJson).not.toContain(USER_B_ID);
      expect(rawJson).not.toContain("alex@pod.gg");
      expect(rawJson).not.toContain("maya@pod.gg");

      // Unauthenticated viewer gets boundMemberId = null and isVerifiedOwnedByViewer = false for all seats
      const anonBoot = await bootstrapGet(
        reqWith("https://jankies.test/api/bootstrap?board=verified-pod", "GET")
      );
      expect(anonBoot.status).toBe(200);
      const anonJson = await anonBoot.json();
      expect(anonJson.boundMemberId).toBeNull();
      expect(
        anonJson.members.every(
          (m: { isVerifiedOwnedByViewer?: boolean }) => m.isVerifiedOwnedByViewer === false
        )
      ).toBe(true);
    });
  });
});
