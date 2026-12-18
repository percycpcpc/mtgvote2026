import crypto from "node:crypto";
import type { User } from "@prisma/client";
import {
  HOST_SESSION_TTL_MS,
  generateOpaqueToken,
  hashToken,
  normalizeEmail,
} from "./host-auth";
import { prisma } from "./prisma";
import { validateSafeReturnPath } from "./safe-return-path";

export type OAuthProvider = "google" | "discord";

export const OAUTH_STATE_COOKIE_NAME = "jankies_oauth_state";
export const OAUTH_STATE_TTL_SECONDS = 10 * 60; // 10 minutes

export class OAuthError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "OAuthError";
    this.status = status;
    this.code = code;
  }
}

export function getGoogleOAuthConfig(): { clientId: string; clientSecret: string } | null {
  const clientId = (process.env.GOOGLE_CLIENT_ID || "").trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || "").trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

export function getDiscordOAuthConfig(): { clientId: string; clientSecret: string } | null {
  const clientId = (process.env.DISCORD_CLIENT_ID || "").trim();
  const clientSecret = (process.env.DISCORD_CLIENT_SECRET || "").trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

export function isGoogleOAuthConfigured(): boolean {
  return getGoogleOAuthConfig() !== null;
}

export function isDiscordOAuthConfigured(): boolean {
  return getDiscordOAuthConfig() !== null;
}

export function getConfiguredOAuthProviders(): {
  google: boolean;
  discord: boolean;
} {
  return {
    google: isGoogleOAuthConfigured(),
    discord: isDiscordOAuthConfigured(),
  };
}

export function generateOAuthState(): string {
  return crypto.randomBytes(24).toString("base64url");
}

export function generateCodeVerifier(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export function computeCodeChallenge(codeVerifier: string): string {
  return crypto.createHash("sha256").update(codeVerifier).digest("base64url");
}

function getStateSigningSecret(provider: OAuthProvider): string {
  const cfg = provider === "google" ? getGoogleOAuthConfig() : getDiscordOAuthConfig();
  return `${provider}:${cfg?.clientSecret ?? ""}:${process.env.DATABASE_URL ?? "jankies-oauth"}`;
}

export interface OAuthStatePayload {
  provider: OAuthProvider;
  state: string;
  codeVerifier: string;
  exp: number;
  returnPath?: string;
}

export function signOAuthStateCookie(
  payload: OAuthStatePayload
): string {
  const safeReturnPath =
    payload.returnPath !== undefined
      ? validateSafeReturnPath(payload.returnPath) ?? undefined
      : undefined;
  const sanitizedPayload: OAuthStatePayload = {
    provider: payload.provider,
    state: payload.state,
    codeVerifier: payload.codeVerifier,
    exp: payload.exp,
    ...(safeReturnPath ? { returnPath: safeReturnPath } : {}),
  };
  const encoded = Buffer.from(JSON.stringify(sanitizedPayload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getStateSigningSecret(payload.provider))
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyOAuthStateCookie(
  rawCookie: string | undefined,
  expectedProvider: OAuthProvider,
  nowMs: number = Date.now()
): OAuthStatePayload | null {
  if (!rawCookie || !rawCookie.includes(".")) return null;
  const parts = rawCookie.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getStateSigningSecret(expectedProvider))
    .update(encoded)
    .digest("base64url");

  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as OAuthStatePayload;
    if (
      parsed.provider !== expectedProvider ||
      typeof parsed.state !== "string" ||
      typeof parsed.codeVerifier !== "string" ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }
    if (nowMs > parsed.exp) {
      return null;
    }
    if (parsed.returnPath !== undefined) {
      const safeReturnPath = validateSafeReturnPath(parsed.returnPath);
      if (!safeReturnPath) {
        return null;
      }
      return { ...parsed, returnPath: safeReturnPath };
    }
    return parsed;
  } catch {
    return null;
  }
}

export function buildOAuthStateCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/api/host/auth",
    maxAge: OAUTH_STATE_TTL_SECONDS,
  };
}

export function buildClearOAuthStateCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/api/host/auth",
    maxAge: 0,
  };
}

export function buildGoogleAuthorizationUrl(params: {
  baseUrl: string;
  state: string;
  codeChallenge: string;
}): string {
  const cfg = getGoogleOAuthConfig();
  if (!cfg) {
    throw new OAuthError(501, "GOOGLE_OAUTH_NOT_CONFIGURED", "Google sign-in is not configured.");
  }
  const redirectUri = `${params.baseUrl.replace(/\/+$/, "")}/api/host/auth/google/callback`;
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", cfg.clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", params.state);
  url.searchParams.set("code_challenge", params.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("prompt", "select_account");
  return url.toString();
}

export function buildDiscordAuthorizationUrl(params: {
  baseUrl: string;
  state: string;
  codeChallenge: string;
}): string {
  const cfg = getDiscordOAuthConfig();
  if (!cfg) {
    throw new OAuthError(501, "DISCORD_OAUTH_NOT_CONFIGURED", "Discord sign-in is not configured.");
  }
  const redirectUri = `${params.baseUrl.replace(/\/+$/, "")}/api/host/auth/discord/callback`;
  const url = new URL("https://discord.com/oauth2/authorize");
  url.searchParams.set("client_id", cfg.clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "identify email");
  url.searchParams.set("state", params.state);
  url.searchParams.set("code_challenge", params.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

export interface VerifiedOAuthProfile {
  provider: OAuthProvider;
  subject: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
  imageUrl: string | null;
}

export async function exchangeGoogleCodeForProfile(params: {
  code: string;
  codeVerifier: string;
  baseUrl: string;
  fetchImpl?: typeof fetch;
}): Promise<VerifiedOAuthProfile> {
  const cfg = getGoogleOAuthConfig();
  if (!cfg) {
    throw new OAuthError(501, "GOOGLE_OAUTH_NOT_CONFIGURED", "Google sign-in is not configured.");
  }
  const fetchFn = params.fetchImpl ?? fetch;
  const redirectUri = `${params.baseUrl.replace(/\/+$/, "")}/api/host/auth/google/callback`;

  const tokenRes = await fetchFn("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: redirectUri,
      code: params.code,
      code_verifier: params.codeVerifier,
    }).toString(),
  });

  if (!tokenRes.ok) {
    throw new OAuthError(400, "OAUTH_TOKEN_EXCHANGE_FAILED", "Google sign-in failed during token exchange.");
  }

  const tokenJson = (await tokenRes.json()) as { access_token?: string };
  if (!tokenJson.access_token) {
    throw new OAuthError(400, "OAUTH_TOKEN_MISSING", "Google did not return an access token.");
  }

  const userRes = await fetchFn("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` },
  });
  if (!userRes.ok) {
    throw new OAuthError(400, "OAUTH_USERINFO_FAILED", "Unable to load Google profile.");
  }

  const profile = (await userRes.json()) as {
    sub?: string;
    email?: string;
    email_verified?: boolean;
    name?: string;
    picture?: string;
  };

  if (!profile.sub) {
    throw new OAuthError(400, "OAUTH_SUBJECT_MISSING", "Google profile did not contain a valid subject ID.");
  }

  return {
    provider: "google",
    subject: String(profile.sub),
    email: profile.email ? normalizeEmail(profile.email) : null,
    emailVerified: Boolean(profile.email_verified),
    name: profile.name?.trim() || null,
    imageUrl: profile.picture?.trim() || null,
  };
}

export async function exchangeDiscordCodeForProfile(params: {
  code: string;
  codeVerifier: string;
  baseUrl: string;
  fetchImpl?: typeof fetch;
}): Promise<VerifiedOAuthProfile> {
  const cfg = getDiscordOAuthConfig();
  if (!cfg) {
    throw new OAuthError(501, "DISCORD_OAUTH_NOT_CONFIGURED", "Discord sign-in is not configured.");
  }
  const fetchFn = params.fetchImpl ?? fetch;
  const redirectUri = `${params.baseUrl.replace(/\/+$/, "")}/api/host/auth/discord/callback`;

  const tokenRes = await fetchFn("https://discord.com/api/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: redirectUri,
      code: params.code,
      code_verifier: params.codeVerifier,
    }).toString(),
  });

  if (!tokenRes.ok) {
    throw new OAuthError(400, "OAUTH_TOKEN_EXCHANGE_FAILED", "Discord sign-in failed during token exchange.");
  }

  const tokenJson = (await tokenRes.json()) as { access_token?: string };
  if (!tokenJson.access_token) {
    throw new OAuthError(400, "OAUTH_TOKEN_MISSING", "Discord did not return an access token.");
  }

  const userRes = await fetchFn("https://discord.com/api/users/@me", {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` },
  });
  if (!userRes.ok) {
    throw new OAuthError(400, "OAUTH_USERINFO_FAILED", "Unable to load Discord profile.");
  }

  const profile = (await userRes.json()) as {
    id?: string;
    email?: string;
    verified?: boolean;
    global_name?: string;
    username?: string;
    avatar?: string | null;
  };

  if (!profile.id) {
    throw new OAuthError(400, "OAUTH_SUBJECT_MISSING", "Discord profile did not contain a valid user ID.");
  }

  const avatarUrl = profile.avatar
    ? `https://cdn.discordapp.com/avatars/${profile.id}/${profile.avatar}.png`
    : null;

  return {
    provider: "discord",
    subject: String(profile.id),
    email: profile.email ? normalizeEmail(profile.email) : null,
    emailVerified: Boolean(profile.verified),
    name: (profile.global_name || profile.username || "").trim() || null,
    imageUrl: avatarUrl,
  };
}

/**
 * Links an OAuth provider identity to an existing host `User` (by provider subject first,
 * then by verified email) or creates a new host `User`, then issues a 30-day `UserSession`.
 */
export async function completeHostOAuthSignIn(
  profile: VerifiedOAuthProfile,
  now: Date = new Date()
): Promise<{ user: User; sessionToken: string; expiresAt: Date }> {
  const subjectField = profile.provider === "google" ? "googleSubject" : "discordSubject";

  return prisma.$transaction(async (tx) => {
    let user =
      profile.provider === "google"
        ? await tx.user.findUnique({ where: { googleSubject: profile.subject } })
        : await tx.user.findUnique({ where: { discordSubject: profile.subject } });

    if (user) {
      const updates: { name?: string; imageUrl?: string } = {};
      if (!user.name && profile.name) updates.name = profile.name;
      if (!user.imageUrl && profile.imageUrl) updates.imageUrl = profile.imageUrl;
      if (Object.keys(updates).length > 0) {
        user = await tx.user.update({
          where: { id: user.id },
          data: updates,
        });
      }
    } else {
      if (!profile.email || !profile.emailVerified) {
        throw new OAuthError(
          400,
          "VERIFIED_EMAIL_REQUIRED",
          `A verified email address on your ${profile.provider === "google" ? "Google" : "Discord"} account is required to sign in.`
        );
      }

      const existingByEmail = await tx.user.findUnique({
        where: { email: profile.email },
      });

      if (existingByEmail) {
        const currentSubject = existingByEmail[subjectField];
        if (currentSubject && currentSubject !== profile.subject) {
          throw new OAuthError(
            409,
            "OAUTH_ACCOUNT_CONFLICT",
            "This email is already linked to a different OAuth account."
          );
        }

        user = await tx.user.update({
          where: { id: existingByEmail.id },
          data: {
            [subjectField]: profile.subject,
            ...(!existingByEmail.name && profile.name ? { name: profile.name } : {}),
            ...(!existingByEmail.imageUrl && profile.imageUrl
              ? { imageUrl: profile.imageUrl }
              : {}),
          },
        });
      } else {
        user = await tx.user.create({
          data: {
            email: profile.email,
            name: profile.name,
            imageUrl: profile.imageUrl,
            [subjectField]: profile.subject,
          },
        });
      }
    }

    const sessionToken = generateOpaqueToken();
    const tokenHash = hashToken(sessionToken);
    const expiresAt = new Date(now.getTime() + HOST_SESSION_TTL_MS);

    await tx.userSession.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt,
      },
    });

    return { user, sessionToken, expiresAt };
  });
}
