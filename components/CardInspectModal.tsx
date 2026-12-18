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
import { handleScryfallImageError } from "@/lib/scryfall-urls";
import { useGala } from "./GalaContext";
import { BoardRoastNotebook } from "./BoardRoastNotebook";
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
    bootstrap,
    boardSlug,
    actorId,
    actor,
    canWrite,
    isSeasonClosed,
    buildApiUrl,
    openProfilePicker,
    addToast,
    refreshBootstrap,
    setEntryCommentCount,
  } = useGala();

  const effectiveBoardSlug = boardSlug ?? bootstrap?.board?.slug ?? "2026-jankies";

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

  const [ownCommentIds, setOwnCommentIds] = useState<string[]>([]);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Moderation report state
  const [reportTarget, setReportTarget] = useState<{
    targetType: "entry" | "comment";
    targetId: string;
    label: string;
  } | null>(null);
  const [reportReason, setReportReason] = useState("");
  const [submittingReport, setSubmittingReport] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const reportRef = useRef<{
    target: { targetType: "entry" | "comment"; targetId: string; label: string } | null;
    reason: string;
  }>({ target: null, reason: "" });
  reportRef.current = { target: reportTarget, reason: reportReason };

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

  useEffect(() => {
    setOwnCommentIds(readOwnCommentIds(actorId));
  }, [actorId]);

  useEffect(() => {
    if (!entry || pickerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [entry, pickerOpen, onClose]);

  const entryId = entry?.id ?? null;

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
      setReportTarget(null);
      setReportReason("");
      setReportError(null);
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
    setReportTarget(null);
    setReportReason("");
    setReportError(null);

    const load = async () => {
      try {
        const res = await fetch(
          buildApiUrl(`/api/entries/${encodeURIComponent(entryId)}/comments`),
          { cache: "no-store" }
        );
        if (seq !== fetchSeqRef.current) return;
        if (!res.ok) {
          setLoadError("Could not load Table Talk right now.");
          return;
        }
        const json = (await res.json()) as { comments?: DeckCommentDTO[] };
        if (seq !== fetchSeqRef.current) return;
        const list = Array.isArray(json.comments) ? json.comments : [];
        setComments(list);
        setEntryCommentCount(entryId, list.length);
      } catch {
        if (seq === fetchSeqRef.current) {
          setLoadError("Network hiccup while loading Table Talk.");
        }
      } finally {
        if (seq === fetchSeqRef.current) {
          setLoadingComments(false);
        }
      }
    };

    void load();
  }, [entryId, buildApiUrl, setEntryCommentCount]);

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
          `Keep Table Talk to ${DECK_COMMENT_MAX_LENGTH} characters or fewer.`
        );
        return;
      }

      setSubmitting(true);
      setSubmitError(null);
      try {
        const res = await fetch(
          buildApiUrl(`/api/entries/${encodeURIComponent(targetEntryId)}/comments`),
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              kind,
              isAnonymous,
              content: trimmed,
            }),
          }
        );

        const json = (await res.json()) as {
          comment?: DeckCommentDTO;
          error?: string;
          message?: string;
        };

        if (!res.ok || !json.comment) {
          setSubmitError(
            json.message || json.error || "Could not post your note. Please retry."
          );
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
    [activeFilter, addToast, buildApiUrl, refreshBootstrap, setEntryCommentCount]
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
        `Keep Table Talk to ${DECK_COMMENT_MAX_LENGTH} characters or fewer.`
      );
      return;
    }
    setSubmitError(null);

    if (!actorId) {
      openProfilePicker({
        title: "Who's leaving Table Talk?",
        subtitle: draftAnonymous
          ? "Pick your name so admins can keep the table civil — your note will still show as Anonymous."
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
        buildApiUrl(`/api/entries/${encodeURIComponent(comment.entryId)}/comments`),
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            commentId: comment.id,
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

  const executeReport = useCallback(async () => {
    const current = reportRef.current;
    if (!current.target) return;
    const trimmed = current.reason.trim();
    if (trimmed.length < 3) {
      setReportError("Enter a brief reason (at least 3 characters).");
      return;
    }

    setSubmittingReport(true);
    setReportError(null);
    try {
      const res = await fetch(
        `/api/b/${encodeURIComponent(effectiveBoardSlug)}/report`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            targetType: current.target.targetType,
            targetId: current.target.targetId,
            reason: trimmed,
          }),
        }
      );
      const json = (await res.json()) as {
        ok?: boolean;
        alreadyReported?: boolean;
        error?: string;
        message?: string;
      };
      if (!res.ok) {
        setReportError(json.message || json.error || "Unable to submit report.");
        return;
      }
      setReportTarget(null);
      setReportReason("");
      setReportError(null);
      addToast(
        json.alreadyReported
          ? "You already reported this item — the board host has it queued."
          : "Report sent to the board host for review.",
        "info"
      );
    } catch {
      setReportError("Network error while sending report. Please retry.");
    } finally {
      setSubmittingReport(false);
    }
  }, [addToast, effectiveBoardSlug]);

  const handleReportSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportTarget) return;
    if (reportReason.trim().length < 3) {
      setReportError("Enter a brief reason (at least 3 characters).");
      return;
    }
    setReportError(null);
    if (!actorId) {
      openProfilePicker({
        title: "Verify your player badge to report",
        subtitle: "Claim your seat so the host can prevent spam reports.",
        onSuccess: () => {
          void executeReport();
        },
      });
      return;
    }
    void executeReport();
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
          transition={{ duration: 0.14 }}
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label={`Inspect ${entry.deckName || entry.commanderName}`}
        >
          <motion.div
            className="card-inspect-panel"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.15, ease: "easeOut" }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Dossier Header */}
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
                <div className="bb-eyebrow" style={{ marginBottom: 4 }}>
                  DECK DOSSIER
                </div>
                <h2
                  className="font-display"
                  style={{
                    margin: 0,
                    fontSize: "clamp(1.25rem, 2.5vw, 1.55rem)",
                    color: "var(--bb-ink)",
                    lineHeight: 1.14,
                    wordBreak: "break-word",
                  }}
                >
                  {entry.deckName || entry.commanderName}
                </h2>
                {entry.deckName && (
                  <div
                    style={{
                      marginTop: 4,
                      fontSize: "0.88rem",
                      color: "var(--bb-cyan)",
                      fontWeight: 600,
                    }}
                  >
                    Commander: {entry.commanderName}
                  </div>
                )}
              </div>
              <div style={{ display: "flex", gap: 8, flexShrink: 0, alignItems: "center" }}>
                <button
                  type="button"
                  data-testid="report-entry-btn"
                  onClick={() => {
                    setReportError(null);
                    setReportTarget((prev) =>
                      prev?.targetType === "entry" && prev.targetId === entry.id
                        ? null
                        : {
                            targetType: "entry",
                            targetId: entry.id,
                            label: entry.deckName || entry.commanderName,
                          }
                    );
                  }}
                  className="bb-btn-danger"
                  style={{ padding: "6px 10px", fontSize: "0.7rem" }}
                >
                  ⚑ REPORT
                </button>
                <button
                  type="button"
                  aria-label="Close inspection modal"
                  onClick={onClose}
                  className="bb-btn-secondary"
                  style={{ padding: "6px 11px", fontSize: "0.72rem", flexShrink: 0 }}
                >
                  Close ×
                </button>
              </div>
            </div>

            {reportTarget && (
              <form
                onSubmit={handleReportSubmit}
                data-testid="report-form"
                style={{
                  marginBottom: 16,
                  padding: "12px 14px",
                  borderRadius: 4,
                  backgroundColor: "#261224",
                  border: "2px solid var(--bb-pink)",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    marginBottom: 8,
                  }}
                >
                  <strong
                    className="font-display"
                    style={{ fontSize: "0.76rem", color: "var(--bb-pink)" }}
                  >
                    ⚑ REPORT {reportTarget.targetType === "entry" ? "DECK" : "TABLE TALK"}: {reportTarget.label}
                  </strong>
                  <button
                    type="button"
                    onClick={() => {
                      setReportTarget(null);
                      setReportError(null);
                    }}
                    className="bb-btn-secondary"
                    style={{ padding: "3px 8px", fontSize: "0.66rem" }}
                  >
                    Cancel
                  </button>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
                  {[
                    "Inappropriate or offensive content",
                    "Duplicate or spam submission",
                    "Wrong pilot / impersonation",
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setReportReason(preset);
                        setReportError(null);
                      }}
                      className="bb-btn-secondary"
                      style={{
                        padding: "4px 8px",
                        fontSize: "0.68rem",
                        borderColor:
                          reportReason === preset ? "var(--bb-pink)" : undefined,
                      }}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <textarea
                  rows={2}
                  maxLength={400}
                  value={reportReason}
                  onChange={(e) => {
                    setReportReason(e.target.value);
                    if (reportError) setReportError(null);
                  }}
                  placeholder="Describe why the board host should review this..."
                  className="bb-textarea"
                  style={{ marginBottom: 8, fontSize: "0.84rem" }}
                  data-testid="report-reason-input"
                />
                {reportError && (
                  <p
                    role="alert"
                    style={{
                      margin: "0 0 8px",
                      color: "var(--bb-pink)",
                      fontSize: "0.8rem",
                      fontWeight: 600,
                    }}
                  >
                    {reportError}
                  </p>
                )}
                <div style={{ display: "flex", justifyContent: "flex-end" }}>
                  <button
                    type="submit"
                    disabled={submittingReport || reportReason.trim().length < 3}
                    className="bb-btn-danger"
                    style={{ padding: "6px 14px", fontSize: "0.72rem" }}
                    data-testid="submit-report-btn"
                  >
                    {submittingReport ? "SENDING REPORT..." : "SUBMIT REPORT"}
                  </button>
                </div>
              </form>
            )}

            {/* Dossier Grid */}
            <div className="card-inspect-grid">
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <img
                  key={entry.id}
                  src={entry.displayImageUrl || entry.imageUrl}
                  alt={entry.commanderName}
                  onError={(e) =>
                    handleScryfallImageError(
                      e.currentTarget,
                      "display",
                      entry.imageUrl
                    )
                  }
                  style={{
                    width: "min(278px, 100%)",
                    borderRadius: 6,
                    border: "2px solid var(--bb-cyan)",
                    boxShadow: "4px 4px 0 var(--bb-pink)",
                  }}
                />
                <div className="scryfall-art-credit">
                  Card image &amp; artist credit: Scryfall / WotC
                </div>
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
                      style={{ backgroundColor: entry.owner.color }}
                    />
                    PILOT: {entry.owner.name}
                  </span>
                  <span className="pilot-chip">
                    NOMINATED BY: {entry.submittedBy.name}
                  </span>
                  <ManaPipBadges colors={entry.colors} size={20} />
                </div>

                {entry.tagline ? (
                  <blockquote
                    style={{
                      margin: "0 0 16px",
                      padding: "11px 14px",
                      borderLeft: "4px solid var(--bb-pink)",
                      backgroundColor: "var(--bb-surface-deep)",
                      color: "var(--bb-ink)",
                      fontSize: "0.96rem",
                      lineHeight: 1.45,
                    }}
                  >
                    &ldquo;{entry.tagline}&rdquo;
                  </blockquote>
                ) : (
                  <p
                    style={{
                      margin: "0 0 16px",
                      color: "var(--bb-ink-muted)",
                      fontSize: "0.88rem",
                    }}
                  >
                    No roast tagline submitted for this commander yet.
                  </p>
                )}

                <DecoDivider label="BRACKET TALLY" />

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
                          backgroundColor: "var(--bb-surface-deep)",
                          border: "1px solid var(--bb-lime)",
                          borderRadius: 2,
                          textAlign: "center",
                        }}
                      >
                        <div
                          className="tabular-nums font-display"
                          style={{ fontSize: "1.3rem", color: "var(--bb-lime)" }}
                        >
                          {overall.totalScore}
                        </div>
                        <div style={{ fontSize: "0.68rem", color: "var(--bb-ink-muted)", fontWeight: 700 }}>
                          TOTAL PTS
                        </div>
                      </div>
                      <div
                        style={{
                          padding: "10px 8px",
                          backgroundColor: "var(--bb-surface-deep)",
                          border: "1px solid var(--bb-cyan)",
                          borderRadius: 2,
                          textAlign: "center",
                        }}
                      >
                        <div
                          className="tabular-nums font-display"
                          style={{ fontSize: "1.3rem", color: "var(--bb-cyan)" }}
                        >
                          {overall.podiumPoints}
                        </div>
                        <div style={{ fontSize: "0.68rem", color: "var(--bb-ink-muted)", fontWeight: 700 }}>
                          PODIUM PTS
                        </div>
                      </div>
                      <div
                        style={{
                          padding: "10px 8px",
                          backgroundColor: "var(--bb-surface-deep)",
                          border: "1px solid var(--bb-pink)",
                          borderRadius: 2,
                          textAlign: "center",
                        }}
                      >
                        <div
                          className="tabular-nums font-display"
                          style={{ fontSize: "1.3rem", color: "var(--bb-pink)" }}
                        >
                          🧂 {overall.upvoteCount}
                        </div>
                        <div style={{ fontSize: "0.68rem", color: "var(--bb-ink-muted)", fontWeight: 700 }}>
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
                            borderRadius: 2,
                            backgroundColor: "var(--bb-surface-deep)",
                            border: "1px solid var(--bb-border-subtle)",
                            fontSize: "0.84rem",
                          }}
                        >
                          <span style={{ color: "var(--bb-ink)" }}>
                            <strong style={{ color: "var(--bb-cyan)" }}>
                              #{item.position}
                            </strong>{" "}
                            {item.awardTitle}
                          </span>
                          <span
                            className="tabular-nums"
                            style={{
                              color: "var(--bb-lime)",
                              fontWeight: 700,
                              whiteSpace: "nowrap",
                            }}
                          >
                            {item.totalScore} pts{" "}
                            <span style={{ color: "var(--bb-pink)", fontWeight: 600 }}>
                              ({item.podiumPoints}p + 🧂{item.upvoteCount})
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
                      color: "var(--bb-ink-muted)",
                      fontSize: "0.86rem",
                      textAlign: "center",
                    }}
                  >
                    🔒 Public tallies stay locked until this deck hits 3 distinct voters
                    in a category.
                  </p>
                )}
              </div>
            </div>

            {/* TABLE TALK SECTION */}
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

              {/* Filter Tabs */}
              <div
                className="table-talk-tabs"
                role="tablist"
                aria-label="Filter Table Talk by type"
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

              {/* Comment Feed */}
              <div
                ref={feedRef}
                className="table-talk-feed"
                data-testid="table-talk-feed"
              >
                {loadingComments ? (
                  <div className="table-talk-empty">Loading Table Talk...</div>
                ) : loadError ? (
                  <div className="table-talk-empty" style={{ color: "var(--bb-pink)" }}>
                    {loadError}
                  </div>
                ) : comments.length === 0 ? (
                  <div className="table-talk-empty">
                    No Table Talk yet. Be the first to drop a roast or a war story.
                  </div>
                ) : filteredComments.length === 0 ? (
                  <div className="table-talk-empty">
                    No{" "}
                    {DECK_COMMENT_KIND_META[activeFilter as DeckCommentKind].label.toLowerCase()}
                    s logged for this deck yet.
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
                        data-kind={item.kind}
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
                                  style={{ backgroundColor: item.author.color }}
                                />
                                {item.author.name}
                              </span>
                            ) : (
                              <span className="table-talk-author table-talk-author--anon">
                                Former Player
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

                            {!own && (
                              <button
                                type="button"
                                className="table-talk-delete-btn"
                                data-testid="report-comment-btn"
                                onClick={() => {
                                  setReportError(null);
                                  setReportTarget({
                                    targetType: "comment",
                                    targetId: item.id,
                                    label: item.content.slice(0, 48),
                                  });
                                }}
                              >
                                Report
                              </button>
                            )}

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
              {!canWrite ? (
                <div className="table-talk-empty" style={{ marginTop: 12 }}>
                  {isSeasonClosed
                    ? "This season is closed and crowned — Table Talk is archived read-only."
                    : "This board is currently read-only — posting Table Talk is disabled."}
                </div>
              ) : (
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
                      fontSize: "0.82rem",
                      color: "var(--bb-pink)",
                      fontWeight: 600,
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
                          fontSize: "0.82rem",
                          fontWeight: 700,
                          color: draftAnonymous ? "var(--bb-pink)" : "var(--bb-ink)",
                          lineHeight: 1.25,
                        }}
                      >
                        🎭 Post anonymously
                      </span>
                      <span
                        style={{
                          display: "block",
                          fontSize: "0.7rem",
                          color: "var(--bb-ink-muted)",
                          lineHeight: 1.3,
                          marginTop: 2,
                        }}
                      >
                        Hides your name from the table. Hosts can see your name.
                      </span>
                    </span>
                  </button>

                  <div className="table-talk-submit-row">
                    <span
                      className="tabular-nums"
                      style={{
                        fontSize: "0.74rem",
                        color: charCountOver
                          ? "var(--bb-pink)"
                          : remainingChars <= 50
                            ? "var(--bb-lime)"
                            : "var(--bb-ink-muted)",
                      }}
                    >
                      {draftContent.length} / {DECK_COMMENT_MAX_LENGTH}
                    </span>
                    <button
                      type="submit"
                      disabled={submitting || !draftContent.trim() || charCountOver}
                      className="bb-btn-primary"
                      style={{ padding: "8px 16px", fontSize: "0.74rem" }}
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
              )}
            </section>

            {/* ROAST NOTEBOOK FOR THIS DECK */}
            <BoardRoastNotebook
              boardSlug={effectiveBoardSlug}
              seasonId={bootstrap?.season?.id ?? null}
              entryId={entry.id}
              variant="modal"
              onRequireSignIn={() => openProfilePicker()}
            />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
