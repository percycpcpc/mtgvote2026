"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type {
  SuperBillingBucket,
  SuperBoardDetailDTO,
  SuperBoardSummaryDTO,
  SuperClientDTO,
  SuperOverviewDTO,
} from "@/lib/super-admin";
import { DecoDivider } from "./Ornaments";

type ActiveTab = "boards" | "clients";
type BillingFilter = "all" | SuperBillingBucket;

type InlineActionState =
  | { type: "transfer"; boardId: string; targetEmail: string }
  | { type: "comp_internal"; boardId: string }
  | { type: "extend_trial"; boardId: string; days: 7 | 30 }
  | { type: "toggle_status"; boardId: string; disabled: boolean }
  | null;

type AuthState = "loading" | "unauthenticated" | "forbidden" | "authorized" | "error";

const BILLING_FILTER_OPTIONS: Array<{ id: BillingFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "internal", label: "Internal" },
  { id: "trialing", label: "Trialing" },
  { id: "active", label: "Paid Active" },
  { id: "past_due", label: "Past Due" },
  { id: "readOnly", label: "Read-only / Expired" },
  { id: "disabled", label: "Disabled" },
];

function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return "No activity";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "—";
  const diffSec = Math.floor((Date.now() - ms) / 1000);
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return formatShortDate(iso);
}

function billingBadgeMeta(
  bucket: SuperBillingBucket,
  billing?: SuperBoardSummaryDTO["billing"]
): { text: string; color: string; panelClass: string } {
  if (bucket === "disabled") {
    return { text: "DISABLED", color: "var(--bb-pink)", panelClass: "bb-panel--pink" };
  }
  if (bucket === "internal") {
    return { text: "INTERNAL", color: "var(--bb-lime)", panelClass: "bb-panel--lime" };
  }
  if (bucket === "active") {
    return {
      text: billing?.cancelAtPeriodEnd ? "PAID (ENDING)" : "PAID ACTIVE",
      color: "var(--bb-lime)",
      panelClass: "bb-panel--lime",
    };
  }
  if (bucket === "trialing") {
    if (billing?.effectiveStatus === "pending") {
      return { text: "TRIAL READY", color: "var(--bb-cyan)", panelClass: "bb-panel--cyan" };
    }
    const daysLeft = billing?.trialEndsAt
      ? Math.max(
          0,
          Math.ceil((Date.parse(billing.trialEndsAt) - Date.now()) / (24 * 60 * 60 * 1000))
        )
      : null;
    return {
      text: daysLeft !== null ? `TRIALING (${daysLeft}D LEFT)` : "TRIALING",
      color: "var(--bb-cyan)",
      panelClass: "bb-panel--cyan",
    };
  }
  if (bucket === "past_due") {
    return { text: "PAST DUE", color: "var(--bb-amber)", panelClass: "bb-panel--pink" };
  }
  return {
    text: billing?.effectiveStatus === "expired" ? "TRIAL EXPIRED" : "READ-ONLY",
    color: "var(--bb-pink)",
    panelClass: "bb-panel--pink",
  };
}

function canOfferExtendTrial(board: SuperBoardSummaryDTO): boolean {
  if (!board.billing) return true;
  if (board.billing.source === "trial") return true;
  if (board.billingBucket === "trialing" || board.billingBucket === "readOnly") {
    return true;
  }
  return false;
}

function SuperShellHeader({
  actorEmail,
  onRefresh,
  refreshing,
}: {
  actorEmail: string | null;
  onRefresh?: () => void;
  refreshing?: boolean;
}) {
  return (
    <header className="bb-header">
      <div className="bb-container bb-header-inner">
        <Link href="/super" className="bb-brand" aria-label="Jankies Super Admin Console">
          <span className="bb-brand-die" aria-hidden="true">
            ⚄
          </span>
          <span className="bb-brand-label">Jankies</span>
          <span className="bb-brand-edition" style={{ color: "var(--bb-lime)" }}>
            SUPER ADMIN
          </span>
        </Link>

        <nav className="bb-nav-links" aria-label="Super Admin Navigation">
          <Link href="/super" className="bb-nav-link" data-active="true">
            Super Admin
          </Link>
          <Link href="/host" className="bb-nav-link">
            Host Studio
          </Link>
          <Link href="/" className="bb-nav-link">
            Main Site
          </Link>
        </nav>

        <div className="bb-header-right">
          {actorEmail && (
            <span
              className="bb-super-actor-desktop"
              style={{
                fontSize: "0.76rem",
                color: "var(--bb-ink-muted)",
                maxWidth: 210,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
              title={actorEmail}
            >
              {actorEmail}
            </span>
          )}
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              className="bb-btn-secondary"
              style={{ padding: "6px 11px", fontSize: "0.68rem" }}
              data-testid="super-refresh-btn"
            >
              {refreshing ? "Syncing..." : "Refresh"}
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

export function SuperAdminClient() {
  const [authState, setAuthState] = useState<AuthState>("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const [overview, setOverview] = useState<SuperOverviewDTO | null>(null);
  const [boards, setBoards] = useState<SuperBoardSummaryDTO[]>([]);

  const [activeTab, setActiveTab] = useState<ActiveTab>("boards");
  const [boardSearch, setBoardSearch] = useState("");
  const [billingFilter, setBillingFilter] = useState<BillingFilter>("all");
  const [clientSearch, setClientSearch] = useState("");
  const [expandedClients, setExpandedClients] = useState<Record<string, boolean>>({});

  const [inlineAction, setInlineAction] = useState<InlineActionState>(null);
  const [submittingAction, setSubmittingAction] = useState(false);
  const [notice, setNotice] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  // Inspect drawer state
  const [inspectBoardId, setInspectBoardId] = useState<string | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [inspectDetail, setInspectDetail] = useState<SuperBoardDetailDTO | null>(null);

  const loadConsoleData = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setAuthState("loading");
    }
    setLoadError(null);

    try {
      const [overviewRes, boardsRes] = await Promise.all([
        fetch("/api/super/overview", { cache: "no-store" }),
        fetch("/api/super/boards", { cache: "no-store" }),
      ]);

      if (overviewRes.status === 401 || boardsRes.status === 401) {
        setOverview(null);
        setBoards([]);
        setAuthState("unauthenticated");
        return;
      }

      if (overviewRes.status === 403 || boardsRes.status === 403) {
        setOverview(null);
        setBoards([]);
        setAuthState("forbidden");
        return;
      }

      if (!overviewRes.ok || !boardsRes.ok) {
        setLoadError("Unable to load super admin telemetry right now.");
        setAuthState("error");
        return;
      }

      const [overviewJson, boardsJson] = (await Promise.all([
        overviewRes.json(),
        boardsRes.json(),
      ])) as [SuperOverviewDTO, { boards: SuperBoardSummaryDTO[] }];

      setOverview(overviewJson);
      setBoards(boardsJson.boards ?? []);
      setAuthState("authorized");

      setExpandedClients((prev) => {
        if (Object.keys(prev).length > 0) return prev;
        const next: Record<string, boolean> = {};
        for (const c of overviewJson.clients) {
          if (c.boardCount > 0) {
            next[c.id] = true;
          }
        }
        return next;
      });
    } catch {
      setLoadError("Network error while loading Super Admin console.");
      setAuthState("error");
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadConsoleData(false);
  }, [loadConsoleData]);

  const openInspectDrawer = useCallback(async (boardId: string) => {
    setInspectBoardId(boardId);
    setInspectLoading(true);
    setInspectError(null);
    setInspectDetail(null);

    try {
      const res = await fetch(`/api/super/boards/${encodeURIComponent(boardId)}`, {
        cache: "no-store",
      });
      const json = (await res.json()) as SuperBoardDetailDTO & { error?: string };
      if (!res.ok) {
        setInspectError(json.error || "Unable to load board details.");
        return;
      }
      setInspectDetail(json);
    } catch {
      setInspectError("Network error while loading board details.");
    } finally {
      setInspectLoading(false);
    }
  }, []);

  const closeInspectDrawer = useCallback(() => {
    setInspectBoardId(null);
    setInspectDetail(null);
    setInspectError(null);
  }, []);

  useEffect(() => {
    if (!inspectBoardId) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        closeInspectDrawer();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [inspectBoardId, closeInspectDrawer]);

  const executeTransfer = async (boardId: string, targetEmail: string) => {
    const cleaned = targetEmail.trim().toLowerCase();
    if (!cleaned) {
      setNotice({ tone: "error", text: "Enter a target email address." });
      return;
    }

    setSubmittingAction(true);
    setNotice(null);
    try {
      const res = await fetch(
        `/api/super/boards/${encodeURIComponent(boardId)}/transfer`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ targetEmail: cleaned }),
        }
      );
      const json = (await res.json()) as {
        boardId?: string;
        owner?: { id: string; email: string; name: string | null };
        error?: string;
      };
      if (!res.ok || !json.owner) {
        setNotice({
          tone: "error",
          text: json.error || "Unable to transfer board ownership.",
        });
        return;
      }
      setInlineAction(null);
      setNotice({
        tone: "success",
        text: `Ownership transferred to ${json.owner.email}.`,
      });
      await loadConsoleData(true);
      if (inspectBoardId === boardId) {
        await openInspectDrawer(boardId);
      }
    } catch {
      setNotice({ tone: "error", text: "Network error while transferring board." });
    } finally {
      setSubmittingAction(false);
    }
  };

  const executeBillingAction = async (
    boardId: string,
    payload: { action: "comp_internal" } | { action: "extend_trial"; days: number }
  ) => {
    setSubmittingAction(true);
    setNotice(null);
    try {
      const res = await fetch(
        `/api/super/boards/${encodeURIComponent(boardId)}/billing`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setNotice({
          tone: "error",
          text: json.error || "Unable to update board billing.",
        });
        return;
      }
      setInlineAction(null);
      setNotice({
        tone: "success",
        text:
          payload.action === "comp_internal"
            ? "Board upgraded to Internal comp billing."
            : `Board trial extended by +${payload.days} days.`,
      });
      await loadConsoleData(true);
      if (inspectBoardId === boardId) {
        await openInspectDrawer(boardId);
      }
    } catch {
      setNotice({ tone: "error", text: "Network error while updating billing." });
    } finally {
      setSubmittingAction(false);
    }
  };

  const executeToggleStatus = async (boardId: string, disabled: boolean) => {
    setSubmittingAction(true);
    setNotice(null);
    try {
      const res = await fetch(
        `/api/super/boards/${encodeURIComponent(boardId)}/status`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ disabled }),
        }
      );
      const json = (await res.json()) as {
        disabled?: boolean;
        revokedPlayerSessions?: number;
        error?: string;
      };
      if (!res.ok) {
        setNotice({
          tone: "error",
          text: json.error || "Unable to update board status.",
        });
        return;
      }
      setInlineAction(null);
      setNotice({
        tone: "success",
        text: disabled
          ? `Board disabled (${json.revokedPlayerSessions ?? 0} active player session${json.revokedPlayerSessions === 1 ? "" : "s"} revoked).`
          : "Board re-enabled.",
      });
      await loadConsoleData(true);
      if (inspectBoardId === boardId) {
        await openInspectDrawer(boardId);
      }
    } catch {
      setNotice({ tone: "error", text: "Network error while updating board status." });
    } finally {
      setSubmittingAction(false);
    }
  };

  const filteredBoards = useMemo(() => {
    const q = boardSearch.trim().toLowerCase();
    return boards.filter((b) => {
      if (billingFilter !== "all" && b.billingBucket !== billingFilter) {
        return false;
      }
      if (!q) return true;
      return (
        b.name.toLowerCase().includes(q) ||
        b.slug.toLowerCase().includes(q) ||
        b.owner.email.toLowerCase().includes(q) ||
        (b.owner.name ?? "").toLowerCase().includes(q)
      );
    });
  }, [boards, boardSearch, billingFilter]);

  const filteredClients = useMemo(() => {
    const list = overview?.clients ?? [];
    const q = clientSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.email.toLowerCase().includes(q) ||
        (c.name ?? "").toLowerCase().includes(q) ||
        c.ownedBoards.some(
          (b) =>
            b.name.toLowerCase().includes(q) || b.slug.toLowerCase().includes(q)
        )
    );
  }, [overview, clientSearch]);

  const bucketCounts = useMemo(() => {
    const counts: Record<BillingFilter, number> = {
      all: boards.length,
      internal: 0,
      trialing: 0,
      active: 0,
      past_due: 0,
      readOnly: 0,
      disabled: 0,
    };
    for (const b of boards) {
      counts[b.billingBucket] += 1;
    }
    return counts;
  }, [boards]);

  const actorEmail = overview?.actor.email ?? null;

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <SuperShellHeader
        actorEmail={actorEmail}
        onRefresh={authState === "authorized" ? () => void loadConsoleData(true) : undefined}
        refreshing={refreshing}
      />

      <main className="bb-main">
        <section className="bb-stage-banner-section" style={{ padding: "24px 0 26px" }}>
          <div className="bb-container" style={{ textAlign: "center" }}>
            <div className="bb-eyebrow" style={{ marginBottom: 6 }}>
              PLATFORM OPERATIONS · OWNER CONTROLS
            </div>
            <h1
              className="font-display bb-title-shadow"
              style={{ margin: "0 0 8px", fontSize: "var(--text-stage-h1)" }}
            >
              SUPER ADMIN CONSOLE
            </h1>
            <p
              style={{
                margin: "0 auto",
                maxWidth: 640,
                color: "var(--bb-ink-soft)",
                fontSize: "0.92rem",
              }}
            >
              Inspect every playgroup board, host client, billing state, and usage tally —
              and safely transfer board ownership, extend trials, or disable retired boards.
            </p>
          </div>
        </section>

        <div className="bb-container" style={{ paddingTop: 24, paddingBottom: 40 }}>
          {authState === "loading" && (
            <div className="bb-panel bb-panel--cyan" style={{ padding: 36, textAlign: "center" }}>
              <span className="font-display" style={{ color: "var(--bb-cyan)" }}>
                VERIFYING SUPER ADMIN CLEARANCE...
              </span>
            </div>
          )}

          {authState === "unauthenticated" && (
            <div
              className="bb-panel bb-panel--cyan"
              style={{
                maxWidth: 500,
                margin: "0 auto",
                padding: "28px 24px",
                textAlign: "center",
                boxShadow: "6px 6px 0 var(--bb-pink)",
              }}
              data-testid="super-signed-out-panel"
            >
              <div className="bb-eyebrow" style={{ marginBottom: 6 }}>
                AUTHENTICATION REQUIRED
              </div>
              <h2 className="font-display" style={{ margin: "0 0 10px", fontSize: "1.3rem" }}>
                SIGN IN TO CONTINUE
              </h2>
              <p style={{ margin: "0 0 20px", color: "var(--bb-ink-soft)", fontSize: "0.9rem" }}>
                Sign in with your Host account in Host Studio first. Super Admin access is
                granted automatically to allowlisted platform operators.
              </p>
              <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
                <Link href="/host" className="bb-btn-primary">
                  Sign in via Host Studio →
                </Link>
                <Link href="/" className="bb-btn-secondary">
                  Back to Main Site
                </Link>
              </div>
            </div>
          )}

          {authState === "forbidden" && (
            <div
              className="bb-panel bb-panel--pink"
              style={{
                maxWidth: 540,
                margin: "0 auto",
                padding: "30px 24px",
                textAlign: "center",
                boxShadow: "6px 6px 0 var(--bb-cyan)",
              }}
              data-testid="super-forbidden-panel"
            >
              <div
                className="font-display"
                style={{ fontSize: "0.78rem", color: "var(--bb-pink)", marginBottom: 6 }}
              >
                HTTP 403 · ACCESS RESTRICTED
              </div>
              <h2 className="font-display" style={{ margin: "0 0 10px", fontSize: "1.45rem" }}>
                SUPER ADMIN ACCESS REQUIRED
              </h2>
              <p style={{ margin: "0 0 22px", color: "var(--bb-ink-soft)", fontSize: "0.9rem" }}>
                Your current Host account is not on the platform super admin allowlist. No
                platform telemetry or client records were loaded.
              </p>
              <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
                <Link href="/host" className="bb-btn-primary">
                  Return to Host Studio →
                </Link>
                <Link href="/" className="bb-btn-secondary">
                  Back to Main Site
                </Link>
              </div>
            </div>
          )}

          {authState === "error" && (
            <div
              className="bb-panel bb-panel--pink"
              style={{ maxWidth: 520, margin: "0 auto", padding: 24, textAlign: "center" }}
            >
              <h2 className="font-display" style={{ marginTop: 0, color: "var(--bb-pink)" }}>
                CONSOLE LOAD ERROR
              </h2>
              <p style={{ color: "var(--bb-ink-soft)" }}>{loadError}</p>
              <button
                type="button"
                onClick={() => void loadConsoleData(false)}
                className="bb-btn-primary"
              >
                Retry
              </button>
            </div>
          )}

          {authState === "authorized" && overview && (
            <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
              {/* Action Feedback Notice */}
              {notice && (
                <div
                  role="status"
                  data-testid="super-notice-banner"
                  className="bb-panel"
                  style={{
                    padding: "12px 16px",
                    borderColor: notice.tone === "success" ? "var(--bb-lime)" : "var(--bb-pink)",
                    borderLeft: `4px solid ${notice.tone === "success" ? "var(--bb-lime)" : "var(--bb-pink)"}`,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                  }}
                >
                  <span
                    style={{
                      fontSize: "0.88rem",
                      fontWeight: 600,
                      color: notice.tone === "success" ? "var(--bb-lime)" : "var(--bb-pink)",
                    }}
                  >
                    {notice.text}
                  </span>
                  <button
                    type="button"
                    onClick={() => setNotice(null)}
                    className="modal-close-x"
                    aria-label="Dismiss notification"
                    style={{ width: 28, height: 28, fontSize: "1rem" }}
                  >
                    ×
                  </button>
                </div>
              )}

              {/* 1. Platform Overview Strip */}
              <section aria-label="Platform Overview" data-testid="super-overview-strip">
                <div className="bb-super-stats-grid">
                  <div className="bb-super-stat-card" style={{ borderTopColor: "var(--bb-cyan)" }}>
                    <div className="bb-eyebrow" style={{ fontSize: "0.68rem" }}>
                      Clients
                    </div>
                    <div className="bb-super-stat-value tabular-nums">
                      {overview.totals.userCount}
                    </div>
                    <div className="bb-super-stat-sub tabular-nums">
                      {overview.totals.memberCount} players · {overview.totals.inviteCount} invites
                    </div>
                  </div>

                  <div className="bb-super-stat-card" style={{ borderTopColor: "var(--bb-lime)" }}>
                    <div className="bb-eyebrow" style={{ fontSize: "0.68rem", color: "var(--bb-lime)" }}>
                      Boards
                    </div>
                    <div className="bb-super-stat-value tabular-nums">
                      {overview.totals.boardCount}
                    </div>
                    <div className="bb-super-stat-sub tabular-nums">
                      {overview.totals.openSeasonCount} open seasons
                    </div>
                  </div>

                  <div className="bb-super-stat-card" style={{ borderTopColor: "var(--bb-lime)" }}>
                    <div className="bb-eyebrow" style={{ fontSize: "0.68rem", color: "var(--bb-lime)" }}>
                      Active / Trialing
                    </div>
                    <div className="bb-super-stat-value tabular-nums">
                      {overview.billingBuckets.internal + overview.billingBuckets.active}
                      <span
                        style={{
                          fontSize: "0.78rem",
                          color: "var(--bb-cyan)",
                          marginLeft: 6,
                        }}
                      >
                        / {overview.billingBuckets.trialing} trial
                      </span>
                    </div>
                    <div className="bb-super-stat-sub tabular-nums">
                      {overview.billingBuckets.internal} internal · {overview.billingBuckets.active} paid
                    </div>
                  </div>

                  <div
                    className="bb-super-stat-card"
                    style={{
                      borderTopColor:
                        overview.billingBuckets.readOnly +
                          overview.billingBuckets.past_due +
                          overview.billingBuckets.disabled >
                        0
                          ? "var(--bb-amber)"
                          : "var(--bb-border)",
                    }}
                  >
                    <div className="bb-eyebrow" style={{ fontSize: "0.68rem", color: "var(--bb-amber)" }}>
                      Read-only / Disabled
                    </div>
                    <div className="bb-super-stat-value tabular-nums">
                      {overview.billingBuckets.readOnly + overview.billingBuckets.disabled}
                    </div>
                    <div className="bb-super-stat-sub tabular-nums">
                      {overview.billingBuckets.readOnly} read-only · {overview.billingBuckets.past_due} past due ·{" "}
                      {overview.billingBuckets.disabled} disabled
                    </div>
                  </div>

                  <div className="bb-super-stat-card" style={{ borderTopColor: "var(--bb-cyan)" }}>
                    <div className="bb-eyebrow" style={{ fontSize: "0.68rem" }}>
                      Total Decks
                    </div>
                    <div className="bb-super-stat-value tabular-nums">
                      {overview.totals.entryCount}
                    </div>
                    <div className="bb-super-stat-sub">Nominated commanders</div>
                  </div>

                  <div className="bb-super-stat-card" style={{ borderTopColor: "var(--bb-lime)" }}>
                    <div className="bb-eyebrow" style={{ fontSize: "0.68rem", color: "var(--bb-lime)" }}>
                      Total Ballots
                    </div>
                    <div className="bb-super-stat-value tabular-nums">
                      {overview.totals.ballotCount}
                    </div>
                    <div className="bb-super-stat-sub tabular-nums">
                      {overview.totals.upvoteCount} salt upvotes
                    </div>
                  </div>

                  <div className="bb-super-stat-card" style={{ borderTopColor: "var(--bb-cyan)" }}>
                    <div className="bb-eyebrow" style={{ fontSize: "0.68rem" }}>
                      Total Comments
                    </div>
                    <div className="bb-super-stat-value tabular-nums">
                      {overview.totals.commentCount}
                    </div>
                    <div className="bb-super-stat-sub">Counts only (privacy-safe)</div>
                  </div>

                  <div
                    className="bb-super-stat-card"
                    style={{
                      borderTopColor:
                        overview.totals.openReportCount > 0
                          ? "var(--bb-pink)"
                          : "var(--bb-lime)",
                    }}
                  >
                    <div
                      className="bb-eyebrow"
                      style={{
                        fontSize: "0.68rem",
                        color:
                          overview.totals.openReportCount > 0
                            ? "var(--bb-pink)"
                            : "var(--bb-lime)",
                      }}
                    >
                      Open Reports
                    </div>
                    <div
                      className="bb-super-stat-value tabular-nums"
                      style={{
                        color:
                          overview.totals.openReportCount > 0
                            ? "var(--bb-pink)"
                            : "var(--bb-ink)",
                      }}
                    >
                      {overview.totals.openReportCount}
                    </div>
                    <div className="bb-super-stat-sub">
                      {overview.totals.openReportCount > 0
                        ? "Flagged across boards"
                        : "Queue clear"}
                    </div>
                  </div>
                </div>
              </section>

              {/* Tab Navigation Bar */}
              <div className="bb-super-tabs-bar">
                <div className="bb-super-tabs" role="tablist" aria-label="Super Admin Sections">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "boards"}
                    data-active={activeTab === "boards" ? "true" : "false"}
                    onClick={() => setActiveTab("boards")}
                    className="bb-super-tab"
                    data-testid="super-tab-boards"
                  >
                    Boards &amp; Usage
                    <span className="tabular-nums">({boards.length})</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === "clients"}
                    data-active={activeTab === "clients" ? "true" : "false"}
                    onClick={() => setActiveTab("clients")}
                    className="bb-super-tab"
                    data-testid="super-tab-clients"
                  >
                    Clients
                    <span className="tabular-nums">({overview.clients.length})</span>
                  </button>
                </div>

                <div style={{ fontSize: "0.78rem", color: "var(--bb-ink-muted)" }}>
                  Signed in as <strong style={{ color: "var(--bb-ink)" }}>{overview.actor.email}</strong>
                </div>
              </div>

              {/* 2. Boards & Usage Tab */}
              {activeTab === "boards" && (
                <section aria-label="Boards and Usage" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                  <div className="bb-panel" style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 12 }}>
                    <div className="bb-super-toolbar">
                      <div style={{ flex: "1 1 260px", minWidth: 0 }}>
                        <label htmlFor="super-board-search" className="sr-only">
                          Search boards
                        </label>
                        <input
                          id="super-board-search"
                          type="search"
                          value={boardSearch}
                          onChange={(e) => setBoardSearch(e.target.value)}
                          placeholder="Filter by board name, slug, or owner email..."
                          className="bb-input"
                          data-testid="super-board-search"
                        />
                      </div>
                      {(boardSearch || billingFilter !== "all") && (
                        <button
                          type="button"
                          onClick={() => {
                            setBoardSearch("");
                            setBillingFilter("all");
                          }}
                          className="bb-btn-secondary"
                          style={{ padding: "8px 12px", fontSize: "0.7rem" }}
                        >
                          Reset Filters
                        </button>
                      )}
                    </div>

                    <div className="bb-super-filter-pills" role="group" aria-label="Filter by billing status">
                      {BILLING_FILTER_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          data-active={billingFilter === opt.id ? "true" : "false"}
                          onClick={() => setBillingFilter(opt.id)}
                          className="bb-super-filter-pill tabular-nums"
                          data-testid={`super-filter-${opt.id}`}
                        >
                          <span>{opt.label}</span>
                          <span>({bucketCounts[opt.id]})</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {filteredBoards.length === 0 ? (
                    <div className="bb-panel bb-panel--cyan" style={{ padding: 28, textAlign: "center" }}>
                      <p style={{ margin: 0, color: "var(--bb-ink-soft)" }}>
                        No boards match your current search and billing filter.
                      </p>
                    </div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                      {filteredBoards.map((board) => {
                        const badge = billingBadgeMeta(board.billingBucket, board.billing);
                        const isTransferOpen =
                          inlineAction?.type === "transfer" &&
                          inlineAction.boardId === board.id;
                        const isCompOpen =
                          inlineAction?.type === "comp_internal" &&
                          inlineAction.boardId === board.id;
                        const isExtendOpen =
                          inlineAction?.type === "extend_trial" &&
                          inlineAction.boardId === board.id;
                        const isStatusOpen =
                          inlineAction?.type === "toggle_status" &&
                          inlineAction.boardId === board.id;
                        const isDisabled = board.disabledAt !== null;

                        return (
                          <article
                            key={board.id}
                            className={`bb-panel ${badge.panelClass} bb-super-board-card`}
                            data-testid={`super-board-row-${board.slug}`}
                          >
                            <div className="bb-super-board-top">
                              <div style={{ minWidth: 0, flex: "1 1 280px" }}>
                                <div
                                  style={{
                                    display: "flex",
                                    flexWrap: "wrap",
                                    alignItems: "center",
                                    gap: 8,
                                    marginBottom: 4,
                                  }}
                                >
                                  <h3
                                    className="font-display bb-super-wrap-anywhere"
                                    style={{
                                      margin: 0,
                                      fontSize: "1.08rem",
                                      color: "var(--bb-ink)",
                                    }}
                                  >
                                    {board.name}
                                  </h3>
                                  {board.isDefault && (
                                    <span
                                      className="bb-super-badge"
                                      style={{
                                        borderColor: "var(--bb-lime)",
                                        color: "var(--bb-lime)",
                                      }}
                                    >
                                      DEFAULT
                                    </span>
                                  )}
                                  <span
                                    className="bb-super-badge"
                                    style={{
                                      borderColor: badge.color,
                                      color: badge.color,
                                    }}
                                  >
                                    {badge.text}
                                  </span>
                                  {board.activeSeason && (
                                    <span
                                      className="bb-super-badge tabular-nums"
                                      style={{
                                        borderColor:
                                          board.activeSeason.status === "OPEN"
                                            ? "var(--bb-cyan)"
                                            : "var(--bb-border)",
                                        color:
                                          board.activeSeason.status === "OPEN"
                                            ? "var(--bb-cyan)"
                                            : "var(--bb-ink-muted)",
                                      }}
                                    >
                                      S{board.activeSeason.number} · {board.activeSeason.status}
                                    </span>
                                  )}
                                  {board.counts.openReports > 0 && (
                                    <span
                                      className="bb-super-badge tabular-nums"
                                      style={{
                                        borderColor: "var(--bb-pink)",
                                        color: "var(--bb-pink)",
                                      }}
                                    >
                                      {board.counts.openReports} OPEN REPORT
                                      {board.counts.openReports === 1 ? "" : "S"}
                                    </span>
                                  )}
                                </div>

                                <div
                                  style={{
                                    display: "flex",
                                    flexWrap: "wrap",
                                    alignItems: "center",
                                    gap: "6px 14px",
                                    fontSize: "0.84rem",
                                    color: "var(--bb-ink-soft)",
                                  }}
                                >
                                  <Link
                                    href={`/b/${encodeURIComponent(board.slug)}`}
                                    style={{
                                      color: "var(--bb-cyan)",
                                      fontWeight: 700,
                                    }}
                                  >
                                    /b/{board.slug} ↗
                                  </Link>
                                  <span className="bb-super-wrap-anywhere">
                                    Owner:{" "}
                                    <strong style={{ color: "var(--bb-ink)" }}>
                                      {board.owner.email}
                                    </strong>
                                    {board.owner.name ? ` (${board.owner.name})` : ""}
                                  </span>
                                  <span
                                    style={{ color: "var(--bb-ink-muted)", fontSize: "0.78rem" }}
                                    title={formatDateTime(board.lastActivityAt)}
                                  >
                                    Active {formatRelativeTime(board.lastActivityAt)}
                                  </span>
                                </div>
                              </div>

                              <div
                                className="tabular-nums"
                                style={{
                                  display: "flex",
                                  flexWrap: "wrap",
                                  alignItems: "center",
                                  gap: "6px 10px",
                                  padding: "7px 11px",
                                  borderRadius: 4,
                                  backgroundColor: "var(--bb-surface-deep)",
                                  border: "1px solid var(--bb-border-subtle)",
                                  fontSize: "0.8rem",
                                  color: "var(--bb-ink-soft)",
                                }}
                              >
                                <span>
                                  <strong style={{ color: "var(--bb-ink)" }}>
                                    {board.counts.members}
                                  </strong>{" "}
                                  Players
                                </span>
                                <span style={{ color: "var(--bb-border)" }}>·</span>
                                <span>
                                  <strong style={{ color: "var(--bb-ink)" }}>
                                    {board.counts.entries}
                                  </strong>{" "}
                                  Decks
                                </span>
                                <span style={{ color: "var(--bb-border)" }}>·</span>
                                <span>
                                  <strong style={{ color: "var(--bb-ink)" }}>
                                    {board.counts.ballots}
                                  </strong>{" "}
                                  Ballots
                                </span>
                                <span style={{ color: "var(--bb-border)" }}>·</span>
                                <span>
                                  <strong style={{ color: "var(--bb-ink)" }}>
                                    {board.counts.upvotes}
                                  </strong>{" "}
                                  Salt
                                </span>
                                <span style={{ color: "var(--bb-border)" }}>·</span>
                                <span>
                                  <strong style={{ color: "var(--bb-ink)" }}>
                                    {board.counts.comments}
                                  </strong>{" "}
                                  Comments
                                </span>
                              </div>
                            </div>

                            {/* Action Buttons */}
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                              <button
                                type="button"
                                onClick={() => void openInspectDrawer(board.id)}
                                className="bb-btn-cyan"
                                style={{ padding: "7px 13px", fontSize: "0.7rem" }}
                                data-testid={`inspect-board-${board.slug}`}
                              >
                                Inspect
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  setInlineAction(
                                    isTransferOpen
                                      ? null
                                      : {
                                          type: "transfer",
                                          boardId: board.id,
                                          targetEmail: "",
                                        }
                                  )
                                }
                                className="bb-btn-secondary"
                                style={{ padding: "7px 12px", fontSize: "0.7rem" }}
                                data-testid={`transfer-board-${board.slug}`}
                              >
                                Transfer Owner
                              </button>

                              {board.billing?.source !== "internal" && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setInlineAction(
                                      isCompOpen
                                        ? null
                                        : { type: "comp_internal", boardId: board.id }
                                    )
                                  }
                                  className="bb-btn-secondary"
                                  style={{
                                    padding: "7px 12px",
                                    fontSize: "0.7rem",
                                    borderColor: "var(--bb-lime)",
                                    color: "var(--bb-lime)",
                                  }}
                                  data-testid={`comp-board-${board.slug}`}
                                >
                                  Comp Internal
                                </button>
                              )}

                              {canOfferExtendTrial(board) && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setInlineAction(
                                        isExtendOpen && inlineAction.days === 7
                                          ? null
                                          : { type: "extend_trial", boardId: board.id, days: 7 }
                                      )
                                    }
                                    className="bb-btn-secondary"
                                    style={{ padding: "7px 11px", fontSize: "0.7rem" }}
                                    data-testid={`extend-trial-7-${board.slug}`}
                                  >
                                    Extend +7d
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setInlineAction(
                                        isExtendOpen && inlineAction.days === 30
                                          ? null
                                          : { type: "extend_trial", boardId: board.id, days: 30 }
                                      )
                                    }
                                    className="bb-btn-secondary"
                                    style={{ padding: "7px 11px", fontSize: "0.7rem" }}
                                    data-testid={`extend-trial-30-${board.slug}`}
                                  >
                                    Extend +30d
                                  </button>
                                </>
                              )}

                              <button
                                type="button"
                                disabled={board.isDefault && !isDisabled}
                                title={
                                  board.isDefault && !isDisabled
                                    ? "Cannot disable the default board; transfer or unset default first."
                                    : undefined
                                }
                                onClick={() =>
                                  setInlineAction(
                                    isStatusOpen
                                      ? null
                                      : {
                                          type: "toggle_status",
                                          boardId: board.id,
                                          disabled: !isDisabled,
                                        }
                                  )
                                }
                                className={isDisabled ? "bb-btn-secondary" : "bb-btn-danger"}
                                style={{ padding: "7px 12px", fontSize: "0.7rem" }}
                                data-testid={`toggle-status-${board.slug}`}
                              >
                                {isDisabled ? "Re-enable Board" : "Disable Board"}
                              </button>
                            </div>

                            {/* Inline Confirm Panels */}
                            {isTransferOpen && (
                              <form
                                className="bb-super-inline-confirm"
                                data-testid={`transfer-form-${board.slug}`}
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  void executeTransfer(board.id, inlineAction.targetEmail);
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
                                  <label
                                    htmlFor={`transfer-email-${board.id}`}
                                    className="bb-label"
                                    style={{ marginBottom: 0 }}
                                  >
                                    Transfer &ldquo;{board.name}&rdquo; to Host Email
                                  </label>
                                  {actorEmail &&
                                    actorEmail.toLowerCase() !== board.owner.email.toLowerCase() && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setInlineAction({
                                            type: "transfer",
                                            boardId: board.id,
                                            targetEmail: actorEmail,
                                          })
                                        }
                                        className="bb-super-filter-pill"
                                        style={{ fontSize: "0.7rem", padding: "3px 8px" }}
                                      >
                                        Assign to me ({actorEmail})
                                      </button>
                                    )}
                                </div>
                                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                                  <input
                                    id={`transfer-email-${board.id}`}
                                    type="email"
                                    required
                                    value={inlineAction.targetEmail}
                                    onChange={(e) =>
                                      setInlineAction({
                                        type: "transfer",
                                        boardId: board.id,
                                        targetEmail: e.target.value,
                                      })
                                    }
                                    placeholder="target-host@example.com"
                                    className="bb-input"
                                    style={{ flex: "1 1 220px" }}
                                    autoFocus
                                  />
                                  <button
                                    type="submit"
                                    disabled={submittingAction || !inlineAction.targetEmail.trim()}
                                    className="bb-btn-primary"
                                    style={{ padding: "8px 16px", fontSize: "0.74rem" }}
                                  >
                                    {submittingAction ? "Transferring..." : "Confirm Transfer"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setInlineAction(null)}
                                    className="bb-btn-secondary"
                                    style={{ padding: "8px 12px", fontSize: "0.72rem" }}
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </form>
                            )}

                            {isCompOpen && (
                              <div className="bb-super-inline-confirm" style={{ borderColor: "var(--bb-lime)" }}>
                                <div style={{ fontSize: "0.85rem", color: "var(--bb-ink)" }}>
                                  Comp <strong>{board.name}</strong> as an{" "}
                                  <strong style={{ color: "var(--bb-lime)" }}>Internal</strong>{" "}
                                  board? Billing will become always-active without Stripe charges.
                                </div>
                                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                                  <button
                                    type="button"
                                    disabled={submittingAction}
                                    onClick={() =>
                                      void executeBillingAction(board.id, {
                                        action: "comp_internal",
                                      })
                                    }
                                    className="bb-btn-primary"
                                    style={{ padding: "8px 16px", fontSize: "0.74rem" }}
                                  >
                                    {submittingAction ? "Saving..." : "Confirm Comp Internal"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setInlineAction(null)}
                                    className="bb-btn-secondary"
                                    style={{ padding: "8px 12px", fontSize: "0.72rem" }}
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            )}

                            {isExtendOpen && (
                              <div className="bb-super-inline-confirm">
                                <div style={{ fontSize: "0.85rem", color: "var(--bb-ink)" }}>
                                  Extend trial for <strong>{board.name}</strong> by{" "}
                                  <strong style={{ color: "var(--bb-cyan)" }}>
                                    +{inlineAction.days} days
                                  </strong>
                                  ? Computed from max(now, current trial end). Does not consume the
                                  host&apos;s one-time trial flag.
                                </div>
                                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                                  <button
                                    type="button"
                                    disabled={submittingAction}
                                    onClick={() =>
                                      void executeBillingAction(board.id, {
                                        action: "extend_trial",
                                        days: inlineAction.days,
                                      })
                                    }
                                    className="bb-btn-primary"
                                    style={{ padding: "8px 16px", fontSize: "0.74rem" }}
                                  >
                                    {submittingAction
                                      ? "Extending..."
                                      : `Confirm +${inlineAction.days}d Trial`}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setInlineAction(null)}
                                    className="bb-btn-secondary"
                                    style={{ padding: "8px 12px", fontSize: "0.72rem" }}
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            )}

                            {isStatusOpen && (
                              <div
                                className="bb-super-inline-confirm"
                                style={{
                                  borderColor: inlineAction.disabled
                                    ? "var(--bb-pink)"
                                    : "var(--bb-lime)",
                                }}
                              >
                                <div style={{ fontSize: "0.85rem", color: "var(--bb-ink)" }}>
                                  {inlineAction.disabled ? (
                                    <>
                                      Disable <strong>{board.name}</strong>? Public access will
                                      return 404 and all active player sessions on this board will
                                      be immediately revoked.
                                    </>
                                  ) : (
                                    <>
                                      Re-enable <strong>{board.name}</strong>? The board will
                                      immediately return online with its existing seasons and data.
                                    </>
                                  )}
                                </div>
                                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                                  <button
                                    type="button"
                                    disabled={submittingAction}
                                    onClick={() =>
                                      void executeToggleStatus(board.id, inlineAction.disabled)
                                    }
                                    className={
                                      inlineAction.disabled ? "bb-btn-danger" : "bb-btn-primary"
                                    }
                                    style={{ padding: "8px 16px", fontSize: "0.74rem" }}
                                  >
                                    {submittingAction
                                      ? "Updating..."
                                      : inlineAction.disabled
                                        ? "Confirm Disable Board"
                                        : "Confirm Re-enable"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setInlineAction(null)}
                                    className="bb-btn-secondary"
                                    style={{ padding: "8px 12px", fontSize: "0.72rem" }}
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}

              {/* 3. Clients Tab */}
              {activeTab === "clients" && (
                <section aria-label="Clients Directory" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  <div className="bb-panel" style={{ padding: "14px 16px" }}>
                    <label htmlFor="super-client-search" className="sr-only">
                      Search clients
                    </label>
                    <input
                      id="super-client-search"
                      type="search"
                      value={clientSearch}
                      onChange={(e) => setClientSearch(e.target.value)}
                      placeholder="Search clients by email, name, or owned board..."
                      className="bb-input"
                      data-testid="super-client-search"
                    />
                  </div>

                  {filteredClients.length === 0 ? (
                    <div className="bb-panel bb-panel--cyan" style={{ padding: 28, textAlign: "center" }}>
                      <p style={{ margin: 0, color: "var(--bb-ink-soft)" }}>
                        No clients match &ldquo;{clientSearch}&rdquo;.
                      </p>
                    </div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                      {filteredClients.map((client: SuperClientDTO) => {
                        const isExpanded = Boolean(expandedClients[client.id]);
                        return (
                          <article
                            key={client.id}
                            className="bb-panel bb-panel--cyan bb-super-board-card"
                            data-testid={`super-client-card-${client.email}`}
                          >
                            <div className="bb-super-board-top">
                              <div style={{ minWidth: 0, flex: "1 1 240px" }}>
                                <div
                                  style={{
                                    display: "flex",
                                    flexWrap: "wrap",
                                    alignItems: "center",
                                    gap: 8,
                                    marginBottom: 4,
                                  }}
                                >
                                  <h3
                                    className="bb-super-wrap-anywhere"
                                    style={{
                                      margin: 0,
                                      fontSize: "1rem",
                                      fontWeight: 700,
                                      color: "var(--bb-ink)",
                                    }}
                                  >
                                    {client.email}
                                  </h3>
                                  {client.name && (
                                    <span style={{ fontSize: "0.84rem", color: "var(--bb-ink-soft)" }}>
                                      ({client.name})
                                    </span>
                                  )}
                                </div>

                                <div
                                  style={{
                                    display: "flex",
                                    flexWrap: "wrap",
                                    alignItems: "center",
                                    gap: 6,
                                    marginTop: 4,
                                  }}
                                >
                                  {client.googleLinked && (
                                    <span
                                      className="bb-super-badge"
                                      style={{ borderColor: "var(--bb-cyan)", color: "var(--bb-cyan)" }}
                                    >
                                      Google
                                    </span>
                                  )}
                                  {client.discordLinked && (
                                    <span
                                      className="bb-super-badge"
                                      style={{ borderColor: "#7289da", color: "#a5b4fc" }}
                                    >
                                      Discord
                                    </span>
                                  )}
                                  {!client.googleLinked && !client.discordLinked && (
                                    <span
                                      className="bb-super-badge"
                                      style={{
                                        borderColor: "var(--bb-border)",
                                        color: "var(--bb-ink-muted)",
                                      }}
                                    >
                                      Magic Link
                                    </span>
                                  )}
                                  <span
                                    className="bb-super-badge"
                                    style={{
                                      borderColor: client.trialUsedAt
                                        ? "var(--bb-amber)"
                                        : "var(--bb-lime)",
                                      color: client.trialUsedAt
                                        ? "var(--bb-amber)"
                                        : "var(--bb-lime)",
                                    }}
                                  >
                                    {client.trialUsedAt ? "Trial Used" : "Trial Ready"}
                                  </span>
                                  <span style={{ fontSize: "0.76rem", color: "var(--bb-ink-muted)" }}>
                                    Joined {formatShortDate(client.createdAt)}
                                  </span>
                                </div>
                              </div>

                              <div
                                className="tabular-nums"
                                style={{
                                  display: "flex",
                                  flexWrap: "wrap",
                                  gap: "6px 10px",
                                  padding: "7px 11px",
                                  borderRadius: 4,
                                  backgroundColor: "var(--bb-surface-deep)",
                                  border: "1px solid var(--bb-border-subtle)",
                                  fontSize: "0.78rem",
                                  color: "var(--bb-ink-soft)",
                                }}
                              >
                                <span>
                                  <strong style={{ color: "var(--bb-ink)" }}>
                                    {client.totals.boards}
                                  </strong>{" "}
                                  {client.totals.boards === 1 ? "Board" : "Boards"}
                                </span>
                                <span style={{ color: "var(--bb-border)" }}>·</span>
                                <span>
                                  <strong style={{ color: "var(--bb-ink)" }}>
                                    {client.totals.entries}
                                  </strong>{" "}
                                  Decks
                                </span>
                                <span style={{ color: "var(--bb-border)" }}>·</span>
                                <span>
                                  <strong style={{ color: "var(--bb-ink)" }}>
                                    {client.totals.ballots}
                                  </strong>{" "}
                                  Ballots
                                </span>
                                <span style={{ color: "var(--bb-border)" }}>·</span>
                                <span>
                                  <strong style={{ color: "var(--bb-ink)" }}>
                                    {client.totals.comments}
                                  </strong>{" "}
                                  Comments
                                </span>
                              </div>
                            </div>

                            {client.ownedBoards.length > 0 ? (
                              <div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedClients((prev) => ({
                                      ...prev,
                                      [client.id]: !prev[client.id],
                                    }))
                                  }
                                  className="bb-btn-secondary"
                                  style={{ padding: "5px 11px", fontSize: "0.68rem" }}
                                >
                                  {isExpanded
                                    ? `Hide Owned Boards (${client.ownedBoards.length})`
                                    : `Show Owned Boards (${client.ownedBoards.length})`}
                                </button>

                                {isExpanded && (
                                  <div
                                    style={{
                                      marginTop: 10,
                                      display: "flex",
                                      flexDirection: "column",
                                      gap: 8,
                                    }}
                                  >
                                    {client.ownedBoards.map((ob) => {
                                      const obBadge = billingBadgeMeta(ob.billingStatus);
                                      const isTransferOpen =
                                        inlineAction?.type === "transfer" &&
                                        inlineAction.boardId === ob.id;

                                      return (
                                        <div
                                          key={ob.id}
                                          style={{
                                            padding: "10px 12px",
                                            borderRadius: 4,
                                            backgroundColor: "var(--bb-surface-deep)",
                                            border: "1px solid var(--bb-border-subtle)",
                                            display: "flex",
                                            flexDirection: "column",
                                            gap: 8,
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
                                            <div style={{ minWidth: 0 }}>
                                              <div
                                                style={{
                                                  display: "flex",
                                                  flexWrap: "wrap",
                                                  alignItems: "center",
                                                  gap: 6,
                                                }}
                                              >
                                                <strong
                                                  className="font-display"
                                                  style={{ fontSize: "0.84rem", color: "var(--bb-ink)" }}
                                                >
                                                  {ob.name}
                                                </strong>
                                                {ob.isDefault && (
                                                  <span
                                                    className="bb-super-badge"
                                                    style={{
                                                      borderColor: "var(--bb-lime)",
                                                      color: "var(--bb-lime)",
                                                    }}
                                                  >
                                                    DEFAULT
                                                  </span>
                                                )}
                                                <span
                                                  className="bb-super-badge"
                                                  style={{
                                                    borderColor: obBadge.color,
                                                    color: obBadge.color,
                                                  }}
                                                >
                                                  {obBadge.text}
                                                </span>
                                              </div>
                                              <div
                                                className="tabular-nums"
                                                style={{
                                                  marginTop: 3,
                                                  fontSize: "0.76rem",
                                                  color: "var(--bb-ink-muted)",
                                                }}
                                              >
                                                <span style={{ color: "var(--bb-cyan)" }}>
                                                  /b/{ob.slug}
                                                </span>{" "}
                                                · {ob.seasonCount}S · {ob.memberCount} players ·{" "}
                                                {ob.entryCount} decks · {ob.ballotCount} ballots ·{" "}
                                                {ob.commentCount} comments
                                              </div>
                                            </div>

                                            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                                              <button
                                                type="button"
                                                onClick={() => void openInspectDrawer(ob.id)}
                                                className="bb-btn-cyan"
                                                style={{ padding: "5px 10px", fontSize: "0.66rem" }}
                                              >
                                                Inspect
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  setInlineAction(
                                                    isTransferOpen
                                                      ? null
                                                      : {
                                                          type: "transfer",
                                                          boardId: ob.id,
                                                          targetEmail: "",
                                                        }
                                                  )
                                                }
                                                className="bb-btn-secondary"
                                                style={{ padding: "5px 10px", fontSize: "0.66rem" }}
                                                data-testid={`client-transfer-${ob.slug}`}
                                              >
                                                Transfer
                                              </button>
                                            </div>
                                          </div>

                                          {isTransferOpen && (
                                            <form
                                              className="bb-super-inline-confirm"
                                              data-testid={`client-transfer-form-${ob.slug}`}
                                              onSubmit={(e) => {
                                                e.preventDefault();
                                                void executeTransfer(
                                                  ob.id,
                                                  inlineAction.targetEmail
                                                );
                                              }}
                                            >
                                              <div
                                                style={{
                                                  display: "flex",
                                                  flexWrap: "wrap",
                                                  alignItems: "center",
                                                  justifyContent: "space-between",
                                                  gap: 6,
                                                }}
                                              >
                                                <label
                                                  htmlFor={`client-transfer-email-${ob.id}`}
                                                  className="bb-label"
                                                  style={{ marginBottom: 0 }}
                                                >
                                                  Transfer Owner ({ob.slug})
                                                </label>
                                                {actorEmail &&
                                                  actorEmail.toLowerCase() !==
                                                    client.email.toLowerCase() && (
                                                    <button
                                                      type="button"
                                                      onClick={() =>
                                                        setInlineAction({
                                                          type: "transfer",
                                                          boardId: ob.id,
                                                          targetEmail: actorEmail,
                                                        })
                                                      }
                                                      className="bb-super-filter-pill"
                                                      style={{
                                                        fontSize: "0.68rem",
                                                        padding: "3px 8px",
                                                      }}
                                                    >
                                                      Use {actorEmail}
                                                    </button>
                                                  )}
                                              </div>
                                              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                                                <input
                                                  id={`client-transfer-email-${ob.id}`}
                                                  type="email"
                                                  required
                                                  value={inlineAction.targetEmail}
                                                  onChange={(e) =>
                                                    setInlineAction({
                                                      type: "transfer",
                                                      boardId: ob.id,
                                                      targetEmail: e.target.value,
                                                    })
                                                  }
                                                  placeholder="new-owner@example.com"
                                                  className="bb-input"
                                                  style={{ flex: "1 1 180px" }}
                                                />
                                                <button
                                                  type="submit"
                                                  disabled={
                                                    submittingAction ||
                                                    !inlineAction.targetEmail.trim()
                                                  }
                                                  className="bb-btn-primary"
                                                  style={{ padding: "8px 14px", fontSize: "0.72rem" }}
                                                >
                                                  {submittingAction ? "Saving..." : "Confirm"}
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => setInlineAction(null)}
                                                  className="bb-btn-secondary"
                                                  style={{ padding: "8px 10px", fontSize: "0.7rem" }}
                                                >
                                                  Cancel
                                                </button>
                                              </div>
                                            </form>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div style={{ fontSize: "0.8rem", color: "var(--bb-ink-muted)" }}>
                                No owned boards yet.
                              </div>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}
            </div>
          )}
        </div>
      </main>

      {/* Board Inspection Drawer */}
      {inspectBoardId && (
        <div
          className="bb-super-drawer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Board inspection details"
          data-testid="super-board-detail-drawer"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              closeInspectDrawer();
            }
          }}
        >
          <div className="bb-super-drawer">
            <div className="bb-super-drawer-header">
              <div style={{ minWidth: 0 }}>
                <div className="bb-eyebrow" style={{ marginBottom: 4 }}>
                  BOARD INSPECTION
                </div>
                <h2
                  className="font-display bb-super-wrap-anywhere"
                  style={{ margin: 0, fontSize: "1.22rem", color: "var(--bb-ink)" }}
                >
                  {inspectDetail ? inspectDetail.board.name : "Loading board..."}
                </h2>
                {inspectDetail && (
                  <div
                    style={{
                      marginTop: 4,
                      fontSize: "0.82rem",
                      color: "var(--bb-ink-soft)",
                      display: "flex",
                      flexWrap: "wrap",
                      gap: "4px 12px",
                    }}
                  >
                    <Link
                      href={`/b/${encodeURIComponent(inspectDetail.board.slug)}`}
                      style={{ color: "var(--bb-cyan)", fontWeight: 700 }}
                    >
                      /b/{inspectDetail.board.slug} ↗
                    </Link>
                    <span className="bb-super-wrap-anywhere">
                      Owner: <strong>{inspectDetail.board.owner.email}</strong>
                    </span>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={closeInspectDrawer}
                className="modal-close-x"
                aria-label="Close board inspector"
                data-testid="close-inspect-drawer-btn"
              >
                ×
              </button>
            </div>

            <div className="bb-super-drawer-body">
              {inspectLoading && (
                <div className="bb-panel" style={{ padding: 28, textAlign: "center" }}>
                  <span className="font-display" style={{ color: "var(--bb-cyan)" }}>
                    LOADING BOARD TELEMETRY...
                  </span>
                </div>
              )}

              {inspectError && (
                <div className="bb-panel bb-panel--pink" style={{ padding: 18 }}>
                  <p style={{ margin: 0, color: "var(--bb-pink)" }}>{inspectError}</p>
                </div>
              )}

              {inspectDetail && (
                <>
                  {/* Billing & Access Summary */}
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                    {(() => {
                      const bMeta = billingBadgeMeta(
                        inspectDetail.board.billingBucket,
                        inspectDetail.board.billing
                      );
                      return (
                        <span
                          className="bb-super-badge"
                          style={{ borderColor: bMeta.color, color: bMeta.color }}
                        >
                          {bMeta.text}
                        </span>
                      );
                    })()}
                    {inspectDetail.board.isDefault && (
                      <span
                        className="bb-super-badge"
                        style={{ borderColor: "var(--bb-lime)", color: "var(--bb-lime)" }}
                      >
                        DEFAULT BOARD
                      </span>
                    )}
                    <span
                      className="bb-super-badge"
                      style={{
                        borderColor: inspectDetail.board.writeAccess?.canWrite
                          ? "var(--bb-lime)"
                          : "var(--bb-pink)",
                        color: inspectDetail.board.writeAccess?.canWrite
                          ? "var(--bb-lime)"
                          : "var(--bb-pink)",
                      }}
                    >
                      {inspectDetail.board.writeAccess?.canWrite
                        ? "WRITABLE"
                        : `READ-ONLY (${inspectDetail.board.writeAccess?.reason ?? "NO_SEASON"})`}
                    </span>
                    <span className="bb-super-badge">
                      JOIN: {inspectDetail.board.joinMode}
                    </span>
                    {inspectDetail.board.requireVerifiedPlayers && (
                      <span
                        className="bb-super-badge"
                        style={{ borderColor: "var(--bb-cyan)", color: "var(--bb-cyan)" }}
                      >
                        VERIFIED PLAYERS
                      </span>
                    )}
                  </div>

                  {/* Usage Counters */}
                  <div className="bb-super-mini-grid tabular-nums">
                    <div className="bb-super-mini-cell">
                      <div style={{ fontSize: "0.68rem", color: "var(--bb-ink-muted)" }}>
                        PLAYERS
                      </div>
                      <div className="font-display" style={{ fontSize: "1.05rem" }}>
                        {inspectDetail.board.counts.members}
                      </div>
                      <div style={{ fontSize: "0.7rem", color: "var(--bb-cyan)" }}>
                        {inspectDetail.board.counts.claimedMembers} claimed ·{" "}
                        {inspectDetail.board.counts.verifiedMembers} verified
                      </div>
                    </div>
                    <div className="bb-super-mini-cell">
                      <div style={{ fontSize: "0.68rem", color: "var(--bb-ink-muted)" }}>
                        DECKS
                      </div>
                      <div className="font-display" style={{ fontSize: "1.05rem" }}>
                        {inspectDetail.board.counts.entries}
                      </div>
                      <div style={{ fontSize: "0.7rem", color: "var(--bb-ink-muted)" }}>
                        {inspectDetail.board.counts.seasons}{" "}
                        {inspectDetail.board.counts.seasons === 1 ? "season" : "seasons"}
                      </div>
                    </div>
                    <div className="bb-super-mini-cell">
                      <div style={{ fontSize: "0.68rem", color: "var(--bb-ink-muted)" }}>
                        BALLOTS / SALT
                      </div>
                      <div className="font-display" style={{ fontSize: "1.05rem" }}>
                        {inspectDetail.board.counts.ballots}
                      </div>
                      <div style={{ fontSize: "0.7rem", color: "var(--bb-lime)" }}>
                        {inspectDetail.board.counts.upvotes} upvotes
                      </div>
                    </div>
                    <div className="bb-super-mini-cell">
                      <div style={{ fontSize: "0.68rem", color: "var(--bb-ink-muted)" }}>
                        COMMENTS / NOTES
                      </div>
                      <div className="font-display" style={{ fontSize: "1.05rem" }}>
                        {inspectDetail.board.counts.comments}
                      </div>
                      <div style={{ fontSize: "0.7rem", color: "var(--bb-ink-muted)" }}>
                        {inspectDetail.board.counts.notes} host notes
                      </div>
                    </div>
                    <div className="bb-super-mini-cell">
                      <div style={{ fontSize: "0.68rem", color: "var(--bb-ink-muted)" }}>
                        SESSIONS / INVITES
                      </div>
                      <div className="font-display" style={{ fontSize: "1.05rem" }}>
                        {inspectDetail.board.counts.playerSessions}
                      </div>
                      <div style={{ fontSize: "0.7rem", color: "var(--bb-ink-muted)" }}>
                        {inspectDetail.board.counts.invites} invites
                      </div>
                    </div>
                    <div className="bb-super-mini-cell">
                      <div style={{ fontSize: "0.68rem", color: "var(--bb-ink-muted)" }}>
                        OPEN REPORTS
                      </div>
                      <div
                        className="font-display"
                        style={{
                          fontSize: "1.05rem",
                          color:
                            inspectDetail.board.counts.openReports > 0
                              ? "var(--bb-pink)"
                              : "var(--bb-lime)",
                        }}
                      >
                        {inspectDetail.board.counts.openReports}
                      </div>
                      <div style={{ fontSize: "0.7rem", color: "var(--bb-ink-muted)" }}>
                        Last active {formatRelativeTime(inspectDetail.board.lastActivityAt)}
                      </div>
                    </div>
                  </div>

                  {/* Billing Metadata */}
                  {inspectDetail.board.billing && (
                    <div
                      style={{
                        padding: "10px 12px",
                        borderRadius: 4,
                        backgroundColor: "var(--bb-surface-deep)",
                        border: "1px solid var(--bb-border-subtle)",
                        fontSize: "0.8rem",
                        color: "var(--bb-ink-soft)",
                        display: "flex",
                        flexWrap: "wrap",
                        gap: "6px 16px",
                      }}
                    >
                      <span>
                        Source: <strong>{inspectDetail.board.billing.source}</strong>
                      </span>
                      <span>
                        Status: <strong>{inspectDetail.board.billing.effectiveStatus}</strong>
                      </span>
                      {inspectDetail.board.billing.trialEndsAt && (
                        <span>
                          Trial ends:{" "}
                          <strong>{formatDateTime(inspectDetail.board.billing.trialEndsAt)}</strong>
                        </span>
                      )}
                      {inspectDetail.board.billing.paidThrough && (
                        <span>
                          Paid through:{" "}
                          <strong>{formatShortDate(inspectDetail.board.billing.paidThrough)}</strong>
                        </span>
                      )}
                      {inspectDetail.board.billing.graceEndsAt && (
                        <span style={{ color: "var(--bb-amber)" }}>
                          Grace ends:{" "}
                          <strong>{formatDateTime(inspectDetail.board.billing.graceEndsAt)}</strong>
                        </span>
                      )}
                    </div>
                  )}

                  {/* Seasons Breakdown */}
                  <div>
                    <DecoDivider label={`SEASONS (${inspectDetail.seasons.length})`} />
                    <div className="bb-super-table-wrap">
                      <table className="bb-super-table tabular-nums">
                        <thead>
                          <tr>
                            <th>Season</th>
                            <th>Status</th>
                            <th>Awards</th>
                            <th>Decks</th>
                            <th>Ballots</th>
                            <th>Salt</th>
                            <th>Comments</th>
                          </tr>
                        </thead>
                        <tbody>
                          {inspectDetail.seasons.map((s) => (
                            <tr key={s.id}>
                              <td>
                                <strong style={{ color: "var(--bb-ink)" }}>
                                  S{s.number}: {s.title}
                                </strong>
                                <div style={{ fontSize: "0.72rem", color: "var(--bb-ink-muted)" }}>
                                  {s.openedAt
                                    ? `Opened ${formatShortDate(s.openedAt)}`
                                    : "Not opened"}
                                  {s.closedAt ? ` · Closed ${formatShortDate(s.closedAt)}` : ""}
                                </div>
                              </td>
                              <td>
                                <span
                                  className="bb-super-badge"
                                  style={{
                                    borderColor:
                                      s.status === "OPEN"
                                        ? "var(--bb-lime)"
                                        : s.status === "CLOSED"
                                          ? "var(--bb-cyan)"
                                          : "var(--bb-border)",
                                    color:
                                      s.status === "OPEN"
                                        ? "var(--bb-lime)"
                                        : s.status === "CLOSED"
                                          ? "var(--bb-cyan)"
                                          : "var(--bb-ink-muted)",
                                  }}
                                >
                                  {s.status}
                                </span>
                              </td>
                              <td>{s.counts.awards}</td>
                              <td>{s.counts.entries}</td>
                              <td>{s.counts.ballots}</td>
                              <td>{s.counts.upvotes}</td>
                              <td>{s.counts.comments}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Members & Verified Claims */}
                  <div>
                    <DecoDivider label={`ROSTER & CLAIMS (${inspectDetail.members.length})`} />
                    {inspectDetail.members.length === 0 ? (
                      <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--bb-ink-muted)" }}>
                        No members registered on this board yet.
                      </p>
                    ) : (
                      <div className="bb-super-table-wrap">
                        <table className="bb-super-table tabular-nums">
                          <thead>
                            <tr>
                              <th>Player</th>
                              <th>Verified Claim</th>
                              <th>Active Sessions</th>
                              <th>State</th>
                            </tr>
                          </thead>
                          <tbody>
                            {inspectDetail.members.map((m) => (
                              <tr key={m.id}>
                                <td>
                                  <span
                                    style={{
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: 8,
                                      color: "var(--bb-ink)",
                                      fontWeight: 600,
                                    }}
                                  >
                                    <span
                                      style={{
                                        width: 10,
                                        height: 10,
                                        borderRadius: 2,
                                        backgroundColor: m.color,
                                        display: "inline-block",
                                        flexShrink: 0,
                                      }}
                                    />
                                    {m.name}
                                  </span>
                                </td>
                                <td className="bb-super-wrap-anywhere">
                                  {m.claimedByUserEmail ? (
                                    <span style={{ color: "var(--bb-lime)" }}>
                                      {m.claimedByUserEmail}
                                    </span>
                                  ) : (
                                    <span style={{ color: "var(--bb-ink-muted)" }}>Unverified</span>
                                  )}
                                </td>
                                <td>{m.activePlayerSessionCount}</td>
                                <td>
                                  {m.retiredAt ? (
                                    <span
                                      className="bb-super-badge"
                                      style={{
                                        borderColor: "var(--bb-pink)",
                                        color: "var(--bb-pink)",
                                      }}
                                    >
                                      Retired
                                    </span>
                                  ) : (
                                    <span
                                      className="bb-super-badge"
                                      style={{
                                        borderColor: "var(--bb-cyan)",
                                        color: "var(--bb-cyan)",
                                      }}
                                    >
                                      Active
                                    </span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* Recent Vote Events */}
                  <div>
                    <DecoDivider
                      label={`RECENT ACTIVITY (${inspectDetail.recentEvents.length})`}
                    />
                    {inspectDetail.recentEvents.length === 0 ? (
                      <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--bb-ink-muted)" }}>
                        No vote events recorded yet.
                      </p>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        {inspectDetail.recentEvents.map((ev) => (
                          <div
                            key={ev.id}
                            style={{
                              padding: "8px 11px",
                              borderRadius: 4,
                              backgroundColor: "var(--bb-surface-deep)",
                              border: "1px solid var(--bb-border-subtle)",
                              display: "flex",
                              flexWrap: "wrap",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 6,
                              fontSize: "0.8rem",
                            }}
                          >
                            <div style={{ color: "var(--bb-ink-soft)" }}>
                              <strong style={{ color: "var(--bb-ink)" }}>{ev.memberName}</strong>{" "}
                              <span
                                className="bb-super-badge"
                                style={{
                                  margin: "0 4px",
                                  borderColor: "var(--bb-cyan)",
                                  color: "var(--bb-cyan)",
                                }}
                              >
                                {ev.action}
                              </span>{" "}
                              <strong style={{ color: "var(--bb-lime)" }}>
                                {ev.commanderName}
                              </strong>{" "}
                              in {ev.awardTitle}
                            </div>
                            <span
                              className="tabular-nums"
                              style={{ fontSize: "0.74rem", color: "var(--bb-ink-muted)" }}
                              title={formatDateTime(ev.createdAt)}
                            >
                              {formatRelativeTime(ev.createdAt)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Recent Content Reports (privacy-safe) */}
                  <div>
                    <DecoDivider
                      label={`RECENT REPORTS (${inspectDetail.recentReports.length})`}
                    />
                    <p
                      style={{
                        margin: "0 0 8px",
                        fontSize: "0.76rem",
                        color: "var(--bb-ink-muted)",
                      }}
                    >
                      Moderation privacy boundary: Super Admin inspects report metadata and comment
                      counts only; anonymous comment authors remain sealed.
                    </p>
                    {inspectDetail.recentReports.length === 0 ? (
                      <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--bb-ink-muted)" }}>
                        No reports filed on this board.
                      </p>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        {inspectDetail.recentReports.map((rep) => (
                          <div
                            key={rep.id}
                            style={{
                              padding: "9px 11px",
                              borderRadius: 4,
                              backgroundColor: "var(--bb-surface-deep)",
                              border: "1px solid var(--bb-border-subtle)",
                              display: "flex",
                              flexWrap: "wrap",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 8,
                              fontSize: "0.8rem",
                            }}
                          >
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                              <span
                                className="bb-super-badge"
                                style={{
                                  borderColor:
                                    rep.status === "open" ? "var(--bb-pink)" : "var(--bb-lime)",
                                  color:
                                    rep.status === "open" ? "var(--bb-pink)" : "var(--bb-lime)",
                                }}
                              >
                                {rep.status}
                              </span>
                              <span className="bb-super-badge">{rep.targetType}</span>
                              <span style={{ color: "var(--bb-ink)" }}>{rep.reason}</span>
                            </div>
                            <span style={{ fontSize: "0.74rem", color: "var(--bb-ink-muted)" }}>
                              {formatDateTime(rep.createdAt)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      <footer
        style={{
          marginTop: 40,
          padding: "20px 0 28px",
          borderTop: "1px solid var(--bb-border)",
          backgroundColor: "var(--bb-surface-deep)",
          color: "var(--bb-ink-muted)",
          fontSize: "0.82rem",
        }}
      >
        <div
          className="bb-container"
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <span>
            <strong className="font-display" style={{ color: "var(--bb-lime)" }}>
              ⚄ JANKIES SUPER ADMIN
            </strong>{" "}
            · Platform telemetry &amp; ownership controls.
          </span>
          <div style={{ display: "flex", gap: 16 }}>
            <Link href="/host" style={{ color: "var(--bb-cyan)", fontWeight: 600 }}>
              Host Studio →
            </Link>
            <Link href="/" style={{ color: "var(--bb-ink-soft)", fontWeight: 600 }}>
              Main Site →
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
