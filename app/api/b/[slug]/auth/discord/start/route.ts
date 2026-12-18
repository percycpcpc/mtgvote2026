import { NextRequest, NextResponse } from "next/server";
import { BoardContextNotFoundError, getBoardSeason } from "@/lib/board-context";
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
import { buildBoardJoinReturnPath } from "@/lib/safe-return-path";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const ctx = await getBoardSeason(slug);
    const inviteToken = (request.nextUrl.searchParams.get("inviteToken") ?? "").trim();

    const returnPath = buildBoardJoinReturnPath(
      ctx.board.slug,
      inviteToken || undefined
    );
    if (!returnPath) {
      return NextResponse.json(
        { error: "INVALID_INVITE_TOKEN", message: "Invalid invite token." },
        { status: 400, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const baseUrl = resolveBaseUrl(request);

    if (!ctx.board.requireVerifiedPlayers) {
      const url = new URL(returnPath, baseUrl);
      url.searchParams.set("authError", "verified_players_not_enabled");
      const res = NextResponse.redirect(url, 303);
      res.headers.set("Cache-Control", "private, no-store");
      return res;
    }

    if (!isDiscordOAuthConfigured()) {
      const url = new URL(returnPath, baseUrl);
      url.searchParams.set("authError", "discord_not_configured");
      const res = NextResponse.redirect(url, 303);
      res.headers.set("Cache-Control", "private, no-store");
      return res;
    }

    const state = generateOAuthState();
    const codeVerifier = generateCodeVerifier();
    const codeChallenge = computeCodeChallenge(codeVerifier);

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
      returnPath,
    });

    const res = NextResponse.redirect(authUrl, 302);
    res.headers.set("Cache-Control", "private, no-store");
    res.cookies.set(OAUTH_STATE_COOKIE_NAME, signedState, buildOAuthStateCookieOptions());
    return res;
  } catch (err) {
    if (err instanceof BoardContextNotFoundError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: 404, headers: { "Cache-Control": "private, no-store" } }
      );
    }
    console.error("GET /api/b/[slug]/auth/discord/start failed:", err);
    return NextResponse.json(
      { error: "Unable to start Discord sign-in." },
      { status: 500, headers: { "Cache-Control": "private, no-store" } }
    );
  }
}
