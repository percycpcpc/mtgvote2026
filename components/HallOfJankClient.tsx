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
import { DecoDivider, ManaPipBadges, getAwardAccent } from "./Ornaments";

export function HallOfJankClient() {
  const {
    bootstrap,
    routes,
    buildApiUrl,
    canWrite,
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

  // Inline delete double-confirm state (zero window.confirm)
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
    canWrite &&
    (isAdmin ||
      (Boolean(actorId) &&
        (actorId === entry.submittedById || actorId === entry.ownerId)));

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
      const res = await fetch(buildApiUrl(`/api/entries/${encodeURIComponent(entryId)}`), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ownerId: editOwnerId,
          deckName: editDeckName.trim(),
          tagline: editTagline.trim(),
        }),
      });
      const json = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) {
        addToast(json.message || json.error || "Unable to save deck edits.", "error");
        return;
      }
      setEditingId(null);
      await refreshBootstrap();
      addToast("Deck dossier updated.", "success");
    } catch {
      addToast("Network error while updating deck.", "error");
    } finally {
      setSavingEdit(false);
    }
  };

  const executeDelete = async (entryId: string) => {
    setDeletingId(entryId);
    try {
      const res = await fetch(buildApiUrl(`/api/entries/${encodeURIComponent(entryId)}`), {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const json = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) {
        addToast(json.message || json.error || "Unable to delete this deck.", "error");
        return;
      }
      setConfirmDeleteId(null);
      await refreshBootstrap();
      addToast("Deck removed from the Hall of Jank.", "info");
    } catch {
      addToast("Network error while removing deck.", "error");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div>
      {/* HEADER */}
      <section className="bb-stage-banner-section" style={{ padding: "26px 0 28px" }}>
        <div className="bb-container" style={{ textAlign: "center" }}>
          <div className="bb-eyebrow" style={{ marginBottom: 6 }}>
            2026 COMMANDER ROSTER · {entries.length} DECKS
          </div>
          <h1
            className="font-display bb-title-shadow"
            style={{ margin: "0 0 8px", fontSize: "var(--text-stage-h1)" }}
          >
            HALL OF JANK
          </h1>
          <p
            style={{
              margin: "0 auto 18px",
              maxWidth: 560,
              color: "var(--bb-ink-soft)",
              fontSize: "0.96rem",
            }}
          >
            Every deck nominated across the 2026 season. Filter by player or color
            identity, read the Table Talk roasts, or edit your own nominations.
          </p>
          {canWrite && (
            <button
              type="button"
              onClick={() => openNominateModal()}
              className="bb-btn-primary"
            >
              + Nominate a deck
            </button>
          )}
        </div>
      </section>

      <div className="bb-container" style={{ paddingTop: 24 }}>
        {/* FILTER BAR */}
        <div
          className="bb-panel bb-panel--cyan"
          style={{
            padding: "16px 18px",
            marginBottom: 22,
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
              placeholder="Search commander, deck nickname, or roast..."
              className="bb-input"
              style={{ flex: "1 1 240px", maxWidth: 420 }}
            />

            {/* Color Identity Multi-Filter */}
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <span
                className="font-display"
                style={{ fontSize: "0.68rem", color: "var(--bb-ink-muted)", marginRight: 4 }}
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
                      borderRadius: 2,
                      backgroundColor: c.bg,
                      color: c.fg,
                      border: active
                        ? "2px solid var(--bb-lime)"
                        : `1px solid ${c.border}`,
                      boxShadow: active ? "3px 3px 0 var(--bb-lime)" : "none",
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
                    color: "var(--bb-cyan)",
                    fontSize: "0.78rem",
                    fontWeight: 700,
                    textDecoration: "underline",
                  }}
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Category Showcase Strip */}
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
                  style={{ fontSize: "0.68rem", color: "var(--bb-ink-muted)" }}
                >
                  CATEGORY VIEW:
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
                >
                  {String(idx + 1).padStart(2, "0")}. {award.title}
                </button>
              ))}
            </ScrollableTabStrip>
          )}

          {/* Pilot Chips */}
          {members.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
              <span
                className="font-display"
                style={{ fontSize: "0.68rem", color: "var(--bb-ink-muted)", marginRight: 4 }}
              >
                PILOT:
              </span>
              <button
                type="button"
                onClick={() => setSelectedOwnerId("all")}
                className="ceremony-tab"
                data-active={selectedOwnerId === "all" ? "true" : "false"}
                style={{ padding: "5px 10px" }}
              >
                ALL ({entries.length})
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
                      padding: "5px 10px",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    <span
                      className="pilot-dot"
                      style={{ backgroundColor: m.color }}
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
            className="bb-panel bb-panel--lime"
            style={{
              padding: "18px 20px",
              marginBottom: 22,
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
              gap: 18,
              alignItems: "center",
            }}
          >
            <AwardHeroBanner
              sortOrder={selectedAward.artKey ?? selectedAward.sortOrder}
              title={selectedAward.title}
              variant="ceremony"
              accentHex={getAwardAccent((selectedAward.artKey ?? selectedAward.sortOrder) - 1).hex}
              style={{ maxWidth: 440, margin: "0 auto" }}
            />
            <div>
              <div className="bb-eyebrow tabular-nums" style={{ marginBottom: 4 }}>
                ROUND {String(selectedAward.sortOrder).padStart(2, "0")} OF {awards.length}
              </div>
              <h2
                className="font-display"
                style={{
                  margin: "0 0 6px",
                  fontSize: "clamp(1.2rem, 2vw, 1.6rem)",
                  color: "var(--bb-ink)",
                }}
              >
                {selectedAward.title}
              </h2>
              <p
                style={{
                  margin: "0 0 14px",
                  color: "var(--bb-ink-soft)",
                  fontSize: "0.92rem",
                }}
              >
                {selectedAward.citation}
              </p>
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
                <Link
                  href={routes.award(selectedAward.id)}
                  className="bb-btn-primary"
                  style={{ padding: "9px 16px", fontSize: "0.74rem" }}
                >
                  {canWrite ? "Vote in this round →" : "View round →"}
                </Link>
                {(() => {
                  const stats = totalsByAward[selectedAward.id];
                  if (stats?.leader) {
                    return (
                      <span
                        className="tabular-nums"
                        style={{ fontSize: "0.8rem", color: "var(--bb-lime)", fontWeight: 700 }}
                      >
                        1st: {stats.leader.deckName || stats.leader.commanderName} (
                        {stats.leader.totalScore} pts)
                      </span>
                    );
                  }
                  return (
                    <span className="badge-sealed-tally">
                      🔒 Locked — unseals at {revealThreshold} votes
                    </span>
                  );
                })()}
              </div>
            </div>
          </div>
        )}

        <DecoDivider label={`SHOWING ${filteredEntries.length} OF ${entries.length} DECKS`} />

        {filteredEntries.length === 0 ? (
          <div className="bb-panel bb-panel--pink" style={{ padding: 32, textAlign: "center" }}>
            <h2 className="font-display" style={{ marginTop: 0, color: "var(--bb-ink)" }}>
              NO DECKS MATCH THOSE FILTERS
            </h2>
            <p style={{ color: "var(--bb-ink-soft)", margin: "6px 0 18px" }}>
              Clear your filters or nominate a fresh commander to add to the Hall of Jank.
            </p>
            {canWrite && (
              <button
                type="button"
                onClick={() => openNominateModal()}
                className="bb-btn-primary"
              >
                + Nominate a deck
              </button>
            )}
          </div>
        ) : (
          <div className="hall-grid">
            {filteredEntries.map((entry, idx) => {
              const overall = getOverallForEntry(entry.id);
              const commentCount = getEntryCommentCount(entry);
              const editable = canManage(entry);
              const isEditing = editingId === entry.id;
              const isConfirmingDelete = confirmDeleteId === entry.id;
              const accent = getAwardAccent(idx);

              return (
                <article
                  key={entry.id}
                  className={`bb-panel bb-panel--${accent.key}`}
                  style={{
                    padding: 14,
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    gap: 12,
                  }}
                >
                  <div>
                    <div style={{ marginBottom: 12 }}>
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
                          style={{ backgroundColor: entry.owner.color }}
                        />
                        {entry.owner.name}
                      </span>
                      <ManaPipBadges colors={entry.colors} size={16} />
                    </div>

                    <h2
                      className="font-display"
                      style={{
                        margin: "6px 0 3px",
                        fontSize: "1.02rem",
                        color: "var(--bb-ink)",
                        lineHeight: 1.18,
                      }}
                    >
                      {entry.deckName || entry.commanderName}
                    </h2>
                    {entry.deckName && (
                      <div
                        style={{
                          fontSize: "0.78rem",
                          color: "var(--bb-cyan)",
                          fontWeight: 600,
                          marginBottom: 4,
                        }}
                      >
                        {entry.commanderName}
                      </div>
                    )}

                    {entry.tagline && (
                      <p
                        style={{
                          margin: "4px 0 8px",
                          fontSize: "0.84rem",
                          color: "var(--bb-ink-soft)",
                          lineHeight: 1.38,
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
                        fontSize: "0.75rem",
                        color: "var(--bb-ink-muted)",
                        marginTop: 8,
                      }}
                    >
                      <span>Added by {entry.submittedBy.name}</span>
                      {selectedAward ? (
                        (() => {
                          const catScore = overall?.awardBreakdown.find(
                            (b) => b.awardId === selectedAward.id
                          );
                          return catScore ? (
                            <span style={{ color: "var(--bb-lime)", fontWeight: 700 }}>
                              #{catScore.position} · {catScore.totalScore} pts · 🧂{" "}
                              {catScore.upvoteCount}
                            </span>
                          ) : (
                            <span className="badge-sealed-tally">🔒 Sealed</span>
                          );
                        })()
                      ) : overall && overall.totalScore > 0 ? (
                        <span style={{ color: "var(--bb-lime)", fontWeight: 700 }}>
                          {overall.totalScore} pts · 🧂 {overall.upvoteCount}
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
                        borderRadius: 2,
                        backgroundColor: "var(--bb-surface-deep)",
                        border: "1px solid var(--bb-cyan)",
                        display: "flex",
                        flexDirection: "column",
                        gap: 8,
                      }}
                    >
                      <div>
                        <label className="bb-label" style={{ fontSize: "0.64rem" }}>
                          Deck Pilot
                        </label>
                        <select
                          value={editOwnerId}
                          onChange={(e) => setEditOwnerId(e.target.value)}
                          className="bb-select"
                          style={{ padding: "7px 10px", fontSize: "0.84rem" }}
                        >
                          {members.map((m) => (
                            <option
                              key={m.id}
                              value={m.id}
                              style={{ backgroundColor: "#10192e" }}
                            >
                              {m.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="bb-label" style={{ fontSize: "0.64rem" }}>
                          Deck Nickname
                        </label>
                        <input
                          type="text"
                          maxLength={80}
                          value={editDeckName}
                          onChange={(e) => setEditDeckName(e.target.value)}
                          className="bb-input"
                          style={{ padding: "7px 10px", fontSize: "0.84rem" }}
                        />
                      </div>
                      <div>
                        <label className="bb-label" style={{ fontSize: "0.64rem" }}>
                          Roast Tagline
                        </label>
                        <textarea
                          rows={2}
                          maxLength={160}
                          value={editTagline}
                          onChange={(e) => setEditTagline(e.target.value)}
                          className="bb-textarea"
                          style={{ padding: "7px 10px", fontSize: "0.84rem" }}
                        />
                      </div>
                      <div style={{ display: "flex", gap: 8 }}>
                        <button
                          type="button"
                          disabled={savingEdit}
                          onClick={() => void saveEdit(entry.id)}
                          className="bb-btn-primary"
                          style={{ flex: 1, padding: "8px 10px", fontSize: "0.7rem" }}
                        >
                          {savingEdit ? "SAVING..." : "SAVE"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="bb-btn-secondary"
                          style={{ padding: "8px 10px", fontSize: "0.7rem" }}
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
                      borderTop: "1px solid var(--bb-border-subtle)",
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
                        className="bb-btn-secondary"
                        style={{ padding: "6px 10px", fontSize: "0.68rem" }}
                      >
                        Inspect
                      </button>
                      <button
                        type="button"
                        className="comment-count-pill tabular-nums"
                        data-has-comments={commentCount > 0 ? "true" : "false"}
                        data-testid="card-comment-badge"
                        onClick={() => inspectEntry(entry, { focusComments: true })}
                        aria-label={
                          commentCount > 0
                            ? `View ${commentCount} Table Talk ${commentCount === 1 ? "note" : "notes"} for ${entry.deckName || entry.commanderName}`
                            : `Add Table Talk for ${entry.deckName || entry.commanderName}`
                        }
                      >
                        <span aria-hidden="true">💬</span>
                        <span>{commentCount > 0 ? commentCount : "Roast"}</span>
                      </button>
                    </div>

                    {editable && !isEditing && (
                      <div style={{ display: "flex", gap: 6 }}>
                        <button
                          type="button"
                          onClick={() => startEdit(entry)}
                          className="bb-btn-secondary"
                          style={{ padding: "6px 10px", fontSize: "0.68rem" }}
                        >
                          Edit
                        </button>
                        {!isConfirmingDelete ? (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(entry.id)}
                            className="bb-btn-danger"
                            style={{ padding: "6px 10px", fontSize: "0.68rem" }}
                          >
                            Delete
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={deletingId === entry.id}
                              onClick={() => void executeDelete(entry.id)}
                              className="bb-btn-danger"
                              style={{ padding: "6px 10px", fontSize: "0.68rem" }}
                            >
                              {deletingId === entry.id ? "..." : "Confirm"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="bb-btn-secondary"
                              style={{ padding: "6px 8px", fontSize: "0.68rem" }}
                            >
                              No
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
