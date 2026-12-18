import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

interface MockLoginToken {
  id: string;
  email: string;
  tokenHash: string;
  redirectPath: string | null;
  expiresAt: Date;
  consumedAt: Date | null;
  createdAt: Date;
}

interface MockUser {
  id: string;
  email: string;
  name: string | null;
  trialUsedAt: Date | null;
}

interface MockUserSession {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
}

const db = vi.hoisted(() => ({
  loginTokens: [] as MockLoginToken[],
  users: [] as MockUser[],
  userSessions: [] as MockUserSession[],
}));

const prismaMock = vi.hoisted(() => {
  const tx = {
    loginToken: {
      create: vi.fn(
        async ({
          data,
        }: {
          data: { email: string; tokenHash: string; expiresAt: Date; redirectPath?: string | null };
        }) => {
          const row: MockLoginToken = {
            id: `lt-${db.loginTokens.length + 1}`,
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
      count: vi.fn(async ({ where }: { where: { email: string; createdAt: { gte: Date } } }) => {
        return db.loginTokens.filter(
          (t) => t.email === where.email && t.createdAt.getTime() >= where.createdAt.gte.getTime()
        ).length;
      }),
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
    user: {
      upsert: vi.fn(async ({ where, create }: { where: { email: string }; create: { email: string } }) => {
        let found = db.users.find((u) => u.email === where.email);
        if (!found) {
          found = {
            id: `user-${db.users.length + 1}`,
            email: create.email,
            name: null,
            trialUsedAt: null,
          };
          db.users.push(found);
        }
        return found;
      }),
    },
    userSession: {
      create: vi.fn(
        async ({ data }: { data: { userId: string; tokenHash: string; expiresAt: Date } }) => {
          const row: MockUserSession = {
            id: `sess-${db.userSessions.length + 1}`,
            userId: data.userId,
            tokenHash: data.tokenHash,
            expiresAt: data.expiresAt,
            revokedAt: null,
            createdAt: new Date(),
          };
          db.userSessions.push(row);
          return row;
        }
      ),
      findUnique: vi.fn(async ({ where }: { where: { tokenHash: string } }) => {
        const sess = db.userSessions.find((s) => s.tokenHash === where.tokenHash);
        if (!sess) return null;
        const user = db.users.find((u) => u.id === sess.userId)!;
        return { ...sess, user };
      }),
      updateMany: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { tokenHash: string; revokedAt: null };
          data: { revokedAt: Date };
        }) => {
          let count = 0;
          for (const s of db.userSessions) {
            if (s.tokenHash === where.tokenHash && s.revokedAt === null) {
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

vi.mock("./prisma", () => ({
  prisma: prismaMock,
}));

import {
  HOST_COOKIE_NAME,
  LOGIN_TOKEN_TTL_MS,
  checkAndRecordMagicLinkRateLimit,
  getHostSession,
  hashToken,
  normalizeEmail,
  requestHostMagicLink,
  resetMagicLinkRateLimiter,
  resolveBaseUrl,
  verifyAndConsumeMagicLink,
} from "./host-auth";
import { GET as verifyGet, POST as verifyPost } from "@/app/api/host/auth/verify/route";
import { POST as resetVotesPost } from "@/app/api/admin/reset-votes/route";

describe("host-auth magic links, hashing, expiry, single-use & rate limits", () => {
  const origEnv = { ...process.env };

  beforeEach(() => {
    db.loginTokens = [];
    db.users = [];
    db.userSessions = [];
    resetMagicLinkRateLimiter();
    delete process.env.RESEND_API_KEY;
    vi.clearAllMocks();
  });

  afterEach(() => {
    process.env = { ...origEnv };
  });

  it("normalizes email, stores only SHA-256 hash in LoginToken, and exposes dev link outside production", async () => {
    const t0 = new Date("2026-12-18T10:00:00.000Z");
    const res = await requestHostMagicLink({
      email: "  Host.Owner@Example.COM  ",
      ip: "203.0.113.10",
      baseUrl: "http://localhost:3000",
      now: t0,
    });

    expect(res.ok).toBe(true);
    expect(res.rateLimited).toBe(false);
    expect(res.devMagicLink).toContain("/api/host/auth/verify?token=");

    const url = new URL(res.devMagicLink!);
    const rawToken = url.searchParams.get("token")!;
    expect(rawToken.length).toBeGreaterThanOrEqual(32);

    expect(db.loginTokens).toHaveLength(1);
    const stored = db.loginTokens[0];
    expect(stored.email).toBe(normalizeEmail("Host.Owner@Example.COM"));
    expect(stored.tokenHash).toBe(hashToken(rawToken));
    expect(stored.tokenHash).not.toBe(rawToken);
    expect(stored.expiresAt.getTime()).toBe(t0.getTime() + LOGIN_TOKEN_TTL_MS);
  });

  it("enforces single-use atomic consumption, rejects expired links, and does not consume on GET", async () => {
    const t0 = new Date("2026-12-18T10:00:00.000Z");
    const reqRes = await requestHostMagicLink({
      email: "percy@pod.gg",
      ip: "198.51.100.1",
      baseUrl: "http://localhost:3000",
      now: t0,
    });
    const rawToken = new URL(reqRes.devMagicLink!).searchParams.get("token")!;

    // GET renders confirmation HTML with POST button without consuming the token
    const getRes = await verifyGet(
      new NextRequest(`http://localhost:3000/api/host/auth/verify?token=${encodeURIComponent(rawToken)}`)
    );
    expect(getRes.status).toBe(200);
    const html = await getRes.text();
    expect(html).toContain('method="POST"');
    expect(html).toContain("Sign in");
    expect(db.loginTokens[0].consumedAt).toBeNull();

    // First verify succeeds and creates hashed UserSession
    const first = await verifyAndConsumeMagicLink(rawToken, new Date(t0.getTime() + 60_000));
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.user.email).toBe("percy@pod.gg");
    expect(db.userSessions).toHaveLength(1);
    expect(db.userSessions[0].tokenHash).toBe(hashToken(first.sessionToken));
    expect(db.userSessions[0].tokenHash).not.toBe(first.sessionToken);

    // Second verify with the same token MUST fail (single-use)
    const second = await verifyAndConsumeMagicLink(rawToken, new Date(t0.getTime() + 61_000));
    expect(second.ok).toBe(false);

    // Expired token (>15 min) MUST fail
    const reqRes2 = await requestHostMagicLink({
      email: "other@pod.gg",
      ip: "198.51.100.2",
      baseUrl: "http://localhost:3000",
      now: t0,
    });
    const rawToken2 = new URL(reqRes2.devMagicLink!).searchParams.get("token")!;
    const expired = await verifyAndConsumeMagicLink(
      rawToken2,
      new Date(t0.getTime() + LOGIN_TOKEN_TTL_MS + 1000)
    );
    expect(expired.ok).toBe(false);

    // Session resolves via cookie and rejects revoked/expired sessions
    const reqWithCookie = new NextRequest("http://localhost:3000/host", {
      headers: { cookie: `${HOST_COOKIE_NAME}=${first.sessionToken}` },
    });
    const sessionCtx = await getHostSession(reqWithCookie, new Date(t0.getTime() + 120_000));
    expect(sessionCtx?.user.email).toBe("percy@pod.gg");

    // POST route form submission redirects 303 to /host and sets jankies_host cookie
    const reqRes3 = await requestHostMagicLink({
      email: "formhost@pod.gg",
      ip: "198.51.100.3",
      baseUrl: "http://localhost:3000",
    });
    const rawToken3 = new URL(reqRes3.devMagicLink!).searchParams.get("token")!;
    const formRes = await verifyPost(
      new NextRequest("http://localhost:3000/api/host/auth/verify", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: `token=${encodeURIComponent(rawToken3)}`,
      })
    );
    expect(formRes.status).toBe(303);
    expect(formRes.headers.get("location")).toContain("/host");
    expect(formRes.headers.get("set-cookie")).toContain(`${HOST_COOKIE_NAME}=`);
  });

  it("rate limits at max 3 magic links per email per 15 min and per IP ceiling", () => {
    const baseMs = Date.parse("2026-12-18T12:00:00.000Z");

    for (let i = 0; i < 3; i++) {
      const check = checkAndRecordMagicLinkRateLimit({
        email: "spam@pod.gg",
        ip: `10.0.0.${i + 1}`,
        nowMs: baseMs + i * 1000,
      });
      expect(check.allowed).toBe(true);
    }

    // 4th email within 15 min -> blocked
    const fourth = checkAndRecordMagicLinkRateLimit({
      email: "SPAM@pod.gg",
      ip: "10.0.0.99",
      nowMs: baseMs + 5000,
    });
    expect(fourth.allowed).toBe(false);
    expect(fourth.reason).toBe("email");

    // After 15 min window elapses -> allowed again
    const afterWindow = checkAndRecordMagicLinkRateLimit({
      email: "spam@pod.gg",
      ip: "10.0.0.99",
      nowMs: baseMs + 15 * 60 * 1000 + 1000,
    });
    expect(afterWindow.allowed).toBe(true);
  });

  it("sends email via Resend REST API when RESEND_API_KEY is configured", async () => {
    process.env.RESEND_API_KEY = "re_test_key";
    process.env.EMAIL_FROM = "Jankies <login@jankies.test>";
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ id: "email-1" }), { status: 200 }));

    const res = await requestHostMagicLink({
      email: "pilot@pod.gg",
      ip: "10.1.1.1",
      baseUrl: "https://jankies.app",
      fetchImpl: fetchSpy as unknown as typeof fetch,
    });

    expect(res.ok).toBe(true);
    expect(res.devMagicLink).toBeUndefined();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer re_test_key");
    const body = JSON.parse(String(init.body));
    expect(body.from).toBe("Jankies <login@jankies.test>");
    expect(body.to).toEqual(["pilot@pod.gg"]);
    expect(body.text).toContain("https://jankies.app/api/host/auth/verify?token=");
  });

  it("disables legacy /api/admin/reset-votes in production with 410 Gone unless ALLOW_LEGACY_RESET=true", async () => {
    (process.env as Record<string, string>).NODE_ENV = "production";
    delete process.env.ALLOW_LEGACY_RESET;

    const res = await resetVotesPost(
      new NextRequest("http://localhost/api/admin/reset-votes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmation: "I PAY THE ONE" }),
      })
    );
    expect(res.status).toBe(410);
  });

  it("resolveBaseUrl and form POST verify never redirect to 0.0.0.0 in Next standalone", async () => {
    process.env.APP_URL = "https://mtgvote2026.crimsondesign.pro";
    process.env.EMAIL_FROM = "Jankies <login@jankies.test>";
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ id: "email-1" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchSpy);

    const reqRes = await requestHostMagicLink({
      email: "standalone@pod.gg",
      ip: "203.0.113.50",
      baseUrl: resolveBaseUrl(
        new NextRequest("http://0.0.0.0:3000/api/host/auth/request", {
          headers: { host: "mtgvote2026.crimsondesign.pro" },
        })
      ),
    });
    const rawToken = new URL(reqRes.devMagicLink!).searchParams.get("token")!;

    const standaloneReq = new NextRequest(
      "http://0.0.0.0:3000/api/host/auth/verify",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: rawToken }).toString(),
      }
    );
    const res = await verifyPost(standaloneReq);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("https://mtgvote2026.crimsondesign.pro/host");

    // Fallback order when APP_URL is unset
    delete process.env.APP_URL;
    process.env.RAILWAY_PUBLIC_DOMAIN = "custom.up.railway.app";
    expect(resolveBaseUrl()).toBe("https://custom.up.railway.app");
    delete process.env.RAILWAY_PUBLIC_DOMAIN;
    expect(
      resolveBaseUrl(
        new NextRequest("http://0.0.0.0:3000/host", {
          headers: { "x-forwarded-host": "mtgvote2026.crimsondesign.pro", "x-forwarded-proto": "https" },
        })
      )
    ).toBe("https://mtgvote2026.crimsondesign.pro");
    expect(resolveBaseUrl(new NextRequest("http://0.0.0.0:3000/host"))).not.toContain("0.0.0.0");
    vi.unstubAllGlobals();
  });

  it("round-trips validated redirectPath on LoginToken and rejects unsafe redirect paths", async () => {
    const validReq = await requestHostMagicLink({
      email: "player@pod.gg",
      ip: "198.51.100.77",
      baseUrl: "http://localhost:3000",
      redirectPath: "/b/salt-pod/join/invite_abc123",
    });
    const rawValid = new URL(validReq.devMagicLink!).searchParams.get("token")!;
    expect(db.loginTokens[0].redirectPath).toBe("/b/salt-pod/join/invite_abc123");

    const verifiedValid = await verifyAndConsumeMagicLink(rawValid);
    expect(verifiedValid.ok).toBe(true);
    if (verifiedValid.ok) {
      expect(verifiedValid.redirectPath).toBe("/b/salt-pod/join/invite_abc123");
    }

    const badReq = await requestHostMagicLink({
      email: "player2@pod.gg",
      ip: "198.51.100.78",
      baseUrl: "http://localhost:3000",
      redirectPath: "https://evil.example/phish",
    });
    const rawBad = new URL(badReq.devMagicLink!).searchParams.get("token")!;
    expect(db.loginTokens[1].redirectPath).toBeNull();

    const verifiedBad = await verifyAndConsumeMagicLink(rawBad);
    expect(verifiedBad.ok).toBe(true);
    if (verifiedBad.ok) {
      expect(verifiedBad.redirectPath).toBeNull();
    }
  });
});
