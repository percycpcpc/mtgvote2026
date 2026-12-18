"use client";

import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import type { EntryDTO, MemberDTO, ScryfallSuggestion } from "@/lib/types";
import { handleScryfallImageError } from "@/lib/scryfall-urls";
import { CommanderCard3D } from "./CommanderCard3D";
import { ManaPipBadges } from "./Ornaments";

export function NominateModal({
  open,
  actorId,
  members,
  apiUrl = "/api/entries",
  onClose,
  onNominated,
}: {
  open: boolean;
  actorId: string | null;
  members: MemberDTO[];
  apiUrl?: string;
  onClose: () => void;
  onNominated: (entry: EntryDTO) => void | Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<ScryfallSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedCard, setSelectedCard] = useState<ScryfallSuggestion | null>(null);
  const [ownerId, setOwnerId] = useState<string>(actorId ?? "");
  const [deckName, setDeckName] = useState("");
  const [tagline, setTagline] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setOwnerId(actorId || members[0]?.id || "");
      setError(null);
    }
  }, [open, actorId, members]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2 || (selectedCard && selectedCard.name === trimmed)) {
      setSuggestions([]);
      setSearching(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(
          `/api/scryfall/autocomplete?q=${encodeURIComponent(trimmed)}`,
          { signal: controller.signal }
        );
        if (!res.ok) return;
        const json = (await res.json()) as { suggestions?: ScryfallSuggestion[] };
        setSuggestions(json.suggestions ?? []);
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          setSuggestions([]);
        }
      } finally {
        setSearching(false);
      }
    }, 400);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, open, selectedCard]);

  const handleResetAndClose = () => {
    setQuery("");
    setSuggestions([]);
    setSelectedCard(null);
    setDeckName("");
    setTagline("");
    setError(null);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actorId) {
      setError("Pick your player name first.");
      return;
    }
    const cardName = (selectedCard?.name ?? query).trim();
    if (!cardName) {
      setError("Search and pick a Commander card.");
      return;
    }
    if (!ownerId) {
      setError("Choose who pilots this deck.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(apiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scryfallName: cardName,
          ownerId,
          deckName: deckName.trim(),
          tagline: tagline.trim(),
        }),
      });
      const json = (await res.json()) as {
        entry?: EntryDTO;
        error?: string;
        message?: string;
      };
      if (!res.ok || !json.entry) {
        setError(json.message || json.error || "Unable to nominate this commander.");
        return;
      }
      setQuery("");
      setSuggestions([]);
      setSelectedCard(null);
      setDeckName("");
      setTagline("");
      await onNominated(json.entry);
    } catch {
      setError("Network error contacting Scryfall. Please try again.");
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
          transition={{ duration: 0.14 }}
          onClick={handleResetAndClose}
          role="dialog"
          aria-modal="true"
          aria-label="Nominate a Commander Deck"
        >
          <motion.div
            className="card-inspect-panel"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.15 }}
            onClick={(e) => e.stopPropagation()}
            style={{ width: "min(740px, 100%)" }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                gap: 12,
                marginBottom: 18,
              }}
            >
              <div>
                <div className="bb-eyebrow" style={{ marginBottom: 4 }}>
                  NEW CHALLENGER
                </div>
                <h2
                  className="font-display"
                  style={{ margin: "0 0 4px", fontSize: "1.35rem", color: "var(--bb-ink)" }}
                >
                  NOMINATE A COMMANDER DECK
                </h2>
                <p
                  style={{
                    margin: 0,
                    fontSize: "0.86rem",
                    color: "var(--bb-ink-soft)",
                  }}
                >
                  Just Commander + Pilot. No full decklist required — nobody has time for that.
                </p>
              </div>
              <button
                type="button"
                onClick={handleResetAndClose}
                className="bb-btn-secondary"
                style={{ padding: "6px 11px", fontSize: "0.72rem" }}
              >
                Close ×
              </button>
            </div>

            <form
              onSubmit={handleSubmit}
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))",
                gap: 20,
                alignItems: "start",
              }}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                {/* Scryfall Commander Autocomplete */}
                <div style={{ position: "relative" }}>
                  <label htmlFor="nominate-commander" className="bb-label">
                    Commander Card (Scryfall Search)
                  </label>
                  <input
                    id="nominate-commander"
                    type="text"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setSelectedCard(null);
                    }}
                    placeholder="Start typing e.g. Nadu, Winota, Tergrid..."
                    className="bb-input"
                    autoComplete="off"
                  />
                  {searching && (
                    <div
                      style={{
                        marginTop: 5,
                        fontSize: "0.78rem",
                        color: "var(--bb-cyan)",
                      }}
                    >
                      Searching Scryfall...
                    </div>
                  )}

                  {suggestions.length > 0 && (
                    <div
                      role="listbox"
                      style={{
                        position: "absolute",
                        left: 0,
                        right: 0,
                        top: "calc(100% + 4px)",
                        zIndex: 25,
                        maxHeight: 250,
                        overflowY: "auto",
                        backgroundColor: "var(--bb-surface-deep)",
                        border: "2px solid var(--bb-cyan)",
                        borderRadius: 2,
                        boxShadow: "4px 4px 0 var(--bb-pink)",
                      }}
                    >
                      {suggestions.map((s) => (
                        <button
                          key={s.scryfallId}
                          type="button"
                          role="option"
                          aria-selected={selectedCard?.scryfallId === s.scryfallId}
                          onClick={() => {
                            setSelectedCard(s);
                            setQuery(s.name);
                            setSuggestions([]);
                          }}
                          style={{
                            width: "100%",
                            display: "flex",
                            alignItems: "center",
                            gap: 10,
                            padding: "8px 10px",
                            background: "transparent",
                            border: "none",
                            borderBottom: "1px solid var(--bb-border-subtle)",
                            textAlign: "left",
                          }}
                        >
                          <img
                            src={s.artCropUrl}
                            alt=""
                            onError={(e) =>
                              handleScryfallImageError(e.currentTarget, "art", s.imageUrl)
                            }
                            style={{
                              width: 44,
                              height: 34,
                              objectFit: "cover",
                              borderRadius: 2,
                              border: "1px solid var(--bb-border)",
                              flexShrink: 0,
                            }}
                          />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div
                              style={{
                                fontWeight: 700,
                                fontSize: "0.86rem",
                                color: "var(--bb-ink)",
                                whiteSpace: "nowrap",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                              }}
                            >
                              {s.name}
                            </div>
                            <div
                              style={{
                                fontSize: "0.72rem",
                                color: "var(--bb-ink-muted)",
                                whiteSpace: "nowrap",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                              }}
                            >
                              {s.typeLine}
                            </div>
                          </div>
                          <ManaPipBadges colors={s.colors} size={14} />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Pilot / Owner Picker */}
                <div>
                  <label htmlFor="nominate-owner" className="bb-label">
                    Deck Pilot (Owner)
                  </label>
                  <select
                    id="nominate-owner"
                    value={ownerId}
                    onChange={(e) => setOwnerId(e.target.value)}
                    className="bb-select"
                  >
                    {members.map((m) => (
                      <option
                        key={m.id}
                        value={m.id}
                        style={{ backgroundColor: "#10192e" }}
                      >
                        {m.name} {m.id === actorId ? "(You)" : ""}
                      </option>
                    ))}
                  </select>
                  <div
                    style={{
                      marginTop: 4,
                      fontSize: "0.75rem",
                      color: "var(--bb-ink-muted)",
                    }}
                  >
                    You can nominate a friend&rsquo;s deck on their behalf.
                  </div>
                </div>

                {/* Optional Deck Nickname */}
                <div>
                  <label htmlFor="nominate-deckname" className="bb-label">
                    Deck Nickname (Optional)
                  </label>
                  <input
                    id="nominate-deckname"
                    type="text"
                    maxLength={80}
                    value={deckName}
                    onChange={(e) => setDeckName(e.target.value)}
                    placeholder="e.g. Definitely Bracket 2, Chair Tribal..."
                    className="bb-input"
                  />
                </div>

                {/* Optional Roast Tagline */}
                <div>
                  <label htmlFor="nominate-tagline" className="bb-label">
                    Roast Tagline (Optional, max 160 chars)
                  </label>
                  <textarea
                    id="nominate-tagline"
                    rows={2}
                    maxLength={160}
                    value={tagline}
                    onChange={(e) => setTagline(e.target.value)}
                    placeholder='e.g. "Swore it was a precon right before Turn 3 Winter Orb."'
                    className="bb-textarea"
                  />
                  <div
                    className="tabular-nums"
                    style={{
                      textAlign: "right",
                      fontSize: "0.72rem",
                      color: "var(--bb-ink-muted)",
                    }}
                  >
                    {tagline.length}/160
                  </div>
                </div>

                {error && (
                  <p
                    role="alert"
                    style={{
                      margin: 0,
                      padding: "8px 10px",
                      borderRadius: 2,
                      backgroundColor: "var(--bb-surface-deep)",
                      border: "1px solid var(--bb-pink)",
                      color: "var(--bb-pink)",
                      fontSize: "0.84rem",
                      fontWeight: 600,
                    }}
                  >
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="bb-btn-primary"
                  style={{ width: "100%", marginTop: 4 }}
                >
                  {submitting ? "ADDING DECK..." : "ADD TO BRACKET →"}
                </button>
              </div>

              {/* Live Card Preview */}
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: "16px 12px",
                  borderRadius: 2,
                  backgroundColor: "var(--bb-surface-deep)",
                  border: "1px dashed var(--bb-border)",
                  minHeight: 280,
                }}
              >
                {selectedCard ? (
                  <>
                    <CommanderCard3D
                      commanderName={selectedCard.name}
                      deckName={deckName}
                      artCropUrl={selectedCard.artCropUrl}
                      colors={selectedCard.colors}
                      setCode={selectedCard.setCode}
                      portrait
                      width={205}
                    />
                    <div
                      className="font-display"
                      style={{
                        marginTop: 12,
                        textAlign: "center",
                        fontSize: "0.74rem",
                        color: "var(--bb-lime)",
                      }}
                    >
                      READY FOR THE BRACKET
                    </div>
                  </>
                ) : (
                  <div
                    style={{
                      textAlign: "center",
                      color: "var(--bb-ink-muted)",
                      padding: "18px 12px",
                    }}
                  >
                    <div
                      className="font-display"
                      style={{
                        fontSize: "0.82rem",
                        color: "var(--bb-cyan)",
                        marginBottom: 8,
                      }}
                    >
                      CARD PREVIEW
                    </div>
                    <p style={{ margin: 0, fontSize: "0.86rem", lineHeight: 1.48 }}>
                      Search any legendary creature or commander to preview its Scryfall
                      art crop before adding it.
                    </p>
                  </div>
                )}
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
