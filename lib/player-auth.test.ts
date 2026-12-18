import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { hashToken } from "./host-auth";

interface MockPlayerSession {
  id: string;
  boardId: string;
  memberId: string;
  userId?: string | null;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
}

const state = vi.hoisted(() => ({
  playerSessions: [] as MockPlayerSession[],
}));

vi.mock("./prisma", () => ({
  prisma: {
    playerSession: {
      findUnique: vi.fn(async ({ where }: { where: { tokenHash: string } }) => {
        return state.playerSessions.find((s) => s.tokenHash === where.tokenHash) ?? null;
      }),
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
            id: `ps-${state.playerSessions.length + 1}`,
            ...data,
            revokedAt: null,
          };
          state.playerSessions.push(row);
          return row;
        }
      ),
      updateMany: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { tokenHash: string; revokedAt: null };
          data: { revokedAt: Date };
        }) => {
          let count = 0;
          for (const s of state.playerSessions) {
            if (s.tokenHash === where.tokenHash && s.revokedAt === null) {
              s.revokedAt = data.revokedAt;
              count += 1;
            }
          }
          return { count };
        }
      ),
    },
  },
}));

import {
  PLAYER_COOKIE_NAME,
  createPlayerSession,
  getPlayerSession,
  revokeCurrentPlayerSession,
} from "./player-auth";
import { resolveVerifiedPlayerActor } from "./request-scope";

describe("player-auth cookie resolution & cross-board/spoofing rejection", () => {
  const NOW = new Date("2026-12-18T12:00:00.000Z");

  beforeEach(() => {
    state.playerSessions = [];
    vi.clearAllMocks();
  });

  it("resolves valid player session via SHA-256 hash and rejects cross-board, expired, or revoked cookies", async () => {
    const created = await createPlayerSession({
      boardId: "board-alpha",
      memberId: "member-alpha-1",
      now: NOW,
    });

    // Only SHA-256 hash is stored in DB
    expect(state.playerSessions).toHaveLength(1);
    expect(state.playerSessions[0].tokenHash).toBe(hashToken(created.rawToken));
    expect(state.playerSessions[0].tokenHash).not.toBe(created.rawToken);

    const req = new NextRequest("http://localhost/api/bootstrap", {
      headers: { cookie: `${PLAYER_COOKIE_NAME}=${created.rawToken}` },
    });

    // Matching board succeeds
    expect(await getPlayerSession("board-alpha", req, NOW)).toBe("member-alpha-1");

    // Cross-board cookie MUST be rejected
    expect(await getPlayerSession("board-beta", req, NOW)).toBeNull();

    // Expired session MUST be rejected
    const after31Days = new Date(NOW.getTime() + 31 * 24 * 60 * 60 * 1000);
    expect(await getPlayerSession("board-alpha", req, after31Days)).toBeNull();

    // Revoked session MUST be rejected
    await revokeCurrentPlayerSession(req, NOW);
    expect(await getPlayerSession("board-alpha", req, NOW)).toBeNull();
  });

  it("rejects spoofed actorId mismatches with 403 and unauthenticated writes with 401", async () => {
    const created = await createPlayerSession({
      boardId: "board-alpha",
      memberId: "member-alpha-1",
      now: NOW,
    });

    const authedReq = new NextRequest("http://localhost/api/entries", {
      headers: { cookie: `${PLAYER_COOKIE_NAME}=${created.rawToken}` },
    });

    // Matching cookie with no actorId -> resolves to member-alpha-1
    const okRes = await resolveVerifiedPlayerActor({
      boardId: "board-alpha",
      request: authedReq,
    });
    expect(okRes.ok).toBe(true);
    if (okRes.ok) expect(okRes.memberId).toBe("member-alpha-1");

    // Spoofed actorId belonging to another member -> 403
    const spoofRes = await resolveVerifiedPlayerActor({
      boardId: "board-alpha",
      request: authedReq,
      claimedActorId: "member-alpha-2",
    });
    expect(spoofRes.ok).toBe(false);
    if (!spoofRes.ok) {
      expect(spoofRes.response.status).toBe(403);
      const body = await spoofRes.response.json();
      expect(body.error).toBe("FORBIDDEN_ACTOR_MISMATCH");
    }

    // Presenting board-alpha cookie on board-beta -> 401
    const crossBoardRes = await resolveVerifiedPlayerActor({
      boardId: "board-beta",
      request: authedReq,
      claimedActorId: "member-alpha-1",
    });
    expect(crossBoardRes.ok).toBe(false);
    if (!crossBoardRes.ok) {
      expect(crossBoardRes.response.status).toBe(401);
    }
  });

  it("persists optional userId on PlayerSession when created for a verified player", async () => {
    await createPlayerSession({
      boardId: "board-alpha",
      memberId: "member-alpha-1",
      userId: "user-verified-1",
      now: NOW,
    });
    expect(state.playerSessions).toHaveLength(1);
    expect(state.playerSessions[0].userId).toBe("user-verified-1");
  });
});
