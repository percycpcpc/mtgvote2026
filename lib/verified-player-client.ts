export interface VerifiedPlayerAuthUser {
  id: string;
  email: string;
  name: string | null;
  imageUrl?: string | null;
}

export interface VerifiedPlayerAuthProviders {
  discord: boolean;
  email?: boolean;
}

export interface VerifiedPlayerAuthState {
  user: VerifiedPlayerAuthUser | null;
  providers: VerifiedPlayerAuthProviders;
}

export const PLAYER_AUTH_ERROR_MESSAGES: Record<string, string> = {
  oauth_canceled:
    "Discord sign-in was canceled. Try again or use an email magic link.",
  oauth_state_mismatch:
    "Your sign-in session expired. Please start sign-in again.",
  oauth_invalid_callback:
    "Discord sign-in returned an incomplete response. Please try again.",
  oauth_failed:
    "Unable to complete sign-in. Please try again or use an email magic link.",
  verified_email_required:
    "A verified email address on your Discord account is required to sign in.",
  oauth_account_conflict:
    "That email address is already linked to a different sign-in provider account.",
  discord_not_configured:
    "Discord sign-in is not configured on this server. Use an email magic link instead.",
  verified_players_not_enabled:
    "This board does not require verified player sign-in.",
};

export function resolvePlayerAuthErrorMessage(
  errCode: string | null | undefined
): string | null {
  const cleaned = typeof errCode === "string" ? errCode.trim() : "";
  if (!cleaned) return null;
  return (
    PLAYER_AUTH_ERROR_MESSAGES[cleaned] ??
    "Unable to complete sign-in. Please try again or use an email magic link."
  );
}

export function normalizeInviteToken(
  inviteToken?: string | null
): string | undefined {
  const cleaned = typeof inviteToken === "string" ? inviteToken.trim() : "";
  return cleaned ? cleaned : undefined;
}

export function buildDiscordStartUrl(
  slug: string,
  inviteToken?: string | null
): string {
  const base = `/api/b/${encodeURIComponent(slug)}/auth/discord/start`;
  const token = normalizeInviteToken(inviteToken);
  return token ? `${base}?inviteToken=${encodeURIComponent(token)}` : base;
}

export function buildJoinPreviewUrl(
  slug: string,
  inviteToken?: string | null
): string {
  const base = `/api/b/${encodeURIComponent(slug)}/join`;
  const token = normalizeInviteToken(inviteToken);
  return token ? `${base}?inviteToken=${encodeURIComponent(token)}` : base;
}

export function buildJoinRequestBody(
  payload: { memberId?: string; name?: string },
  inviteToken?: string | null
): { inviteToken?: string; memberId?: string; name?: string } {
  const token = normalizeInviteToken(inviteToken);
  return token ? { inviteToken: token, ...payload } : { ...payload };
}

export function buildMagicLinkRequestBody(
  email: string,
  inviteToken?: string | null
): { email: string; inviteToken?: string } {
  const token = normalizeInviteToken(inviteToken);
  return token ? { email, inviteToken: token } : { email };
}

export async function fetchVerifiedPlayerSession(
  slug: string,
  fetchImpl: typeof fetch = fetch
): Promise<VerifiedPlayerAuthState | null> {
  try {
    const res = await fetchImpl(
      `/api/b/${encodeURIComponent(slug)}/auth/session`,
      { cache: "no-store" }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      user?: VerifiedPlayerAuthUser | null;
      providers?: { discord?: boolean; email?: boolean };
    };
    const providers: VerifiedPlayerAuthProviders = {
      discord: Boolean(json.providers?.discord),
      ...(typeof json.providers?.email === "boolean"
        ? { email: json.providers.email }
        : {}),
    };
    return {
      user: json.user ?? null,
      providers,
    };
  } catch {
    return null;
  }
}

/**
 * Signs out of both the verified user account (`jankies_host`) and the board
 * player seat session (`jankies_player`).
 */
export async function signOutVerifiedPlayer(
  slug: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ ok: boolean }> {
  const results = await Promise.allSettled([
    fetchImpl("/api/host/auth/logout", { method: "POST" }),
    fetchImpl(`/api/b/${encodeURIComponent(slug)}/logout`, { method: "POST" }),
  ]);

  const hostOk =
    results[0].status === "fulfilled" && results[0].value.ok;
  return { ok: hostOk };
}
