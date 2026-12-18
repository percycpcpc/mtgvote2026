import crypto from "node:crypto";
import { cookies } from "next/headers";
import { getDefaultBoardSeason } from "./board-context";
import { ADMIN_COOKIE_NAME } from "./constants";
import { getHostSession } from "./host-auth";
import { prisma } from "./prisma";

function getAdminPin(): string {
  return (process.env.ADMIN_PIN || "").trim();
}

function computeExpectedToken(pin: string): string {
  return crypto
    .createHmac("sha256", `jankies-2026-vault:${pin}`)
    .update("committee-session-v1")
    .digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyAdminPin(pin: string): boolean {
  const expected = getAdminPin();
  if (!expected) return false;
  return safeEqual(pin.trim(), expected);
}

export async function hasLegacyAdminPinCookie(): Promise<boolean> {
  const expected = getAdminPin();
  if (!expected) return false;
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
    if (!token) return false;
    return safeEqual(token, computeExpectedToken(expected));
  } catch {
    return false;
  }
}

/**
 * Checks whether the current requester has admin/host authority for `boardId`
 * (or the default board when `boardId` is omitted).
 * - Host session who owns the target board (or default board) is always authorized.
 * - Legacy `ADMIN_PIN` cookie is accepted ONLY for the default board during transition
 *   (or pre-backfill before boards exist). Never unlocks a non-default tenant board.
 */
export async function isAdminAuthenticated(boardId?: string): Promise<boolean> {
  const hostSession = await getHostSession();

  if (boardId) {
    if (hostSession && typeof prisma?.board?.findUnique === "function") {
      const board = await prisma.board.findUnique({
        where: { id: boardId },
        select: { id: true, ownerUserId: true, isDefault: true, disabledAt: true },
      });
      if (board && board.disabledAt === null && board.ownerUserId === hostSession.user.id) {
        return true;
      }
      if (board && board.isDefault) {
        return hasLegacyAdminPinCookie();
      }
      return false;
    }
    if (typeof prisma?.board?.findUnique === "function") {
      const board = await prisma.board.findUnique({
        where: { id: boardId },
        select: { isDefault: true },
      });
      if (board && !board.isDefault) {
        return false;
      }
    }
    return hasLegacyAdminPinCookie();
  }

  // Default board check
  if (hostSession) {
    const defaultCtx = await getDefaultBoardSeason();
    if (defaultCtx && defaultCtx.board.ownerUserId === hostSession.user.id) {
      return true;
    }
  }

  return hasLegacyAdminPinCookie();
}

export async function setAdminSessionCookie(): Promise<void> {
  const expected = getAdminPin();
  const cookieStore = await cookies();
  cookieStore.set(ADMIN_COOKIE_NAME, computeExpectedToken(expected), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 14, // 14 days
  });
}

export async function clearAdminSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(ADMIN_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}
