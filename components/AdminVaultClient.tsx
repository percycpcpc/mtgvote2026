"use client";

import React, { useCallback, useEffect, useState } from "react";
import { DECK_COMMENT_KIND_META, formatRelativeCommentTime } from "@/lib/comments";
import type {
  AdminDeckCommentDTO,
  AwardDTO,
  EntryDTO,
  MemberDTO,
} from "@/lib/types";
import { useGala } from "./GalaContext";
import { AwardHeroBanner } from "./AwardHeroBanner";
import { DecoDivider, LaurelCrest } from "./Ornaments";

interface RosterRow {
  member: MemberDTO;
  categoriesVoted: number;
  upvoteCount: number;
  ownedCount: number;
  submittedCount: number;
}

interface AwardOversightRow {
  awardId: string;
  distinctVoters: number;
  ballotRows: number;
  upvoteCount: number;
  revealedCount: number;
  sealedCount: number;
  rawLeader: {
    name: string;
    ownerName: string;
    totalScore: number;
    voteCount: number;
    isRevealed: boolean;
  } | null;
}

export function AdminVaultClient() {
  const { bootstrap, addToast, refreshBootstrap, openNominateModal } = useGala();

  const [authenticated, setAuthenticated] = useState(false);
  const [pinConfigured, setPinConfigured] = useState(true);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [pin, setPin] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [editableAwards, setEditableAwards] = useState<AwardDTO[]>([]);
  const [savingAwards, setSavingAwards] = useState(false);

  const [roster, setRoster] = useState<RosterRow[]>([]);
  const [awardOversight, setAwardOversight] = useState<
    Record<string, AwardOversightRow>
  >({});
  const [recentComments, setRecentComments] = useState<AdminDeckCommentDTO[]>([]);
  const [confirmDeleteCommentId, setConfirmDeleteCommentId] = useState<string | null>(
    null
  );
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [entryOwnerId, setEntryOwnerId] = useState("");
  const [entryDeckName, setEntryDeckName] = useState("");
  const [entryTagline, setEntryTagline] = useState("");
  const [savingEntry, setSavingEntry] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [purgingDemo, setPurgingDemo] = useState(false);

  const [resetInput, setResetInput] = useState("");
  const [resettingVotes, setResettingVotes] = useState(false);

  const checkStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/status", { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as {
        authenticated: boolean;
        pinConfigured: boolean;
      };
      setAuthenticated(json.authenticated);
      setPinConfigured(json.pinConfigured);
    } finally {
      setCheckingAuth(false);
    }
  }, []);

  const loadRoster = useCallback(async () => {
    const res = await fetch("/api/admin/roster", { cache: "no-store" });
    if (!res.ok) return;
    const json = (await res.json()) as {
      roster?: RosterRow[];
      awardOversight?: AwardOversightRow[];
      recentComments?: AdminDeckCommentDTO[];
    };
    setRoster(json.roster ?? []);
    const map: Record<string, AwardOversightRow> = {};
    for (const row of json.awardOversight ?? []) {
      map[row.awardId] = row;
    }
    setAwardOversight(map);
    setRecentComments(json.recentComments ?? []);
  }, []);

  useEffect(() => {
    void checkStatus();
  }, [checkStatus]);

  useEffect(() => {
    if (bootstrap?.awards) {
      setEditableAwards(bootstrap.awards);
    }
  }, [bootstrap?.awards]);

  useEffect(() => {
    if (authenticated) {
      void loadRoster();
    }
  }, [authenticated, loadRoster, bootstrap?.totalEnvelopesSealed]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoggingIn(true);
    setAuthError(null);
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setAuthError(json.error || "Invalid Committee PIN.");
        return;
      }
      setPin("");
      setAuthenticated(true);
      await refreshBootstrap();
      addToast("The mahogany vault doors swing open.", "success", "Committee Access");
    } catch {
      setAuthError("Unable to reach the Committee Vault.");
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/admin/logout", { method: "POST" });
    setAuthenticated(false);
    await refreshBootstrap();
    addToast("Vault sealed. Returning to civilian dress code.", "info");
  };

  const moveAward = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= editableAwards.length) return;
    setEditableAwards((prev) => {
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[target];
      copy[target] = temp;
      return copy.map((a, idx) => ({ ...a, sortOrder: idx + 1 }));
    });
  };

  const updateAwardField = (
    id: string,
    field: "title" | "citation",
    value: string
  ) => {
    setEditableAwards((prev) =>
      prev.map((a) => (a.id === id ? { ...a, [field]: value } : a))
    );
  };

  const handleSaveAwards = async () => {
    setSavingAwards(true);
    try {
      const res = await fetch("/api/admin/awards", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          awards: editableAwards.map((a, idx) => ({
            id: a.id,
            title: a.title.trim(),
            citation: a.citation.trim(),
            sortOrder: idx + 1,
          })),
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        addToast(json.error || "Unable to save categories.", "error");
        return;
      }
      await refreshBootstrap();
      addToast(
        "All 10 award plaques have been re-engraved in solid brass.",
        "success",
        "Categories Saved"
      );
    } catch {
      addToast("Network error saving categories.", "error");
    } finally {
      setSavingAwards(false);
    }
  };

  const startEditEntry = (entry: EntryDTO) => {
    setEditingEntryId(entry.id);
    setEntryOwnerId(entry.ownerId);
    setEntryDeckName(entry.deckName);
    setEntryTagline(entry.tagline);
    setConfirmDeleteId(null);
  };

  const handleSaveEntry = async (id: string) => {
    setSavingEntry(true);
    try {
      const res = await fetch(`/api/admin/entries/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ownerId: entryOwnerId,
          deckName: entryDeckName.trim(),
          tagline: entryTagline.trim(),
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        addToast(json.error || "Failed to update entry.", "error");
        return;
      }
      setEditingEntryId(null);
      await refreshBootstrap();
      addToast("Entry amended by Committee decree.", "success");
    } finally {
      setSavingEntry(false);
    }
  };

  const handleDeleteEntry = async (id: string) => {
    const res = await fetch(`/api/admin/entries/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      addToast("Unable to delete entry.", "error");
      return;
    }
    setConfirmDeleteId(null);
    await refreshBootstrap();
    await loadRoster();
    addToast("Deck struck from the official roster.", "info");
  };

  const handleDeleteComment = async (comment: AdminDeckCommentDTO) => {
    setDeletingCommentId(comment.id);
    try {
      const res = await fetch(
        `/api/entries/${encodeURIComponent(comment.entryId)}/comments`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ commentId: comment.id }),
        }
      );
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        addToast(json.error || "Unable to remove comment.", "error");
        return;
      }
      setConfirmDeleteCommentId(null);
      setRecentComments((prev) => prev.filter((item) => item.id !== comment.id));
      await refreshBootstrap();
      addToast("Table talk note removed by Committee decree.", "info");
    } catch {
      addToast("Network error while removing comment.", "error");
    } finally {
      setDeletingCommentId(null);
    }
  };

  const handlePurgeDemo = async () => {
    setPurgingDemo(true);
    try {
      const res = await fetch("/api/admin/demo", { method: "DELETE" });
      const json = (await res.json()) as { deletedEntriesCount?: number; error?: string };
      if (!res.ok) {
        addToast(json.error || "Unable to purge demo entries.", "error");
        return;
      }
      await refreshBootstrap();
      await loadRoster();
      addToast(
        `Purged ${json.deletedEntriesCount ?? 0} demo entries from the gala.`,
        "success",
        "Demo Purged"
      );
    } finally {
      setPurgingDemo(false);
    }
  };

  const handleResetVotes = async (e: React.FormEvent) => {
    e.preventDefault();
    setResettingVotes(true);
    try {
      const res = await fetch("/api/admin/reset-votes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmation: resetInput }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        addToast(json.error || "Confirmation phrase did not match.", "error");
        return;
      }
      setResetInput("");
      await refreshBootstrap();
      await loadRoster();
      addToast("The archives have been burned. All ballots reset to zero.", "audit");
    } finally {
      setResettingVotes(false);
    }
  };

  const members = bootstrap?.members ?? [];
  const entries = bootstrap?.entries ?? [];
  const hasDemoEntries = entries.some((e) => e.isDemo);

  return (
    <div>
      <section className="stage-hero" style={{ padding: "36px 0 38px" }}>
        <div className="spotlight-cone-left" aria-hidden="true" />
        <div className="spotlight-cone-right" aria-hidden="true" />
        <div
          className="gala-container"
          style={{ position: "relative", zIndex: 3, textAlign: "center" }}
        >
          <LaurelCrest size={50}>
            <span style={{ fontSize: "1rem", color: "var(--gold-champagne)" }}>🔐</span>
          </LaurelCrest>
          <div
            className="font-script"
            style={{ fontSize: "1.6rem", color: "var(--gold-champagne)", marginTop: 4 }}
          >
            Backstage Stage Manager
          </div>
          <h1
            className="font-display text-gold-foil"
            style={{ margin: "4px 0 8px", fontSize: "var(--text-stage-h1)", fontWeight: 800 }}
          >
            THE COMMITTEE VAULT
          </h1>
          <p
            className="font-editorial"
            style={{
              margin: "0 auto",
              maxWidth: 560,
              fontStyle: "italic",
              color: "var(--ink-linen)",
            }}
          >
            Authorized Academy personnel only. Re-engrave category plaques, moderate
            nominees, and inspect the official voter attendance roll.
          </p>
        </div>
      </section>

      <div className="gala-container" style={{ paddingTop: 32 }}>
        {checkingAuth ? (
          <div className="jankies-plaque" style={{ padding: 36, textAlign: "center" }}>
            <span className="font-display" style={{ color: "var(--gold-champagne)" }}>
              INSPECTING CREDENTIALS...
            </span>
          </div>
        ) : !authenticated ? (
          <div
            className="jankies-plaque"
            style={{ maxWidth: 460, margin: "0 auto", padding: "30px 26px" }}
          >
            <h2
              className="font-display text-gold-foil"
              style={{ margin: "0 0 8px", textAlign: "center", fontSize: "1.25rem" }}
            >
              UNLOCK THE VAULT
            </h2>
            <p
              style={{
                margin: "0 0 18px",
                textAlign: "center",
                fontSize: "0.88rem",
                color: "var(--ink-linen)",
              }}
            >
              Enter the secret Committee PIN configured in{" "}
              <code style={{ color: "var(--gold-champagne)" }}>ADMIN_PIN</code>.
            </p>
            {!pinConfigured && (
              <p
                style={{
                  padding: "8px 10px",
                  borderRadius: 4,
                  background: "rgba(245,158,11,0.16)",
                  border: "1px solid rgba(245,158,11,0.5)",
                  color: "#fde68a",
                  fontSize: "0.82rem",
                  marginBottom: 14,
                }}
              >
                Warning: ADMIN_PIN environment variable is not currently set on the server.
              </p>
            )}
            <form onSubmit={handleLogin}>
              <label htmlFor="vault-pin" className="gala-label">
                Committee PIN
              </label>
              <input
                id="vault-pin"
                type="password"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="Enter secret PIN..."
                className="gala-input"
                style={{ marginBottom: 14 }}
                autoFocus
              />
              {authError && (
                <p role="alert" style={{ margin: "0 0 12px", color: "#fda4af", fontSize: "0.85rem" }}>
                  {authError}
                </p>
              )}
              <button
                type="submit"
                disabled={loggingIn || !pin.trim()}
                className="btn-gold-foil"
                style={{ width: "100%" }}
              >
                {loggingIn ? "VERIFYING SEAL..." : "OPEN COMMITTEE VAULT"}
              </button>
            </form>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 32 }}>
            {/* Top Utility Strip */}
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
              }}
            >
              <span className="badge-sealed">✓ COMMITTEE CLEARANCE ACTIVE</span>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={() => openNominateModal()}
                  className="btn-velvet-ghost"
                  style={{ padding: "8px 14px", fontSize: "0.74rem" }}
                >
                  + INDICT NEW DECK
                </button>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="btn-velvet-ghost"
                  style={{ padding: "8px 14px", fontSize: "0.74rem" }}
                >
                  LOCK VAULT (LOG OUT)
                </button>
              </div>
            </div>

            {/* 1. MANAGE CATEGORIES & ACCOLADES */}
            <section className="jankies-plaque" style={{ padding: "24px 22px" }}>
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                  marginBottom: 16,
                }}
              >
                <div>
                  <h2
                    className="font-display text-gold-foil"
                    style={{ margin: 0, fontSize: "1.2rem" }}
                  >
                    MANAGE CATEGORIES &amp; ACCOLADES ({editableAwards.length})
                  </h2>
                  <p style={{ margin: "3px 0 0", fontSize: "0.82rem", color: "var(--ink-muted)" }}>
                    Edit titles, deadpan citations, or ceremony order. Changes apply live immediately.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={savingAwards}
                  onClick={() => void handleSaveAwards()}
                  className="btn-gold-foil"
                  style={{ padding: "10px 18px", fontSize: "0.78rem" }}
                >
                  {savingAwards ? "ENGRAVING..." : "SAVE ALL 10 CATEGORIES"}
                </button>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {editableAwards.map((award, idx) => {
                  const oversight = awardOversight[award.id];
                  return (
                    <div
                      key={award.id}
                      style={{
                        borderRadius: 5,
                        background: "rgba(20, 9, 11, 0.65)",
                        border: "1px solid var(--gold-border-subtle)",
                        overflow: "hidden",
                      }}
                    >
                      <div
                        className="admin-award-row"
                        style={{
                          background: "transparent",
                          border: "none",
                          borderRadius: 0,
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: 4,
                            alignItems: "center",
                          }}
                        >
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveAward(idx, -1)}
                            className="btn-velvet-ghost"
                            style={{ padding: "3px 8px", fontSize: "0.7rem" }}
                            aria-label={`Move category ${idx + 1} up`}
                          >
                            ↑
                          </button>
                          <span
                            className="font-display tabular-nums"
                            style={{ fontSize: "0.78rem", color: "var(--gold-champagne)" }}
                          >
                            #{idx + 1}
                          </span>
                          <button
                            type="button"
                            disabled={idx === editableAwards.length - 1}
                            onClick={() => moveAward(idx, 1)}
                            className="btn-velvet-ghost"
                            style={{ padding: "3px 8px", fontSize: "0.7rem" }}
                            aria-label={`Move category ${idx + 1} down`}
                          >
                            ↓
                          </button>
                        </div>

                        <AwardHeroBanner
                          sortOrder={award.sortOrder}
                          title={award.title}
                          variant="compact"
                        />

                        <div className="admin-award-fields">
                          <label className="gala-label" style={{ fontSize: "0.66rem" }}>
                            Award Title
                          </label>
                          <input
                            type="text"
                            value={award.title}
                            onChange={(e) =>
                              updateAwardField(award.id, "title", e.target.value)
                            }
                            className="gala-input"
                            style={{ padding: "8px 10px", fontSize: "0.88rem" }}
                          />
                        </div>

                        <div className="admin-award-fields">
                          <label className="gala-label" style={{ fontSize: "0.66rem" }}>
                            One-Line Citation
                          </label>
                          <input
                            type="text"
                            value={award.citation}
                            onChange={(e) =>
                              updateAwardField(award.id, "citation", e.target.value)
                            }
                            className="gala-input"
                            style={{ padding: "8px 10px", fontSize: "0.88rem" }}
                          />
                        </div>
                      </div>

                      {oversight && (
                        <div
                          className="tabular-nums"
                          style={{
                            padding: "7px 12px",
                            borderTop: "1px solid rgba(201, 162, 39, 0.16)",
                            background: "rgba(12, 4, 6, 0.45)",
                            display: "flex",
                            flexWrap: "wrap",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: "4px 14px",
                            fontSize: "0.74rem",
                            color: "var(--ink-muted)",
                          }}
                        >
                          <span>
                            Raw Vault Oversight:{" "}
                            <strong style={{ color: "var(--gold-champagne)" }}>
                              {oversight.distinctVoters}
                            </strong>{" "}
                            voters •{" "}
                            <strong style={{ color: "var(--accent-holly-light)" }}>
                              {oversight.revealedCount} revealed
                            </strong>{" "}
                            /{" "}
                            <strong style={{ color: "var(--ink-linen)" }}>
                              {oversight.sealedCount} sealed
                            </strong>{" "}
                            • ♥ {oversight.upvoteCount}
                          </span>
                          {oversight.rawLeader ? (
                            <span style={{ color: "var(--ink-linen)" }}>
                              Raw top:{" "}
                              <strong style={{ color: "var(--ink-ivory)" }}>
                                {oversight.rawLeader.name}
                              </strong>{" "}
                              ({oversight.rawLeader.totalScore} pts,{" "}
                              {oversight.rawLeader.voteCount}{" "}
                              {oversight.rawLeader.voteCount === 1 ? "vote" : "votes"}
                              {oversight.rawLeader.isRevealed ? " — public" : " — sealed"})
                            </span>
                          ) : (
                            <span>No votes recorded yet</span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* 2. OFFICIAL NOMINEE ROSTER */}
            <section className="jankies-plaque" style={{ padding: "24px 22px" }}>
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                  marginBottom: 16,
                }}
              >
                <div>
                  <h2
                    className="font-display text-gold-foil"
                    style={{ margin: 0, fontSize: "1.2rem" }}
                  >
                    OFFICIAL NOMINEE ROSTER ({entries.length})
                  </h2>
                  <p style={{ margin: "3px 0 0", fontSize: "0.82rem", color: "var(--ink-muted)" }}>
                    Edit ownership/taglines or remove any deck (cascades its ballots &amp; upvotes).
                  </p>
                </div>

                {hasDemoEntries && (
                  <button
                    type="button"
                    disabled={purgingDemo}
                    onClick={() => void handlePurgeDemo()}
                    className="btn-danger-velvet"
                  >
                    {purgingDemo ? "PURGING..." : "PURGE DEMO ENTRIES"}
                  </button>
                )}
              </div>

              {entries.length === 0 ? (
                <p style={{ color: "var(--ink-muted)", fontStyle: "italic" }}>
                  No entries on the official roster yet.
                </p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {entries.map((entry) => {
                    const editing = editingEntryId === entry.id;
                    const confirming = confirmDeleteId === entry.id;
                    return (
                      <div
                        key={entry.id}
                        style={{
                          padding: 12,
                          borderRadius: 5,
                          background: "rgba(20,9,11,0.65)",
                          border: "1px solid var(--gold-border-subtle)",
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
                          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                            <img
                              src={entry.artCropUrl}
                              alt=""
                              style={{
                                width: 42,
                                height: 42,
                                borderRadius: 5,
                                objectFit: "cover",
                                border: "1px solid var(--gold-primary)",
                              }}
                            />
                            <div>
                              <div style={{ fontWeight: 700, color: "var(--ink-ivory)" }}>
                                {entry.deckName || entry.commanderName}{" "}
                                {entry.isDemo && (
                                  <span
                                    style={{
                                      fontSize: "0.68rem",
                                      padding: "2px 6px",
                                      borderRadius: 3,
                                      background: "rgba(245,158,11,0.22)",
                                      color: "#fde68a",
                                      marginLeft: 6,
                                    }}
                                  >
                                    DEMO
                                  </span>
                                )}
                              </div>
                              <div style={{ fontSize: "0.78rem", color: "var(--ink-muted)" }}>
                                {entry.commanderName} • Pilot: {entry.owner.name} • Submitted by{" "}
                                {entry.submittedBy.name}
                              </div>
                            </div>
                          </div>

                          <div style={{ display: "flex", gap: 6 }}>
                            <button
                              type="button"
                              onClick={() => startEditEntry(entry)}
                              className="btn-velvet-ghost"
                              style={{ padding: "6px 11px", fontSize: "0.7rem" }}
                            >
                              EDIT
                            </button>
                            {!confirming ? (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(entry.id)}
                                className="btn-danger-velvet"
                                style={{ padding: "6px 11px", fontSize: "0.7rem" }}
                              >
                                DELETE
                              </button>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteEntry(entry.id)}
                                  className="btn-danger-velvet"
                                  style={{ padding: "6px 11px", fontSize: "0.7rem" }}
                                >
                                  CONFIRM DELETE
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="btn-velvet-ghost"
                                  style={{ padding: "6px 9px", fontSize: "0.7rem" }}
                                >
                                  CANCEL
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        {editing && (
                          <div
                            style={{
                              marginTop: 12,
                              paddingTop: 12,
                              borderTop: "1px solid var(--gold-border-subtle)",
                              display: "grid",
                              gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                              gap: 10,
                            }}
                          >
                            <div>
                              <label className="gala-label" style={{ fontSize: "0.66rem" }}>
                                Pilot
                              </label>
                              <select
                                value={entryOwnerId}
                                onChange={(e) => setEntryOwnerId(e.target.value)}
                                className="gala-select"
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
                                value={entryDeckName}
                                onChange={(e) => setEntryDeckName(e.target.value)}
                                className="gala-input"
                              />
                            </div>
                            <div>
                              <label className="gala-label" style={{ fontSize: "0.66rem" }}>
                                Roast Tagline
                              </label>
                              <input
                                type="text"
                                value={entryTagline}
                                onChange={(e) => setEntryTagline(e.target.value)}
                                className="gala-input"
                              />
                            </div>
                            <div style={{ display: "flex", alignItems: "flex-end", gap: 8 }}>
                              <button
                                type="button"
                                disabled={savingEntry}
                                onClick={() => void handleSaveEntry(entry.id)}
                                className="btn-gold-foil"
                                style={{ padding: "10px 14px", fontSize: "0.74rem" }}
                              >
                                {savingEntry ? "SAVING..." : "SAVE"}
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingEntryId(null)}
                                className="btn-velvet-ghost"
                                style={{ padding: "10px 12px", fontSize: "0.74rem" }}
                              >
                                CANCEL
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* 2B. TABLE TALK MODERATION */}
            <section
              className="jankies-plaque"
              style={{ padding: "24px 22px" }}
              data-testid="admin-table-talk-moderation"
            >
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  marginBottom: 14,
                }}
              >
                <div>
                  <h2
                    className="font-display text-gold-foil"
                    style={{ margin: 0, fontSize: "1.2rem" }}
                  >
                    TABLE TALK MODERATION ({recentComments.length})
                  </h2>
                  <p
                    style={{
                      margin: "3px 0 0",
                      fontSize: "0.82rem",
                      color: "var(--ink-muted)",
                    }}
                  >
                    Recent deck comments and moments. Real authors are revealed here for
                    Committee accountability, with anonymous posts flagged.
                  </p>
                </div>
              </div>

              {recentComments.length === 0 ? (
                <p style={{ color: "var(--ink-muted)", fontStyle: "italic", margin: 0 }}>
                  No table talk notes have been posted yet.
                </p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {recentComments.map((comment) => {
                    const meta = DECK_COMMENT_KIND_META[comment.kind];
                    const confirming = confirmDeleteCommentId === comment.id;
                    const isDeleting = deletingCommentId === comment.id;
                    const realName = comment.realAuthor?.name ?? "Former Guest";
                    const deckTitle =
                      comment.entry.deckName || comment.entry.commanderName;

                    return (
                      <div
                        key={comment.id}
                        style={{
                          padding: "11px 13px",
                          borderRadius: 5,
                          background: "rgba(20, 9, 11, 0.68)",
                          border: "1px solid var(--gold-border-subtle)",
                          display: "flex",
                          flexDirection: "column",
                          gap: 6,
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            flexWrap: "wrap",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 8,
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              flexWrap: "wrap",
                              alignItems: "center",
                              gap: 7,
                              fontSize: "0.82rem",
                              minWidth: 0,
                            }}
                          >
                            <strong style={{ color: "var(--ink-ivory)" }}>
                              {realName}
                            </strong>
                            {comment.isAnonymous && (
                              <span className="admin-anon-flag">[Anonymous]</span>
                            )}
                            <span
                              className="table-talk-kind-badge"
                              data-kind={comment.kind}
                            >
                              <span aria-hidden="true">{meta.icon}</span>
                              {meta.shortLabel}
                            </span>
                            <span style={{ color: "var(--ink-muted)", fontSize: "0.78rem" }}>
                              on{" "}
                              <span style={{ color: "var(--gold-champagne)" }}>
                                {deckTitle}
                              </span>{" "}
                              (Pilot: {comment.entry.ownerName})
                            </span>
                          </div>

                          <div
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 8,
                              flexShrink: 0,
                            }}
                          >
                            <time
                              dateTime={comment.createdAt}
                              title={new Date(comment.createdAt).toLocaleString()}
                              className="tabular-nums"
                              style={{ fontSize: "0.74rem", color: "var(--ink-muted)" }}
                            >
                              {formatRelativeCommentTime(comment.createdAt)}
                            </time>

                            {!confirming ? (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteCommentId(comment.id)}
                                className="btn-danger-velvet"
                                style={{ padding: "4px 9px", fontSize: "0.68rem" }}
                              >
                                DELETE
                              </button>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  disabled={isDeleting}
                                  onClick={() => void handleDeleteComment(comment)}
                                  className="btn-danger-velvet"
                                  style={{ padding: "4px 9px", fontSize: "0.68rem" }}
                                >
                                  {isDeleting ? "..." : "CONFIRM"}
                                </button>
                                <button
                                  type="button"
                                  disabled={isDeleting}
                                  onClick={() => setConfirmDeleteCommentId(null)}
                                  className="btn-velvet-ghost"
                                  style={{ padding: "4px 8px", fontSize: "0.68rem" }}
                                >
                                  CANCEL
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        <p
                          style={{
                            margin: 0,
                            fontSize: "0.86rem",
                            color: "var(--ink-linen)",
                            lineHeight: 1.45,
                            whiteSpace: "pre-wrap",
                            wordBreak: "break-word",
                          }}
                        >
                          {comment.content}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* 3. VOTER ATTENDANCE ROLL */}
            <section className="jankies-plaque" style={{ padding: "24px 22px" }}>
              <h2
                className="font-display text-gold-foil"
                style={{ margin: "0 0 12px", fontSize: "1.2rem" }}
              >
                VOTER ATTENDANCE ROLL ({roster.length})
              </h2>
              <div className="standings-table-wrap">
                <table className="standings-table">
                  <thead>
                    <tr>
                      <th>Guest</th>
                      <th>Categories Voted</th>
                      <th>Upvotes Given</th>
                      <th>Decks Owned</th>
                      <th>Submitted</th>
                    </tr>
                  </thead>
                  <tbody>
                    {roster.map((row) => (
                      <tr key={row.member.id}>
                        <td>
                          <span className="pilot-chip">
                            <span
                              className="pilot-dot"
                              style={{
                                backgroundColor: row.member.color,
                                color: row.member.color,
                              }}
                            />
                            {row.member.name}
                          </span>
                        </td>
                        <td className="tabular-nums" style={{ color: "var(--gold-champagne)" }}>
                          {row.categoriesVoted} / {editableAwards.length || 10}
                        </td>
                        <td className="tabular-nums" style={{ color: "#fda4af" }}>
                          ♥ {row.upvoteCount}
                        </td>
                        <td className="tabular-nums">{row.ownedCount}</td>
                        <td className="tabular-nums">{row.submittedCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* 4. DANGER ZONE — BURN THE ARCHIVES */}
            <section
              className="jankies-plaque"
              style={{
                padding: "24px 22px",
                borderColor: "rgba(225, 29, 72, 0.7)",
              }}
            >
              <DecoDivider label="DANGER ZONE" />
              <h2
                className="font-display"
                style={{ margin: "0 0 6px", fontSize: "1.1rem", color: "#fda4af" }}
              >
                BURN THE ARCHIVES (RESET ALL VOTES)
              </h2>
              <p style={{ margin: "0 0 14px", fontSize: "0.86rem", color: "var(--ink-linen)" }}>
                Permanently deletes all ballots, heart upvotes, and red carpet activity
                events while preserving guests, awards, and nominated decks. Type{" "}
                <strong style={{ color: "var(--gold-champagne)" }}>I PAY THE ONE</strong>{" "}
                below to authorize.
              </p>
              <form
                onSubmit={handleResetVotes}
                style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}
              >
                <input
                  type="text"
                  value={resetInput}
                  onChange={(e) => setResetInput(e.target.value)}
                  placeholder="Type I PAY THE ONE"
                  className="gala-input"
                  style={{ maxWidth: 280 }}
                />
                <button
                  type="submit"
                  disabled={
                    resettingVotes ||
                    resetInput.trim().toUpperCase() !== "I PAY THE ONE"
                  }
                  className="btn-danger-velvet"
                  style={{ padding: "11px 18px" }}
                >
                  {resettingVotes ? "BURNING..." : "BURN THE ARCHIVES"}
                </button>
              </form>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
