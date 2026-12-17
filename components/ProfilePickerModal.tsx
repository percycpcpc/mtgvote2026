"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import type { MemberDTO } from "@/lib/types";

export function ProfilePickerModal({
  open,
  members,
  currentActorId,
  title,
  subtitle,
  onSelect,
  onCreated,
  onClose,
}: {
  open: boolean;
  members: MemberDTO[];
  currentActorId: string | null;
  title?: string;
  subtitle?: string;
  onSelect: (member: MemberDTO) => void;
  onCreated: (member: MemberDTO) => void | Promise<void>;
  onClose: () => void;
}) {
  const titleId = useId();
  const [name, setName] = useState("");
  const [showAddForm, setShowAddForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const newNameInputRef = useRef<HTMLInputElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);

  // Manage Escape key, initial focus, and focus restoration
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

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = name.trim();
    if (!cleaned) {
      setError("Enter your name to join the roster.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: cleaned }),
      });
      const json = (await res.json()) as {
        member?: MemberDTO;
        existingMember?: MemberDTO;
        error?: string;
      };
      if (res.status === 409 && json.existingMember) {
        onSelect(json.existingMember);
        setName("");
        return;
      }
      if (!res.ok || !json.member) {
        setError(json.error || "Unable to add your name to the guest list.");
        return;
      }
      setName("");
      await onCreated(json.member);
    } catch {
      setError("Network hiccup at the velvet rope. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const heading = title || "Pick your name";
  const subcopy =
    subtitle || "No passwords — claim your seat to vote or nominate decks.";
  const isAddFormVisible = showAddForm || members.length === 0;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="modal-backdrop modal-backdrop--picker"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15, ease: "easeOut" }}
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
        >
          <motion.div
            ref={dialogRef}
            tabIndex={-1}
            className="jankies-modal-panel"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15, ease: "easeOut" }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Compact Header + Visible Top-Right Close Button */}
            <div className="picker-header">
              <div style={{ minWidth: 0 }}>
                <h2
                  id={titleId}
                  className="font-display text-gold-foil"
                  style={{
                    margin: 0,
                    fontSize: "1.12rem",
                    lineHeight: 1.25,
                    letterSpacing: "0.06em",
                  }}
                >
                  {heading}
                </h2>
                <p
                  style={{
                    margin: "4px 0 0",
                    color: "var(--ink-linen)",
                    fontSize: "0.84rem",
                    lineHeight: 1.35,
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

            {/* Member Chips Grid */}
            {members.length > 0 && (
              <div className="picker-chips" role="group" aria-label="Playgroup members">
                {members.map((m) => {
                  const active = m.id === currentActorId;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onSelect(m)}
                      className="picker-chip"
                      data-active={active ? "true" : "false"}
                    >
                      <span
                        className="pilot-dot"
                        style={{
                          backgroundColor: m.color,
                          color: m.color,
                          border: active ? "1px solid #1a0a0c" : "none",
                        }}
                      />
                      <span>{m.name}</span>
                      {active && <span style={{ fontSize: "0.75rem" }}>✓</span>}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Collapsible Add New Player Form */}
            <div className="picker-add-section">
              {!isAddFormVisible ? (
                <button
                  type="button"
                  onClick={() => setShowAddForm(true)}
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
                      style={{
                        fontSize: "0.76rem",
                        fontWeight: 600,
                        color: "var(--gold-champagne)",
                      }}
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
                          color: "var(--ink-muted)",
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
                      className="gala-input"
                      style={{ flex: 1, minWidth: 0, padding: "9px 12px", fontSize: "0.88rem" }}
                    />
                    <button
                      type="submit"
                      disabled={submitting}
                      className="btn-gold-foil"
                      style={{ padding: "9px 16px", fontSize: "0.78rem", flexShrink: 0 }}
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
                        color: "#fda4af",
                      }}
                    >
                      {error}
                    </p>
                  )}
                </form>
              )}
            </div>

            {/* Clear Secondary Escape Always Visible Above the Fold */}
            <div className="picker-footer">
              <button
                type="button"
                onClick={onClose}
                className="picker-continue-btn"
              >
                Continue browsing / 先睇吓
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
