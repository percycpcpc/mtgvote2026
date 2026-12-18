import crypto from "node:crypto";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import type { Board, BoardBilling, User, UserSession } from "@prisma/client";
import { prisma } from "./prisma";
import {
  RATE_LIMITS,
  consumeRateLimit,
  hasRateLimitBucketDelegate,
} from "./rate-limit";
import { validateSafeReturnPath } from "./safe-return-path";

export const HOST_COOKIE_NAME = "jankies_host";
export const LOGIN_TOKEN_TTL_MS = 15 * 60 * 1000; // 15 minutes
export const HOST_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
export const MAGIC_LINK_RATE_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
export const MAGIC_LINK_MAX_PER_EMAIL = 3;
export const MAGIC_LINK_MAX_PER_IP = 20;
export const DEFAULT_EMAIL_FROM = "Jankies <onboarding@resend.dev>";

const emailAttempts = new Map<string, number[]>();
const ipAttempts = new Map<string, number[]>();

export function normalizeEmail(email: string): string {
  return String(email ?? "")
    .trim()
    .toLowerCase();
}

export function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function generateOpaqueToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export function resetMagicLinkRateLimiter(): void {
  emailAttempts.clear();
  ipAttempts.clear();
}

function pruneWindow(timestamps: number[], cutoffMs: number): number[] {
  return timestamps.filter((t) => t > cutoffMs);
}

export interface RateLimitCheckResult {
  allowed: boolean;
  retryAfterSeconds: number;
  reason?: "email" | "ip";
}

export function checkAndRecordMagicLinkRateLimit(params: {
  email: string;
  ip: string;
  nowMs?: number;
  maxPerEmail?: number;
  maxPerIp?: number;
  windowMs?: number;
}): RateLimitCheckResult {
  const nowMs = params.nowMs ?? Date.now();
  const windowMs = params.windowMs ?? MAGIC_LINK_RATE_WINDOW_MS;
  const maxPerEmail = params.maxPerEmail ?? MAGIC_LINK_MAX_PER_EMAIL;
  const maxPerIp = params.maxPerIp ?? MAGIC_LINK_MAX_PER_IP;
  const cutoff = nowMs - windowMs;

  const emailKey = normalizeEmail(params.email);
  const ipKey = (params.ip || "unknown").trim();

  const recentEmail = pruneWindow(emailAttempts.get(emailKey) ?? [], cutoff);
  if (recentEmail.length >= maxPerEmail) {
    const oldest = recentEmail[0] ?? nowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
    emailAttempts.set(emailKey, recentEmail);
    return { allowed: false, retryAfterSeconds, reason: "email" };
  }

  const recentIp = pruneWindow(ipAttempts.get(ipKey) ?? [], cutoff);
  if (recentIp.length >= maxPerIp) {
    const oldest = recentIp[0] ?? nowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
    ipAttempts.set(ipKey, recentIp);
    return { allowed: false, retryAfterSeconds, reason: "ip" };
  }

  recentEmail.push(nowMs);
  recentIp.push(nowMs);
  emailAttempts.set(emailKey, recentEmail);
  ipAttempts.set(ipKey, recentIp);
  return { allowed: true, retryAfterSeconds: 0 };
}

export function extractClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "127.0.0.1";
}

export function resolveBaseUrl(request?: NextRequest): string {
  const envUrl = (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "").trim();
  if (envUrl) {
    return envUrl.replace(/\/+$/, "");
  }
  const railwayDomain = (process.env.RAILWAY_PUBLIC_DOMAIN || "").trim();
  if (railwayDomain) {
    return `https://${railwayDomain.replace(/\/+$/, "")}`;
  }
  if (request) {
    const forwardedHost = (
      request.headers.get("x-forwarded-host") ||
      request.headers.get("host") ||
      ""
    ).trim();
    if (forwardedHost && !forwardedHost.startsWith("0.0.0.0")) {
      const proto = (request.headers.get("x-forwarded-proto") || "https").split(",")[0]!.trim();
      return `${proto}://${forwardedHost}`.replace(/\/+$/, "");
    }
    const origin = request.nextUrl.origin.replace(/\/+$/, "");
    if (!origin.includes("0.0.0.0")) {
      return origin;
    }
  }
  return process.env.NODE_ENV === "production"
    ? "https://mtgvote2026.crimsondesign.pro"
    : "http://localhost:3000";
}

export function isEmailDeliveryConfigured(): boolean {
  return Boolean((process.env.RESEND_API_KEY || "").trim());
}

export async function sendMagicLinkEmail(params: {
  email: string;
  magicLinkUrl: string;
  fetchImpl?: typeof fetch;
}): Promise<{ deliveredVia: "resend" | "console"; devMagicLink?: string }> {
  const apiKey = (process.env.RESEND_API_KEY || "").trim();
  const from = (process.env.EMAIL_FROM || DEFAULT_EMAIL_FROM).trim();
  const isProd = process.env.NODE_ENV === "production";

  if (!apiKey) {
    console.log(`[host-auth] Magic sign-in link for ${params.email}: ${params.magicLinkUrl}`);
    return {
      deliveredVia: "console",
      ...(isProd ? {} : { devMagicLink: params.magicLinkUrl }),
    };
  }

  const fetchFn = params.fetchImpl ?? fetch;
  const html = `
    <div style="font-family: 'Space Grotesk', system-ui, sans-serif; background:#0e172a; color:#f2f6ff; padding:28px; border-radius:4px;">
      <h1 style="margin:0 0 12px; color:#48e3f5; font-size:22px;">JANKIES SIGN-IN</h1>
      <p style="margin:0 0 20px; color:#becde2; line-height:1.5;">
        Click below to confirm your sign-in to Jankies. This single-use link expires in 15 minutes.
      </p>
      <p style="margin:0 0 22px;">
        <a href="${params.magicLinkUrl}" style="display:inline-block; background:#c3fb56; color:#0e172a; font-weight:800; text-decoration:none; padding:12px 20px; border-radius:4px;">
          Sign in to Jankies &rarr;
        </a>
      </p>
      <p style="margin:0; font-size:12px; color:#93a8c7;">
        If you didn't request this link, you can safely ignore this email.
      </p>
    </div>
  `.trim();

  const text = `Sign in to Jankies (single-use, expires in 15 minutes):\n\n${params.magicLinkUrl}\n\nIf you did not request this email, you can ignore it.`;

  const res = await fetchFn("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [params.email],
      subject: "Sign in to Jankies",
      html,
      text,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    console.error(`[host-auth] Resend API failed (${res.status}):`, errText);
    throw new Error(`Email delivery failed (${res.status}).`);
  }

  return { deliveredVia: "resend" };
}

export interface RequestMagicLinkResult {
  ok: true;
  rateLimited: boolean;
  retryAfterSeconds?: number;
  devMagicLink?: string;
  tokenHash?: string;
}

export async function requestHostMagicLink(params: {
  email: string;
  ip: string;
  baseUrl: string;
  redirectPath?: string | null;
  now?: Date;
  fetchImpl?: typeof fetch;
}): Promise<RequestMagicLinkResult> {
  const now = params.now ?? new Date();
  const normalized = normalizeEmail(params.email);

  if (hasRateLimitBucketDelegate()) {
    // Postgres-backed multi-replica rate limits: check IP ceiling first (20/15m), then email (3/15m)
    const ipLimit = await consumeRateLimit({
      prefix: RATE_LIMITS.loginIp.prefix,
      subject: (params.ip || "unknown").trim(),
      limit: RATE_LIMITS.loginIp.limit,
      windowMs: RATE_LIMITS.loginIp.windowMs,
      now,
    });
    if (!ipLimit.allowed) {
      return {
        ok: true,
        rateLimited: true,
        retryAfterSeconds: ipLimit.retryAfterSeconds,
      };
    }

    const emailLimit = await consumeRateLimit({
      prefix: RATE_LIMITS.loginEmail.prefix,
      subject: normalized,
      limit: RATE_LIMITS.loginEmail.limit,
      windowMs: RATE_LIMITS.loginEmail.windowMs,
      now,
    });
    if (!emailLimit.allowed) {
      return {
        ok: true,
        rateLimited: true,
        retryAfterSeconds: emailLimit.retryAfterSeconds,
      };
    }
  } else {
    // Fallback for isolated unit tests mocking partial Prisma without RateLimitBucket
    const memLimit = checkAndRecordMagicLinkRateLimit({
      email: normalized,
      ip: params.ip,
      nowMs: now.getTime(),
    });
    if (!memLimit.allowed) {
      return {
        ok: true,
        rateLimited: true,
        retryAfterSeconds: memLimit.retryAfterSeconds,
      };
    }

    if (typeof prisma?.loginToken?.count === "function") {
      const recentCount = await prisma.loginToken.count({
        where: {
          email: normalized,
          createdAt: { gte: new Date(now.getTime() - MAGIC_LINK_RATE_WINDOW_MS) },
        },
      });
      if (recentCount >= MAGIC_LINK_MAX_PER_EMAIL) {
        return {
          ok: true,
          rateLimited: true,
          retryAfterSeconds: Math.ceil(MAGIC_LINK_RATE_WINDOW_MS / 1000),
        };
      }
    }
  }

  const rawToken = generateOpaqueToken();
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(now.getTime() + LOGIN_TOKEN_TTL_MS);
  const safeRedirectPath = params.redirectPath
    ? validateSafeReturnPath(params.redirectPath)
    : null;

  await prisma.loginToken.create({
    data: {
      email: normalized,
      tokenHash,
      expiresAt,
      ...(safeRedirectPath ? { redirectPath: safeRedirectPath } : {}),
    },
  });

  const magicLinkUrl = `${params.baseUrl.replace(/\/+$/, "")}/api/host/auth/verify?token=${encodeURIComponent(rawToken)}`;
  const delivery = await sendMagicLinkEmail({
    email: normalized,
    magicLinkUrl,
    fetchImpl: params.fetchImpl,
  });

  return {
    ok: true,
    rateLimited: false,
    ...(delivery.devMagicLink ? { devMagicLink: delivery.devMagicLink } : {}),
    tokenHash,
  };
}

export type VerifyMagicLinkResult =
  | {
      ok: true;
      user: User;
      sessionToken: string;
      expiresAt: Date;
      redirectPath: string | null;
    }
  | {
      ok: false;
      error: string;
    };

export async function verifyAndConsumeMagicLink(
  rawToken: string,
  now: Date = new Date()
): Promise<VerifyMagicLinkResult> {
  const cleaned = String(rawToken ?? "").trim();
  if (!cleaned || cleaned.length < 16 || cleaned.length > 256) {
    return { ok: false, error: "This sign-in link is invalid, expired, or already used." };
  }

  const tokenHash = hashToken(cleaned);

  return prisma.$transaction(async (tx) => {
    // Atomic single-use consumption: only one concurrent POST can match consumedAt: null
    const consumed = await tx.loginToken.updateMany({
      where: {
        tokenHash,
        consumedAt: null,
        expiresAt: { gt: now },
      },
      data: {
        consumedAt: now,
      },
    });

    if (consumed.count !== 1) {
      return {
        ok: false as const,
        error: "This sign-in link is invalid, expired, or already used.",
      };
    }

    const tokenRow = await tx.loginToken.findUnique({
      where: { tokenHash },
      select: { email: true, redirectPath: true },
    });
    if (!tokenRow) {
      return {
        ok: false as const,
        error: "This sign-in link is invalid, expired, or already used.",
      };
    }

    const email = normalizeEmail(tokenRow.email);
    const safeRedirectPath = validateSafeReturnPath(
      (tokenRow as { redirectPath?: string | null }).redirectPath
    );
    const user = await tx.user.upsert({
      where: { email },
      update: {},
      create: { email },
    });

    const sessionToken = generateOpaqueToken();
    const sessionHash = hashToken(sessionToken);
    const expiresAt = new Date(now.getTime() + HOST_SESSION_TTL_MS);

    await tx.userSession.create({
      data: {
        userId: user.id,
        tokenHash: sessionHash,
        expiresAt,
      },
    });

    return {
      ok: true as const,
      user,
      sessionToken,
      expiresAt,
      redirectPath: safeRedirectPath,
    };
  });
}

export interface HostSessionContext {
  session: UserSession;
  user: User;
}

export async function getHostSession(
  request?: NextRequest,
  now: Date = new Date()
): Promise<HostSessionContext | null> {
  if (typeof prisma?.userSession?.findUnique !== "function") {
    return null;
  }

  let rawToken: string | undefined;
  if (request) {
    rawToken = request.cookies.get(HOST_COOKIE_NAME)?.value;
  } else {
    try {
      const cookieStore = await cookies();
      rawToken = cookieStore.get(HOST_COOKIE_NAME)?.value;
    } catch {
      return null;
    }
  }

  if (!rawToken || !rawToken.trim()) {
    return null;
  }

  const tokenHash = hashToken(rawToken.trim());
  const session = await prisma.userSession.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (!session || session.revokedAt !== null || session.expiresAt.getTime() <= now.getTime()) {
    return null;
  }

  return { session, user: session.user };
}

export async function setHostSessionCookie(
  rawToken: string,
  expiresAt: Date
): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(HOST_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export function buildHostCookieHeaderOptions(expiresAt: Date) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  };
}

export async function clearHostSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(HOST_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export async function revokeCurrentHostSession(
  request?: NextRequest,
  now: Date = new Date()
): Promise<void> {
  let rawToken: string | undefined;
  if (request) {
    rawToken = request.cookies.get(HOST_COOKIE_NAME)?.value;
  } else {
    try {
      const cookieStore = await cookies();
      rawToken = cookieStore.get(HOST_COOKIE_NAME)?.value;
    } catch {
      rawToken = undefined;
    }
  }

  if (rawToken && typeof prisma?.userSession?.updateMany === "function") {
    const tokenHash = hashToken(rawToken.trim());
    await prisma.userSession.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: now },
    });
  }

  await clearHostSessionCookie();
}

export async function getOwnedBoard(
  boardId: string,
  userId: string
): Promise<(Board & { billing: BoardBilling | null }) | null> {
  const board = await prisma.board.findUnique({
    where: { id: boardId },
    include: { billing: true },
  });
  if (!board || board.disabledAt !== null || board.ownerUserId !== userId) {
    return null;
  }
  return board;
}
