import { NextRequest, NextResponse } from "next/server";
import {
  HOST_COOKIE_NAME,
  buildHostCookieHeaderOptions,
  resolveBaseUrl,
} from "@/lib/host-auth";
import {
  OAUTH_STATE_COOKIE_NAME,
  OAuthError,
  buildClearOAuthStateCookieOptions,
  completeHostOAuthSignIn,
  exchangeDiscordCodeForProfile,
  isDiscordOAuthConfigured,
  verifyOAuthStateCookie,
} from "@/lib/oauth";
import { validateSafeReturnPath } from "@/lib/safe-return-path";

export const dynamic = "force-dynamic";

function redirectWithAuthError(
  request: NextRequest,
  code: string,
  returnPath?: string | null
): NextResponse {
  const safePath = validateSafeReturnPath(returnPath) ?? "/host";
  const url = new URL(safePath, resolveBaseUrl(request));
  url.searchParams.set("authError", code);
  const res = NextResponse.redirect(url, 303);
  res.headers.set("Cache-Control", "private, no-store");
  res.cookies.set(OAUTH_STATE_COOKIE_NAME, "", buildClearOAuthStateCookieOptions());
  return res;
}

export async function GET(request: NextRequest) {
  if (!isDiscordOAuthConfigured()) {
    return redirectWithAuthError(request, "discord_not_configured");
  }

  const rawCookie = request.cookies.get(OAUTH_STATE_COOKIE_NAME)?.value;
  const verifiedState = verifyOAuthStateCookie(rawCookie, "discord");
  const safeReturnPath = validateSafeReturnPath(verifiedState?.returnPath);

  const errorParam = request.nextUrl.searchParams.get("error");
  if (errorParam) {
    return redirectWithAuthError(request, "oauth_canceled", safeReturnPath);
  }

  const code = (request.nextUrl.searchParams.get("code") ?? "").trim();
  const state = (request.nextUrl.searchParams.get("state") ?? "").trim();
  if (!code || !state) {
    return redirectWithAuthError(request, "oauth_invalid_callback", safeReturnPath);
  }

  if (!verifiedState || verifiedState.state !== state) {
    return redirectWithAuthError(request, "oauth_state_mismatch", safeReturnPath);
  }

  try {
    const profile = await exchangeDiscordCodeForProfile({
      code,
      codeVerifier: verifiedState.codeVerifier,
      baseUrl: resolveBaseUrl(request),
    });

    const signedIn = await completeHostOAuthSignIn(profile);
    const targetPath = safeReturnPath ?? "/host";
    const redirectUrl = new URL(targetPath, resolveBaseUrl(request));
    const res = NextResponse.redirect(redirectUrl, 303);
    res.headers.set("Cache-Control", "private, no-store");
    res.cookies.set(OAUTH_STATE_COOKIE_NAME, "", buildClearOAuthStateCookieOptions());
    res.cookies.set(
      HOST_COOKIE_NAME,
      signedIn.sessionToken,
      buildHostCookieHeaderOptions(signedIn.expiresAt)
    );
    return res;
  } catch (err) {
    if (err instanceof OAuthError) {
      return redirectWithAuthError(request, err.code.toLowerCase(), safeReturnPath);
    }
    console.error("GET /api/host/auth/discord/callback failed:", err);
    return redirectWithAuthError(request, "oauth_failed", safeReturnPath);
  }
}
