"use client";

import React, { useCallback, useEffect, useState } from "react";
import { DECK_COMMENT_KIND_META, formatRelativeCommentTime } from "@/lib/comments";
import { handleScryfallImageError, isDeprecatedScryfallUrl } from "@/lib/scryfall-urls";
import type {
  AdminDeckCommentDTO,
  AwardDTO,
  EntryDTO,
  MemberDTO,
} from "@/lib/types";
import { useGala } from "./GalaContext";
import { AwardHeroBanner } from "./AwardHeroBanner";
import { DecoDivider, getAwardAccent } from "./Ornaments";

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

  // Add category inline form state
  const [addCategoryOpen, setAddCategoryOpen] = useState(false);
  const [newCategoryTitle, setNewCategoryTitle] = useState("");
  const [newCategoryCitation, setNewCategoryCitation] = useState("");
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [createCategoryError, setCreateCategoryError] = useState<string | null>(null);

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
  const [refreshingArt, setRefreshingArt] = useState(false);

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
        setAuthError(json.error || "Invalid Admin PIN.");
        return;
      }
      setPin("");
      setAuthenticated(true);
      await refreshBootstrap();
      addToast("Admin Vault unlocked.", "success", "Access Granted");
    } catch {
      setAuthError("Unable to reach the Admin Vault.");
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/admin/logout", { method: "POST" });
    setAuthenticated(false);
    await refreshBootstrap();
    addToast("Admin Vault locked.", "info");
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
        `All ${editableAwards.length} award categories saved.`,
        "success",
        "Categories Saved"
      );
    } catch {
      addToast("Network error saving categories.", "error");
    } finally {
      setSavingAwards(false);
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newCategoryTitle.trim();
    const citation = newCategoryCitation.trim();
    if (!title || !citation) {
      setCreateCategoryError("Enter both a category title and a one-line citation.");
      return;
    }

    setCreatingCategory(true);
    setCreateCategoryError(null);
    try {
      const res = await fetch("/api/admin/awards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, citation }),
      });
      const json = (await res.json()) as {
        award?: AwardDTO;
        awards?: AwardDTO[];
        error?: string;
      };
      if (!res.ok) {
        setCreateCategoryError(json.error || "Unable to add category.");
        return;
      }
      if (Array.isArray(json.awards)) {
        setEditableAwards(json.awards);
      } else if (json.award) {
        setEditableAwards((prev) => [...prev, json.award!]);
      }
      setNewCategoryTitle("");
      setNewCategoryCitation("");
      setAddCategoryOpen(false);
      await refreshBootstrap();
      await loadRoster();
      addToast(
        `Added category #${json.award?.sortOrder ?? editableAwards.length + 1}: ${title}`,
        "success",
        "Category Added"
      );
    } catch {
      setCreateCategoryError("Network error while creating category.");
    } finally {
      setCreatingCategory(false);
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
      addToast("Deck entry updated.", "success");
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
    addToast("Deck removed from the bracket.", "info");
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
      addToast("Table Talk note removed.", "info");
    } catch {
      addToast("Network error while removing comment.", "error");
    } finally {
      setDeletingCommentId(null);
    }
  };

  const handleRefreshArt = async () => {
    setRefreshingArt(true);
    try {
      const res = await fetch("/api/admin/refresh-art", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force: false }),
      });
      const json = (await res.json()) as {
        refreshed?: number;
        skipped?: number;
        failed?: number;
        error?: string;
      };
      if (!res.ok) {
        addToast(json.error || "Unable to refresh Scryfall art.", "error");
        return;
      }
      await refreshBootstrap();
      const refreshed = json.refreshed ?? 0;
      const skipped = json.skipped ?? 0;
      const failed = json.failed ?? 0;
      addToast(
        `Refreshed ${refreshed} ${refreshed === 1 ? "entry" : "entries"} (${skipped} already current${failed > 0 ? `, ${failed} failed` : ""}).`,
        failed > 0 ? "info" : "success",
        "Scryfall Art Refresh"
      );
    } catch {
      addToast("Network error while refreshing Scryfall art.", "error");
    } finally {
      setRefreshingArt(false);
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
        `Purged ${json.deletedEntriesCount ?? 0} demo entries.`,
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
      addToast("All ballots and Table Salt votes have been wiped to zero.", "audit");
    } finally {
      setResettingVotes(false);
    }
  };

  const members = bootstrap?.members ?? [];
  const entries = bootstrap?.entries ?? [];
  const hasDemoEntries = entries.some((e) => e.isDemo);
  const staleArtCount = entries.filter(
    (e) =>
      !e.artRefreshedAt ||
      !e.displayImageUrl ||
      isDeprecatedScryfallUrl(e.imageUrl) ||
      isDeprecatedScryfallUrl(e.artCropUrl)
  ).length;

  return (
    <div>
      <section className="bb-stage-banner-section" style={{ padding: "26px 0 28px" }}>
        <div className="bb-container" style={{ textAlign: "center" }}>
          <div className="bb-eyebrow" style={{ marginBottom: 6 }}>
            BRACKET CONTROL ROOM
          </div>
          <h1
            className="font-display bb-title-shadow"
            style={{ margin: "0 0 8px", fontSize: "var(--text-stage-h1)" }}
          >
            ADMIN VAULT
          </h1>
          <p
            style={{
              margin: "0 auto",
              maxWidth: 560,
              color: "var(--bb-ink-soft)",
              fontSize: "0.94rem",
            }}
          >
            Edit or add award categories, moderate Table Talk and nominees, and view
            live voter turnout.
          </p>
        </div>
      </section>

      <div className="bb-container" style={{ paddingTop: 28 }}>
        {checkingAuth ? (
          <div className="bb-panel" style={{ padding: 36, textAlign: "center" }}>
            <span className="font-display" style={{ color: "var(--bb-cyan)" }}>
              CHECKING ACCESS...
            </span>
          </div>
        ) : !authenticated ? (
          <div
            className="bb-panel bb-panel--pink"
            style={{
              maxWidth: 440,
              margin: "0 auto",
              padding: "26px 24px",
              boxShadow: "5px 5px 0 var(--bb-cyan)",
            }}
          >
            <h2
              className="font-display"
              style={{
                margin: "0 0 8px",
                textAlign: "center",
                fontSize: "1.2rem",
                color: "var(--bb-ink)",
              }}
            >
              UNLOCK ADMIN VAULT
            </h2>
            <p
              style={{
                margin: "0 0 18px",
                textAlign: "center",
                fontSize: "0.86rem",
                color: "var(--bb-ink-soft)",
              }}
            >
              Enter the secret PIN configured in{" "}
              <code style={{ color: "var(--bb-cyan)" }}>ADMIN_PIN</code>.
            </p>
            {!pinConfigured && (
              <p
                style={{
                  padding: "8px 10px",
                  borderRadius: 2,
                  backgroundColor: "var(--bb-surface-deep)",
                  border: "1px solid var(--bb-amber)",
                  color: "var(--bb-amber)",
                  fontSize: "0.82rem",
                  marginBottom: 14,
                }}
              >
                Warning: ADMIN_PIN is not currently configured on the server.
              </p>
            )}
            <form onSubmit={handleLogin}>
              <label htmlFor="vault-pin" className="bb-label">
                Admin PIN
              </label>
              <input
                id="vault-pin"
                type="password"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="Enter secret PIN..."
                className="bb-input"
                style={{ marginBottom: 14 }}
                autoFocus
              />
              {authError && (
                <p
                  role="alert"
                  style={{ margin: "0 0 12px", color: "var(--bb-pink)", fontSize: "0.85rem" }}
                >
                  {authError}
                </p>
              )}
              <button
                type="submit"
                disabled={loggingIn || !pin.trim()}
                className="bb-btn-primary"
                style={{ width: "100%" }}
              >
                {loggingIn ? "VERIFYING..." : "OPEN ADMIN VAULT"}
              </button>
            </form>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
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
              <span className="badge-sealed">✓ ADMIN ACCESS ACTIVE</span>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={() => openNominateModal()}
                  className="bb-btn-secondary"
                >
                  + Nominate a deck
                </button>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="bb-btn-secondary"
                >
                  Lock Vault (Log Out)
                </button>
              </div>
            </div>

            {/* 1. MANAGE CATEGORIES */}
            <section className="bb-panel bb-panel--cyan" style={{ padding: "22px 20px" }}>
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
                    className="font-display"
                    style={{ margin: 0, fontSize: "1.2rem", color: "var(--bb-ink)" }}
                  >
                    AWARD CATEGORIES ({editableAwards.length})
                  </h2>
                  <p style={{ margin: "3px 0 0", fontSize: "0.82rem", color: "var(--bb-ink-muted)" }}>
                    Edit titles, citations, reorder rounds, or add new categories.
                  </p>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                  <button
                    type="button"
                    onClick={() => {
                      setAddCategoryOpen((v) => !v);
                      setCreateCategoryError(null);
                    }}
                    className="bb-btn-secondary"
                    data-testid="admin-add-category-btn"
                  >
                    {addCategoryOpen ? "Close form" : "+ Add category"}
                  </button>
                  <button
                    type="button"
                    disabled={savingAwards}
                    onClick={() => void handleSaveAwards()}
                    className="bb-btn-primary"
                    style={{ padding: "10px 18px", fontSize: "0.76rem" }}
                    data-testid="admin-save-categories-btn"
                  >
                    {savingAwards
                      ? "SAVING..."
                      : `SAVE ALL ${editableAwards.length} CATEGORIES`}
                  </button>
                </div>
              </div>

              {/* Inline + Add Category Form */}
              {addCategoryOpen && (
                <form
                  onSubmit={handleCreateCategory}
                  data-testid="admin-add-category-form"
                  style={{
                    marginBottom: 16,
                    padding: 14,
                    borderRadius: 2,
                    backgroundColor: "var(--bb-surface-deep)",
                    border: "2px solid var(--bb-lime)",
                    boxShadow: "4px 4px 0 var(--bb-lime)",
                  }}
                >
                  <div
                    className="font-display"
                    style={{ fontSize: "0.8rem", color: "var(--bb-lime)", marginBottom: 10 }}
                  >
                    + NEW CATEGORY (SLOT #{editableAwards.length + 1})
                  </div>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                      gap: 10,
                      marginBottom: 10,
                    }}
                  >
                    <div>
                      <label htmlFor="new-award-title" className="bb-label">
                        Category Title
                      </label>
                      <input
                        id="new-award-title"
                        type="text"
                        maxLength={120}
                        value={newCategoryTitle}
                        onChange={(e) => setNewCategoryTitle(e.target.value)}
                        placeholder="e.g. The Longest Turn Deck"
                        className="bb-input"
                      />
                    </div>
                    <div>
                      <label htmlFor="new-award-citation" className="bb-label">
                        One-Line Citation
                      </label>
                      <input
                        id="new-award-citation"
                        type="text"
                        maxLength={240}
                        value={newCategoryCitation}
                        onChange={(e) => setNewCategoryCitation(e.target.value)}
                        placeholder='e.g. "Hold on, let me check one more line."'
                        className="bb-input"
                      />
                    </div>
                  </div>
                  {createCategoryError && (
                    <p
                      role="alert"
                      style={{ margin: "0 0 10px", fontSize: "0.82rem", color: "var(--bb-pink)" }}
                    >
                      {createCategoryError}
                    </p>
                  )}
                  <div style={{ display: "flex", gap: 8 }}>
                    <button
                      type="submit"
                      disabled={creatingCategory}
                      className="bb-btn-primary"
                      style={{ padding: "8px 16px", fontSize: "0.74rem" }}
                    >
                      {creatingCategory ? "CREATING..." : "CREATE CATEGORY"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAddCategoryOpen(false);
                        setCreateCategoryError(null);
                      }}
                      className="bb-btn-secondary"
                      style={{ padding: "8px 14px", fontSize: "0.74rem" }}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {editableAwards.map((award, idx) => {
                  const oversight = awardOversight[award.id];
                  const accent = getAwardAccent(idx);
                  return (
                    <div
                      key={award.id}
                      style={{
                        borderRadius: 2,
                        backgroundColor: "var(--bb-surface-deep)",
                        border: "1px solid var(--bb-border)",
                        borderLeft: `4px solid ${accent.hex}`,
                        overflow: "hidden",
                      }}
                    >
                      <div className="admin-award-row">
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
                            className="bb-btn-secondary"
                            style={{ padding: "3px 8px", fontSize: "0.68rem" }}
                            aria-label={`Move category ${idx + 1} up`}
                          >
                            ↑
                          </button>
                          <span
                            className="font-display tabular-nums"
                            style={{ fontSize: "0.78rem", color: accent.hex }}
                          >
                            #{idx + 1}
                          </span>
                          <button
                            type="button"
                            disabled={idx === editableAwards.length - 1}
                            onClick={() => moveAward(idx, 1)}
                            className="bb-btn-secondary"
                            style={{ padding: "3px 8px", fontSize: "0.68rem" }}
                            aria-label={`Move category ${idx + 1} down`}
                          >
                            ↓
                          </button>
                        </div>

                        <AwardHeroBanner
                          sortOrder={award.sortOrder}
                          title={award.title}
                          priority
                          variant="compact"
                          accentHex={accent.hex}
                        />

                        <div className="admin-award-fields">
                          <label className="bb-label" style={{ fontSize: "0.64rem" }}>
                            Award Title
                          </label>
                          <input
                            type="text"
                            value={award.title}
                            onChange={(e) =>
                              updateAwardField(award.id, "title", e.target.value)
                            }
                            className="bb-input"
                            style={{ padding: "7px 10px", fontSize: "0.86rem" }}
                          />
                        </div>

                        <div className="admin-award-fields">
                          <label className="bb-label" style={{ fontSize: "0.64rem" }}>
                            One-Line Citation
                          </label>
                          <input
                            type="text"
                            value={award.citation}
                            onChange={(e) =>
                              updateAwardField(award.id, "citation", e.target.value)
                            }
                            className="bb-input"
                            style={{ padding: "7px 10px", fontSize: "0.86rem" }}
                          />
                        </div>
                      </div>

                      {oversight && (
                        <div
                          className="tabular-nums"
                          style={{
                            padding: "7px 12px",
                            borderTop: "1px solid var(--bb-border-subtle)",
                            backgroundColor: "var(--bb-bg)",
                            display: "flex",
                            flexWrap: "wrap",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: "4px 14px",
                            fontSize: "0.74rem",
                            color: "var(--bb-ink-muted)",
                          }}
                        >
                          <span>
                            Oversight:{" "}
                            <strong style={{ color: "var(--bb-cyan)" }}>
                              {oversight.distinctVoters}
                            </strong>{" "}
                            voters ·{" "}
                            <strong style={{ color: "var(--bb-lime)" }}>
                              {oversight.revealedCount} revealed
                            </strong>{" "}
                            /{" "}
                            <strong style={{ color: "var(--bb-ink-soft)" }}>
                              {oversight.sealedCount} locked
                            </strong>{" "}
                            · 🧂 {oversight.upvoteCount}
                          </span>
                          {oversight.rawLeader ? (
                            <span style={{ color: "var(--bb-ink-soft)" }}>
                              Raw leader:{" "}
                              <strong style={{ color: "var(--bb-ink)" }}>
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

            {/* 2. NOMINEE ROSTER */}
            <section className="bb-panel bb-panel--lime" style={{ padding: "22px 20px" }}>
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
                    className="font-display"
                    style={{ margin: 0, fontSize: "1.2rem", color: "var(--bb-ink)" }}
                  >
                    NOMINEE ROSTER ({entries.length})
                  </h2>
                  <p style={{ margin: "3px 0 0", fontSize: "0.82rem", color: "var(--bb-ink-muted)" }}>
                    Edit ownership/taglines or remove any deck (cascades its ballots &amp; upvotes).
                  </p>
                </div>

                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {entries.length > 0 && (
                    <button
                      type="button"
                      disabled={refreshingArt}
                      onClick={() => void handleRefreshArt()}
                      className="bb-btn-secondary"
                    >
                      {refreshingArt
                        ? "REFRESHING ART..."
                        : staleArtCount > 0
                          ? `REFRESH SCRYFALL ART (${staleArtCount})`
                          : "REFRESH SCRYFALL ART"}
                    </button>
                  )}
                  {hasDemoEntries && (
                    <button
                      type="button"
                      disabled={purgingDemo}
                      onClick={() => void handlePurgeDemo()}
                      className="bb-btn-danger"
                    >
                      {purgingDemo ? "PURGING..." : "PURGE DEMO ENTRIES"}
                    </button>
                  )}
                </div>
              </div>

              {entries.length === 0 ? (
                <p style={{ color: "var(--bb-ink-muted)" }}>No entries on the roster yet.</p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {entries.map((entry) => {
                    const editing = editingEntryId === entry.id;
                    const confirming = confirmDeleteId === entry.id;
                    return (
                      <div
                        key={entry.id}
                        style={{
                          padding: 12,
                          borderRadius: 2,
                          backgroundColor: "var(--bb-surface-deep)",
                          border: "1px solid var(--bb-border)",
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
                              onError={(e) =>
                                handleScryfallImageError(
                                  e.currentTarget,
                                  "art",
                                  entry.imageUrl
                                )
                              }
                              style={{
                                width: 42,
                                height: 42,
                                borderRadius: 2,
                                objectFit: "cover",
                                border: "1px solid var(--bb-border)",
                              }}
                            />
                            <div>
                              <div style={{ fontWeight: 700, color: "var(--bb-ink)" }}>
                                {entry.deckName || entry.commanderName}{" "}
                                {entry.isDemo && (
                                  <span
                                    style={{
                                      fontSize: "0.68rem",
                                      padding: "2px 6px",
                                      borderRadius: 2,
                                      backgroundColor: "var(--bb-amber)",
                                      color: "var(--bb-ink-dark)",
                                      marginLeft: 6,
                                    }}
                                  >
                                    DEMO
                                  </span>
                                )}
                              </div>
                              <div style={{ fontSize: "0.78rem", color: "var(--bb-ink-muted)" }}>
                                {entry.commanderName} · Pilot: {entry.owner.name} · Added by{" "}
                                {entry.submittedBy.name}
                              </div>
                            </div>
                          </div>

                          <div style={{ display: "flex", gap: 6 }}>
                            <button
                              type="button"
                              onClick={() => startEditEntry(entry)}
                              className="bb-btn-secondary"
                              style={{ padding: "6px 10px", fontSize: "0.68rem" }}
                            >
                              Edit
                            </button>
                            {!confirming ? (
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
                                  onClick={() => void handleDeleteEntry(entry.id)}
                                  className="bb-btn-danger"
                                  style={{ padding: "6px 10px", fontSize: "0.68rem" }}
                                >
                                  Confirm Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="bb-btn-secondary"
                                  style={{ padding: "6px 9px", fontSize: "0.68rem" }}
                                >
                                  Cancel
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
                              borderTop: "1px solid var(--bb-border-subtle)",
                              display: "grid",
                              gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                              gap: 10,
                            }}
                          >
                            <div>
                              <label className="bb-label" style={{ fontSize: "0.64rem" }}>
                                Pilot
                              </label>
                              <select
                                value={entryOwnerId}
                                onChange={(e) => setEntryOwnerId(e.target.value)}
                                className="bb-select"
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
                                value={entryDeckName}
                                onChange={(e) => setEntryDeckName(e.target.value)}
                                className="bb-input"
                              />
                            </div>
                            <div>
                              <label className="bb-label" style={{ fontSize: "0.64rem" }}>
                                Roast Tagline
                              </label>
                              <input
                                type="text"
                                value={entryTagline}
                                onChange={(e) => setEntryTagline(e.target.value)}
                                className="bb-input"
                              />
                            </div>
                            <div style={{ display: "flex", alignItems: "flex-end", gap: 8 }}>
                              <button
                                type="button"
                                disabled={savingEntry}
                                onClick={() => void handleSaveEntry(entry.id)}
                                className="bb-btn-primary"
                                style={{ padding: "9px 14px", fontSize: "0.72rem" }}
                              >
                                {savingEntry ? "SAVING..." : "SAVE"}
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingEntryId(null)}
                                className="bb-btn-secondary"
                                style={{ padding: "9px 12px", fontSize: "0.72rem" }}
                              >
                                Cancel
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
              className="bb-panel bb-panel--pink"
              style={{ padding: "22px 20px" }}
              data-testid="admin-table-talk-moderation"
            >
              <div style={{ marginBottom: 14 }}>
                <h2
                  className="font-display"
                  style={{ margin: 0, fontSize: "1.2rem", color: "var(--bb-ink)" }}
                >
                  TABLE TALK MODERATION ({recentComments.length})
                </h2>
                <p style={{ margin: "3px 0 0", fontSize: "0.82rem", color: "var(--bb-ink-muted)" }}>
                  Recent deck comments and moments. Real authors are revealed here for
                  accountability, with anonymous posts flagged.
                </p>
              </div>

              {recentComments.length === 0 ? (
                <p style={{ color: "var(--bb-ink-muted)", margin: 0 }}>
                  No Table Talk notes have been posted yet.
                </p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {recentComments.map((comment) => {
                    const meta = DECK_COMMENT_KIND_META[comment.kind];
                    const confirming = confirmDeleteCommentId === comment.id;
                    const isDeleting = deletingCommentId === comment.id;
                    const realName = comment.realAuthor?.name ?? "Former Player";
                    const deckTitle =
                      comment.entry.deckName || comment.entry.commanderName;

                    return (
                      <div
                        key={comment.id}
                        style={{
                          padding: "11px 13px",
                          borderRadius: 2,
                          backgroundColor: "var(--bb-surface-deep)",
                          border: "1px solid var(--bb-border)",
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
                            <strong style={{ color: "var(--bb-ink)" }}>{realName}</strong>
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
                            <span style={{ color: "var(--bb-ink-muted)", fontSize: "0.78rem" }}>
                              on{" "}
                              <span style={{ color: "var(--bb-cyan)", fontWeight: 600 }}>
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
                              style={{ fontSize: "0.74rem", color: "var(--bb-ink-muted)" }}
                            >
                              {formatRelativeCommentTime(comment.createdAt)}
                            </time>

                            {!confirming ? (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteCommentId(comment.id)}
                                className="bb-btn-danger"
                                style={{ padding: "4px 9px", fontSize: "0.66rem" }}
                              >
                                Delete
                              </button>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  disabled={isDeleting}
                                  onClick={() => void handleDeleteComment(comment)}
                                  className="bb-btn-danger"
                                  style={{ padding: "4px 9px", fontSize: "0.66rem" }}
                                >
                                  {isDeleting ? "..." : "Confirm"}
                                </button>
                                <button
                                  type="button"
                                  disabled={isDeleting}
                                  onClick={() => setConfirmDeleteCommentId(null)}
                                  className="bb-btn-secondary"
                                  style={{ padding: "4px 8px", fontSize: "0.66rem" }}
                                >
                                  Cancel
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        <p
                          style={{
                            margin: 0,
                            fontSize: "0.86rem",
                            color: "var(--bb-ink-soft)",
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

            {/* 3. VOTER ATTENDANCE */}
            <section className="bb-panel bb-panel--cyan" style={{ padding: "22px 20px" }}>
              <h2
                className="font-display"
                style={{ margin: "0 0 12px", fontSize: "1.2rem", color: "var(--bb-ink)" }}
              >
                VOTER ATTENDANCE ({roster.length})
              </h2>
              <div className="standings-table-wrap">
                <table className="standings-table">
                  <thead>
                    <tr>
                      <th>Player</th>
                      <th>Categories Voted</th>
                      <th>Table Salt Given</th>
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
                              style={{ backgroundColor: row.member.color }}
                            />
                            {row.member.name}
                          </span>
                        </td>
                        <td
                          className="tabular-nums"
                          style={{ color: "var(--bb-lime)", fontWeight: 700 }}
                        >
                          {row.categoriesVoted} / {editableAwards.length || 11}
                        </td>
                        <td
                          className="tabular-nums"
                          style={{ color: "var(--bb-pink)", fontWeight: 700 }}
                        >
                          🧂 {row.upvoteCount}
                        </td>
                        <td className="tabular-nums">{row.ownedCount}</td>
                        <td className="tabular-nums">{row.submittedCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* 4. DANGER ZONE */}
            <section
              className="bb-panel"
              style={{
                padding: "22px 20px",
                border: "2px solid var(--bb-pink)",
              }}
            >
              <DecoDivider label="DANGER ZONE" />
              <h2
                className="font-display"
                style={{ margin: "0 0 6px", fontSize: "1.08rem", color: "var(--bb-pink)" }}
              >
                WIPE ALL VOTES (RESET BALLOTS)
              </h2>
              <p style={{ margin: "0 0 14px", fontSize: "0.86rem", color: "var(--bb-ink-soft)" }}>
                Permanently deletes all ballots, Table Salt upvotes, and activity events
                while keeping players, award categories, and nominated decks. Type{" "}
                <strong style={{ color: "var(--bb-lime)" }}>I PAY THE ONE</strong> below
                to confirm.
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
                  className="bb-input"
                  style={{ maxWidth: 280 }}
                />
                <button
                  type="submit"
                  disabled={
                    resettingVotes ||
                    resetInput.trim().toUpperCase() !== "I PAY THE ONE"
                  }
                  className="bb-btn-danger"
                  style={{ padding: "10px 16px" }}
                >
                  {resettingVotes ? "WIPING..." : "WIPE ALL VOTES"}
                </button>
              </form>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
