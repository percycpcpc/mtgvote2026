"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ALL_AWARD_TEMPLATES,
  SEASON_PRESET_META,
  slugifyBoardSlug,
  type SeasonPresetId,
} from "@/lib/award-templates";
import { DecoDivider } from "./Ornaments";

interface HostUser {
  id: string;
  email: string;
  name: string | null;
  trialUsedAt: string | null;
}

interface HostBoardItem {
  id: string;
  slug: string;
  name: string;
  visibility: string;
  joinMode: string;
  requireVerifiedPlayers?: boolean;
  isDefault: boolean;
  createdAt: string;
  billing: {
    source: string;
    effectiveStatus: string;
    trialEndsAt: string | null;
    paidThrough: string | null;
    cancelAtPeriodEnd: boolean;
  } | null;
  activeSeason: {
    id: string;
    number: number;
    title: string;
    status: string;
  } | null;
  seasonCount: number;
  memberCount: number;
  entryCount: number;
  ballotCount: number;
}

function billingLabel(b: HostBoardItem["billing"]): { text: string; color: string } {
  if (!b) return { text: "NO BILLING", color: "var(--bb-pink)" };
  if (b.source === "internal") return { text: "INTERNAL", color: "var(--bb-lime)" };
  if (b.effectiveStatus === "pending") {
    return { text: "TRIAL READY (7D)", color: "var(--bb-cyan)" };
  }
  if (b.effectiveStatus === "trialing") {
    const days = b.trialEndsAt
      ? Math.max(
          0,
          Math.ceil((Date.parse(b.trialEndsAt) - Date.now()) / (24 * 60 * 60 * 1000))
        )
      : 7;
    return { text: `TRIALING (${days}D LEFT)`, color: "var(--bb-cyan)" };
  }
  if (b.effectiveStatus === "active") {
    return { text: "ACTIVE", color: "var(--bb-lime)" };
  }
  if (b.effectiveStatus === "past_due") {
    return { text: "PAST DUE", color: "var(--bb-amber)" };
  }
  return { text: b.effectiveStatus.toUpperCase(), color: "var(--bb-pink)" };
}

export function HostDashboardClient() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<HostUser | null>(null);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [boards, setBoards] = useState<HostBoardItem[]>([]);
  const [oauthProviders, setOauthProviders] = useState<{
    google: boolean;
    discord: boolean;
  }>({ google: false, discord: false });

  // Magic-link sign-in state
  const [email, setEmail] = useState("");
  const [sendingLink, setSendingLink] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [devMagicLink, setDevMagicLink] = useState<string | null>(null);

  // Create board modal/form state
  const [showCreate, setShowCreate] = useState(false);
  const [boardName, setBoardName] = useState("");
  const [boardSlug, setBoardSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [preset, setPreset] = useState<SeasonPresetId>("lightning_roast");
  const [monthlyTemplateKey, setMonthlyTemplateKey] = useState<string>("saltmine");
  const [seasonTitle, setSeasonTitle] = useState("Season 1");
  const [rosterInput, setRosterInput] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    try {
      const meRes = await fetch("/api/host/auth/me", { cache: "no-store" });
      if (!meRes.ok) {
        setUser(null);
        setIsSuperAdmin(false);
        setBoards([]);
        return;
      }
      const meJson = (await meRes.json()) as {
        user: HostUser | null;
        oauthProviders?: { google?: boolean; discord?: boolean };
      };
      if (meJson.oauthProviders) {
        setOauthProviders({
          google: Boolean(meJson.oauthProviders.google),
          discord: Boolean(meJson.oauthProviders.discord),
        });
      }
      if (!meJson.user) {
        setUser(null);
        setIsSuperAdmin(false);
        setBoards([]);
        return;
      }

      const res = await fetch("/api/host/boards", { cache: "no-store" });
      if (res.status === 401) {
        setUser(null);
        setIsSuperAdmin(false);
        setBoards([]);
        return;
      }
      if (!res.ok) return;
      const json = (await res.json()) as {
        isSuperAdmin?: boolean;
        user: HostUser;
        boards: HostBoardItem[];
      };
      setUser(json.user);
      setIsSuperAdmin(Boolean(json.isSuperAdmin));
      setBoards(json.boards ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const errCode = params.get("authError");
    if (!errCode) return;
    const errorMap: Record<string, string> = {
      oauth_canceled: "OAuth sign-in was canceled. Try again or use an email magic link.",
      oauth_state_mismatch: "Sign-in session expired. Please start sign-in again.",
      verified_email_required:
        "A verified email address on your Google or Discord account is required to sign in.",
      oauth_account_conflict:
        "That email address is already linked to a different sign-in provider account.",
      google_not_configured: "Google sign-in is not configured on this server.",
      discord_not_configured: "Discord sign-in is not configured on this server.",
    };
    setAuthError(
      errorMap[errCode] ?? "Unable to complete OAuth sign-in. Please try again or use email magic link."
    );
  }, []);

  const handleRequestMagicLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = email.trim();
    if (!cleaned) return;

    setSendingLink(true);
    setAuthError(null);
    setAuthNotice(null);
    setDevMagicLink(null);
    try {
      const res = await fetch("/api/host/auth/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: cleaned }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        message?: string;
        error?: string;
        devMagicLink?: string;
      };
      if (!res.ok) {
        setAuthError(json.error || "Unable to send sign-in link.");
        return;
      }
      setAuthNotice(
        json.message ||
          "Check your email for a single-use sign-in link (valid for 15 minutes)."
      );
      if (json.devMagicLink) {
        setDevMagicLink(json.devMagicLink);
      }
    } catch {
      setAuthError("Network error while requesting magic link.");
    } finally {
      setSendingLink(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/host/auth/logout", { method: "POST" });
    setUser(null);
    setIsSuperAdmin(false);
    setBoards([]);
  };

  const handleCreateBoard = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedName = boardName.trim();
    const cleanedSlug = boardSlug.trim().toLowerCase();
    if (!cleanedName) {
      setCreateError("Enter a board name.");
      return;
    }

    setCreating(true);
    setCreateError(null);
    try {
      const rosterNames = rosterInput
        .split(/[\n,]/)
        .map((n) => n.trim())
        .filter(Boolean);

      const res = await fetch("/api/host/boards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: cleanedName,
          slug: cleanedSlug || undefined,
          preset,
          monthlyTemplateKey: preset === "monthly_meme" ? monthlyTemplateKey : undefined,
          seasonTitle: seasonTitle.trim() || "Season 1",
          rosterNames: rosterNames.length > 0 ? rosterNames : undefined,
        }),
      });
      const json = (await res.json()) as {
        board?: { id: string; slug: string };
        error?: string;
      };
      if (!res.ok || !json.board) {
        setCreateError(json.error || "Unable to create board.");
        return;
      }

      setBoardName("");
      setBoardSlug("");
      setSlugTouched(false);
      setRosterInput("");
      setShowCreate(false);
      router.push(`/host/boards/${encodeURIComponent(json.board.id)}`);
    } catch {
      setCreateError("Network error while creating board.");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div>
      <section className="bb-stage-banner-section" style={{ padding: "28px 0 30px" }}>
        <div className="bb-container" style={{ textAlign: "center" }}>
          <div className="bb-eyebrow" style={{ marginBottom: 6 }}>
            MULTI-SEASON COMMANDER POD AWARDS
          </div>
          <h1
            className="font-display bb-title-shadow"
            style={{ margin: "0 0 8px", fontSize: "var(--text-stage-h1)" }}
          >
            HOST STUDIO
          </h1>
          <p
            style={{
              margin: "0 auto",
              maxWidth: 600,
              color: "var(--bb-ink-soft)",
              fontSize: "0.95rem",
            }}
          >
            Spin up a private Bracket Battle awards board for your Commander playgroup,
            invite players from WhatsApp or Discord, and lock permanent Hall of Fame crowns.
          </p>
        </div>
      </section>

      <div className="bb-container" style={{ paddingTop: 28 }}>
        {loading ? (
          <div className="bb-panel" style={{ padding: 36, textAlign: "center" }}>
            <span className="font-display" style={{ color: "var(--bb-cyan)" }}>
              CHECKING HOST SESSION...
            </span>
          </div>
        ) : !user ? (
          <div
            className="bb-panel bb-panel--cyan"
            style={{
              maxWidth: 480,
              margin: "0 auto",
              padding: "28px 24px",
              boxShadow: "6px 6px 0 var(--bb-pink)",
            }}
            data-testid="host-signin-card"
          >
            <h2
              className="font-display"
              style={{ margin: "0 0 8px", fontSize: "1.22rem", color: "var(--bb-ink)" }}
            >
              SIGN IN WITH MAGIC LINK
            </h2>
            <p style={{ margin: "0 0 18px", color: "var(--bb-ink-soft)", fontSize: "0.88rem" }}>
              Enter your email to receive a single-use sign-in link. No passwords or Discord
              account needed.
            </p>

            <form onSubmit={handleRequestMagicLink}>
              <label htmlFor="host-email-input" className="bb-label">
                Host Email Address
              </label>
              <input
                id="host-email-input"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@podnight.gg"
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
              {authNotice && (
                <div
                  role="status"
                  data-testid="magic-link-notice"
                  style={{
                    margin: "0 0 14px",
                    padding: "10px 12px",
                    borderRadius: 4,
                    backgroundColor: "var(--bb-surface-deep)",
                    border: "1px solid var(--bb-lime)",
                    color: "var(--bb-lime)",
                    fontSize: "0.86rem",
                  }}
                >
                  {authNotice}
                </div>
              )}
              {devMagicLink && (
                <div
                  data-testid="dev-magic-link-box"
                  style={{
                    margin: "0 0 14px",
                    padding: "12px",
                    borderRadius: 4,
                    backgroundColor: "#0c1528",
                    border: "2px solid var(--bb-cyan)",
                    fontSize: "0.82rem",
                  }}
                >
                  <div
                    className="font-display"
                    style={{ color: "var(--bb-cyan)", fontSize: "0.7rem", marginBottom: 6 }}
                  >
                    LOCAL DEV MODE (NO RESEND_API_KEY)
                  </div>
                  <a
                    href={devMagicLink}
                    className="bb-btn-primary"
                    style={{ display: "inline-block", width: "100%", textAlign: "center" }}
                    data-testid="dev-magic-link-anchor"
                  >
                    Open Magic Link Confirm Page →
                  </a>
                </div>
              )}
              <button
                type="submit"
                disabled={sendingLink || !email.trim()}
                className="bb-btn-primary"
                style={{ width: "100%" }}
                data-testid="request-magic-link-btn"
              >
                {sendingLink ? "SENDING LINK..." : "SEND SIGN-IN LINK →"}
              </button>
            </form>

            {/* Optional Google / Discord OAuth Sign-In */}
            <div style={{ marginTop: 18 }}>
              {oauthProviders.google || oauthProviders.discord ? (
                <div>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      marginBottom: 12,
                      color: "var(--bb-ink-muted)",
                      fontSize: "0.72rem",
                      fontWeight: 700,
                      letterSpacing: "0.08em",
                    }}
                  >
                    <span style={{ flex: 1, height: 1, backgroundColor: "var(--bb-border)" }} />
                    <span>OR CONTINUE WITH</span>
                    <span style={{ flex: 1, height: 1, backgroundColor: "var(--bb-border)" }} />
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {oauthProviders.google && (
                      <a
                        href="/api/host/auth/google/start"
                        className="bb-btn-secondary"
                        style={{ width: "100%", textAlign: "center" }}
                        data-testid="oauth-google-btn"
                      >
                        Continue with Google →
                      </a>
                    )}
                    {oauthProviders.discord && (
                      <a
                        href="/api/host/auth/discord/start"
                        className="bb-btn-secondary"
                        style={{ width: "100%", textAlign: "center" }}
                        data-testid="oauth-discord-btn"
                      >
                        Continue with Discord →
                      </a>
                    )}
                  </div>
                </div>
              ) : (
                <p
                  data-testid="oauth-not-configured-note"
                  style={{
                    margin: 0,
                    textAlign: "center",
                    fontSize: "0.76rem",
                    color: "var(--bb-ink-muted)",
                  }}
                >
                  Google / Discord sign-in not configured — email magic links are active.
                </p>
              )}
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
            {/* Host Identity Strip */}
            <div
              className="bb-panel bb-panel--cyan"
              style={{
                padding: "16px 20px",
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
              }}
            >
              <div>
                <div className="bb-eyebrow" style={{ marginBottom: 2 }}>
                  SIGNED IN AS HOST
                </div>
                <div style={{ fontWeight: 700, fontSize: "1rem", color: "var(--bb-ink)" }}>
                  {user.email}
                </div>
                <div style={{ fontSize: "0.8rem", color: "var(--bb-ink-muted)", marginTop: 2 }}>
                  {user.trialUsedAt
                    ? "Free 7-day trial used · Additional boards require $5/mo subscription"
                    : "7-day free trial available — starts when you open Season 1"}
                </div>
              </div>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                {isSuperAdmin && (
                  <Link
                    href="/super"
                    className="bb-btn-cyan"
                    data-testid="host-super-admin-link"
                  >
                    Super Admin →
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setShowCreate((v) => !v);
                    setCreateError(null);
                  }}
                  className="bb-btn-primary"
                  data-testid="toggle-create-board-btn"
                >
                  {showCreate ? "Close Form" : "+ Create a board"}
                </button>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="bb-btn-secondary"
                >
                  Sign out
                </button>
              </div>
            </div>

            {/* + Create a Board Form */}
            {showCreate && (
              <form
                onSubmit={handleCreateBoard}
                className="bb-panel bb-panel--lime"
                style={{ padding: "22px 20px", boxShadow: "5px 5px 0 var(--bb-cyan)" }}
                data-testid="create-board-form"
              >
                <h2
                  className="font-display"
                  style={{ margin: "0 0 6px", fontSize: "1.18rem", color: "var(--bb-lime)" }}
                >
                  CREATE A NEW COMMANDER BOARD
                </h2>
                <p style={{ margin: "0 0 18px", color: "var(--bb-ink-soft)", fontSize: "0.86rem" }}>
                  Setup is completely free — your 7-day trial clock only starts once you open
                  Season 1.
                </p>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
                    gap: 14,
                    marginBottom: 16,
                  }}
                >
                  <div>
                    <label htmlFor="create-board-name" className="bb-label">
                      Board Name
                    </label>
                    <input
                      id="create-board-name"
                      type="text"
                      required
                      maxLength={80}
                      value={boardName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setBoardName(val);
                        if (!slugTouched) {
                          setBoardSlug(slugifyBoardSlug(val));
                        }
                      }}
                      placeholder="e.g. Friday Night Salt Pod"
                      className="bb-input"
                    />
                  </div>

                  <div>
                    <label htmlFor="create-board-slug" className="bb-label">
                      Permanent URL Slug (/b/...)
                    </label>
                    <input
                      id="create-board-slug"
                      type="text"
                      required
                      maxLength={48}
                      value={boardSlug}
                      onChange={(e) => {
                        setSlugTouched(true);
                        setBoardSlug(e.target.value.toLowerCase());
                      }}
                      placeholder="friday-night-salt-pod"
                      className="bb-input"
                    />
                    <div style={{ marginTop: 4, fontSize: "0.75rem", color: "var(--bb-cyan)" }}>
                      URL: /b/{boardSlug || "your-pod-slug"}
                    </div>
                  </div>

                  <div>
                    <label htmlFor="create-season-title" className="bb-label">
                      Initial Season Title
                    </label>
                    <input
                      id="create-season-title"
                      type="text"
                      maxLength={80}
                      value={seasonTitle}
                      onChange={(e) => setSeasonTitle(e.target.value)}
                      placeholder="Season 1 · Winter 2026"
                      className="bb-input"
                    />
                  </div>
                </div>

                {/* Preset Picker */}
                <div style={{ marginBottom: 16 }}>
                  <div className="bb-label">Season Preset</div>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                      gap: 10,
                    }}
                  >
                    {SEASON_PRESET_META.map((opt) => {
                      const active = preset === opt.id;
                      const accent =
                        opt.id === "full_season"
                          ? "var(--bb-cyan)"
                          : opt.id === "monthly_meme"
                            ? "var(--bb-pink)"
                            : "var(--bb-lime)";
                      return (
                        <label
                          key={opt.id}
                          style={{
                            display: "flex",
                            gap: 10,
                            padding: 12,
                            borderRadius: 4,
                            backgroundColor: "var(--bb-surface-deep)",
                            border: active ? `2px solid ${accent}` : "1px solid var(--bb-border)",
                            cursor: "pointer",
                          }}
                          data-testid={`create-preset-${opt.id}`}
                        >
                          <input
                            type="radio"
                            name="preset"
                            value={opt.id}
                            checked={active}
                            onChange={() => setPreset(opt.id)}
                          />
                          <div>
                            <div
                              className="font-display"
                              style={{ fontSize: "0.78rem", color: accent }}
                            >
                              {opt.label.toUpperCase()} ({opt.badge})
                            </div>
                            <div
                              style={{
                                fontSize: "0.76rem",
                                color: "var(--bb-ink-muted)",
                                marginTop: 3,
                              }}
                            >
                              {opt.description}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>

                  {preset === "monthly_meme" && (
                    <div style={{ marginTop: 10 }}>
                      <label htmlFor="create-monthly-template" className="bb-label">
                        Pick Monthly Spotlight Award (1 of 11 Illustrated Templates)
                      </label>
                      <select
                        id="create-monthly-template"
                        value={monthlyTemplateKey}
                        onChange={(e) => setMonthlyTemplateKey(e.target.value)}
                        className="bb-select"
                        data-testid="create-monthly-template-select"
                      >
                        {ALL_AWARD_TEMPLATES.map((tpl) => (
                          <option
                            key={tpl.templateKey}
                            value={tpl.templateKey}
                            style={{ backgroundColor: "#10192e" }}
                          >
                            {String(tpl.artKey).padStart(2, "0")}. {tpl.title}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <div style={{ marginBottom: 16 }}>
                  <label htmlFor="create-roster-input" className="bb-label">
                    Optional Starter Roster (comma or newline separated — players can also join via invite)
                  </label>
                  <textarea
                    id="create-roster-input"
                    rows={2}
                    value={rosterInput}
                    onChange={(e) => setRosterInput(e.target.value)}
                    placeholder="Alex, Maya, Kenji, Sam"
                    className="bb-textarea"
                  />
                </div>

                {createError && (
                  <p role="alert" style={{ margin: "0 0 12px", color: "var(--bb-pink)", fontSize: "0.86rem" }}>
                    {createError}
                  </p>
                )}

                <div style={{ display: "flex", gap: 10 }}>
                  <button
                    type="submit"
                    disabled={creating}
                    className="bb-btn-primary"
                    data-testid="submit-create-board-btn"
                  >
                    {creating ? "CREATING BOARD..." : "CREATE BOARD DRAFT →"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCreate(false)}
                    className="bb-btn-secondary"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            <DecoDivider label={`YOUR BOARDS (${boards.length})`} />

            {boards.length === 0 ? (
              <div className="bb-panel bb-panel--pink" style={{ padding: 32, textAlign: "center" }}>
                <h2 className="font-display" style={{ marginTop: 0 }}>
                  NO BOARDS YET
                </h2>
                <p style={{ color: "var(--bb-ink-soft)", maxWidth: 460, margin: "6px auto 18px" }}>
                  Create your first playgroup board to pick awards, invite players, and kick off
                  your 7-day free trial when you&apos;re ready to open Season 1.
                </p>
                <button
                  type="button"
                  onClick={() => setShowCreate(true)}
                  className="bb-btn-primary"
                >
                  + Create your first board
                </button>
              </div>
            ) : (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(310px, 1fr))",
                  gap: 16,
                }}
              >
                {boards.map((board) => {
                  const badge = billingLabel(board.billing);
                  return (
                    <article
                      key={board.id}
                      className="bb-panel bb-panel--cyan"
                      style={{
                        padding: "18px 20px",
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "space-between",
                        gap: 14,
                      }}
                      data-testid={`host-board-card-${board.slug}`}
                    >
                      <div>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 8,
                            marginBottom: 8,
                          }}
                        >
                          <span
                            className="font-display"
                            style={{
                              fontSize: "0.68rem",
                              padding: "3px 8px",
                              borderRadius: 2,
                              backgroundColor: "var(--bb-surface-deep)",
                              border: `1px solid ${badge.color}`,
                              color: badge.color,
                            }}
                          >
                            {badge.text}
                          </span>
                          {board.activeSeason && (
                            <span
                              className="tabular-nums"
                              style={{
                                fontSize: "0.74rem",
                                fontWeight: 700,
                                color: "var(--bb-ink-muted)",
                              }}
                            >
                              S{board.activeSeason.number} · {board.activeSeason.status}
                            </span>
                          )}
                        </div>

                        <h3
                          className="font-display"
                          style={{ margin: "0 0 4px", fontSize: "1.15rem", color: "var(--bb-ink)" }}
                        >
                          {board.name}
                        </h3>
                        <div style={{ fontSize: "0.82rem", color: "var(--bb-cyan)", marginBottom: 10 }}>
                          /b/{board.slug}
                        </div>

                        <div
                          className="tabular-nums"
                          style={{
                            display: "flex",
                            flexWrap: "wrap",
                            gap: 12,
                            fontSize: "0.8rem",
                            color: "var(--bb-ink-soft)",
                          }}
                        >
                          <span>{board.memberCount} players</span>
                          <span>·</span>
                          <span>{board.entryCount} decks</span>
                          <span>·</span>
                          <span>{board.seasonCount} {board.seasonCount === 1 ? "season" : "seasons"}</span>
                        </div>
                      </div>

                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                        <Link
                          href={`/host/boards/${encodeURIComponent(board.id)}`}
                          className="bb-btn-primary"
                          style={{ flex: 1, textAlign: "center", padding: "8px 12px", fontSize: "0.74rem" }}
                        >
                          Manage board →
                        </Link>
                        <Link
                          href={`/b/${encodeURIComponent(board.slug)}`}
                          className="bb-btn-secondary"
                          style={{ padding: "8px 12px", fontSize: "0.74rem" }}
                        >
                          Open live
                        </Link>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
