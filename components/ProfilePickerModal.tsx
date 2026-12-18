"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import type { MemberDTO } from "@/lib/types";
import {
  type VerifiedPlayerAuthState,
  VerifiedPlayerSignInGate,
} from "./VerifiedPlayerSignInGate";

export function ProfilePickerModal({
  open,
  members,
  currentActorId,
  boundMemberId = null,
  claimedMemberIds = [],
  freeClaim = false,
  canWrite = true,
  boardSlug,
  requireVerifiedPlayers = false,
  verifiedAuth = null,
  onVerifiedAuthChange,
  onVerifiedSignOutComplete,
  title,
  subtitle,
  onClaimMember,
  onCreateMember,
  onSignOut,
  onClose,
}: {
  open: boolean;
  members: MemberDTO[];
  currentActorId: string | null;
  boundMemberId?: string | null;
  claimedMemberIds?: string[];
  freeClaim?: boolean;
  canWrite?: boolean;
  boardSlug?: string;
  requireVerifiedPlayers?: boolean;
  verifiedAuth?: VerifiedPlayerAuthState | null;
  onVerifiedAuthChange?: (state: VerifiedPlayerAuthState) => void;
  onVerifiedSignOutComplete?: () => void | Promise<void>;
  title?: string;
  subtitle?: string;
  onClaimMember: (
    member: MemberDTO
  ) => Promise<{
    ok: boolean;
    error?: string;
    code?: string;
    boundMember?: MemberDTO;
    requiresVerification?: boolean;
  }>;
  onCreateMember: (
    name: string
  ) => Promise<{
    ok: boolean;
    member?: MemberDTO;
    existingMember?: MemberDTO;
    boundMember?: MemberDTO;
    code?: string;
    error?: string;
    requiresVerification?: boolean;
  }>;
  onSignOut?: () => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const [name, setName] = useState("");
  const [showAddForm, setShowAddForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [gateNotice, setGateNotice] = useState<string | null>(null);
  const [detectedBoundMember, setDetectedBoundMember] =
    useState<MemberDTO | null>(null);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const gateContainerRef = useRef<HTMLDivElement | null>(null);
  const newNameInputRef = useRef<HTMLInputElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);

  const claimedSet = new Set(claimedMemberIds);
  const isVerifiedSignedIn = Boolean(verifiedAuth?.user);
  const isVerifiedSignedOut = Boolean(
    requireVerifiedPlayers && verifiedAuth !== null && !verifiedAuth.user
  );
  const needsVerificationToClaim = Boolean(
    requireVerifiedPlayers && !isVerifiedSignedIn
  );
  const effectiveBoundMemberId = isVerifiedSignedOut
    ? null
    : (boundMemberId ??
        members.find((m) => m.isVerifiedOwnedByViewer)?.id ??
        detectedBoundMember?.id ??
        null);
  const isMemberOwnedByViewer = (m: MemberDTO): boolean => {
    if (isVerifiedSignedOut) return false;
    return Boolean(
      m.isVerifiedOwnedByViewer ||
        (effectiveBoundMemberId && m.id === effectiveBoundMemberId)
    );
  };
  const ownedBoundMember =
    (effectiveBoundMemberId
      ? (members.find((m) => m.id === effectiveBoundMemberId) ??
        detectedBoundMember)
      : null) ?? null;
  const hasVerifiedBoundSeat = Boolean(
    requireVerifiedPlayers && isVerifiedSignedIn && ownedBoundMember
  );

  useEffect(() => {
    if (open) {
      if (!wasOpenRef.current) {
        previousFocusRef.current =
          document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null;
        wasOpenRef.current = true;
      }

      const rafId = window.requestAnimationFrame(() => {
        dialogRef.current?.focus();
      });

      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          e.preventDefault();
          onClose();
        }
      };

      window.addEventListener("keydown", onKeyDown);
      return () => {
        window.cancelAnimationFrame(rafId);
        window.removeEventListener("keydown", onKeyDown);
      };
    }

    if (wasOpenRef.current) {
      wasOpenRef.current = false;
      setShowAddForm(false);
      setError(null);
      setGateNotice(null);
      setDetectedBoundMember(null);
      setName("");
      setClaimingId(null);
      const prev = previousFocusRef.current;
      previousFocusRef.current = null;
      if (prev && prev.isConnected) {
        window.requestAnimationFrame(() => prev.focus());
      }
    }
  }, [open, onClose]);

  useEffect(() => {
    if (isVerifiedSignedIn) {
      setGateNotice(null);
    } else if (needsVerificationToClaim) {
      setShowAddForm(false);
      setDetectedBoundMember(null);
    }
  }, [isVerifiedSignedIn, needsVerificationToClaim]);

  useEffect(() => {
    if (hasVerifiedBoundSeat) {
      setShowAddForm(false);
    }
  }, [hasVerifiedBoundSeat]);

  useEffect(() => {
    if (boundMemberId) {
      setDetectedBoundMember(null);
    }
  }, [boundMemberId]);

  useEffect(() => {
    if (open && showAddForm && !needsVerificationToClaim) {
      const rafId = window.requestAnimationFrame(() => {
        newNameInputRef.current?.focus();
      });
      return () => window.cancelAnimationFrame(rafId);
    }
  }, [open, showAddForm, needsVerificationToClaim]);

  const focusSignInGate = (noticeMessage: string) => {
    setError(null);
    setGateNotice(noticeMessage);
    window.requestAnimationFrame(() => {
      const gateEl = gateContainerRef.current;
      if (!gateEl) return;
      gateEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
      const focusTarget =
        gateEl.querySelector<HTMLElement>(
          'a[data-testid="join-discord-signin-btn"], input[type="email"], button'
        ) ?? gateEl;
      focusTarget.focus({ preventScroll: true });
    });
  };

  const handleSelectSeat = async (member: MemberDTO) => {
    if (member.id === currentActorId) {
      onClose();
      return;
    }
    if (!canWrite) {
      setError("This board is currently read-only.");
      return;
    }
    if (needsVerificationToClaim) {
      focusSignInGate(`Sign in above to claim ${member.name}.`);
      return;
    }
    if (hasVerifiedBoundSeat && ownedBoundMember && !isMemberOwnedByViewer(member)) {
      setError(
        `Your verified account is already bound to ${ownedBoundMember.name} on this board. Choose ${ownedBoundMember.name} to return to your seat, or sign out to use a different account.`
      );
      return;
    }
    setClaimingId(member.id);
    setError(null);
    setGateNotice(null);
    try {
      const res = await onClaimMember(member);
      if (!res.ok) {
        if (res.requiresVerification) {
          focusSignInGate(res.error || `Sign in above to claim ${member.name}.`);
        } else {
          if (res.code === "ACCOUNT_ALREADY_BOUND" && res.boundMember) {
            setDetectedBoundMember(res.boundMember);
            setShowAddForm(false);
          }
          setError(res.error || "Unable to claim that player seat.");
        }
      }
    } finally {
      setClaimingId(null);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = name.trim();
    if (!cleaned) {
      setError("Enter your name to join the pod roster.");
      return;
    }
    if (!canWrite) {
      setError("This board is currently read-only.");
      return;
    }
    if (needsVerificationToClaim) {
      focusSignInGate(
        "Sign in above with Discord or email to add yourself to the roster."
      );
      return;
    }
    if (hasVerifiedBoundSeat && ownedBoundMember) {
      setShowAddForm(false);
      setError(
        `Your verified account is already bound to ${ownedBoundMember.name} on this board. Choose ${ownedBoundMember.name} to return to your seat, or sign out to use a different account.`
      );
      return;
    }
    setSubmitting(true);
    setError(null);
    setGateNotice(null);
    try {
      const res = await onCreateMember(cleaned);
      if (!res.ok) {
        if (res.requiresVerification) {
          focusSignInGate(
            res.error ||
              "Sign in above with Discord or email to add yourself to the roster."
          );
        } else {
          if (res.code === "ACCOUNT_ALREADY_BOUND" && res.boundMember) {
            setDetectedBoundMember(res.boundMember);
            setShowAddForm(false);
          }
          setError(res.error || "Unable to add your name to the roster.");
        }
        return;
      }
      setName("");
    } catch {
      setError("Connection hiccup — please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const heading = title || "Claim your player badge";
  const subcopy =
    subtitle ||
    (requireVerifiedPlayers
      ? "Sign in with Discord or email to claim your seat and lock in your votes."
      : "No passwords needed — claim an unclaimed seat to issue your device session.");
  const canShowAddPlayer =
    canWrite && !needsVerificationToClaim && !hasVerifiedBoundSeat;
  const isAddFormVisible =
    canShowAddPlayer && (showAddForm || members.length === 0);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="modal-backdrop modal-backdrop--picker"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
        >
          <motion.div
            ref={dialogRef}
            tabIndex={-1}
            className="bb-modal-panel"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.14 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="picker-header">
              <div style={{ minWidth: 0 }}>
                <h2
                  id={titleId}
                  className="font-display"
                  style={{
                    margin: 0,
                    fontSize: "1.18rem",
                    lineHeight: 1.2,
                    color: "var(--bb-cyan)",
                  }}
                >
                  {heading}
                </h2>
                <p
                  style={{
                    margin: "5px 0 0",
                    color: "var(--bb-ink-soft)",
                    fontSize: "0.86rem",
                    lineHeight: 1.38,
                  }}
                >
                  {subcopy}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close player picker"
                className="modal-close-x"
              >
                ×
              </button>
            </div>

            {requireVerifiedPlayers && boardSlug && canWrite && (
              <VerifiedPlayerSignInGate
                slug={boardSlug}
                authState={verifiedAuth}
                notice={gateNotice}
                compact
                containerRef={gateContainerRef}
                onAuthStateChange={(next) => {
                  onVerifiedAuthChange?.(next);
                  if (next.user) {
                    setGateNotice(null);
                    setError(null);
                  }
                }}
                onSignOutComplete={onVerifiedSignOutComplete}
              />
            )}

            {members.length > 0 && (
              <>
                {requireVerifiedPlayers && canWrite && (
                  <div
                    data-testid="picker-roster-preview-label"
                    style={{
                      marginTop: 14,
                      marginBottom: -6,
                      fontSize: "0.72rem",
                      fontWeight: 700,
                      letterSpacing: "0.06em",
                      textTransform: "uppercase",
                      color: "var(--bb-ink-muted)",
                    }}
                  >
                    {needsVerificationToClaim
                      ? "Pod roster preview — sign in above to claim"
                      : hasVerifiedBoundSeat && ownedBoundMember
                        ? "Your bound seat on this board"
                        : "Select your roster seat"}
                  </div>
                )}

                {hasVerifiedBoundSeat && ownedBoundMember && canWrite && (
                  <div
                    data-testid="picker-bound-seat-notice"
                    style={{
                      marginTop: 12,
                      padding: "9px 11px",
                      borderRadius: 4,
                      backgroundColor: "#101f24",
                      border: "1px solid #c3fb56",
                      color: "var(--bb-ink-soft)",
                      fontSize: "0.8rem",
                      lineHeight: 1.42,
                    }}
                  >
                    {currentActorId === ownedBoundMember.id ? (
                      <>
                        Your verified account is bound to{" "}
                        <strong style={{ color: "#c3fb56" }}>
                          {ownedBoundMember.name}
                        </strong>{" "}
                        on this board. Each verified account can claim one seat
                        — sign out above to use a different account.
                      </>
                    ) : (
                      <>
                        Your verified account is already bound to{" "}
                        <strong style={{ color: "#c3fb56" }}>
                          {ownedBoundMember.name}
                        </strong>{" "}
                        on this board. Choose{" "}
                        <strong style={{ color: "#f2f6ff" }}>
                          {ownedBoundMember.name}
                        </strong>{" "}
                        to return to your seat, or sign out above to use a
                        different account.
                      </>
                    )}
                  </div>
                )}

                <div
                  className="picker-chips"
                  role="group"
                  aria-label="Playgroup players"
                >
                  {members.map((m) => {
                    const active = m.id === currentActorId;
                    const isMyVerifiedSeat = isMemberOwnedByViewer(m);
                    const claimedElsewhere =
                      !freeClaim &&
                      !active &&
                      !isMyVerifiedSeat &&
                      claimedSet.has(m.id);
                    const lockedByBoundSeat =
                      hasVerifiedBoundSeat && !isMyVerifiedSeat && !active;
                    const busy = claimingId === m.id;
                    const isPreviewOnly = needsVerificationToClaim && !active;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        disabled={
                          busy ||
                          (!active && !canWrite) ||
                          lockedByBoundSeat
                        }
                        onClick={() => void handleSelectSeat(m)}
                        className="picker-chip"
                        data-active={active ? "true" : "false"}
                        data-owned={isMyVerifiedSeat ? "true" : "false"}
                        data-unavailable={lockedByBoundSeat ? "true" : "false"}
                        data-preview={isPreviewOnly ? "true" : "false"}
                        data-testid={`picker-seat-${m.name.toLowerCase().replace(/\s+/g, "-")}`}
                        style={isPreviewOnly ? { opacity: 0.82 } : undefined}
                        title={
                          active
                            ? "Active player session"
                            : isMyVerifiedSeat
                              ? `Your verified seat — tap to resume as ${m.name}`
                              : isPreviewOnly
                                ? `Sign in above to claim ${m.name}`
                                : lockedByBoundSeat && ownedBoundMember
                                  ? `Your verified account is already bound to ${ownedBoundMember.name} on this board`
                                  : claimedElsewhere
                                    ? "Claimed by another player — ask your host for a recovery link"
                                    : `Claim ${m.name}`
                        }
                      >
                        <span
                          className="pilot-dot"
                          style={{
                            backgroundColor: m.color,
                            border: active ? "1px solid #10192e" : "none",
                          }}
                        />
                        <span>{busy ? "Claiming..." : m.name}</span>
                        {isMyVerifiedSeat && (
                          <span
                            data-testid="picker-your-seat-badge"
                            className="font-display"
                            style={{
                              fontSize: "0.6rem",
                              padding: "2px 6px",
                              borderRadius: 2,
                              letterSpacing: "0.04em",
                              backgroundColor: active ? "#0e172a" : "#c3fb56",
                              color: active ? "#c3fb56" : "#0e172a",
                              border: "1px solid #0A1020",
                            }}
                          >
                            YOUR SEAT
                          </span>
                        )}
                        {active && <span style={{ fontSize: "0.78rem" }}>✓</span>}
                        {claimedElsewhere && (
                          <span
                            style={{
                              fontSize: "0.68rem",
                              color: "var(--bb-ink-muted)",
                              marginLeft: 2,
                            }}
                          >
                            {lockedByBoundSeat ? "🔒 Claimed" : "🔒"}
                          </span>
                        )}
                        {!claimedElsewhere && lockedByBoundSeat && (
                          <span
                            style={{
                              fontSize: "0.66rem",
                              color: "var(--bb-ink-muted)",
                              border: "1px solid var(--bb-border-subtle)",
                              padding: "1px 5px",
                              borderRadius: 2,
                              marginLeft: 2,
                            }}
                          >
                            Unavailable
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {error && !isAddFormVisible && (
              <p
                role="alert"
                style={{
                  margin: "10px 0 0",
                  fontSize: "0.82rem",
                  color: "var(--bb-pink)",
                }}
              >
                {error}
              </p>
            )}

            {canShowAddPlayer && (
              <div className="picker-add-section">
                {!isAddFormVisible ? (
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddForm(true);
                      setError(null);
                    }}
                    className="picker-add-toggle"
                    aria-expanded="false"
                  >
                    + Add a new player
                  </button>
                ) : (
                  <form onSubmit={handleCreate} className="picker-add-form">
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        marginBottom: 6,
                      }}
                    >
                      <label
                        htmlFor="jankies-new-member"
                        className="bb-label"
                        style={{ marginBottom: 0, fontSize: "0.68rem" }}
                      >
                        New player name
                      </label>
                      {members.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowAddForm(false);
                            setError(null);
                          }}
                          style={{
                            background: "transparent",
                            border: "none",
                            color: "var(--bb-ink-muted)",
                            fontSize: "0.76rem",
                            padding: "2px 4px",
                          }}
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                    <div style={{ display: "flex", gap: 8 }}>
                      <input
                        ref={newNameInputRef}
                        id="jankies-new-member"
                        type="text"
                        maxLength={40}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g. Alex, Dave, Sarah..."
                        className="bb-input"
                        style={{
                          flex: 1,
                          minWidth: 0,
                          padding: "8px 11px",
                          fontSize: "0.88rem",
                        }}
                      />
                      <button
                        type="submit"
                        disabled={submitting}
                        className="bb-btn-primary"
                        style={{
                          padding: "8px 15px",
                          fontSize: "0.74rem",
                          flexShrink: 0,
                        }}
                      >
                        {submitting ? "Adding..." : "Join"}
                      </button>
                    </div>
                    {error && (
                      <p
                        role="alert"
                        style={{
                          margin: "6px 0 0",
                          fontSize: "0.82rem",
                          color: "var(--bb-pink)",
                        }}
                      >
                        {error}
                      </p>
                    )}
                  </form>
                )}
              </div>
            )}

            <div
              className="picker-footer"
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 10,
              }}
            >
              {currentActorId && onSignOut && (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="picker-continue-btn"
                  style={{ color: "var(--bb-pink)" }}
                >
                  {requireVerifiedPlayers && isVerifiedSignedIn
                    ? "Sign out seat"
                    : "Sign out"}
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="picker-continue-btn"
              >
                Continue browsing
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
