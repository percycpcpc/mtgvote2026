"use client";

import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import type { EntryDTO, MemberDTO, ScryfallSuggestion } from "@/lib/types";
import { CommanderCard3D } from "./CommanderCard3D";
import { ManaPipBadges } from "./Ornaments";

export function NominateModal({
  open,
  actorId,
  members,
  onClose,
  onNominated,
}: {
  open: boolean;
  actorId: string | null;
  members: MemberDTO[];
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
    }, 240);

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
      setError("Please select your guest profile first.");
      return;
    }
    const cardName = (selectedCard?.name ?? query).trim();
    if (!cardName) {
      setError("Search and select a Commander card.");
      return;
    }
    if (!ownerId) {
      setError("Choose who pilots this deck.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/entries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actorId,
          scryfallName: cardName,
          ownerId,
          deckName: deckName.trim(),
          tagline: tagline.trim(),
        }),
      });
      const json = (await res.json()) as { entry?: EntryDTO; error?: string };
      if (!res.ok || !json.entry) {
        setError(json.error || "Unable to indict this commander.");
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
          onClick={handleResetAndClose}
          role="dialog"
          aria-modal="true"
          aria-label="Nominate a Commander Deck"
        >
          <motion.div
            className="jankies-plaque"
            initial={{ opacity: 0, scale: 0.94, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 12 }}
            transition={{ type: "spring", stiffness: 360, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "min(760px, 100%)",
              maxHeight: "92vh",
              overflowY: "auto",
              padding: "26px 24px 24px",
            }}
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
                <div
                  className="font-script"
                  style={{ fontSize: "1.5rem", color: "var(--gold-champagne)" }}
                >
                  Official Indictment Form
                </div>
                <h2
                  className="font-display text-gold-foil"
                  style={{ margin: "2px 0 4px", fontSize: "1.4rem" }}
                >
                  NOMINATE A COMMANDER DECK
                </h2>
                <p
                  style={{
                    margin: 0,
                    fontSize: "0.86rem",
                    color: "var(--ink-linen)",
                  }}
                >
                  Just Commander + Pilot. No decklist required — nobody has time for that.
                </p>
              </div>
              <button
                type="button"
                onClick={handleResetAndClose}
                className="btn-velvet-ghost"
                style={{ padding: "6px 12px", fontSize: "0.75rem" }}
              >
                CLOSE ×
              </button>
            </div>

            <form
              onSubmit={handleSubmit}
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
                gap: 22,
                alignItems: "start",
              }}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                {/* Scryfall Commander Autocomplete */}
                <div style={{ position: "relative" }}>
                  <label htmlFor="nominate-commander" className="gala-label">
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
                    placeholder="Start typing e.g. Tergrid, Atraxa, Yuriko..."
                    className="gala-input"
                    autoComplete="off"
                  />
                  {searching && (
                    <div
                      style={{
                        marginTop: 5,
                        fontSize: "0.78rem",
                        color: "var(--gold-champagne)",
                      }}
                    >
                      Consulting the Scryfall archives...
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
                        maxHeight: 260,
                        overflowY: "auto",
                        background: "#1a080b",
                        border: "1px solid var(--gold-border-strong)",
                        borderRadius: 6,
                        boxShadow: "0 18px 36px rgba(0,0,0,0.9)",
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
                            borderBottom: "1px solid rgba(201,162,39,0.16)",
                            textAlign: "left",
                          }}
                        >
                          <img
                            src={s.artCropUrl}
                            alt=""
                            style={{
                              width: 44,
                              height: 34,
                              objectFit: "cover",
                              borderRadius: 4,
                              border: "1px solid var(--gold-border-subtle)",
                              flexShrink: 0,
                            }}
                          />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div
                              style={{
                                fontWeight: 700,
                                fontSize: "0.88rem",
                                color: "var(--ink-ivory)",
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
                                color: "var(--ink-muted)",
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
                  <label htmlFor="nominate-owner" className="gala-label">
                    Deck Pilot (Owner)
                  </label>
                  <select
                    id="nominate-owner"
                    value={ownerId}
                    onChange={(e) => setOwnerId(e.target.value)}
                    className="gala-select"
                  >
                    {members.map((m) => (
                      <option key={m.id} value={m.id} style={{ background: "#1a080b" }}>
                        {m.name} {m.id === actorId ? "(You)" : ""}
                      </option>
                    ))}
                  </select>
                  <div
                    style={{
                      marginTop: 4,
                      fontSize: "0.75rem",
                      color: "var(--ink-muted)",
                    }}
                  >
                    You may nominate a friend&rsquo;s deck on their behalf.
                  </div>
                </div>

                {/* Optional Deck Nickname */}
                <div>
                  <label htmlFor="nominate-deckname" className="gala-label">
                    Deck Nickname (Optional)
                  </label>
                  <input
                    id="nominate-deckname"
                    type="text"
                    maxLength={80}
                    value={deckName}
                    onChange={(e) => setDeckName(e.target.value)}
                    placeholder="e.g. Dave's Blue Nightmare, Chair Tribal..."
                    className="gala-input"
                  />
                </div>

                {/* Optional Roast Tagline */}
                <div>
                  <label htmlFor="nominate-tagline" className="gala-label">
                    Roast Tagline / Indictment (Optional, max 160 chars)
                  </label>
                  <textarea
                    id="nominate-tagline"
                    rows={2}
                    maxLength={160}
                    value={tagline}
                    onChange={(e) => setTagline(e.target.value)}
                    placeholder='e.g. "Swore it was a precon right before Turn 3 Winter Orb."'
                    className="gala-textarea"
                  />
                  <div
                    className="tabular-nums"
                    style={{
                      textAlign: "right",
                      fontSize: "0.72rem",
                      color: "var(--ink-muted)",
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
                      borderRadius: 4,
                      background: "rgba(190,18,60,0.22)",
                      border: "1px solid rgba(225,29,72,0.55)",
                      color: "#fecdd3",
                      fontSize: "0.85rem",
                    }}
                  >
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="btn-gold-foil"
                  style={{ width: "100%", marginTop: 4 }}
                >
                  {submitting ? "ENGRAVING PLAQUE..." : "INDICT THIS COMMANDER"}
                </button>
              </div>

              {/* Live Ornate Card Preview */}
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: "14px 10px",
                  borderRadius: 6,
                  background: "rgba(20, 9, 11, 0.55)",
                  border: "1px dashed var(--gold-border-subtle)",
                  minHeight: 310,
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
                      width={210}
                    />
                    <div
                      style={{
                        marginTop: 12,
                        textAlign: "center",
                        fontSize: "0.82rem",
                        color: "var(--gold-champagne)",
                      }}
                    >
                      Ready to walk the Red Carpet
                    </div>
                  </>
                ) : (
                  <div
                    style={{
                      textAlign: "center",
                      color: "var(--ink-muted)",
                      padding: "20px 14px",
                    }}
                  >
                    <div
                      className="font-display"
                      style={{
                        fontSize: "0.8rem",
                        color: "var(--gold-primary)",
                        marginBottom: 8,
                      }}
                    >
                      AWAITING COMMANDER ART
                    </div>
                    <p style={{ margin: 0, fontSize: "0.86rem", lineHeight: 1.5 }}>
                      Search any legendary creature or commander above to preview its
                      3D gold-foil gala portrait.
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
