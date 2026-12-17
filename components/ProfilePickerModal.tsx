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
      setError("Enter your name to join the pod roster.");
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
        setError(json.error || "Unable to add your name to the roster.");
        return;
      }
      setName("");
      await onCreated(json.member);
    } catch {
      setError("Connection hiccup — please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const heading = title || "Pick your name";
  const subcopy =
    subtitle || "No passwords needed — claim your seat to vote or nominate decks.";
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
                          border: active ? "1px solid #10192e" : "none",
                        }}
                      />
                      <span>{m.name}</span>
                      {active && <span style={{ fontSize: "0.78rem" }}>✓</span>}
                    </button>
                  );
                })}
              </div>
            )}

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
                      style={{ flex: 1, minWidth: 0, padding: "8px 11px", fontSize: "0.88rem" }}
                    />
                    <button
                      type="submit"
                      disabled={submitting}
                      className="bb-btn-primary"
                      style={{ padding: "8px 15px", fontSize: "0.74rem", flexShrink: 0 }}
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

            <div className="picker-footer">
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
