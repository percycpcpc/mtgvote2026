import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "./prisma";

export const RATE_LIMIT_CLEANUP_RETENTION_MS = 2 * 60 * 60 * 1000; // 2 hours
export const RATE_LIMIT_CLEANUP_INTERVAL_MS = 10 * 60 * 1000; // every 10 minutes per replica

export const RATE_LIMITS = {
  loginEmail: {
    prefix: "login-email",
    limit: 3,
    windowMs: 15 * 60 * 1000,
    message: "Too many sign-in emails requested for this address. Please wait a few minutes.",
  },
  loginIp: {
    prefix: "login-ip",
    limit: 20,
    windowMs: 15 * 60 * 1000,
    message: "Too many sign-in attempts from this network. Please wait a few minutes.",
  },
  joinBoard: {
    prefix: "join-board",
    limit: 20,
    windowMs: 10 * 60 * 1000,
    message: "Too many join attempts for this board. Please wait a few minutes.",
  },
  voteMember: {
    prefix: "vote-member",
    limit: 60,
    windowMs: 10 * 60 * 1000,
    message: "Too many voting updates in a short span. Take a breather and try again shortly.",
  },
  nominateMember: {
    prefix: "nominate-member",
    limit: 15,
    windowMs: 60 * 60 * 1000,
    message: "Nomination rate limit reached (15 per hour). Please wait before nominating another deck.",
  },
  commentMember: {
    prefix: "comment-member",
    limit: 20,
    windowMs: 10 * 60 * 1000,
    message: "Too many Table Talk notes posted recently. Please wait a few minutes.",
  },
  searchIp: {
    prefix: "search-ip",
    limit: 30,
    windowMs: 60 * 1000,
    message: "Commander search rate limit reached. Please pause for a few seconds.",
  },
  reportMember: {
    prefix: "report-member",
    limit: 20,
    windowMs: 10 * 60 * 1000,
    message: "Too many moderation reports submitted recently. Please wait a few minutes.",
  },
  noteMember: {
    prefix: "note-member",
    limit: 20,
    windowMs: 10 * 60 * 1000,
    message: "Too many Roast Notebook notes posted recently. Please wait a few minutes.",
  },
  shareCardIp: {
    prefix: "share-card-ip",
    limit: 30,
    windowMs: 60 * 1000,
    message: "Too many share card renders from this network. Please pause for a few seconds.",
  },
} as const;

export interface RateLimitResult {
  allowed: boolean;
  count: number;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
  windowStart: Date;
  resetAt: Date;
}

let lastCleanupRunMs = 0;

export function resetRateLimitCleanupState(): void {
  lastCleanupRunMs = 0;
}

export function hashRateLimitSubject(value: string): string {
  return crypto.createHash("sha256").update(value.trim()).digest("hex");
}

export function buildRateLimitKey(prefix: string, rawSubject: string): string {
  return `${prefix}:${hashRateLimitSubject(rawSubject)}`;
}

export function computeWindowBounds(nowMs: number, windowMs: number): {
  windowStart: Date;
  resetAt: Date;
  retryAfterSeconds: number;
} {
  const startMs = Math.floor(nowMs / windowMs) * windowMs;
  const endMs = startMs + windowMs;
  const retryAfterSeconds = Math.max(1, Math.ceil((endMs - nowMs) / 1000));
  return {
    windowStart: new Date(startMs),
    resetAt: new Date(endMs),
    retryAfterSeconds,
  };
}

export function hasRateLimitBucketDelegate(): boolean {
  return typeof prisma?.rateLimitBucket?.upsert === "function";
}

/**
 * Deletes expired `RateLimitBucket` rows older than `retentionMs` (default 2 hours).
 */
export async function cleanupExpiredRateLimitBuckets(
  nowMs: number = Date.now(),
  retentionMs: number = RATE_LIMIT_CLEANUP_RETENTION_MS
): Promise<number> {
  if (typeof prisma?.rateLimitBucket?.deleteMany !== "function") {
    return 0;
  }
  const cutoff = new Date(nowMs - retentionMs);
  const deleted = await prisma.rateLimitBucket.deleteMany({
    where: {
      windowStart: { lt: cutoff },
    },
  });
  return deleted.count;
}

function maybeScheduleCleanup(nowMs: number): void {
  if (nowMs - lastCleanupRunMs < RATE_LIMIT_CLEANUP_INTERVAL_MS) {
    return;
  }
  lastCleanupRunMs = nowMs;
  void cleanupExpiredRateLimitBuckets(nowMs).catch((err) => {
    console.warn("[rate-limit] Periodic bucket cleanup failed:", err);
  });
}

async function atomicIncrementBucket(
  key: string,
  windowStart: Date
): Promise<number> {
  // Prefer a single atomic INSERT ... ON CONFLICT DO UPDATE RETURNING "count" on Postgres
  if (typeof prisma?.$queryRaw === "function") {
    try {
      const rows = await prisma.$queryRaw<Array<{ count?: number | bigint | string }>>`
        INSERT INTO "RateLimitBucket" ("key", "windowStart", "count")
        VALUES (${key}, ${windowStart}, 1)
        ON CONFLICT ("key", "windowStart")
        DO UPDATE SET "count" = "RateLimitBucket"."count" + 1
        RETURNING "count"
      `;
      if (Array.isArray(rows) && rows.length > 0 && rows[0]?.count !== undefined) {
        const parsed = Number(rows[0].count);
        if (Number.isFinite(parsed) && parsed > 0) {
          return parsed;
        }
      }
    } catch (err) {
      // Fall through to Prisma upsert only if raw query is unsupported in a mock
      if (typeof prisma?.rateLimitBucket?.upsert !== "function") {
        throw err;
      }
    }
  }

  try {
    const row = await prisma.rateLimitBucket.upsert({
      where: {
        key_windowStart: {
          key,
          windowStart,
        },
      },
      create: {
        key,
        windowStart,
        count: 1,
      },
      update: {
        count: { increment: 1 },
      },
      select: { count: true },
    });
    return row.count;
  } catch (err) {
    // Handle rare concurrent insert race if upsert fell back outside raw SQL
    if (err && typeof err === "object" && (err as { code?: unknown }).code === "P2002") {
      const updated = await prisma.rateLimitBucket.update({
        where: {
          key_windowStart: {
            key,
            windowStart,
          },
        },
        data: {
          count: { increment: 1 },
        },
        select: { count: true },
      });
      return updated.count;
    }
    throw err;
  }
}

/**
 * Atomically increments a Postgres-backed fixed-window rate limit bucket and
 * returns whether the request is within `limit` for the current window.
 */
export async function consumeRateLimit(params: {
  prefix: string;
  subject: string;
  limit: number;
  windowMs: number;
  now?: Date;
  skipCleanup?: boolean;
}): Promise<RateLimitResult> {
  const nowMs = (params.now ?? new Date()).getTime();
  const { windowStart, resetAt, retryAfterSeconds } = computeWindowBounds(
    nowMs,
    params.windowMs
  );

  // Defensive guard for unit tests mocking only unrelated Prisma delegates
  if (!hasRateLimitBucketDelegate()) {
    return {
      allowed: true,
      count: 1,
      limit: params.limit,
      remaining: Math.max(0, params.limit - 1),
      retryAfterSeconds: 0,
      windowStart,
      resetAt,
    };
  }

  const key = buildRateLimitKey(params.prefix, params.subject);
  const count = await atomicIncrementBucket(key, windowStart);

  if (!params.skipCleanup) {
    maybeScheduleCleanup(nowMs);
  }

  const allowed = count <= params.limit;
  return {
    allowed,
    count,
    limit: params.limit,
    remaining: Math.max(0, params.limit - count),
    retryAfterSeconds: allowed ? 0 : retryAfterSeconds,
    windowStart,
    resetAt,
  };
}

/**
 * Builds a standardized `429 Too Many Requests` JSON response with `Retry-After` header.
 */
export function buildRateLimitResponse(
  retryAfterSeconds: number,
  message = "Too many requests. Please wait a moment and try again."
): NextResponse {
  const safeRetry = Math.max(1, Math.ceil(retryAfterSeconds));
  return NextResponse.json(
    {
      error: "RATE_LIMITED",
      retryAfterSeconds: safeRetry,
      message,
    },
    {
      status: 429,
      headers: {
        "Retry-After": String(safeRetry),
        "Cache-Control": "private, no-store",
      },
    }
  );
}
