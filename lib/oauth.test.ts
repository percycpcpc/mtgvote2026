import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

interface MockUser {
  id: string;
  email: string;
  name: string | null;
  imageUrl: string | null;
  googleSubject: string | null;
  discordSubject: string | null;
  trialUsedAt: Date | null;
}

const db = vi.hoisted(() => ({
  users: [] as MockUser[],
  sessions: [] as Array<{ id: string; userId: string; tokenHash: string; expiresAt: Date }>,
}));

const prismaMock = vi.hoisted(() => {
  const tx = {
    user: {
      findUnique: vi.fn(
        async ({
          where,
        }: {
          where: { email?: string; googleSubject?: string; discordSubject?: string };
        }) => {
          return (
            db.users.find(
              (u) =>
                (where.email && u.email === where.email) ||
                (where.googleSubject && u.googleSubject === where.googleSubject) ||
                (where.discordSubject && u.discordSubject === where.discordSubject)
            ) ?? null
          );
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
            id: `u-${db.users.length + 1}`,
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
          const u = db.users.find((item) => item.id === where.id)!;
          Object.assign(u, data);
          return u;
        }
      ),
    },
    userSession: {
      create: vi.fn(
        async ({ data }: { data: { userId: string; tokenHash: string; expiresAt: Date } }) => {
          const row = { id: `s-${db.sessions.length + 1}`, ...data };
          db.sessions.push(row);
          return row;
        }
      ),
      findUnique: vi.fn(async () => null),
    },
  };

  return {
    ...tx,
    $transaction: vi.fn(async (cb: (client: typeof tx) => Promise<unknown>) => cb(tx)),
  };
});

vi.mock("./prisma", () => ({ prisma: prismaMock }));

import { hashToken } from "./host-auth";
import {
  OAUTH_STATE_COOKIE_NAME,
  completeHostOAuthSignIn,
  signOAuthStateCookie,
  verifyOAuthStateCookie,
} from "./oauth";
import { GET as googleStartGet } from "@/app/api/host/auth/google/start/route";
import { GET as discordStartGet } from "@/app/api/host/auth/discord/start/route";
import { GET as meGet } from "@/app/api/host/auth/me/route";

describe("Host OAuth hooks (Google & Discord)", () => {
  const origEnv = { ...process.env };

  beforeEach(() => {
    db.users = [];
    db.sessions = [];
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    delete process.env.DISCORD_CLIENT_ID;
    delete process.env.DISCORD_CLIENT_SECRET;
    vi.clearAllMocks();
  });

  afterEach(() => {
    process.env = { ...origEnv };
  });

  it("reports providers disabled and returns 501 when env credentials are omitted", async () => {
    const meRes = await meGet(new NextRequest("http://localhost:3000/api/host/auth/me"));
    expect(meRes.status).toBe(200);
    expect(await meRes.json()).toEqual({
      user: null,
      oauthProviders: { google: false, discord: false },
    });

    const gRes = await googleStartGet(
      new NextRequest("http://localhost:3000/api/host/auth/google/start")
    );
    expect(gRes.status).toBe(501);

    const dRes = await discordStartGet(
      new NextRequest("http://localhost:3000/api/host/auth/discord/start")
    );
    expect(dRes.status).toBe(501);
  });

  it("starts PKCE OAuth flows with signed HttpOnly state cookie when env credentials are set", async () => {
    process.env.GOOGLE_CLIENT_ID = "google-client-id";
    process.env.GOOGLE_CLIENT_SECRET = "google-client-secret";
    process.env.DISCORD_CLIENT_ID = "discord-client-id";
    process.env.DISCORD_CLIENT_SECRET = "discord-client-secret";

    const gRes = await googleStartGet(
      new NextRequest("http://localhost:3000/api/host/auth/google/start")
    );
    expect(gRes.status).toBe(302);
    const gLoc = new URL(gRes.headers.get("location")!);
    expect(gLoc.origin).toBe("https://accounts.google.com");
    expect(gLoc.searchParams.get("code_challenge_method")).toBe("S256");
    expect(gLoc.searchParams.get("client_id")).toBe("google-client-id");

    const cookieVal = gRes.cookies.get(OAUTH_STATE_COOKIE_NAME)?.value;
    const verified = verifyOAuthStateCookie(cookieVal, "google");
    expect(verified?.provider).toBe("google");
    expect(verified?.state).toBe(gLoc.searchParams.get("state"));
    expect(verifyOAuthStateCookie(cookieVal, "discord")).toBeNull();

    const dRes = await discordStartGet(
      new NextRequest("http://localhost:3000/api/host/auth/discord/start")
    );
    expect(dRes.status).toBe(302);
    const dLoc = new URL(dRes.headers.get("location")!);
    expect(dLoc.origin).toBe("https://discord.com");
    expect(dLoc.searchParams.get("code_challenge_method")).toBe("S256");
  });

  it("links by verified email onto an existing User, rejects unverified email, and issues a hashed UserSession", async () => {
    db.users.push({
      id: "u-existing",
      email: "percy@pod.gg",
      name: null,
      imageUrl: null,
      googleSubject: null,
      discordSubject: null,
      trialUsedAt: null,
    });

    // Unverified email rejected
    await expect(
      completeHostOAuthSignIn({
        provider: "discord",
        subject: "disc-1",
        email: "percy@pod.gg",
        emailVerified: false,
        name: "Percy",
        imageUrl: null,
      })
    ).rejects.toMatchObject({ status: 400, code: "VERIFIED_EMAIL_REQUIRED" });

    // Verified email links googleSubject onto existing User
    const linked = await completeHostOAuthSignIn({
      provider: "google",
      subject: "goog-sub-123",
      email: "percy@pod.gg",
      emailVerified: true,
      name: "Percy",
      imageUrl: "https://example.com/avatar.png",
    });

    expect(linked.user.id).toBe("u-existing");
    expect(linked.user.googleSubject).toBe("goog-sub-123");
    expect(db.sessions).toHaveLength(1);
    expect(db.sessions[0].tokenHash).toBe(hashToken(linked.sessionToken));

    // Subsequent sign-in resolves directly by googleSubject even without email
    const returning = await completeHostOAuthSignIn({
      provider: "google",
      subject: "goog-sub-123",
      email: null,
      emailVerified: false,
      name: "Percy",
      imageUrl: null,
    });
    expect(returning.user.id).toBe("u-existing");
    expect(db.sessions).toHaveLength(2);
  });

  it("preserves safe returnPath in signed OAuth state cookie and strips unsafe origins", () => {
    process.env.DISCORD_CLIENT_ID = "discord-client-id";
    process.env.DISCORD_CLIENT_SECRET = "discord-client-secret";

    const signedValid = signOAuthStateCookie({
      provider: "discord",
      state: "state-1",
      codeVerifier: "verifier-1",
      exp: Date.now() + 60_000,
      returnPath: "/b/salt-pod/join/tok_123",
    });
    const verifiedValid = verifyOAuthStateCookie(signedValid, "discord");
    expect(verifiedValid?.returnPath).toBe("/b/salt-pod/join/tok_123");

    const signedEvil = signOAuthStateCookie({
      provider: "discord",
      state: "state-2",
      codeVerifier: "verifier-2",
      exp: Date.now() + 60_000,
      returnPath: "https://evil.com/steal",
    });
    const verifiedEvil = verifyOAuthStateCookie(signedEvil, "discord");
    expect(verifiedEvil?.returnPath).toBeUndefined();
  });
});
