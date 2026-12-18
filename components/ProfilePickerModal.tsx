"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import type { MemberDTO } from "@/lib/types";

export function ProfilePickerModal({
  open,
  members,
  currentActorId,
  claimedMemberIds = [],
  freeClaim = false,
  canWrite = true,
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
  claimedMemberIds?: string[];
  freeClaim?: boolean;
  canWrite?: boolean;
  title?: string;
  subtitle?: string;
  onClaimMember: (member: MemberDTO) => Promise<{ ok: boolean; error?: string }>;
  onCreateMember: (
    name: string
  ) => Promise<{ ok: boolean; member?: MemberDTO; existingMember?: MemberDTO; error?: string }>;
  onSignOut?: () => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const [name, setName] = useState("");
  const [showAddForm, setShowAddForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const newNameInputRef = useRef<HTMLInputElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);

  const claimedSet = new Set(claimedMemberIds);

  useEffect(() => {
    if (open) {
      if (!wasOpenRef.current) {
        previousFocusRef.current =
          document.activeElement instanceof HTMLElement ? document.activeElement : null;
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
    if (open && showAddForm) {
      const rafId = window.requestAnimationFrame(() => {
        newNameInputRef.current?.focus();
      });
      return () => window.cancelAnimationFrame(rafId);
    }
  }, [open, showAddForm]);

  const handleSelectSeat = async (member: MemberDTO) => {
    if (member.id === currentActorId) {
      onClose();
      return;
    }
    if (!canWrite) {
      setError("This board is currently read-only.");
      return;
    }
    setClaimingId(member.id);
    setError(null);
    try {
      const res = await onClaimMember(member);
      if (!res.ok) {
        setError(res.error || "Unable to claim that player seat.");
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
    setSubmitting(true);
    setError(null);
    try {
      const res = await onCreateMember(cleaned);
      if (!res.ok) {
        setError(res.error || "Unable to add your name to the roster.");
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
    "No passwords needed — claim an unclaimed seat to issue your device session.";
  const isAddFormVisible = showAddForm || members.length === 0;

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

            {members.length > 0 && (
              <div className="picker-chips" role="group" aria-label="Playgroup players">
                {members.map((m) => {
                  const active = m.id === currentActorId;
                  const claimedElsewhere = !freeClaim && !active && claimedSet.has(m.id);
                  const busy = claimingId === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      disabled={busy || (!active && !canWrite)}
                      onClick={() => void handleSelectSeat(m)}
                      className="picker-chip"
                      data-active={active ? "true" : "false"}
                      title={
                        claimedElsewhere
                          ? "Claimed on another device — ask your host for a recovery link"
                          : active
                            ? "Active player session"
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
                      {active && <span style={{ fontSize: "0.78rem" }}>✓</span>}
                      {claimedElsewhere && (
                        <span
                          style={{
                            fontSize: "0.68rem",
                            color: "var(--bb-ink-muted)",
                            marginLeft: 2,
                          }}
                        >
                          🔒
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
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

            {canWrite && (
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
              style={{ display: "flex", justifyContent: "space-between", gap: 10 }}
            >
              {currentActorId && onSignOut ? (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="picker-continue-btn"
                  style={{ color: "var(--bb-pink)" }}
                >
                  Sign out
                </button>
              ) : (
                <span />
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
