"use client";

import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import type { MemberDTO } from "@/lib/types";
import { DecoDivider, LaurelCrest } from "./Ornaments";

export function ProfilePickerModal({
  open,
  members,
  currentActorId,
  onSelect,
  onCreated,
  onClose,
}: {
  open: boolean;
  members: MemberDTO[];
  currentActorId: string | null;
  onSelect: (member: MemberDTO) => void;
  onCreated: (member: MemberDTO) => void | Promise<void>;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = name.trim();
    if (!cleaned) {
      setError("Please sign the VIP register with your name.");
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

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label="Honored Guest Check-In"
        >
          <motion.div
            className="jankies-plaque"
            initial={{ opacity: 0, scale: 0.94, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 12 }}
            transition={{ type: "spring", stiffness: 360, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "min(560px, 100%)",
              maxHeight: "90vh",
              overflowY: "auto",
              padding: "28px 26px 24px",
            }}
          >
            <div style={{ textAlign: "center" }}>
              <LaurelCrest size={48}>
                <span
                  className="font-display"
                  style={{ fontSize: "0.75rem", color: "var(--gold-champagne)", fontWeight: 800 }}
                >
                  VIP
                </span>
              </LaurelCrest>
              <div
                className="font-script"
                style={{
                  fontSize: "1.65rem",
                  color: "var(--gold-champagne)",
                  marginTop: 4,
                }}
              >
                Red Carpet Check-In
              </div>
              <h2
                className="font-display text-gold-foil"
                style={{
                  margin: "4px 0 8px",
                  fontSize: "1.45rem",
                  letterSpacing: "0.08em",
                }}
              >
                WHO ARE YOU, HONORED GUEST?
              </h2>
              <p
                className="font-editorial"
                style={{
                  margin: 0,
                  color: "var(--ink-linen)",
                  fontStyle: "italic",
                  fontSize: "0.95rem",
                }}
              >
                No passwords, no Google login — just claim your seat at the table to nominate
                decks and cast your ballots.
              </p>
            </div>

            {members.length > 0 && (
              <>
                <DecoDivider label="CLAIM YOUR SEAT" />
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: 10,
                    justifyContent: "center",
                  }}
                >
                  {members.map((m) => {
                    const active = m.id === currentActorId;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onSelect(m)}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 8,
                          padding: "10px 15px",
                          minHeight: 44,
                          borderRadius: 9999,
                          background: active
                            ? "linear-gradient(135deg, #c9a227, #f2d675)"
                            : "rgba(20, 9, 11, 0.82)",
                          color: active ? "var(--ink-on-gold)" : "var(--ink-ivory)",
                          border: active
                            ? "1px solid #fbf0c4"
                            : "1px solid var(--gold-border-strong)",
                          fontWeight: 700,
                          fontSize: "0.9rem",
                          boxShadow: active
                            ? "0 0 18px rgba(242,214,117,0.38)"
                            : "0 4px 12px rgba(0,0,0,0.45)",
                          transition: "transform 150ms ease, border-color 150ms ease",
                        }}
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
              </>
            )}

            <DecoDivider label="OR SIGN THE GUEST BOOK" />

            <form onSubmit={handleCreate}>
              <label htmlFor="jankies-new-member" className="gala-label">
                New Guest Name
              </label>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <input
                  id="jankies-new-member"
                  type="text"
                  maxLength={40}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Alex, Dave, Sarah..."
                  className="gala-input"
                  style={{ flex: "1 1 220px" }}
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="btn-gold-foil"
                  style={{ padding: "11px 20px" }}
                >
                  {submitting ? "CHECKING IN..." : "TAKE MY SEAT"}
                </button>
              </div>
              {error && (
                <p
                  role="alert"
                  style={{
                    margin: "8px 0 0",
                    fontSize: "0.85rem",
                    color: "#fda4af",
                  }}
                >
                  {error}
                </p>
              )}
            </form>

            <div style={{ marginTop: 18, textAlign: "center" }}>
              <button
                type="button"
                onClick={onClose}
                style={{
                  background: "transparent",
                  border: "none",
                  color: "var(--ink-muted)",
                  fontSize: "0.82rem",
                  textDecoration: "underline",
                  padding: "6px 10px",
                }}
              >
                {currentActorId
                  ? "Keep current guest badge"
                  : "Just peeking behind the velvet rope for now"}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
