"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  DECK_COMMENT_KIND_META,
  DECK_COMMENT_KINDS,
  DECK_COMMENT_MAX_LENGTH,
  formatRelativeCommentTime,
} from "@/lib/comments";
import type {
  DeckCommentDTO,
  DeckCommentKind,
  EntryDTO,
  OverallStandingDTO,
} from "@/lib/types";
import { useGala } from "./GalaContext";
import { DecoDivider, ManaPipBadges } from "./Ornaments";

const OWN_COMMENTS_STORAGE_KEY = "jankies_own_comments_v1";

function readOwnCommentIds(actorId: string | null): string[] {
  if (!actorId || typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(OWN_COMMENTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Record<string, string[]>;
    const list = parsed?.[actorId];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function recordOwnCommentId(actorId: string, commentId: string): string[] {
  if (typeof window === "undefined") return [commentId];
  try {
    const raw = window.localStorage.getItem(OWN_COMMENTS_STORAGE_KEY);
    const parsed = (raw ? JSON.parse(raw) : {}) as Record<string, string[]>;
    const existing = Array.isArray(parsed[actorId]) ? parsed[actorId] : [];
    const next = Array.from(new Set([commentId, ...existing])).slice(0, 200);
    parsed[actorId] = next;
    window.localStorage.setItem(OWN_COMMENTS_STORAGE_KEY, JSON.stringify(parsed));
    return next;
  } catch {
    return [commentId];
  }
}

function removeOwnCommentId(actorId: string, commentId: string): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(OWN_COMMENTS_STORAGE_KEY);
    const parsed = (raw ? JSON.parse(raw) : {}) as Record<string, string[]>;
    const existing = Array.isArray(parsed[actorId]) ? parsed[actorId] : [];
    const next = existing.filter((id) => id !== commentId);
    parsed[actorId] = next;
    window.localStorage.setItem(OWN_COMMENTS_STORAGE_KEY, JSON.stringify(parsed));
    return next;
  } catch {
    return [];
  }
}

export function CardInspectModal({
  entry,
  overall,
  focusComments = false,
  focusToken = 0,
  pickerOpen = false,
  onClose,
}: {
  entry: EntryDTO | null;
  overall: OverallStandingDTO | null;
  focusComments?: boolean;
  focusToken?: number;
  pickerOpen?: boolean;
  onClose: () => void;
}) {
  const {
    actorId,
    actor,
    openProfilePicker,
    addToast,
    refreshBootstrap,
    setEntryCommentCount,
  } = useGala();

  const [comments, setComments] = useState<DeckCommentDTO[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<"all" | DeckCommentKind>("all");

  // Composer state (preserved across guest identity-picker flow)
  const [draftKind, setDraftKind] = useState<DeckCommentKind>("comment");
  const [draftContent, setDraftContent] = useState("");
  const [draftAnonymous, setDraftAnonymous] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Own comment IDs tracked locally so anonymous authors can delete their own posts
  const [ownCommentIds, setOwnCommentIds] = useState<string[]>([]);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const tableTalkRef = useRef<HTMLElement | null>(null);
  const feedRef = useRef<HTMLDivElement | null>(null);
  const fetchSeqRef = useRef(0);
  const entryIdRef = useRef<string | null>(null);
  const draftRef = useRef({
    kind: draftKind,
    content: draftContent,
    isAnonymous: draftAnonymous,
  });

  entryIdRef.current = entry?.id ?? null;
  draftRef.current = {
    kind: draftKind,
    content: draftContent,
    isAnonymous: draftAnonymous,
  };

  // Sync own comment IDs from localStorage when actor changes
  useEffect(() => {
    setOwnCommentIds(readOwnCommentIds(actorId));
  }, [actorId]);

  // Escape closes inspect modal only when ProfilePickerModal is NOT open on top of it
  useEffect(() => {
    if (!entry || pickerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [entry, pickerOpen, onClose]);

  const entryId = entry?.id ?? null;

  // Load comments whenever the inspected entry changes
  useEffect(() => {
    if (!entryId) {
      setComments([]);
      setLoadError(null);
      setLoadingComments(false);
      setActiveFilter("all");
      setDraftKind("comment");
      setDraftContent("");
      setDraftAnonymous(false);
      setSubmitError(null);
      setConfirmDeleteId(null);
      return;
    }

    const seq = ++fetchSeqRef.current;
    setComments([]);
    setLoadError(null);
    setLoadingComments(true);
    setActiveFilter("all");
    setDraftKind("comment");
    setDraftContent("");
    setDraftAnonymous(false);
    setSubmitError(null);
    setConfirmDeleteId(null);

    const load = async () => {
      try {
        const res = await fetch(
          `/api/entries/${encodeURIComponent(entryId)}/comments`,
          { cache: "no-store" }
        );
        if (seq !== fetchSeqRef.current) return;
        if (!res.ok) {
          setLoadError("Could not load table talk right now.");
          return;
        }
        const json = (await res.json()) as { comments?: DeckCommentDTO[] };
        if (seq !== fetchSeqRef.current) return;
        const list = Array.isArray(json.comments) ? json.comments : [];
        setComments(list);
        setEntryCommentCount(entryId, list.length);
      } catch {
        if (seq === fetchSeqRef.current) {
          setLoadError("Network hiccup while loading table talk.");
        }
      } finally {
        if (seq === fetchSeqRef.current) {
          setLoadingComments(false);
        }
      }
    };

    void load();
  }, [entryId, setEntryCommentCount]);

  // Scroll to Table Talk section when opened via the card comment badge
  useEffect(() => {
    if (!entryId || !focusComments) return;
    const timer = window.setTimeout(() => {
      tableTalkRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 90);
    return () => window.clearTimeout(timer);
  }, [entryId, focusComments, focusToken]);

  const counts = useMemo(() => {
    let comment = 0;
    let funny = 0;
    let memorable = 0;
    for (const item of comments) {
      if (item.kind === "funny") funny += 1;
      else if (item.kind === "memorable") memorable += 1;
      else comment += 1;
    }
    return {
      all: comments.length,
      comment,
      funny,
      memorable,
    };
  }, [comments]);

  const filteredComments = useMemo(() => {
    if (activeFilter === "all") return comments;
    return comments.filter((c) => c.kind === activeFilter);
  }, [comments, activeFilter]);

  const isOwnComment = useCallback(
    (c: DeckCommentDTO): boolean => {
      if (!actorId) return false;
      if (ownCommentIds.includes(c.id)) return true;
      if (!c.isAnonymous && actor && c.author && c.author.name === actor.name) {
        return true;
      }
      return false;
    },
    [actorId, actor, ownCommentIds]
  );

  const executePost = useCallback(
    async (resolvedActorId: string) => {
      const targetEntryId = entryIdRef.current;
      if (!targetEntryId) return;

      const { kind, content, isAnonymous } = draftRef.current;
      const trimmed = content.trim();
      if (!trimmed) {
        setSubmitError("Write something before posting.");
        return;
      }
      if (trimmed.length > DECK_COMMENT_MAX_LENGTH) {
        setSubmitError(
          `Keep table talk to ${DECK_COMMENT_MAX_LENGTH} characters or fewer.`
        );
        return;
      }

      setSubmitting(true);
      setSubmitError(null);
      try {
        const res = await fetch(
          `/api/entries/${encodeURIComponent(targetEntryId)}/comments`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              actorId: resolvedActorId,
              kind,
              isAnonymous,
              content: trimmed,
            }),
          }
        );

        const json = (await res.json()) as {
          comment?: DeckCommentDTO;
          error?: string;
        };

        if (!res.ok || !json.comment) {
          setSubmitError(json.error || "Could not post your note. Please retry.");
          return;
        }

        const created = json.comment;
        const nextOwn = recordOwnCommentId(resolvedActorId, created.id);
        setOwnCommentIds(nextOwn);

        if (entryIdRef.current === targetEntryId) {
          setComments((prev) => {
            const nextList = [created, ...prev];
            setEntryCommentCount(targetEntryId, nextList.length);
            return nextList;
          });
          setDraftContent("");
          setSubmitError(null);
          if (activeFilter !== "all" && activeFilter !== created.kind) {
            setActiveFilter("all");
          }
          window.requestAnimationFrame(() => {
            if (feedRef.current) {
              feedRef.current.scrollTop = 0;
            }
          });
        }

        addToast(
          created.isAnonymous
            ? "Anonymous note added to Table Talk."
            : "Added to Table Talk.",
          "success"
        );
        void refreshBootstrap();
      } catch {
        setSubmitError("Network hiccup while posting. Your draft is still here.");
      } finally {
        setSubmitting(false);
      }
    },
    [activeFilter, addToast, refreshBootstrap, setEntryCommentCount]
  );

  const handleComposerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftContent.trim();
    if (!trimmed) {
      setSubmitError("Write something before posting.");
      return;
    }
    if (trimmed.length > DECK_COMMENT_MAX_LENGTH) {
      setSubmitError(
        `Keep table talk to ${DECK_COMMENT_MAX_LENGTH} characters or fewer.`
      );
      return;
    }
    setSubmitError(null);

    if (!actorId) {
      openProfilePicker({
        title: "Who's leaving table talk?",
        subtitle: draftAnonymous
          ? "Pick your name so the Committee can keep the table civil — your note will still show as Anonymous."
          : "Pick your name to post your note. Your draft will be submitted automatically.",
        onSuccess: (member) => {
          void executePost(member.id);
        },
      });
      return;
    }

    void executePost(actorId);
  };

  const handleDeleteComment = async (comment: DeckCommentDTO) => {
    if (!actorId) return;
    setDeletingId(comment.id);
    try {
      const res = await fetch(
        `/api/entries/${encodeURIComponent(comment.entryId)}/comments`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            commentId: comment.id,
            actorId,
          }),
        }
      );
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        addToast(json.error || "Unable to delete note.", "error");
        return;
      }

      setConfirmDeleteId(null);
      setOwnCommentIds(removeOwnCommentId(actorId, comment.id));
      setComments((prev) => {
        const nextList = prev.filter((item) => item.id !== comment.id);
        setEntryCommentCount(comment.entryId, nextList.length);
        return nextList;
      });
      addToast("Note removed from Table Talk.", "info");
      void refreshBootstrap();
    } catch {
      addToast("Network error while deleting note.", "error");
    } finally {
      setDeletingId(null);
    }
  };

  const kindMeta = DECK_COMMENT_KIND_META[draftKind];
  const remainingChars = DECK_COMMENT_MAX_LENGTH - draftContent.length;
  const charCountOver = remainingChars < 0;

  return (
    <AnimatePresence>
      {entry && (
        <motion.div
          className="modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label={`Inspect ${entry.deckName || entry.commanderName}`}
        >
          <motion.div
            className="jankies-plaque card-inspect-panel"
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 10 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Existing Dossier Header */}
            <div
              style={{
                display: "flex",
                alignItems: "flex-start",
                justifyContent: "space-between",
                gap: 12,
                marginBottom: 16,
              }}
            >
              <div style={{ minWidth: 0 }}>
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
                    fontSize: "1.5rem",
                    color: "var(--ink-ivory)",
                    lineHeight: 1.2,
                    wordBreak: "break-word",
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
                style={{ padding: "6px 12px", fontSize: "0.75rem", flexShrink: 0 }}
              >
                CLOSE ×
              </button>
            </div>

            {/* Existing Dossier Grid */}
            <div className="card-inspect-grid">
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

              <div style={{ minWidth: 0 }}>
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
                      style={{
                        backgroundColor: entry.owner.color,
                        color: entry.owner.color,
                      }}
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
                    🔒 Public tallies for this deck remain sealed in the vault until it
                    reaches 3 votes in a category.
                  </p>
                )}
              </div>
            </div>

            {/* TABLE TALK & CONFESSIONS SECTION */}
            <section
              ref={tableTalkRef}
              className="table-talk-section"
              aria-label="Table Talk"
              data-testid="table-talk-section"
            >
              <div className="table-talk-header">
                <h3 className="table-talk-title">TABLE TALK</h3>
                <p className="table-talk-sub">
                  Roasts, funny moments, and war stories for this deck
                </p>
              </div>

              {/* Filter Tabs with Live Counts */}
              <div
                className="table-talk-tabs"
                role="tablist"
                aria-label="Filter table talk by type"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeFilter === "all"}
                  data-active={activeFilter === "all" ? "true" : "false"}
                  className="table-talk-tab tabular-nums"
                  onClick={() => setActiveFilter("all")}
                >
                  All ({counts.all})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeFilter === "comment"}
                  data-active={activeFilter === "comment" ? "true" : "false"}
                  className="table-talk-tab tabular-nums"
                  onClick={() => setActiveFilter("comment")}
                >
                  💬 Comments{counts.comment > 0 ? ` (${counts.comment})` : ""}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeFilter === "funny"}
                  data-active={activeFilter === "funny" ? "true" : "false"}
                  className="table-talk-tab tabular-nums"
                  onClick={() => setActiveFilter("funny")}
                >
                  😂 Funny{counts.funny > 0 ? ` (${counts.funny})` : ""}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeFilter === "memorable"}
                  data-active={activeFilter === "memorable" ? "true" : "false"}
                  className="table-talk-tab tabular-nums"
                  onClick={() => setActiveFilter("memorable")}
                >
                  🏆 Memorable{counts.memorable > 0 ? ` (${counts.memorable})` : ""}
                </button>
              </div>

              {/* Scrollable Comment Feed */}
              <div
                ref={feedRef}
                className="table-talk-feed"
                data-testid="table-talk-feed"
              >
                {loadingComments ? (
                  <div className="table-talk-empty">Loading table talk...</div>
                ) : loadError ? (
                  <div className="table-talk-empty" style={{ color: "#fda4af" }}>
                    {loadError}
                  </div>
                ) : comments.length === 0 ? (
                  <div className="table-talk-empty">
                    No table talk yet. Be the first to leave a roast or a war story.
                  </div>
                ) : filteredComments.length === 0 ? (
                  <div className="table-talk-empty">
                    No {DECK_COMMENT_KIND_META[activeFilter as DeckCommentKind].label.toLowerCase()}s
                    logged for this deck yet.
                  </div>
                ) : (
                  filteredComments.map((item) => {
                    const meta = DECK_COMMENT_KIND_META[item.kind];
                    const own = isOwnComment(item);
                    const confirming = confirmDeleteId === item.id;
                    const isDeleting = deletingId === item.id;

                    return (
                      <article
                        key={item.id}
                        className="table-talk-item"
                        data-testid="table-talk-item"
                      >
                        <div className="table-talk-item-meta">
                          <div className="table-talk-item-left">
                            {item.isAnonymous ? (
                              <span className="table-talk-author table-talk-author--anon">
                                <span aria-hidden="true">🎭</span> Anonymous
                              </span>
                            ) : item.author ? (
                              <span className="table-talk-author">
                                <span
                                  className="pilot-dot"
                                  style={{
                                    backgroundColor: item.author.color,
                                    color: item.author.color,
                                  }}
                                />
                                {item.author.name}
                              </span>
                            ) : (
                              <span className="table-talk-author table-talk-author--anon">
                                Former Guest
                              </span>
                            )}

                            <span
                              className="table-talk-kind-badge"
                              data-kind={item.kind}
                            >
                              <span aria-hidden="true">{meta.icon}</span>
                              {meta.shortLabel}
                            </span>
                          </div>

                          <div className="table-talk-item-right">
                            <time
                              dateTime={item.createdAt}
                              title={new Date(item.createdAt).toLocaleString()}
                              className="tabular-nums"
                            >
                              {formatRelativeCommentTime(item.createdAt)}
                            </time>

                            {own &&
                              (!confirming ? (
                                <button
                                  type="button"
                                  className="table-talk-delete-btn"
                                  onClick={() => setConfirmDeleteId(item.id)}
                                >
                                  Delete
                                </button>
                              ) : (
                                <span
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 4,
                                  }}
                                >
                                  <button
                                    type="button"
                                    disabled={isDeleting}
                                    className="table-talk-delete-confirm"
                                    onClick={() => void handleDeleteComment(item)}
                                  >
                                    {isDeleting ? "..." : "Confirm"}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isDeleting}
                                    className="table-talk-delete-btn"
                                    onClick={() => setConfirmDeleteId(null)}
                                  >
                                    Cancel
                                  </button>
                                </span>
                              ))}
                          </div>
                        </div>

                        <p className="table-talk-body">{item.content}</p>
                      </article>
                    );
                  })
                )}
              </div>

              {/* Composer */}
              <form
                onSubmit={handleComposerSubmit}
                className="table-talk-composer"
                data-testid="table-talk-composer"
              >
                <div
                  className="table-talk-kind-row"
                  role="group"
                  aria-label="Note type"
                >
                  {DECK_COMMENT_KINDS.map((kind) => {
                    const meta = DECK_COMMENT_KIND_META[kind];
                    const active = draftKind === kind;
                    return (
                      <button
                        key={kind}
                        type="button"
                        aria-pressed={active}
                        data-active={active ? "true" : "false"}
                        className="table-talk-kind-pill"
                        onClick={() => setDraftKind(kind)}
                      >
                        <span aria-hidden="true">{meta.icon}</span>
                        {meta.label}
                      </button>
                    );
                  })}
                </div>

                <div className="table-talk-textarea-wrap">
                  <label htmlFor="table-talk-input" className="sr-only">
                    Something you want to say to this deck
                  </label>
                  <textarea
                    id="table-talk-input"
                    rows={3}
                    maxLength={DECK_COMMENT_MAX_LENGTH}
                    value={draftContent}
                    onChange={(e) => {
                      setDraftContent(e.target.value);
                      if (submitError) setSubmitError(null);
                    }}
                    placeholder={kindMeta.placeholder}
                    className="table-talk-textarea"
                  />
                </div>

                {submitError && (
                  <p
                    role="alert"
                    style={{
                      margin: 0,
                      fontSize: "0.8rem",
                      color: "#fda4af",
                    }}
                  >
                    {submitError}
                  </p>
                )}

                <div className="table-talk-composer-footer">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={draftAnonymous}
                    onClick={() => setDraftAnonymous((v) => !v)}
                    className="table-talk-anon-toggle"
                    data-testid="table-talk-anon-toggle"
                  >
                    <span className="table-talk-switch-track" aria-hidden="true">
                      <span className="table-talk-switch-thumb" />
                    </span>
                    <span style={{ minWidth: 0 }}>
                      <span
                        style={{
                          display: "block",
                          fontSize: "0.8rem",
                          fontWeight: 600,
                          color: draftAnonymous
                            ? "var(--gold-pale)"
                            : "var(--ink-ivory)",
                          lineHeight: 1.25,
                        }}
                      >
                        🎭 Post anonymously
                      </span>
                      <span
                        style={{
                          display: "block",
                          fontSize: "0.7rem",
                          color: "var(--ink-muted)",
                          lineHeight: 1.3,
                          marginTop: 2,
                        }}
                      >
                        Hides your name from the table. The Committee can still audit.
                      </span>
                    </span>
                  </button>

                  <div className="table-talk-submit-row">
                    <span
                      className="tabular-nums"
                      style={{
                        fontSize: "0.74rem",
                        color: charCountOver
                          ? "#fda4af"
                          : remainingChars <= 50
                            ? "var(--gold-champagne)"
                            : "var(--ink-muted)",
                      }}
                    >
                      {draftContent.length} / {DECK_COMMENT_MAX_LENGTH}
                    </span>
                    <button
                      type="submit"
                      disabled={submitting || !draftContent.trim() || charCountOver}
                      className="btn-gold-foil"
                      style={{
                        padding: "9px 16px",
                        fontSize: "0.76rem",
                        letterSpacing: "0.08em",
                      }}
                    >
                      {submitting
                        ? draftKind === "comment"
                          ? "Posting..."
                          : "Logging..."
                        : kindMeta.submitLabel}
                    </button>
                  </div>
                </div>
              </form>
            </section>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
