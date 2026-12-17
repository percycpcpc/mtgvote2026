"use client";

import React, { useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import type { EntryDTO, OverallStandingDTO } from "@/lib/types";
import { DecoDivider, ManaPipBadges } from "./Ornaments";

export function CardInspectModal({
  entry,
  overall,
  onClose,
}: {
  entry: EntryDTO | null;
  overall: OverallStandingDTO | null;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!entry) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [entry, onClose]);

  return (
    <AnimatePresence>
      {entry && (
        <motion.div
          className="modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label={`Inspect ${entry.deckName || entry.commanderName}`}
        >
          <motion.div
            className="jankies-plaque"
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 12 }}
            transition={{ type: "spring", stiffness: 360, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "min(780px, 100%)",
              maxHeight: "90vh",
              overflowY: "auto",
              padding: "26px 26px 24px",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "flex-start",
                justifyContent: "space-between",
                gap: 12,
                marginBottom: 16,
              }}
            >
              <div>
                <div
                  className="font-display"
                  style={{
                    fontSize: "0.7rem",
                    color: "var(--gold-primary)",
                    letterSpacing: "0.14em",
                  }}
                >
                  OFFICIAL NOMINEE DOSSIER
                </div>
                <h2
                  className="font-editorial"
                  style={{
                    margin: "4px 0 0",
                    fontSize: "1.55rem",
                    color: "var(--ink-ivory)",
                    lineHeight: 1.2,
                  }}
                >
                  {entry.deckName || entry.commanderName}
                </h2>
                {entry.deckName && (
                  <div
                    style={{
                      marginTop: 4,
                      fontSize: "0.875rem",
                      color: "var(--gold-champagne)",
                    }}
                  >
                    Commander: {entry.commanderName}
                  </div>
                )}
              </div>
              <button
                type="button"
                aria-label="Close inspection modal"
                onClick={onClose}
                className="btn-velvet-ghost"
                style={{ padding: "6px 12px", fontSize: "0.75rem" }}
              >
                CLOSE ×
              </button>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
                gap: 24,
                alignItems: "start",
              }}
            >
              {/* Full Scryfall card image — NO decklist link */}
              <div style={{ display: "flex", justifyContent: "center" }}>
                <img
                  src={entry.imageUrl}
                  alt={entry.commanderName}
                  style={{
                    width: "min(290px, 100%)",
                    borderRadius: 12,
                    border: "2px solid var(--gold-primary)",
                    boxShadow:
                      "0 20px 40px rgba(0,0,0,0.85), 0 0 28px rgba(201,162,39,0.22)",
                  }}
                />
              </div>

              <div>
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    gap: 8,
                    marginBottom: 14,
                  }}
                >
                  <span className="pilot-chip">
                    <span
                      className="pilot-dot"
                      style={{ backgroundColor: entry.owner.color, color: entry.owner.color }}
                    />
                    PILOT: {entry.owner.name}
                  </span>
                  <span className="pilot-chip" style={{ opacity: 0.88 }}>
                    NOMINATED BY: {entry.submittedBy.name}
                  </span>
                  <ManaPipBadges colors={entry.colors} size={20} />
                </div>

                {entry.tagline ? (
                  <blockquote
                    className="font-editorial"
                    style={{
                      margin: "0 0 16px",
                      padding: "12px 14px",
                      borderLeft: "2px solid var(--gold-primary)",
                      background: "rgba(20, 9, 11, 0.55)",
                      color: "var(--ink-linen)",
                      fontStyle: "italic",
                      fontSize: "1rem",
                      lineHeight: 1.45,
                    }}
                  >
                    &ldquo;{entry.tagline}&rdquo;
                  </blockquote>
                ) : (
                  <p
                    style={{
                      margin: "0 0 16px",
                      color: "var(--ink-muted)",
                      fontStyle: "italic",
                      fontSize: "0.9rem",
                    }}
                  >
                    The submitter offered no written defense for this commander.
                  </p>
                )}

                <DecoDivider label="ACADEMY TALLY" />

                {overall && overall.totalScore > 0 ? (
                  <div>
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(3, 1fr)",
                        gap: 8,
                        marginBottom: 14,
                      }}
                    >
                      <div
                        style={{
                          padding: "10px 8px",
                          background: "rgba(20,9,11,0.7)",
                          border: "1px solid var(--gold-border-subtle)",
                          borderRadius: 4,
                          textAlign: "center",
                        }}
                      >
                        <div
                          className="tabular-nums text-gold-foil font-display"
                          style={{ fontSize: "1.35rem", fontWeight: 800 }}
                        >
                          {overall.totalScore}
                        </div>
                        <div style={{ fontSize: "0.68rem", color: "var(--ink-linen)" }}>
                          TOTAL PTS
                        </div>
                      </div>
                      <div
                        style={{
                          padding: "10px 8px",
                          background: "rgba(20,9,11,0.7)",
                          border: "1px solid var(--gold-border-subtle)",
                          borderRadius: 4,
                          textAlign: "center",
                        }}
                      >
                        <div
                          className="tabular-nums font-display"
                          style={{
                            fontSize: "1.35rem",
                            fontWeight: 800,
                            color: "var(--gold-champagne)",
                          }}
                        >
                          {overall.podiumPoints}
                        </div>
                        <div style={{ fontSize: "0.68rem", color: "var(--ink-linen)" }}>
                          PODIUM PTS
                        </div>
                      </div>
                      <div
                        style={{
                          padding: "10px 8px",
                          background: "rgba(20,9,11,0.7)",
                          border: "1px solid var(--gold-border-subtle)",
                          borderRadius: 4,
                          textAlign: "center",
                        }}
                      >
                        <div
                          className="tabular-nums font-display"
                          style={{
                            fontSize: "1.35rem",
                            fontWeight: 800,
                            color: "#fda4af",
                          }}
                        >
                          ♥ {overall.upvoteCount}
                        </div>
                        <div style={{ fontSize: "0.68rem", color: "var(--ink-linen)" }}>
                          TABLE SALT
                        </div>
                      </div>
                    </div>

                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {overall.awardBreakdown.map((item) => (
                        <div
                          key={item.awardId}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 10,
                            padding: "7px 10px",
                            borderRadius: 4,
                            background: "rgba(20,9,11,0.6)",
                            border: "1px solid rgba(201,162,39,0.22)",
                            fontSize: "0.84rem",
                          }}
                        >
                          <span style={{ color: "var(--ink-ivory)" }}>
                            <strong style={{ color: "var(--gold-champagne)" }}>
                              #{item.position}
                            </strong>{" "}
                            {item.awardTitle}
                          </span>
                          <span
                            className="tabular-nums"
                            style={{
                              color: "var(--gold-champagne)",
                              fontWeight: 700,
                              whiteSpace: "nowrap",
                            }}
                          >
                            {item.totalScore} pts{" "}
                            <span style={{ color: "#fda4af", fontWeight: 500 }}>
                              ({item.podiumPoints}p + ♥{item.upvoteCount})
                            </span>
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p
                    style={{
                      margin: 0,
                      color: "var(--ink-muted)",
                      fontSize: "0.88rem",
                      textAlign: "center",
                    }}
                  >
                    🔒 Public tallies for this deck remain sealed in the vault until it reaches 3 votes in a category.
                  </p>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
