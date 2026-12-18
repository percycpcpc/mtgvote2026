import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const buckets = vi.hoisted(() => new Map<string, { key: string; windowStart: Date; count: number }>());

function bucketId(key: string, windowStart: Date): string {
  return `${key}::${windowStart.toISOString()}`;
}

const prismaMock = vi.hoisted(() => ({
  $queryRaw: vi.fn(
    async (_strings: TemplateStringsArray, key: string, windowStart: Date) => {
      const id = bucketId(key, windowStart);
      const existing = buckets.get(id);
      if (existing) {
        existing.count += 1;
        return [{ count: existing.count }];
      }
      buckets.set(id, { key, windowStart, count: 1 });
      return [{ count: 1 }];
    }
  ),
  rateLimitBucket: {
    upsert: vi.fn(
      async ({
        where,
      }: {
        where: { key_windowStart: { key: string; windowStart: Date } };
      }) => {
        const { key, windowStart } = where.key_windowStart;
        const id = bucketId(key, windowStart);
        const existing = buckets.get(id);
        if (existing) {
          existing.count += 1;
          return { count: existing.count };
        }
        buckets.set(id, { key, windowStart, count: 1 });
        return { count: 1 };
      }
    ),
    deleteMany: vi.fn(async ({ where }: { where: { windowStart: { lt: Date } } }) => {
      let count = 0;
      for (const [id, row] of buckets.entries()) {
        if (row.windowStart.getTime() < where.windowStart.lt.getTime()) {
          buckets.delete(id);
          count += 1;
        }
      }
      return { count };
    }),
  },
}));

vi.mock("./prisma", () => ({ prisma: prismaMock }));
vi.mock("./scryfall", () => ({
  searchCommanders: vi.fn(async () => []),
}));

import {
  RATE_LIMIT_CLEANUP_RETENTION_MS,
  RATE_LIMITS,
  buildRateLimitKey,
  buildRateLimitResponse,
  cleanupExpiredRateLimitBuckets,
  consumeRateLimit,
  resetRateLimitCleanupState,
} from "./rate-limit";
import { GET as autocompleteGet } from "@/app/api/scryfall/autocomplete/route";

describe("Postgres-backed rate limiter (RateLimitBucket)", () => {
  beforeEach(() => {
    buckets.clear();
    resetRateLimitCleanupState();
    vi.clearAllMocks();
  });

  it("allows up to limit in current window, returns 429 + Retry-After when exceeded, and resets in the next window", async () => {
    const windowMs = 60_000;
    const t0 = new Date("2026-12-18T12:00:15.000Z");

    // 1..3 allowed
    for (let i = 1; i <= 3; i++) {
      const res = await consumeRateLimit({
        prefix: "login-email",
        subject: "host@pod.gg",
        limit: 3,
        windowMs,
        now: new Date(t0.getTime() + i * 1000),
        skipCleanup: true,
      });
      expect(res.allowed).toBe(true);
      expect(res.count).toBe(i);
      expect(res.remaining).toBe(3 - i);
      expect(res.retryAfterSeconds).toBe(0);
    }

    // 4th attempt in same window -> blocked with accurate Retry-After
    const blocked = await consumeRateLimit({
      prefix: "login-email",
      subject: "host@pod.gg",
      limit: 3,
      windowMs,
      now: new Date(t0.getTime() + 5000), // 12:00:20 -> 40s left until 12:01:00
      skipCleanup: true,
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.count).toBe(4);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSeconds).toBe(40);

    const httpRes = buildRateLimitResponse(blocked.retryAfterSeconds);
    expect(httpRes.status).toBe(429);
    expect(httpRes.headers.get("Retry-After")).toBe("40");
    expect(await httpRes.json()).toMatchObject({
      error: "RATE_LIMITED",
      retryAfterSeconds: 40,
    });

    // Key uses hashed subject rather than plaintext PII
    const expectedKey = buildRateLimitKey("login-email", "host@pod.gg");
    expect(expectedKey.startsWith("login-email:")).toBe(true);
    expect(expectedKey).not.toContain("host@pod.gg");

    // Next window (12:01:01) resets cleanly and allows again
    const nextWindow = await consumeRateLimit({
      prefix: "login-email",
      subject: "host@pod.gg",
      limit: 3,
      windowMs,
      now: new Date("2026-12-18T12:01:01.000Z"),
      skipCleanup: true,
    });
    expect(nextWindow.allowed).toBe(true);
    expect(nextWindow.count).toBe(1);
    expect(nextWindow.remaining).toBe(2);
  });

  it("cleans up buckets older than 2 hours while keeping recent windows intact", async () => {
    const now = new Date("2026-12-18T15:00:00.000Z");
    const oldWindow = new Date(now.getTime() - RATE_LIMIT_CLEANUP_RETENTION_MS - 60_000);
    const freshWindow = new Date(now.getTime() - 30 * 60 * 1000);

    buckets.set(bucketId("search-ip:old", oldWindow), {
      key: "search-ip:old",
      windowStart: oldWindow,
      count: 12,
    });
    buckets.set(bucketId("search-ip:fresh", freshWindow), {
      key: "search-ip:fresh",
      windowStart: freshWindow,
      count: 5,
    });

    const deletedCount = await cleanupExpiredRateLimitBuckets(now.getTime());
    expect(deletedCount).toBe(1);
    expect(buckets.size).toBe(1);
    expect(Array.from(buckets.values())[0].key).toBe("search-ip:fresh");
  });

  it("enforces 30/min per-IP rate limit on GET /api/scryfall/autocomplete with 429 and Retry-After", async () => {
    for (let i = 0; i < RATE_LIMITS.searchIp.limit; i++) {
      const res = await autocompleteGet(
        new NextRequest("http://localhost:3000/api/scryfall/autocomplete?q=atraxa", {
          headers: { "x-forwarded-for": "198.51.100.77" },
        })
      );
      expect(res.status).toBe(200);
    }

    // 31st request from same IP -> 429 RATE_LIMITED with Retry-After header
    const blockedRes = await autocompleteGet(
      new NextRequest("http://localhost:3000/api/scryfall/autocomplete?q=atraxa", {
        headers: { "x-forwarded-for": "198.51.100.77" },
      })
    );
    expect(blockedRes.status).toBe(429);
    expect(Number(blockedRes.headers.get("Retry-After"))).toBeGreaterThanOrEqual(1);
    expect(await blockedRes.json()).toMatchObject({
      error: "RATE_LIMITED",
    });

    // Different IP is unaffected
    const otherIpRes = await autocompleteGet(
      new NextRequest("http://localhost:3000/api/scryfall/autocomplete?q=atraxa", {
        headers: { "x-forwarded-for": "203.0.113.5" },
      })
    );
    expect(otherIpRes.status).toBe(200);
  });
});
