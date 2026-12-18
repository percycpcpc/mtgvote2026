"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { MemberDTO, WriteAccessDTO } from "@/lib/types";
import {
  type VerifiedPlayerAuthState,
  buildJoinPreviewUrl,
  buildJoinRequestBody,
  fetchVerifiedPlayerSession,
  normalizeInviteToken,
} from "@/lib/verified-player-client";
import { useGala } from "./GalaContext";
import { VerifiedPlayerSignInGate } from "./VerifiedPlayerSignInGate";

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
  boundMemberId?: string | null;
  members: JoinPreviewMember[];
}

export function JoinInviteClient({
  slug,
  token,
}: {
  slug: string;
  token?: string;
}) {
  const router = useRouter();
  const { refreshBootstrap, refreshVerifiedAuth, addToast } = useGala();

  const normalizedToken = normalizeInviteToken(token);
  const hasInviteToken = Boolean(normalizedToken);

  const [preview, setPreview] = useState<JoinPreviewResponse | null>(null);
  const [authState, setAuthState] = useState<VerifiedPlayerAuthState | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  // Seat claim state
  const [newName, setNewName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadJoinData = useCallback(async () => {
    const [joinRes, session] = await Promise.all([
      fetch(buildJoinPreviewUrl(slug, normalizedToken), {
        cache: "no-store",
      }),
      fetchVerifiedPlayerSession(slug),
    ]);

    const json = (await joinRes.json()) as JoinPreviewResponse & {
      error?: string;
    };
    return { ok: joinRes.ok, json, session };
  }, [slug, normalizedToken]);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setLoadError(null);
      try {
        const { ok, json, session } = await loadJoinData();
        if (!active) return;
        if (!ok) {
          setLoadError(
            json.error ||
              (hasInviteToken
                ? "This board or invite could not be found."
                : "This board could not be found.")
          );
          return;
        }
        setPreview(json);
        setAuthState(
          session ?? {
            user: null,
            providers: { discord: false },
          }
        );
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
  }, [loadJoinData, hasInviteToken]);

  const handleAuthStateChange = useCallback(
    (next: VerifiedPlayerAuthState) => {
      setAuthState(next);
      if (next.user) {
        setAuthError(null);
      }
    },
    []
  );

  const handleGateSignOutComplete = useCallback(async () => {
    setError(null);
    setAuthError(null);
    try {
      const { ok, json } = await loadJoinData();
      if (ok) {
        setPreview(json);
      }
    } catch {
      // ignore transient reload error
    }
    await Promise.all([refreshBootstrap(), refreshVerifiedAuth()]);
  }, [loadJoinData, refreshBootstrap, refreshVerifiedAuth]);

  const submitJoin = async (payload: { memberId?: string; name?: string }) => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/b/${encodeURIComponent(slug)}/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildJoinRequestBody(payload, normalizedToken)),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        member?: MemberDTO;
        boundMember?: MemberDTO;
        error?: string;
        message?: string;
      };
      if (res.status === 401 && json.error === "PLAYER_VERIFICATION_REQUIRED") {
        const refreshed = await fetchVerifiedPlayerSession(slug);
        setAuthState({
          user: null,
          providers: refreshed?.providers ??
            authState?.providers ?? { discord: false },
        });
        setAuthError(
          json.message || "Sign in with Discord or email to claim a seat."
        );
        return;
      }
      if (res.status === 409 && json.error === "ACCOUNT_ALREADY_BOUND") {
        setError(
          json.message ||
            "Your verified account is already bound to another seat on this board."
        );
        try {
          const refreshed = await loadJoinData();
          if (refreshed.ok) {
            setPreview(refreshed.json);
          }
          if (refreshed.session) {
            setAuthState(refreshed.session);
          }
        } catch {
          // ignore transient reload error
        }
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
      <div
        className="bb-container"
        style={{ padding: "56px 20px", textAlign: "center" }}
      >
        <div
          className="bb-panel"
          style={{ maxWidth: 500, margin: "0 auto", padding: 32 }}
        >
          <span className="font-display" style={{ color: "var(--bb-cyan)" }}>
            {hasInviteToken
              ? "CHECKING INVITE TICKET..."
              : "LOADING BOARD ROSTER..."}
          </span>
        </div>
      </div>
    );
  }

  if (loadError || !preview) {
    return (
      <div
        className="bb-container"
        style={{ padding: "56px 20px", textAlign: "center" }}
      >
        <div
          className="bb-panel bb-panel--pink"
          style={{ maxWidth: 500, margin: "0 auto", padding: 32 }}
        >
          <h1 className="font-display bb-title-shadow" style={{ marginTop: 0 }}>
            {hasInviteToken ? "INVITE NOT FOUND" : "BOARD NOT FOUND"}
          </h1>
          <p style={{ color: "var(--bb-ink-soft)", marginBottom: 20 }}>
            {loadError ||
              (hasInviteToken
                ? "This invite link is invalid."
                : "This board could not be found.")}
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
  const authUser = authState?.user ?? null;
  const authProviders = authState?.providers ?? { discord: false };
  const hasValidInviteOrOpenJoin = hasInviteToken
    ? Boolean(invite?.valid)
    : preview.board.joinMode !== "verified";
  const canJoin = Boolean(
    hasValidInviteOrOpenJoin && preview.writeAccess.canWrite
  );
  const needsSignInGate = canJoin && requireVerified && !authUser;
  const hasAnyOtherClaimedSeat = preview.members.some(
    (m) =>
      !m.isOwnedByCurrentUser &&
      m.isClaimed &&
      (requireVerified ||
        preview.board.joinMode !== "open_claim" ||
        m.isVerifiedBound)
  );
  const hasOwnedSeatElsewhere = preview.members.some((m) =>
    Boolean(m.isOwnedByCurrentUser && m.hasActiveSession)
  );
  const ownedMember =
    preview.members.find((m) => Boolean(m.isOwnedByCurrentUser)) ?? null;
  const hasOwnedSeat = Boolean(requireVerified && authUser && ownedMember);

  const gateDescription = reservedMember ? (
    <>
      This personal invite is reserved for{" "}
      <strong style={{ color: "#48e3f5" }}>{reservedMember.name}</strong>. Sign
      in with{" "}
      {authProviders.discord
        ? "Discord or an email magic link"
        : "an email magic link"}{" "}
      to bind this seat to your verified account.
    </>
  ) : hasInviteToken ? (
    <>
      Sign in with{" "}
      {authProviders.discord
        ? "Discord or an email magic link"
        : "an email magic link"}{" "}
      before claiming your roster seat. Your invite link stays intact when you
      return.
    </>
  ) : (
    <>
      Sign in with{" "}
      {authProviders.discord
        ? "Discord or an email magic link"
        : "an email magic link"}{" "}
      before claiming your roster seat. You&apos;ll land right back here to pick
      your seat.
    </>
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
          {hasInviteToken ? "POD INVITATION" : "JOIN POD"} · SEASON{" "}
          {preview.season.number}
        </div>
        <h1
          className="font-display bb-title-shadow"
          style={{ margin: "0 0 8px", fontSize: "clamp(1.4rem, 3vw, 2rem)" }}
        >
          JOIN {preview.board.name.toUpperCase()}
        </h1>
        <p
          style={{
            margin: "0 0 20px",
            color: "var(--bb-ink-soft)",
            fontSize: "0.92rem",
          }}
        >
          {preview.season.title} — Claim your player seat to cast ballots, drop
          Table Salt, and nominate decks.
        </p>

        {!hasValidInviteOrOpenJoin ? (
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
            {hasInviteToken
              ? invite?.reason || "This invite link is no longer valid."
              : "A valid invite link from the host is required to join this board."}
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
          <VerifiedPlayerSignInGate
            slug={slug}
            inviteToken={normalizedToken}
            authState={authState}
            description={gateDescription}
            externalError={authError}
            onAuthStateChange={handleAuthStateChange}
          />
        ) : (
          <>
            {authUser &&
              (requireVerified ||
                preview.members.some((m) => m.isVerifiedBound)) && (
                <VerifiedPlayerSignInGate
                  slug={slug}
                  inviteToken={normalizedToken}
                  authState={authState}
                  externalError={authError}
                  onAuthStateChange={handleAuthStateChange}
                  onSignOutComplete={handleGateSignOutComplete}
                />
              )}

            {!authUser && authError && (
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
                  <div
                    className="bb-eyebrow"
                    style={{ color: "var(--bb-lime)", margin: 0 }}
                  >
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
                      YOUR SEAT
                    </span>
                  )}
                </div>
                <p style={{ margin: "0 0 14px", color: "var(--bb-ink)" }}>
                  This one-use link is reserved for{" "}
                  <strong style={{ color: "var(--bb-cyan)" }}>
                    {reservedMember.name}
                  </strong>
                  .
                  {requireVerified
                    ? " Claiming it binds this seat to your verified account and revokes older device sessions."
                    : " Claiming it issues a fresh device session and revokes older sessions for this seat."}
                </p>
                {hasOwnedSeat &&
                  ownedMember &&
                  ownedMember.id !== reservedMember.id && (
                    <div
                      data-testid="join-reserved-conflict-note"
                      style={{
                        marginBottom: 12,
                        padding: "8px 10px",
                        borderRadius: 4,
                        backgroundColor: "#1b1024",
                        border: "1px solid var(--bb-pink)",
                        color: "var(--bb-ink-soft)",
                        fontSize: "0.78rem",
                        lineHeight: 1.4,
                      }}
                    >
                      Your signed-in account is already bound to{" "}
                      <strong style={{ color: "#c3fb56" }}>
                        {ownedMember.name}
                      </strong>{" "}
                      on this board. Sign out above to use a different verified
                      account for {reservedMember.name}.
                    </div>
                  )}
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() =>
                    void submitJoin({ memberId: reservedMember.id })
                  }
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
                      {hasOwnedSeat && ownedMember
                        ? "Your bound seat on this board"
                        : "Claim an existing seat on the roster"}
                    </div>

                    {hasOwnedSeat && ownedMember && (
                      <div
                        data-testid="join-account-bound-notice"
                        style={{
                          marginBottom: 10,
                          padding: "9px 11px",
                          borderRadius: 4,
                          backgroundColor: "#101f24",
                          border: "1px solid #c3fb56",
                          color: "var(--bb-ink-soft)",
                          fontSize: "0.8rem",
                          lineHeight: 1.42,
                        }}
                      >
                        Your verified account is already bound to{" "}
                        <strong style={{ color: "#c3fb56" }}>
                          {ownedMember.name}
                        </strong>{" "}
                        on this board. Choose{" "}
                        <strong style={{ color: "#f2f6ff" }}>
                          {ownedMember.name}
                        </strong>{" "}
                        to return to your seat, or sign out above to use a
                        different account.
                      </div>
                    )}

                    <div
                      className="picker-chips"
                      role="group"
                      aria-label="Roster seats"
                    >
                      {preview.members.map((m) => {
                        const isOwned = Boolean(m.isOwnedByCurrentUser);
                        const isFreeOpenClaim =
                          preview.board.joinMode === "open_claim" &&
                          !requireVerified &&
                          !m.isVerifiedBound;
                        const isLockedByOther =
                          !isOwned && !isFreeOpenClaim && m.isClaimed;
                        const isBlockedByOwnSeat = hasOwnedSeat && !isOwned;

                        return (
                          <button
                            key={m.id}
                            type="button"
                            disabled={
                              submitting ||
                              isLockedByOther ||
                              isBlockedByOwnSeat
                            }
                            onClick={() => void submitJoin({ memberId: m.id })}
                            className="picker-chip"
                            data-active={isOwned ? "true" : "false"}
                            data-owned={isOwned ? "true" : "false"}
                            data-unavailable={
                              isBlockedByOwnSeat ? "true" : "false"
                            }
                            data-testid={`join-seat-${m.name.toLowerCase().replace(/\s+/g, "-")}`}
                            title={
                              isOwned
                                ? "Your verified seat — click to claim on this device"
                                : isBlockedByOwnSeat && ownedMember
                                  ? `Your verified account is already bound to ${ownedMember.name} on this board`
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
                                className="font-display"
                                style={{
                                  fontSize: "0.62rem",
                                  padding: "2px 6px",
                                  borderRadius: 2,
                                  letterSpacing: "0.04em",
                                  backgroundColor: "#0e172a",
                                  color: "#c3fb56",
                                  border: "1px solid #0A1020",
                                }}
                              >
                                YOUR SEAT
                              </span>
                            )}
                            {isLockedByOther && (
                              <span
                                style={{
                                  fontSize: "0.7rem",
                                  color: "var(--bb-ink-muted)",
                                }}
                              >
                                🔒 Claimed
                              </span>
                            )}
                            {!isLockedByOther && isBlockedByOwnSeat && (
                              <span
                                style={{
                                  fontSize: "0.66rem",
                                  color: "var(--bb-ink-muted)",
                                  border: "1px solid var(--bb-border-subtle)",
                                  padding: "1px 5px",
                                  borderRadius: 2,
                                }}
                              >
                                Unavailable
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {requireVerified &&
                      (hasOwnedSeatElsewhere || hasAnyOtherClaimedSeat) && (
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
                            <div
                              style={{
                                color: "#c3fb56",
                                fontWeight: 600,
                                marginBottom: hasAnyOtherClaimedSeat ? 4 : 0,
                              }}
                            >
                              ✓ Switching devices? Tap your seat above to move
                              your active session to this device.
                            </div>
                          )}
                          {hasAnyOtherClaimedSeat && (
                            <div>
                              Seats marked <strong>🔒 Claimed</strong> are bound
                              to another verified account. Ask your host for a
                              personal recovery link to rebind a seat.
                            </div>
                          )}
                        </div>
                      )}
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (hasOwnedSeat && ownedMember) {
                      setError(
                        `Your verified account is already bound to ${ownedMember.name} on this board. Choose ${ownedMember.name} to return to your seat, or sign out to use a different account.`
                      );
                      return;
                    }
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
                  {hasOwnedSeat && ownedMember && (
                    <p
                      data-testid="join-create-disabled-note"
                      style={{
                        margin: "0 0 8px",
                        fontSize: "0.78rem",
                        color: "var(--bb-ink-muted)",
                      }}
                    >
                      Disabled while your verified account is bound to{" "}
                      <strong style={{ color: "var(--bb-ink-soft)" }}>
                        {ownedMember.name}
                      </strong>
                      . Sign out above to add a different player.
                    </p>
                  )}
                  <div style={{ display: "flex", gap: 8 }}>
                    <input
                      id="join-new-player-name"
                      type="text"
                      maxLength={40}
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder={
                        hasOwnedSeat && ownedMember
                          ? `Already bound to ${ownedMember.name}`
                          : "Your name (e.g. Alex, Maya...)"
                      }
                      className="bb-input"
                      style={{ flex: 1 }}
                      disabled={!canJoin || submitting || hasOwnedSeat}
                    />
                    <button
                      type="submit"
                      disabled={
                        !canJoin ||
                        submitting ||
                        hasOwnedSeat ||
                        !newName.trim()
                      }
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
            <span
              className="tabular-nums"
              style={{ color: "var(--bb-ink-muted)" }}
            >
              {invite.remainingUses}{" "}
              {invite.remainingUses === 1 ? "use" : "uses"} left
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
