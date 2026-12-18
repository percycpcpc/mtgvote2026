"use client";

import React, { useCallback, useEffect, useState } from "react";
import { BOARD_NOTE_MAX_LENGTH, type BoardNoteDTO } from "@/lib/board-notes";
import { formatRelativeCommentTime } from "@/lib/comments";
import type { EntryDTO } from "@/lib/types";

interface BoardNotesResponse {
  notes: BoardNoteDTO[];
  maxLength?: number;
  notebookWritable: boolean;
  viewerCanCreate: boolean;
  viewerIsHost: boolean;
  viewerMemberId: string | null;
}

export function BoardRoastNotebook({
  boardSlug,
  seasonId,
  entryId,
  entries = [],
  variant = "lobby",
  onInspectEntry,
  onRequireSignIn,
}: {
  boardSlug: string;
  seasonId?: string | null;
  entryId?: string | null;
  entries?: EntryDTO[];
  variant?: "lobby" | "modal" | "host";
  onInspectEntry?: (entry: EntryDTO) => void;
  onRequireSignIn?: () => void;
}) {
  const [notes, setNotes] = useState<BoardNoteDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [viewerCanCreate, setViewerCanCreate] = useState(false);
  const [viewerIsHost, setViewerIsHost] = useState(false);
  const [notebookWritable, setNotebookWritable] = useState(true);

  const [draftText, setDraftText] = useState("");
  const [taggedEntryId, setTaggedEntryId] = useState<string>(entryId ?? "");
  const [pinOnCreate, setPinOnCreate] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [busyNoteId, setBusyNoteId] = useState<string | null>(null);

  useEffect(() => {
    setTaggedEntryId(entryId ?? "");
  }, [entryId]);

  const loadNotes = useCallback(async () => {
    if (!boardSlug) return;
    try {
      const qs = new URLSearchParams();
      if (entryId) qs.set("entryId", entryId);
      const url = `/api/b/${encodeURIComponent(boardSlug)}/notes${
        qs.toString() ? `?${qs.toString()}` : ""
      }`;
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) {
        setLoadError("Unable to load Roast Notebook.");
        return;
      }
      const json = (await res.json()) as BoardNotesResponse;
      setNotes(Array.isArray(json.notes) ? json.notes : []);
      setNotebookWritable(Boolean(json.notebookWritable));
      setViewerCanCreate(Boolean(json.viewerCanCreate));
      setViewerIsHost(Boolean(json.viewerIsHost));
      setLoadError(null);
    } catch {
      setLoadError("Network hiccup while loading Roast Notebook.");
    } finally {
      setLoading(false);
    }
  }, [boardSlug, entryId]);

  useEffect(() => {
    setLoading(true);
    void loadNotes();
  }, [loadNotes]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draftText.trim();
    if (!cleaned) {
      setSubmitError("Write a table-lore note before posting.");
      return;
    }
    if (cleaned.length > BOARD_NOTE_MAX_LENGTH) {
      setSubmitError(
        `Roast notebook notes must be ${BOARD_NOTE_MAX_LENGTH} characters or fewer.`
      );
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch(`/api/b/${encodeURIComponent(boardSlug)}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: cleaned,
          entryId: entryId || taggedEntryId || null,
          seasonId: seasonId || null,
          ...(viewerIsHost && pinOnCreate ? { isPinned: true } : {}),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        note?: BoardNoteDTO;
        error?: string;
        message?: string;
      };
      if (!res.ok || !json.note) {
        setSubmitError(json.message || json.error || "Unable to post note.");
        return;
      }
      setDraftText("");
      setPinOnCreate(false);
      if (!entryId) setTaggedEntryId("");
      setNotes((prev) => {
        const next = [json.note!, ...prev.filter((n) => n.id !== json.note!.id)];
        return next.sort(
          (a, b) =>
            Number(b.isPinned) - Number(a.isPinned) ||
            Date.parse(b.createdAt) - Date.parse(a.createdAt)
        );
      });
    } catch {
      setSubmitError("Network error while saving note.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleTogglePin = async (note: BoardNoteDTO) => {
    setBusyNoteId(note.id);
    try {
      const res = await fetch(
        `/api/b/${encodeURIComponent(boardSlug)}/notes/${encodeURIComponent(note.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isPinned: !note.isPinned }),
        }
      );
      const json = (await res.json().catch(() => ({}))) as { note?: BoardNoteDTO };
      if (!res.ok || !json.note) return;
      setNotes((prev) =>
        prev
          .map((item) => (item.id === note.id ? json.note! : item))
          .sort(
            (a, b) =>
              Number(b.isPinned) - Number(a.isPinned) ||
              Date.parse(b.createdAt) - Date.parse(a.createdAt)
          )
      );
    } finally {
      setBusyNoteId(null);
    }
  };

  const handleDelete = async (noteId: string) => {
    setBusyNoteId(noteId);
    try {
      const res = await fetch(
        `/api/b/${encodeURIComponent(boardSlug)}/notes/${encodeURIComponent(noteId)}`,
        { method: "DELETE" }
      );
      if (!res.ok) return;
      setNotes((prev) => prev.filter((item) => item.id !== noteId));
    } finally {
      setBusyNoteId(null);
    }
  };

  const remaining = BOARD_NOTE_MAX_LENGTH - draftText.length;
  const overLimit = remaining < 0;
  const pinnedCount = notes.filter((n) => n.isPinned).length;
  const entryById = new Map(entries.map((e) => [e.id, e]));

  const wrapperClass =
    variant === "modal"
      ? "table-talk-section"
      : variant === "host"
        ? "bb-panel bb-panel--cyan"
        : "bb-panel bb-panel--pink";

  return (
    <section
      className={wrapperClass}
      style={variant === "modal" ? { marginTop: 18 } : { padding: "18px 20px" }}
      aria-label="Pod Roast Notebook"
      data-testid={
        variant === "modal"
          ? "modal-roast-notebook"
          : variant === "host"
            ? "host-roast-notebook"
            : "lobby-roast-notebook"
      }
    >
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          marginBottom: 12,
        }}
      >
        <div>
          <h3
            className="font-display"
            style={{
              margin: 0,
              fontSize: variant === "modal" ? "0.92rem" : "1.02rem",
              color: variant === "modal" ? "var(--bb-lime)" : "var(--bb-ink)",
            }}
          >
            📌 {variant === "modal" ? "DECK ROAST NOTEBOOK" : "POD ROAST NOTEBOOK"} ({notes.length})
          </h3>
          <p
            style={{
              margin: "3px 0 0",
              fontSize: "0.8rem",
              color: "var(--bb-ink-muted)",
            }}
          >
            {variant === "modal"
              ? "Permanent table incidents and pod lore linked to this deck across seasons."
              : "Running log of table incidents, turn-4 crimes, and pod lore. Never exposes sealed votes."}
          </p>
        </div>

        {pinnedCount > 0 && (
          <span
            className="font-display tabular-nums"
            style={{
              fontSize: "0.68rem",
              padding: "3px 8px",
              borderRadius: 2,
              backgroundColor: "var(--bb-surface-deep)",
              border: "1px solid var(--bb-lime)",
              color: "var(--bb-lime)",
            }}
          >
            📌 {pinnedCount} PINNED
          </span>
        )}
      </div>

      {/* Notes Feed */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 8,
          maxHeight: variant === "modal" ? 260 : 420,
          overflowY: "auto",
          marginBottom: 14,
        }}
        data-testid="roast-notebook-feed"
      >
        {loading ? (
          <div
            style={{
              padding: "14px 10px",
              textAlign: "center",
              color: "var(--bb-ink-muted)",
              fontSize: "0.86rem",
            }}
          >
            Loading Roast Notebook...
          </div>
        ) : loadError ? (
          <div style={{ padding: "10px", color: "var(--bb-pink)", fontSize: "0.85rem" }}>
            {loadError}
          </div>
        ) : notes.length === 0 ? (
          <div
            style={{
              padding: "14px 12px",
              borderRadius: 4,
              backgroundColor: "var(--bb-surface-deep)",
              border: "1px dashed var(--bb-border)",
              textAlign: "center",
              color: "var(--bb-ink-muted)",
              fontSize: "0.85rem",
            }}
          >
            No roast notes logged yet. Drop the first table incident below (e.g. &ldquo;Turn 4
            Tooth and Nail into Blightsteel. Salt shaker broken.&rdquo;).
          </div>
        ) : (
          notes.map((note) => {
            const busy = busyNoteId === note.id;
            const matchedEntry = note.entry ? entryById.get(note.entry.id) ?? null : null;
            return (
              <article
                key={note.id}
                data-testid="roast-note-item"
                data-pinned={note.isPinned ? "true" : "false"}
                style={{
                  padding: "10px 12px",
                  borderRadius: 4,
                  backgroundColor: "var(--bb-surface-deep)",
                  border: note.isPinned
                    ? "1.5px solid var(--bb-lime)"
                    : "1px solid var(--bb-border-subtle)",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    marginBottom: 6,
                    fontSize: "0.78rem",
                  }}
                >
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                    {note.isPinned && (
                      <span
                        className="font-display"
                        style={{
                          fontSize: "0.64rem",
                          padding: "2px 6px",
                          borderRadius: 2,
                          backgroundColor: "var(--bb-lime)",
                          color: "var(--bb-ink-dark)",
                        }}
                      >
                        📌 PINNED
                      </span>
                    )}
                    <span className="pilot-chip">
                      <span
                        className="pilot-dot"
                        style={{ backgroundColor: note.author.color }}
                      />
                      {note.author.name}
                      {note.author.kind === "host" ? " (Host)" : ""}
                    </span>
                    {note.entry && variant !== "modal" && (
                      matchedEntry && onInspectEntry ? (
                        <button
                          type="button"
                          onClick={() => onInspectEntry(matchedEntry)}
                          style={{
                            padding: "2px 7px",
                            borderRadius: 2,
                            border: "1px solid var(--bb-cyan)",
                            backgroundColor: "transparent",
                            color: "var(--bb-cyan)",
                            fontSize: "0.72rem",
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          🃏 {note.entry.deckName || note.entry.commanderName} ({note.entry.ownerName})
                        </button>
                      ) : (
                        <span
                          style={{
                            padding: "2px 7px",
                            borderRadius: 2,
                            border: "1px solid var(--bb-border)",
                            color: "var(--bb-cyan)",
                            fontSize: "0.72rem",
                            fontWeight: 700,
                          }}
                        >
                          🃏 {note.entry.deckName || note.entry.commanderName} ({note.entry.ownerName})
                        </span>
                      )
                    )}
                    {note.season && (
                      <span style={{ color: "var(--bb-ink-muted)", fontSize: "0.72rem" }}>
                        S{note.season.number}
                      </span>
                    )}
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <time
                      dateTime={note.createdAt}
                      className="tabular-nums"
                      style={{ color: "var(--bb-ink-muted)", fontSize: "0.72rem" }}
                    >
                      {formatRelativeCommentTime(note.createdAt)}
                    </time>
                    {note.canPin && notebookWritable && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleTogglePin(note)}
                        className="bb-btn-secondary"
                        style={{ padding: "2px 7px", fontSize: "0.66rem" }}
                        data-testid={`pin-note-btn-${note.id}`}
                      >
                        {note.isPinned ? "Unpin" : "Pin"}
                      </button>
                    )}
                    {note.canDelete && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDelete(note.id)}
                        className="bb-btn-danger"
                        style={{ padding: "2px 7px", fontSize: "0.66rem" }}
                        data-testid={`delete-note-btn-${note.id}`}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>

                <p
                  style={{
                    margin: 0,
                    color: "var(--bb-ink)",
                    fontSize: "0.9rem",
                    lineHeight: 1.45,
                    whiteSpace: "pre-wrap",
                    wordBreak: "break-word",
                  }}
                >
                  {note.text}
                </p>
              </article>
            );
          })
        )}
      </div>

      {/* Composer */}
      {!notebookWritable ? (
        <div
          style={{
            fontSize: "0.82rem",
            color: "var(--bb-ink-muted)",
            textAlign: "center",
            padding: "8px 0 2px",
          }}
        >
          This board is currently a read-only archive — adding new roast notes is disabled.
        </div>
      ) : !viewerCanCreate ? (
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            padding: "10px 12px",
            borderRadius: 4,
            backgroundColor: "var(--bb-surface-deep)",
            border: "1px solid var(--bb-border)",
          }}
        >
          <span style={{ fontSize: "0.82rem", color: "var(--bb-ink-soft)" }}>
            Sign in as a pod player (or board host) to log table incidents and roasts.
          </span>
          {onRequireSignIn && (
            <button
              type="button"
              onClick={onRequireSignIn}
              className="bb-btn-secondary"
              style={{ padding: "6px 12px", fontSize: "0.72rem" }}
            >
              Sign in to post →
            </button>
          )}
        </div>
      ) : (
        <form onSubmit={handleSubmit} data-testid="roast-notebook-form">
          {!entryId && entries.length > 0 && (
            <div style={{ marginBottom: 8 }}>
              <label htmlFor={`roast-entry-${variant}`} className="bb-label">
                Tag a Nominated Deck (Optional)
              </label>
              <select
                id={`roast-entry-${variant}`}
                value={taggedEntryId}
                onChange={(e) => setTaggedEntryId(e.target.value)}
                className="bb-select"
                style={{ fontSize: "0.84rem", padding: "7px 10px" }}
              >
                <option value="" style={{ backgroundColor: "#10192e" }}>
                  General pod note (no specific deck)
                </option>
                {entries.map((entry) => (
                  <option
                    key={entry.id}
                    value={entry.id}
                    style={{ backgroundColor: "#10192e" }}
                  >
                    {entry.deckName || entry.commanderName} ({entry.owner.name})
                  </option>
                ))}
              </select>
            </div>
          )}

          <textarea
            rows={variant === "modal" ? 2 : 3}
            maxLength={BOARD_NOTE_MAX_LENGTH}
            value={draftText}
            onChange={(e) => {
              setDraftText(e.target.value);
              if (submitError) setSubmitError(null);
            }}
            placeholder="Turn 4 Tooth and Nail into Blightsteel. Salt shaker broken."
            className="bb-textarea"
            style={{ marginBottom: 8, fontSize: "0.88rem" }}
            data-testid="roast-note-input"
          />

          {submitError && (
            <p
              role="alert"
              style={{
                margin: "0 0 8px",
                color: "var(--bb-pink)",
                fontSize: "0.82rem",
                fontWeight: 600,
              }}
            >
              {submitError}
            </p>
          )}

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
            }}
          >
            <div>
              {viewerIsHost && (
                <label
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: "0.8rem",
                    color: "var(--bb-lime)",
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={pinOnCreate}
                    onChange={(e) => setPinOnCreate(e.target.checked)}
                    data-testid="roast-note-pin-checkbox"
                  />
                  📌 Pin to top of notebook
                </label>
              )}
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span
                className="tabular-nums"
                style={{
                  fontSize: "0.74rem",
                  color: overLimit
                    ? "var(--bb-pink)"
                    : remaining <= 100
                      ? "var(--bb-lime)"
                      : "var(--bb-ink-muted)",
                }}
              >
                {draftText.length} / {BOARD_NOTE_MAX_LENGTH}
              </span>
              <button
                type="submit"
                disabled={submitting || !draftText.trim() || overLimit}
                className="bb-btn-primary"
                style={{ padding: "7px 14px", fontSize: "0.74rem" }}
                data-testid="roast-note-submit-btn"
              >
                {submitting ? "SAVING..." : "LOG ROAST NOTE →"}
              </button>
            </div>
          </div>
        </form>
      )}
    </section>
  );
}
