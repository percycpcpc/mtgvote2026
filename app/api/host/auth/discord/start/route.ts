import { NextRequest, NextResponse } from "next/server";
import { resolveBaseUrl } from "@/lib/host-auth";
import {
  OAUTH_STATE_COOKIE_NAME,
  OAUTH_STATE_TTL_SECONDS,
  buildDiscordAuthorizationUrl,
  buildOAuthStateCookieOptions,
  computeCodeChallenge,
  generateCodeVerifier,
  generateOAuthState,
  isDiscordOAuthConfigured,
  signOAuthStateCookie,
} from "@/lib/oauth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!isDiscordOAuthConfigured()) {
    return NextResponse.json(
      {
        error: "DISCORD_OAUTH_NOT_CONFIGURED",
        message: "Discord sign-in is not configured on this server.",
      },
      { status: 501, headers: { "Cache-Control": "private, no-store" } }
    );
  }

  const state = generateOAuthState();
  const codeVerifier = generateCodeVerifier();
  const codeChallenge = computeCodeChallenge(codeVerifier);
  const baseUrl = resolveBaseUrl(request);

  const authUrl = buildDiscordAuthorizationUrl({
    baseUrl,
    state,
    codeChallenge,
  });

  const signedState = signOAuthStateCookie({
    provider: "discord",
    state,
    codeVerifier,
    exp: Date.now() + OAUTH_STATE_TTL_SECONDS * 1000,
  });

  const res = NextResponse.redirect(authUrl, 302);
  res.headers.set("Cache-Control", "private, no-store");
  res.cookies.set(OAUTH_STATE_COOKIE_NAME, signedState, buildOAuthStateCookieOptions());
  return res;
}
