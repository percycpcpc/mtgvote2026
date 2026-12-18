"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { MemberDTO, WriteAccessDTO } from "@/lib/types";
import { useGala } from "./GalaContext";

interface JoinPreviewMember extends MemberDTO {
  isClaimed: boolean;
  isOwnedByCurrentUser?: boolean;
  isVerifiedBound?: boolean;
  hasActiveSession?: boolean;
}

interface JoinPreviewResponse {
  board: {
    id: string;
    slug: string;
    name: string;
    joinMode: string;
    requireVerifiedPlayers?: boolean;
  };
  season: {
    id: string;
    number: number;
    title: string;
    status: string;
  };
  writeAccess: WriteAccessDTO;
  invite: {
    valid: boolean;
    reason?: string;
    reservedMemberId?: string | null;
    remainingUses?: number;
    expiresAt?: string | null;
  } | null;
  currentMemberId: string | null;
  members: JoinPreviewMember[];
}

interface PlayerAuthUser {
  id: string;
  email: string;
  name: string | null;
  imageUrl: string | null;
}

interface PlayerAuthSessionResponse {
  user: PlayerAuthUser | null;
  providers: {
    discord: boolean;
  };
}

const AUTH_ERROR_MESSAGES: Record<string, string> = {
  oauth_canceled: "Discord sign-in was canceled. Try again or use an email magic link.",
  oauth_state_mismatch: "Your sign-in session expired. Please start sign-in again.",
  oauth_invalid_callback: "Discord sign-in returned an incomplete response. Please try again.",
  verified_email_required:
    "A verified email address on your Discord account is required to sign in.",
  oauth_account_conflict:
    "That email address is already linked to a different sign-in provider account.",
  discord_not_configured:
    "Discord sign-in is not configured on this server. Use an email magic link instead.",
  verified_players_not_enabled: "This board does not require verified player sign-in.",
};

export function JoinInviteClient({
  slug,
  token,
}: {
  slug: string;
  token: string;
}) {
  const router = useRouter();
  const { refreshBootstrap, addToast } = useGala();

  const [preview, setPreview] = useState<JoinPreviewResponse | null>(null);
  const [authUser, setAuthUser] = useState<PlayerAuthUser | null>(null);
  const [authProviders, setAuthProviders] = useState<{ discord: boolean }>({
    discord: false,
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Verified sign-in gate state
  const [authEmail, setAuthEmail] = useState("");
  const [sendingMagicLink, setSendingMagicLink] = useState(false);
  const [sentMagicEmail, setSentMagicEmail] = useState<string | null>(null);
  const [magicLinkNotice, setMagicLinkNotice] = useState<string | null>(null);
  const [devMagicLink, setDevMagicLink] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  // Seat claim state
  const [newName, setNewName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const errCode = params.get("authError");
    if (!errCode) return;
    setAuthError(
      AUTH_ERROR_MESSAGES[errCode] ??
        "Unable to complete sign-in. Please try again or use an email magic link."
    );
  }, []);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [joinRes, sessionRes] = await Promise.all([
          fetch(
            `/api/b/${encodeURIComponent(slug)}/join?inviteToken=${encodeURIComponent(token)}`,
            { cache: "no-store" }
          ),
          fetch(`/api/b/${encodeURIComponent(slug)}/auth/session`, {
            cache: "no-store",
          }).catch(() => null),
        ]);

        const json = (await joinRes.json()) as JoinPreviewResponse & { error?: string };
        if (!active) return;
        if (!joinRes.ok) {
          setLoadError(json.error || "This board or invite could not be found.");
          return;
        }
        setPreview(json);

        if (sessionRes && sessionRes.ok) {
          const sessionJson = (await sessionRes.json()) as PlayerAuthSessionResponse;
          if (!active) return;
          setAuthUser(sessionJson.user ?? null);
          setAuthProviders({
            discord: Boolean(sessionJson.providers?.discord),
          });
        }
      } catch {
        if (active) setLoadError("Unable to reach server.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [slug, token]);

  const handleRequestMagicLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = authEmail.trim();
    if (!cleaned) return;

    setSendingMagicLink(true);
    setAuthError(null);
    setMagicLinkNotice(null);
    setDevMagicLink(null);
    try {
      const res = await fetch(`/api/b/${encodeURIComponent(slug)}/auth/request`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: cleaned,
          inviteToken: token,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        message?: string;
        error?: string;
        devMagicLink?: string;
      };
      if (!res.ok) {
        setAuthError(json.message || json.error || "Unable to send sign-in link.");
        return;
      }
      setSentMagicEmail(cleaned);
      setMagicLinkNotice(
        json.message ||
          "Check your email for a single-use sign-in link (valid for 15 minutes)."
      );
      if (json.devMagicLink) {
        setDevMagicLink(json.devMagicLink);
      }
    } catch {
      setAuthError("Network error while sending sign-in link.");
    } finally {
      setSendingMagicLink(false);
    }
  };

  const submitJoin = async (payload: { memberId?: string; name?: string }) => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/b/${encodeURIComponent(slug)}/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          inviteToken: token,
          ...payload,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        member?: MemberDTO;
        error?: string;
        message?: string;
      };
      if (res.status === 401 && json.error === "PLAYER_VERIFICATION_REQUIRED") {
        setAuthUser(null);
        setAuthError(json.message || "Sign in with Discord or email to claim a seat.");
        return;
      }
      if (!res.ok || !json.member) {
        setError(json.message || json.error || "Unable to join this board.");
        return;
      }
      await refreshBootstrap();
      addToast(
        `Welcome to ${preview?.board.name ?? "the pod"}, ${json.member.name}!`,
        "success",
        "Seat Claimed"
      );
      router.push(`/b/${encodeURIComponent(slug)}`);
    } catch {
      setError("Network error while claiming your seat.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="bb-container" style={{ padding: "56px 20px", textAlign: "center" }}>
        <div className="bb-panel" style={{ maxWidth: 500, margin: "0 auto", padding: 32 }}>
          <span className="font-display" style={{ color: "var(--bb-cyan)" }}>
            CHECKING INVITE TICKET...
          </span>
        </div>
      </div>
    );
  }

  if (loadError || !preview) {
    return (
      <div className="bb-container" style={{ padding: "56px 20px", textAlign: "center" }}>
        <div
          className="bb-panel bb-panel--pink"
          style={{ maxWidth: 500, margin: "0 auto", padding: 32 }}
        >
          <h1 className="font-display bb-title-shadow" style={{ marginTop: 0 }}>
            INVITE NOT FOUND
          </h1>
          <p style={{ color: "var(--bb-ink-soft)", marginBottom: 20 }}>
            {loadError || "This invite link is invalid."}
          </p>
          <Link href="/" className="bb-btn-primary">
            Go to Jankies
          </Link>
        </div>
      </div>
    );
  }

  const invite = preview.invite;
  const reservedMember = invite?.reservedMemberId
    ? preview.members.find((m) => m.id === invite.reservedMemberId) ?? null
    : null;
  const requireVerified = Boolean(preview.board.requireVerifiedPlayers);
  const canJoin = Boolean(invite?.valid && preview.writeAccess.canWrite);
  const needsSignInGate = canJoin && requireVerified && !authUser;
  const signedInDisplay = authUser ? authUser.name || authUser.email : null;
  const hasAnyOtherClaimedSeat = preview.members.some(
    (m) =>
      !m.isOwnedByCurrentUser &&
      m.isClaimed &&
      (requireVerified || preview.board.joinMode !== "open_claim" || m.isVerifiedBound)
  );
  const hasOwnedSeatElsewhere = preview.members.some(
    (m) => Boolean(m.isOwnedByCurrentUser && m.hasActiveSession)
  );

  return (
    <div className="bb-container" style={{ padding: "40px 20px 64px" }}>
      <div
        className="bb-panel bb-panel--cyan"
        style={{
          maxWidth: 560,
          margin: "0 auto",
          padding: "28px 24px",
          boxShadow: "6px 6px 0 var(--bb-pink)",
        }}
      >
        <div className="bb-eyebrow" style={{ marginBottom: 6 }}>
          POD INVITATION · SEASON {preview.season.number}
        </div>
        <h1
          className="font-display bb-title-shadow"
          style={{ margin: "0 0 8px", fontSize: "clamp(1.4rem, 3vw, 2rem)" }}
        >
          JOIN {preview.board.name.toUpperCase()}
        </h1>
        <p style={{ margin: "0 0 20px", color: "var(--bb-ink-soft)", fontSize: "0.92rem" }}>
          {preview.season.title} — Claim your player seat to cast ballots, drop Table Salt,
          and nominate decks.
        </p>

        {!invite?.valid ? (
          <div
            role="alert"
            style={{
              padding: "14px 16px",
              borderRadius: 4,
              backgroundColor: "var(--bb-surface-deep)",
              border: "2px solid var(--bb-pink)",
              color: "var(--bb-pink)",
              marginBottom: 18,
              fontWeight: 600,
            }}
          >
            {invite?.reason || "This invite link is no longer valid."}
          </div>
        ) : !preview.writeAccess.canWrite ? (
          <div
            role="alert"
            style={{
              padding: "14px 16px",
              borderRadius: 4,
              backgroundColor: "var(--bb-surface-deep)",
              border: "2px solid var(--bb-pink)",
              color: "var(--bb-pink)",
              marginBottom: 18,
              fontWeight: 600,
            }}
          >
            {preview.season.status === "DRAFT"
              ? "The host hasn't opened voting for this season yet. Check back soon!"
              : "This board is currently read-only or closed, so joining is paused."}
          </div>
        ) : needsSignInGate ? (
          <div
            data-testid="join-verify-gate"
            style={{
              padding: "18px 16px",
              borderRadius: 4,
              backgroundColor: "#0e172a",
              border: "2px solid #48e3f5",
              boxShadow: "4px 4px 0 #0A1020",
              marginBottom: 16,
            }}
          >
            <div
              className="bb-eyebrow"
              style={{ color: "#c3fb56", marginBottom: 6 }}
            >
              VERIFIED PLAYER SIGN-IN REQUIRED
            </div>
            <p
              style={{
                margin: "0 0 14px",
                color: "var(--bb-ink-soft)",
                fontSize: "0.86rem",
                lineHeight: 1.45,
              }}
            >
              {reservedMember ? (
                <>
                  This personal invite is reserved for{" "}
                  <strong style={{ color: "#48e3f5" }}>{reservedMember.name}</strong>. Sign in
                  with {authProviders.discord ? "Discord or an email magic link" : "an email magic link"}{" "}
                  to bind this seat to your verified account.
                </>
              ) : (
                <>
                  Sign in with{" "}
                  {authProviders.discord
                    ? "Discord or an email magic link"
                    : "an email magic link"}{" "}
                  before claiming your roster seat. Your invite link stays intact when you
                  return.
                </>
              )}
            </p>

            {authError && (
              <div
                role="alert"
                data-testid="join-auth-error"
                style={{
                  marginBottom: 14,
                  padding: "10px 12px",
                  borderRadius: 4,
                  backgroundColor: "#1b1024",
                  border: "2px solid #ff65a5",
                  color: "#ff65a5",
                  fontSize: "0.84rem",
                  fontWeight: 600,
                }}
              >
                {authError}
              </div>
            )}

            {authProviders.discord && (
              <div style={{ marginBottom: 14 }}>
                <a
                  href={`/api/b/${encodeURIComponent(slug)}/auth/discord/start?inviteToken=${encodeURIComponent(token)}`}
                  className="bb-btn-secondary"
                  data-testid="join-discord-signin-btn"
                  style={{
                    display: "inline-block",
                    width: "100%",
                    textAlign: "center",
                    borderColor: "#48e3f5",
                    boxShadow: "4px 4px 0 #0A1020",
                  }}
                >
                  Sign in with Discord →
                </a>

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    marginTop: 14,
                    color: "var(--bb-ink-muted)",
                    fontSize: "0.7rem",
                    fontWeight: 700,
                    letterSpacing: "0.08em",
                  }}
                >
                  <span style={{ flex: 1, height: 1, backgroundColor: "var(--bb-border)" }} />
                  <span>OR EMAIL MAGIC LINK</span>
                  <span style={{ flex: 1, height: 1, backgroundColor: "var(--bb-border)" }} />
                </div>
              </div>
            )}

            {sentMagicEmail ? (
              <div
                role="status"
                data-testid="join-check-email-box"
                style={{
                  padding: "14px",
                  borderRadius: 4,
                  backgroundColor: "#101f24",
                  border: "2px solid #c3fb56",
                  color: "#f2f6ff",
                  fontSize: "0.86rem",
                }}
              >
                <div
                  className="font-display"
                  style={{ color: "#c3fb56", fontSize: "0.82rem", marginBottom: 6 }}
                >
                  CHECK YOUR EMAIL
                </div>
                <p style={{ margin: "0 0 10px", color: "var(--bb-ink-soft)", lineHeight: 1.45 }}>
                  {magicLinkNotice ||
                    "Check your email for a single-use sign-in link (valid for 15 minutes)."}{" "}
                  Sent to <strong style={{ color: "#48e3f5" }}>{sentMagicEmail}</strong>. After
                  confirming, you&apos;ll land right back on this invite to pick your seat.
                </p>
                {devMagicLink && (
                  <a
                    href={devMagicLink}
                    className="bb-btn-primary"
                    style={{
                      display: "inline-block",
                      width: "100%",
                      textAlign: "center",
                      marginBottom: 10,
                    }}
                    data-testid="join-dev-magic-link-anchor"
                  >
                    Open Local Dev Sign-In Link →
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSentMagicEmail(null);
                    setMagicLinkNotice(null);
                    setDevMagicLink(null);
                  }}
                  style={{
                    background: "transparent",
                    border: "none",
                    padding: 0,
                    color: "#48e3f5",
                    fontSize: "0.8rem",
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  Use a different email address
                </button>
              </div>
            ) : (
              <form onSubmit={handleRequestMagicLink} data-testid="join-email-signin-form">
                <label htmlFor="join-verify-email" className="bb-label">
                  Email Address
                </label>
                <input
                  id="join-verify-email"
                  type="email"
                  required
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  placeholder="you@podnight.gg"
                  className="bb-input"
                  style={{ marginBottom: 12 }}
                  disabled={sendingMagicLink}
                />
                <button
                  type="submit"
                  disabled={sendingMagicLink || !authEmail.trim()}
                  className="bb-btn-primary"
                  style={{ width: "100%" }}
                  data-testid="join-email-signin-btn"
                >
                  {sendingMagicLink ? "SENDING SIGN-IN LINK..." : "SEND EMAIL MAGIC LINK →"}
                </button>
              </form>
            )}
          </div>
        ) : (
          <>
            {authUser && (requireVerified || preview.members.some((m) => m.isVerifiedBound)) && (
              <div
                data-testid="join-signed-in-banner"
                style={{
                  marginBottom: 16,
                  padding: "10px 12px",
                  borderRadius: 4,
                  backgroundColor: "#0e172a",
                  border: "2px solid #c3fb56",
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  fontSize: "0.84rem",
                }}
              >
                <span style={{ color: "var(--bb-ink-soft)" }}>
                  Signed in as{" "}
                  <strong style={{ color: "#f2f6ff" }}>{signedInDisplay}</strong>
                </span>
                <span
                  className="font-display"
                  style={{
                    padding: "2px 7px",
                    borderRadius: 2,
                    fontSize: "0.62rem",
                    backgroundColor: "#c3fb56",
                    color: "#0e172a",
                    border: "1px solid #0A1020",
                  }}
                >
                  VERIFIED
                </span>
              </div>
            )}

            {authError && (
              <div
                role="alert"
                data-testid="join-auth-error"
                style={{
                  marginBottom: 14,
                  padding: "10px 12px",
                  borderRadius: 4,
                  backgroundColor: "#1b1024",
                  border: "2px solid #ff65a5",
                  color: "#ff65a5",
                  fontSize: "0.84rem",
                  fontWeight: 600,
                }}
              >
                {authError}
              </div>
            )}

            {reservedMember ? (
              <div
                style={{
                  padding: 16,
                  borderRadius: 4,
                  backgroundColor: "var(--bb-surface-deep)",
                  border: "2px solid var(--bb-lime)",
                  marginBottom: 16,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    marginBottom: 6,
                  }}
                >
                  <div className="bb-eyebrow" style={{ color: "var(--bb-lime)", margin: 0 }}>
                    PERSONAL RESERVED INVITE
                  </div>
                  {reservedMember.isOwnedByCurrentUser && (
                    <span
                      data-testid="your-seat-badge"
                      className="font-display"
                      style={{
                        padding: "2px 7px",
                        borderRadius: 2,
                        fontSize: "0.62rem",
                        backgroundColor: "#0e172a",
                        color: "#c3fb56",
                        border: "1px solid #c3fb56",
                      }}
                    >
                      Your seat
                    </span>
                  )}
                </div>
                <p style={{ margin: "0 0 14px", color: "var(--bb-ink)" }}>
                  This one-use link is reserved for{" "}
                  <strong style={{ color: "var(--bb-cyan)" }}>{reservedMember.name}</strong>.
                  {requireVerified
                    ? " Claiming it binds this seat to your verified account and revokes older device sessions."
                    : " Claiming it issues a fresh device session and revokes older sessions for this seat."}
                </p>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void submitJoin({ memberId: reservedMember.id })}
                  className="bb-btn-primary"
                  style={{ width: "100%" }}
                  data-testid="join-reserved-btn"
                >
                  {submitting
                    ? "CLAIMING SEAT..."
                    : `CLAIM SEAT AS ${reservedMember.name.toUpperCase()} →`}
                </button>
              </div>
            ) : (
              <>
                {preview.members.length > 0 && (
                  <div style={{ marginBottom: 20 }}>
                    <div className="bb-label" style={{ marginBottom: 8 }}>
                      Claim an existing seat on the roster
                    </div>
                    <div className="picker-chips" role="group" aria-label="Roster seats">
                      {preview.members.map((m) => {
                        const isOwned = Boolean(m.isOwnedByCurrentUser);
                        const isFreeOpenClaim =
                          preview.board.joinMode === "open_claim" &&
                          !requireVerified &&
                          !m.isVerifiedBound;
                        const isLockedByOther =
                          !isOwned && !isFreeOpenClaim && m.isClaimed;

                        return (
                          <button
                            key={m.id}
                            type="button"
                            disabled={submitting || isLockedByOther}
                            onClick={() => void submitJoin({ memberId: m.id })}
                            className="picker-chip"
                            data-active={isOwned ? "true" : "false"}
                            data-testid={`join-seat-${m.name.toLowerCase().replace(/\s+/g, "-")}`}
                            title={
                              isOwned
                                ? "Your verified seat — click to claim on this device"
                                : isLockedByOther
                                  ? "Claimed by another player — ask your host for a personal recovery link"
                                  : `Claim ${m.name}`
                            }
                          >
                            <span
                              className="pilot-dot"
                              style={{ backgroundColor: m.color }}
                            />
                            <span>{m.name}</span>
                            {isOwned && (
                              <span
                                data-testid="your-seat-badge"
                                style={{
                                  fontSize: "0.66rem",
                                  fontWeight: 800,
                                  padding: "1px 6px",
                                  borderRadius: 2,
                                  backgroundColor: "#0e172a",
                                  color: "#c3fb56",
                                  border: "1px solid #0A1020",
                                }}
                              >
                                Your seat
                              </span>
                            )}
                            {isLockedByOther && (
                              <span
                                style={{ fontSize: "0.7rem", color: "var(--bb-ink-muted)" }}
                              >
                                🔒 Claimed
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {requireVerified && (hasOwnedSeatElsewhere || hasAnyOtherClaimedSeat) && (
                      <div
                        data-testid="join-seat-ownership-note"
                        style={{
                          marginTop: 10,
                          padding: "10px 12px",
                          borderRadius: 4,
                          backgroundColor: "#0e172a",
                          border: "1px solid #0A1020",
                          fontSize: "0.78rem",
                          lineHeight: 1.45,
                          color: "var(--bb-ink-soft)",
                        }}
                      >
                        {hasOwnedSeatElsewhere && (
                          <div style={{ color: "#c3fb56", fontWeight: 600, marginBottom: hasAnyOtherClaimedSeat ? 4 : 0 }}>
                            ✓ Switching devices? Tap your seat above to move your active session
                            to this device.
                          </div>
                        )}
                        {hasAnyOtherClaimedSeat && (
                          <div>
                            Seats marked <strong>🔒 Claimed</strong> are bound to another
                            verified account. Ask your host for a personal recovery link to
                            rebind a seat.
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newName.trim()) {
                      setError("Enter your name to join the roster.");
                      return;
                    }
                    void submitJoin({ name: newName.trim() });
                  }}
                  style={{
                    paddingTop: preview.members.length > 0 ? 16 : 0,
                    borderTop:
                      preview.members.length > 0
                        ? "1px solid var(--bb-border-subtle)"
                        : "none",
                  }}
                >
                  <label htmlFor="join-new-player-name" className="bb-label">
                    Or join as a new player
                  </label>
                  <div style={{ display: "flex", gap: 8 }}>
                    <input
                      id="join-new-player-name"
                      type="text"
                      maxLength={40}
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="Your name (e.g. Alex, Maya...)"
                      className="bb-input"
                      style={{ flex: 1 }}
                      disabled={!canJoin || submitting}
                    />
                    <button
                      type="submit"
                      disabled={!canJoin || submitting || !newName.trim()}
                      className="bb-btn-primary"
                      style={{ flexShrink: 0 }}
                      data-testid="join-create-player-btn"
                    >
                      {submitting ? "Joining..." : "Join pod →"}
                    </button>
                  </div>
                </form>
              </>
            )}
          </>
        )}

        {error && (
          <p
            role="alert"
            data-testid="join-claim-error"
            style={{
              margin: "14px 0 0",
              padding: "9px 12px",
              borderRadius: 4,
              backgroundColor: "var(--bb-surface-deep)",
              border: "1px solid var(--bb-pink)",
              color: "var(--bb-pink)",
              fontSize: "0.86rem",
              fontWeight: 600,
            }}
          >
            {error}
          </p>
        )}

        <div
          style={{
            marginTop: 20,
            paddingTop: 14,
            borderTop: "1px solid var(--bb-border-subtle)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            fontSize: "0.82rem",
          }}
        >
          <Link
            href={`/b/${encodeURIComponent(slug)}`}
            style={{ color: "var(--bb-cyan)", fontWeight: 700 }}
          >
            ← Browse board as guest
          </Link>
          {invite?.valid && typeof invite.remainingUses === "number" && (
            <span className="tabular-nums" style={{ color: "var(--bb-ink-muted)" }}>
              {invite.remainingUses} {invite.remainingUses === 1 ? "use" : "uses"} left
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
