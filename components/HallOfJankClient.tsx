"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { MANA_COLORS } from "@/lib/constants";
import { seededShuffle } from "@/lib/shuffle";
import type { EntryDTO } from "@/lib/types";
import { useGala } from "./GalaContext";
import { AwardHeroBanner } from "./AwardHeroBanner";
import { CommanderCard3D } from "./CommanderCard3D";
import { ScrollableTabStrip } from "./ScrollableTabStrip";
import { DecoDivider, LaurelCrest, ManaPipBadges } from "./Ornaments";

export function HallOfJankClient() {
  const {
    bootstrap,
    actorId,
    addToast,
    openNominateModal,
    inspectEntry,
    getEntryCommentCount,
    refreshBootstrap,
    getOverallForEntry,
  } = useGala();

  const [selectedAwardId, setSelectedAwardId] = useState<string>("all");
  const [selectedOwnerId, setSelectedOwnerId] = useState<string>("all");
  const [selectedColors, setSelectedColors] = useState<string[]>([]);
  const [search, setSearch] = useState("");

  // Inline editing state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editOwnerId, setEditOwnerId] = useState("");
  const [editDeckName, setEditDeckName] = useState("");
  const [editTagline, setEditTagline] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  // Inline delete double-confirm state (ZERO window.confirm!)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const members = bootstrap?.members ?? [];
  const awards = useMemo(() => bootstrap?.awards ?? [], [bootstrap?.awards]);
  const entries = useMemo(() => bootstrap?.entries ?? [], [bootstrap?.entries]);
  const totalsByAward = bootstrap?.totalsByAward ?? {};
  const revealThreshold = bootstrap?.revealThreshold ?? 3;
  const isAdmin = Boolean(bootstrap?.isAdmin);

  const selectedAward = useMemo(
    () =>
      selectedAwardId === "all"
        ? null
        : awards.find((a) => a.id === selectedAwardId) ?? null,
    [awards, selectedAwardId]
  );

  const shuffledEntries = useMemo(() => {
    const seed =
      selectedAwardId === "all"
        ? `hall:${actorId ?? "guest"}`
        : `${selectedAwardId}:${actorId ?? "guest"}`;
    return seededShuffle(entries, seed);
  }, [entries, selectedAwardId, actorId]);

  const toggleColorFilter = (code: string) => {
    setSelectedColors((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return shuffledEntries.filter((entry) => {
      if (selectedOwnerId !== "all" && entry.ownerId !== selectedOwnerId) {
        return false;
      }
      if (selectedColors.length > 0) {
        const entryColors = entry.colors.length > 0 ? entry.colors : ["C"];
        const matchesAll = selectedColors.every((c) => entryColors.includes(c));
        if (!matchesAll) return false;
      }
      if (q) {
        const haystack =
          `${entry.commanderName} ${entry.deckName} ${entry.tagline} ${entry.owner.name}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [shuffledEntries, selectedOwnerId, selectedColors, search]);

  const canManage = (entry: EntryDTO) =>
    isAdmin ||
    (Boolean(actorId) &&
      (actorId === entry.submittedById || actorId === entry.ownerId));

  const startEdit = (entry: EntryDTO) => {
    setEditingId(entry.id);
    setEditOwnerId(entry.ownerId);
    setEditDeckName(entry.deckName);
    setEditTagline(entry.tagline);
    setConfirmDeleteId(null);
  };

  const saveEdit = async (entryId: string) => {
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/entries/${encodeURIComponent(entryId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actorId: actorId ?? undefined,
          ownerId: editOwnerId,
          deckName: editDeckName.trim(),
          tagline: editTagline.trim(),
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        addToast(json.error || "Unable to save dossier edits.", "error");
        return;
      }
      setEditingId(null);
      await refreshBootstrap();
      addToast("Nominee dossier updated in the archives.", "success");
    } catch {
      addToast("Network error while updating deck.", "error");
    } finally {
      setSavingEdit(false);
    }
  };

  const executeDelete = async (entryId: string) => {
    setDeletingId(entryId);
    try {
      const res = await fetch(`/api/entries/${encodeURIComponent(entryId)}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actorId: actorId ?? undefined }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        addToast(json.error || "Unable to strike this deck.", "error");
        return;
      }
      setConfirmDeleteId(null);
      await refreshBootstrap();
      addToast("Commander struck from the Hall of Jank.", "info");
    } catch {
      addToast("Network error while removing deck.", "error");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div>
      {/* HEADER */}
      <section className="stage-hero" style={{ padding: "36px 0 38px" }}>
        <div className="spotlight-cone-left" aria-hidden="true" />
        <div className="spotlight-cone-right" aria-hidden="true" />

        <div
          className="gala-container"
          style={{ position: "relative", zIndex: 3, textAlign: "center" }}
        >
          <LaurelCrest size={50}>
            <span style={{ fontSize: "1.1rem", color: "var(--gold-champagne)" }}>⚔</span>
          </LaurelCrest>
          <div
            className="font-script"
            style={{ fontSize: "1.65rem", color: "var(--gold-champagne)", marginTop: 4 }}
          >
            Complete 2026 Indictment Gallery
          </div>
          <h1
            className="font-display text-gold-foil"
            style={{ margin: "4px 0 8px", fontSize: "var(--text-stage-h1)", fontWeight: 800 }}
          >
            HALL OF JANK
          </h1>
          <p
            className="font-editorial"
            style={{
              margin: "0 auto 20px",
              maxWidth: 580,
              fontStyle: "italic",
              color: "var(--ink-linen)",
            }}
          >
            Every Commander indicted across the 2026 season. Filter by pilot or color
            identity, inspect full Scryfall portraits, or amend your own submissions.
          </p>
          <button
            type="button"
            onClick={() => openNominateModal()}
            className="btn-gold-foil"
          >
            + INDICT NEW DECK
          </button>
        </div>
      </section>

      <div className="gala-container" style={{ paddingTop: 28 }}>
        {/* FILTER BAR */}
        <div
          className="jankies-plaque"
          style={{
            padding: "18px 20px",
            marginBottom: 26,
            display: "flex",
            flexDirection: "column",
            gap: 14,
          }}
        >
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search commander, nickname, or roast..."
              className="gala-input"
              style={{ flex: "1 1 260px", maxWidth: 420 }}
            />

            {/* Color Identity Multi-Filter */}
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <span
                className="font-display"
                style={{ fontSize: "0.7rem", color: "var(--ink-muted)", marginRight: 4 }}
              >
                COLORS:
              </span>
              {MANA_COLORS.map((c) => {
                const active = selectedColors.includes(c.code);
                return (
                  <button
                    key={c.code}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleColorFilter(c.code)}
                    title={`Filter by ${c.label}`}
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: "9999px",
                      backgroundColor: c.bg,
                      color: c.fg,
                      border: active
                        ? "2px solid var(--gold-pale)"
                        : `1px solid ${c.border}`,
                      boxShadow: active ? "0 0 14px rgba(242,214,117,0.65)" : "none",
                      opacity: selectedColors.length > 0 && !active ? 0.45 : 1,
                      fontWeight: 800,
                      fontSize: "0.78rem",
                    }}
                  >
                    {c.code}
                  </button>
                );
              })}
              {selectedColors.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedColors([])}
                  style={{
                    background: "transparent",
                    border: "none",
                    color: "var(--gold-champagne)",
                    fontSize: "0.75rem",
                    textDecoration: "underline",
                  }}
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Category Filter Strip */}
          {awards.length > 0 && (
            <ScrollableTabStrip
              activeKey={selectedAwardId}
              itemCount={awards.length + 1}
              role="tablist"
              ariaLabel="Hall of Jank Category Showcase"
              trackClassName="ceremony-tabs"
              headerLeft={
                <span
                  className="font-display"
                  style={{ fontSize: "0.7rem", color: "var(--ink-muted)" }}
                >
                  CATEGORY SHOWCASE:
                </span>
              }
              hintLabel="Scroll categories"
              prevLabel="Scroll categories left"
              nextLabel="Scroll categories right"
            >
              <button
                type="button"
                role="tab"
                aria-selected={selectedAwardId === "all"}
                onClick={() => setSelectedAwardId("all")}
                className="ceremony-tab"
                data-active={selectedAwardId === "all" ? "true" : "false"}
                style={{ padding: "5px 12px" }}
              >
                ALL CATEGORIES
              </button>
              {awards.map((award, idx) => (
                <button
                  key={award.id}
                  type="button"
                  role="tab"
                  aria-selected={selectedAwardId === award.id}
                  onClick={() => setSelectedAwardId(award.id)}
                  className="ceremony-tab"
                  data-active={selectedAwardId === award.id ? "true" : "false"}
                  style={{ padding: "5px 12px" }}
                >
                  {idx + 1}. {award.title}
                </button>
              ))}
            </ScrollableTabStrip>
          )}

          {/* Pilot Chips */}
          {members.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
              <span
                className="font-display"
                style={{ fontSize: "0.7rem", color: "var(--ink-muted)", marginRight: 4 }}
              >
                PILOT:
              </span>
              <button
                type="button"
                onClick={() => setSelectedOwnerId("all")}
                className="ceremony-tab"
                data-active={selectedOwnerId === "all" ? "true" : "false"}
                style={{ padding: "5px 12px" }}
              >
                ALL PILOTS ({entries.length})
              </button>
              {members.map((m) => {
                const count = entries.filter((e) => e.ownerId === m.id).length;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedOwnerId(m.id)}
                    className="ceremony-tab"
                    data-active={selectedOwnerId === m.id ? "true" : "false"}
                    style={{
                      padding: "5px 12px",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    <span
                      className="pilot-dot"
                      style={{ backgroundColor: m.color, color: m.color }}
                    />
                    <span>
                      {m.name} ({count})
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {selectedAward && (
          <div
            className="jankies-plaque"
            style={{
              padding: "18px 20px",
              marginBottom: 24,
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
              gap: 20,
              alignItems: "center",
            }}
          >
            <AwardHeroBanner
              sortOrder={selectedAward.sortOrder}
              title={selectedAward.title}
              variant="ceremony"
              style={{ maxWidth: 460, margin: "0 auto" }}
            />
            <div>
              <div
                className="font-display tabular-nums"
                style={{
                  fontSize: "0.68rem",
                  color: "var(--gold-primary)",
                  letterSpacing: "0.14em",
                  marginBottom: 4,
                }}
              >
                CATEGORY {String(selectedAward.sortOrder).padStart(2, "0")} OF {awards.length}
              </div>
              <h2
                className="font-marquee text-gold-foil"
                style={{
                  margin: "0 0 8px",
                  fontSize: "clamp(1.25rem, 2vw, 1.7rem)",
                  fontWeight: 900,
                }}
              >
                {selectedAward.title}
              </h2>
              <p
                className="font-editorial"
                style={{
                  margin: "0 0 14px",
                  fontStyle: "italic",
                  color: "var(--ink-linen)",
                  fontSize: "0.95rem",
                }}
              >
                {selectedAward.citation}
              </p>
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
                <Link
                  href={`/awards/${selectedAward.id}`}
                  className="btn-gold-foil"
                  style={{ padding: "9px 16px", fontSize: "0.74rem" }}
                >
                  VOTE IN THIS CATEGORY →
                </Link>
                {(() => {
                  const stats = totalsByAward[selectedAward.id];
                  if (stats?.leader) {
                    return (
                      <span
                        className="tabular-nums"
                        style={{ fontSize: "0.78rem", color: "var(--gold-champagne)" }}
                      >
                        1st: {stats.leader.deckName || stats.leader.commanderName} (
                        {stats.leader.totalScore} pts)
                      </span>
                    );
                  }
                  return (
                    <span className="badge-sealed-tally">
                      🔒 Envelope sealed — unseals at {revealThreshold} votes
                    </span>
                  );
                })()}
              </div>
            </div>
          </div>
        )}

        <DecoDivider label={`SHOWING ${filteredEntries.length} OF ${entries.length} DECKS`} />

        {filteredEntries.length === 0 ? (
          <div className="jankies-plaque" style={{ padding: 36, textAlign: "center" }}>
            <div
              className="font-script"
              style={{ fontSize: "1.7rem", color: "var(--gold-champagne)" }}
            >
              No Decks Match Those Filters
            </div>
            <p style={{ color: "var(--ink-linen)", margin: "8px 0 18px" }}>
              Clear your filters or nominate a fresh commander to add to the Hall of Jank.
            </p>
            <button
              type="button"
              onClick={() => openNominateModal()}
              className="btn-gold-foil"
            >
              + NOMINATE A COMMANDER
            </button>
          </div>
        ) : (
          <div className="hall-grid">
            {filteredEntries.map((entry) => {
              const overall = getOverallForEntry(entry.id);
              const commentCount = getEntryCommentCount(entry);
              const editable = canManage(entry);
              const isEditing = editingId === entry.id;
              const isConfirmingDelete = confirmDeleteId === entry.id;

              return (
                <div
                  key={entry.id}
                  className="jankies-plaque"
                  style={{
                    padding: 16,
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    gap: 12,
                  }}
                >
                  <div>
                    <div style={{ maxWidth: 220, margin: "0 auto 14px" }}>
                      <CommanderCard3D
                        commanderName={entry.commanderName}
                        deckName={entry.deckName}
                        artCropUrl={entry.artCropUrl}
                        colors={entry.colors}
                        setCode={entry.setCode}
                        onClick={() => inspectEntry(entry)}
                      />
                    </div>

                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        marginBottom: 6,
                      }}
                    >
                      <span className="pilot-chip">
                        <span
                          className="pilot-dot"
                          style={{
                            backgroundColor: entry.owner.color,
                            color: entry.owner.color,
                          }}
                        />
                        PILOT: {entry.owner.name}
                      </span>
                      <ManaPipBadges colors={entry.colors} size={16} />
                    </div>

                    <h2
                      className="font-editorial"
                      style={{
                        margin: "6px 0 3px",
                        fontSize: "1.12rem",
                        color: "var(--ink-ivory)",
                        lineHeight: 1.24,
                      }}
                    >
                      {entry.deckName || entry.commanderName}
                    </h2>
                    {entry.deckName && (
                      <div
                        style={{
                          fontSize: "0.78rem",
                          color: "var(--gold-champagne)",
                          marginBottom: 4,
                        }}
                      >
                        {entry.commanderName}
                      </div>
                    )}

                    {entry.tagline && (
                      <p
                        className="font-editorial"
                        style={{
                          margin: "4px 0 8px",
                          fontStyle: "italic",
                          fontSize: "0.86rem",
                          color: "var(--ink-linen)",
                        }}
                      >
                        &ldquo;{entry.tagline}&rdquo;
                      </p>
                    )}

                    <div
                      className="tabular-nums"
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 8,
                        fontSize: "0.76rem",
                        color: "var(--ink-muted)",
                        marginTop: 8,
                      }}
                    >
                      <span>Submitted by {entry.submittedBy.name}</span>
                      {selectedAward ? (
                        (() => {
                          const catScore = overall?.awardBreakdown.find(
                            (b) => b.awardId === selectedAward.id
                          );
                          return catScore ? (
                            <span style={{ color: "var(--gold-champagne)", fontWeight: 700 }}>
                              #{catScore.position} • {catScore.totalScore} pts • ♥{" "}
                              {catScore.upvoteCount}
                            </span>
                          ) : (
                            <span className="badge-sealed-tally">🔒 Sealed</span>
                          );
                        })()
                      ) : overall && overall.totalScore > 0 ? (
                        <span style={{ color: "var(--gold-champagne)", fontWeight: 700 }}>
                          {overall.totalScore} pts • ♥ {overall.upvoteCount}
                        </span>
                      ) : (
                        <span className="badge-sealed-tally">🔒 Sealed</span>
                      )}
                    </div>
                  </div>

                  {/* Inline Edit Form */}
                  {isEditing && (
                    <div
                      style={{
                        padding: 12,
                        borderRadius: 5,
                        background: "rgba(20,9,11,0.8)",
                        border: "1px solid var(--gold-border-strong)",
                        display: "flex",
                        flexDirection: "column",
                        gap: 8,
                      }}
                    >
                      <div>
                        <label className="gala-label" style={{ fontSize: "0.66rem" }}>
                          Deck Pilot
                        </label>
                        <select
                          value={editOwnerId}
                          onChange={(e) => setEditOwnerId(e.target.value)}
                          className="gala-select"
                          style={{ padding: "7px 10px", fontSize: "0.84rem" }}
                        >
                          {members.map((m) => (
                            <option key={m.id} value={m.id} style={{ background: "#1a080b" }}>
                              {m.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="gala-label" style={{ fontSize: "0.66rem" }}>
                          Deck Nickname
                        </label>
                        <input
                          type="text"
                          maxLength={80}
                          value={editDeckName}
                          onChange={(e) => setEditDeckName(e.target.value)}
                          className="gala-input"
                          style={{ padding: "7px 10px", fontSize: "0.84rem" }}
                        />
                      </div>
                      <div>
                        <label className="gala-label" style={{ fontSize: "0.66rem" }}>
                          Roast Tagline
                        </label>
                        <textarea
                          rows={2}
                          maxLength={160}
                          value={editTagline}
                          onChange={(e) => setEditTagline(e.target.value)}
                          className="gala-textarea"
                          style={{ padding: "7px 10px", fontSize: "0.84rem" }}
                        />
                      </div>
                      <div style={{ display: "flex", gap: 8 }}>
                        <button
                          type="button"
                          disabled={savingEdit}
                          onClick={() => void saveEdit(entry.id)}
                          className="btn-gold-foil"
                          style={{ flex: 1, padding: "8px 10px", fontSize: "0.72rem" }}
                        >
                          {savingEdit ? "SAVING..." : "SAVE"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="btn-velvet-ghost"
                          style={{ padding: "8px 10px", fontSize: "0.72rem" }}
                        >
                          CANCEL
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Footer Actions */}
                  <div
                    style={{
                      paddingTop: 10,
                      borderTop: "1px solid var(--gold-border-subtle)",
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <button
                        type="button"
                        onClick={() => inspectEntry(entry)}
                        className="btn-velvet-ghost"
                        style={{ padding: "6px 11px", fontSize: "0.7rem" }}
                      >
                        INSPECT CARD
                      </button>
                      <button
                        type="button"
                        className="comment-count-pill tabular-nums"
                        data-has-comments={commentCount > 0 ? "true" : "false"}
                        data-testid="card-comment-badge"
                        onClick={() => inspectEntry(entry, { focusComments: true })}
                        aria-label={
                          commentCount > 0
                            ? `View ${commentCount} table talk ${commentCount === 1 ? "note" : "notes"} for ${entry.deckName || entry.commanderName}`
                            : `Add table talk for ${entry.deckName || entry.commanderName}`
                        }
                      >
                        <span aria-hidden="true">💬</span>
                        <span>{commentCount > 0 ? commentCount : "Note"}</span>
                      </button>
                    </div>

                    {editable && !isEditing && (
                      <div style={{ display: "flex", gap: 6 }}>
                        <button
                          type="button"
                          onClick={() => startEdit(entry)}
                          className="btn-velvet-ghost"
                          style={{ padding: "6px 11px", fontSize: "0.7rem" }}
                        >
                          EDIT
                        </button>
                        {!isConfirmingDelete ? (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(entry.id)}
                            className="btn-danger-velvet"
                            style={{ padding: "6px 10px", fontSize: "0.7rem" }}
                          >
                            DELETE
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={deletingId === entry.id}
                              onClick={() => void executeDelete(entry.id)}
                              className="btn-danger-velvet"
                              style={{ padding: "6px 10px", fontSize: "0.7rem" }}
                            >
                              {deletingId === entry.id ? "..." : "CONFIRM DELETE"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="btn-velvet-ghost"
                              style={{ padding: "6px 8px", fontSize: "0.7rem" }}
                            >
                              NO
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
