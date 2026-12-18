import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { generateOpaqueToken, hashToken } from "./host-auth";
import { prisma } from "./prisma";

export const PLAYER_COOKIE_NAME = "jankies_player";
export const PLAYER_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

type PrismaOrTx = typeof prisma | Prisma.TransactionClient;

export function buildPlayerCookieOptions(expiresAt: Date) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  };
}

export async function readPlayerCookieToken(
  request?: NextRequest
): Promise<string | null> {
  let rawToken: string | undefined;
  if (request) {
    rawToken = request.cookies.get(PLAYER_COOKIE_NAME)?.value;
  } else {
    try {
      const cookieStore = await cookies();
      rawToken = cookieStore.get(PLAYER_COOKIE_NAME)?.value;
    } catch {
      return null;
    }
  }
  const cleaned = (rawToken ?? "").trim();
  return cleaned.length > 0 ? cleaned : null;
}

/**
 * Resolves the authenticated player's `memberId` for `boardId` from the `jankies_player` cookie.
 * Performs a SHA-256 lookup in `PlayerSession` verifying:
 * - session exists
 * - not revoked (`revokedAt === null`)
 * - not expired (`expiresAt > now`)
 * - bound to the requested `boardId` (strictly prevents cross-board cookie reuse)
 */
export async function getPlayerSession(
  boardId: string,
  request?: NextRequest,
  now: Date = new Date()
): Promise<string | null> {
  if (!boardId) return null;
  if (typeof prisma?.playerSession?.findUnique !== "function") {
    return null;
  }

  const rawToken = await readPlayerCookieToken(request);
  if (!rawToken) return null;

  const tokenHash = hashToken(rawToken);
  const session = await prisma.playerSession.findUnique({
    where: { tokenHash },
    select: {
      boardId: true,
      memberId: true,
      expiresAt: true,
      revokedAt: true,
    },
  });

  if (!session) return null;
  if (session.revokedAt !== null) return null;
  if (session.expiresAt.getTime() <= now.getTime()) return null;
  if (session.boardId !== boardId) return null;

  return session.memberId;
}

export async function createPlayerSession(params: {
  boardId: string;
  memberId: string;
  userId?: string | null;
  tx?: PrismaOrTx;
  now?: Date;
}): Promise<{ rawToken: string; expiresAt: Date; sessionId: string }> {
  const client = params.tx ?? prisma;
  const now = params.now ?? new Date();
  const rawToken = generateOpaqueToken();
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(now.getTime() + PLAYER_SESSION_TTL_MS);

  const created = await client.playerSession.create({
    data: {
      boardId: params.boardId,
      memberId: params.memberId,
      ...(params.userId ? { userId: params.userId } : {}),
      tokenHash,
      expiresAt,
    },
    select: { id: true },
  });

  return { rawToken, expiresAt, sessionId: created.id };
}

export async function revokeCurrentPlayerSession(
  request?: NextRequest,
  now: Date = new Date()
): Promise<void> {
  const rawToken = await readPlayerCookieToken(request);
  if (rawToken && typeof prisma?.playerSession?.updateMany === "function") {
    const tokenHash = hashToken(rawToken);
    await prisma.playerSession.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: now },
    });
  }
}

export async function isMemberClaimed(
  boardId: string,
  memberId: string,
  tx?: PrismaOrTx,
  now: Date = new Date()
): Promise<boolean> {
  const client = tx ?? prisma;
  if (typeof client?.playerSession?.findFirst !== "function") {
    return false;
  }
  const active = await client.playerSession.findFirst({
    where: {
      boardId,
      memberId,
      revokedAt: null,
      expiresAt: { gt: now },
    },
    select: { id: true },
  });
  return Boolean(active);
}

export async function getClaimedMemberIds(
  boardId: string,
  now: Date = new Date()
): Promise<string[]> {
  if (typeof prisma?.playerSession?.findMany !== "function") {
    return [];
  }
  const rows = await prisma.playerSession.findMany({
    where: {
      boardId,
      revokedAt: null,
      expiresAt: { gt: now },
    },
    select: { memberId: true },
    distinct: ["memberId"],
  });
  return rows.map((r) => r.memberId);
}
