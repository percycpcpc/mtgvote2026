"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ALL_AWARD_TEMPLATES,
  SEASON_PRESET_META,
  type NextSeasonPresetId,
  type SeasonPresetId,
} from "@/lib/award-templates";
import { DECK_COMMENT_KIND_META, formatRelativeCommentTime } from "@/lib/comments";
import type {
  AdminDeckCommentDTO,
  AwardDTO,
  ContentReportDTO,
  EntryDTO,
} from "@/lib/types";
import { AwardHeroBanner } from "./AwardHeroBanner";
import { BoardRoastNotebook } from "./BoardRoastNotebook";
import { DecoDivider, getAwardAccent } from "./Ornaments";

interface HostBoardDetailResponse {
  board: {
    id: string;
    slug: string;
    name: string;
    visibility: string;
    joinMode: string;
    requireVerifiedPlayers: boolean;
    isDefault: boolean;
  };
  billing: {
    source: string;
    effectiveStatus: string;
    trialEndsAt: string | null;
    trialDaysLeft: number | null;
    paidThrough: string | null;
    cancelAtPeriodEnd: boolean;
    firstFailedAt?: string | null;
    graceEndsAt: string | null;
    hasStripeCustomer?: boolean;
    stripeConfigured?: boolean;
    isPaidActive: boolean;
    trialEligible: boolean;
  };
  writeAccess: {
    canWrite: boolean;
    reason?: string;
    effectiveStatus: string;
  } | null;
  seasons: Array<{
    id: string;
    number: number;
    title: string;
    status: "DRAFT" | "OPEN" | "CLOSED" | string;
    openedAt: string | null;
    closedAt: string | null;
    revision: number;
  }>;
  selectedSeason: {
    id: string;
    number: number;
    title: string;
    status: "DRAFT" | "OPEN" | "CLOSED" | string;
    openedAt: string | null;
    closedAt: string | null;
    revision: number;
  } | null;
  readiness: {
    activeMembers: number;
    claimedMembers: number;
    distinctVoters: number;
    totalEntries: number;
    hiddenEntriesCount?: number;
    openReportsCount?: number;
    qualifiedAwards: number;
    totalAwards: number;
    awardPreview: Array<{
      awardId: string;
      title: string;
      distinctVoters: number;
      revealedCount: number;
      sealedCount: number;
      qualifiesWinner: boolean;
      leaderName: string | null;
    }>;
  };
  awards: AwardDTO[];
  roster: Array<{
    id: string;
    name: string;
    color: string;
    retiredAt: string | null;
    isClaimed: boolean;
    isVerifiedClaim?: boolean;
    categoriesVoted: number;
    ownedCount: number;
  }>;
  entries: EntryDTO[];
  recentComments: AdminDeckCommentDTO[];
  reports?: ContentReportDTO[];
  invites: Array<{
    id: string;
    reservedMember: { id: string; name: string; color: string } | null;
    maxUses: number;
    usedCount: number;
    expiresAt: string | null;
    revokedAt: string | null;
    createdAt: string;
  }>;
}

function formatDate(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function HostBoardDetailClient({ boardId }: { boardId: string }) {
  const [data, setData] = useState<HostBoardDetailResponse | null>(null);
  const [selectedSeasonId, setSelectedSeasonId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [bannerNotice, setBannerNotice] = useState<{
    tone: "success" | "error" | "info";
    text: string;
  } | null>(null);

  // Lifecycle state
  const [openingSeason, setOpeningSeason] = useState(false);
  const [confirmCloseTitle, setConfirmCloseTitle] = useState("");
  const [closingSeason, setClosingSeason] = useState(false);
  const [paymentGateMessage, setPaymentGateMessage] = useState<string | null>(null);
  const [nextSeasonTitle, setNextSeasonTitle] = useState("");
  const [nextSeasonPreset, setNextSeasonPreset] = useState<NextSeasonPresetId>("full_season");
  const [nextMonthlyTemplateKey, setNextMonthlyTemplateKey] = useState<string>("saltmine");
  const [copyNomineesNext, setCopyNomineesNext] = useState(false);
  const [startingNext, setStartingNext] = useState(false);
  const [billingLoading, setBillingLoading] = useState(false);
  const [draftPresetChoice, setDraftPresetChoice] = useState<SeasonPresetId>("lightning_roast");
  const [draftMonthlyKey, setDraftMonthlyKey] = useState<string>("saltmine");
  const [applyingDraftPreset, setApplyingDraftPreset] = useState(false);

  // Invites & player access state
  const [inviteMaxUses, setInviteMaxUses] = useState(30);
  const [inviteReservedMemberId, setInviteReservedMemberId] = useState("");
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [generatedJoinUrl, setGeneratedJoinUrl] = useState<string | null>(null);
  const [copiedJoinUrl, setCopiedJoinUrl] = useState(false);
  const [savingVerifiedToggle, setSavingVerifiedToggle] = useState(false);

  // Roster state
  const [newPlayerName, setNewPlayerName] = useState("");
  const [addingPlayer, setAddingPlayer] = useState(false);

  // Awards editor state
  const [editableAwards, setEditableAwards] = useState<AwardDTO[]>([]);
  const [savingAwards, setSavingAwards] = useState(false);
  const [addAwardOpen, setAddAwardOpen] = useState(false);
  const [newAwardTitle, setNewAwardTitle] = useState("");
  const [newAwardCitation, setNewAwardCitation] = useState("");
  const [creatingAward, setCreatingAward] = useState(false);

  // Moderation state
  const [confirmDeleteCommentId, setConfirmDeleteCommentId] = useState<string | null>(null);
  const [togglingEntryId, setTogglingEntryId] = useState<string | null>(null);
  const [updatingReportId, setUpdatingReportId] = useState<string | null>(null);
  const [portalLoading, setPortalLoading] = useState(false);

  const loadBoard = useCallback(
    async (seasonIdOverride?: string) => {
      try {
        const sid = seasonIdOverride !== undefined ? seasonIdOverride : selectedSeasonId;
        const url = sid
          ? `/api/host/boards/${encodeURIComponent(boardId)}?seasonId=${encodeURIComponent(sid)}`
          : `/api/host/boards/${encodeURIComponent(boardId)}`;
        const res = await fetch(url, { cache: "no-store" });
        if (res.status === 401) {
          setError("Please sign in to the Host Studio first.");
          return;
        }
        if (res.status === 404) {
          setError("Board not found or you do not own this board.");
          return;
        }
        if (!res.ok) {
          setError("Unable to load board details.");
          return;
        }
        const json = (await res.json()) as HostBoardDetailResponse;
        setData(json);
        setEditableAwards(json.awards ?? []);
        setError(null);
        if (json.selectedSeason) {
          setSelectedSeasonId(json.selectedSeason.id);
          setNextSeasonTitle(`Season ${json.selectedSeason.number + 1}`);
        }
      } finally {
        setLoading(false);
      }
    },
    [boardId, selectedSeasonId]
  );

  useEffect(() => {
    void loadBoard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardId]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const billingParam = params.get("billing");
    if (billingParam === "success") {
      setBannerNotice({
        tone: "success",
        text: "Checkout completed! Confirming payment and syncing your Pro subscription...",
      });
    } else if (billingParam === "canceled") {
      setBannerNotice({
        tone: "info",
        text: "Checkout canceled — no charges were made. You can upgrade to Pro ($5/mo) anytime.",
      });
    }
  }, []);

  const showNotice = (tone: "success" | "error" | "info", text: string) => {
    setBannerNotice({ tone, text });
  };

  const handleOpenSeason = async () => {
    if (!data?.selectedSeason) return;
    setOpeningSeason(true);
    setPaymentGateMessage(null);
    try {
      const res = await fetch(
        `/api/host/boards/${encodeURIComponent(boardId)}/seasons/${encodeURIComponent(data.selectedSeason.id)}/open`,
        { method: "POST" }
      );
      const json = (await res.json()) as {
        ok?: boolean;
        trialStarted?: boolean;
        error?: string;
        message?: string;
      };
      if (res.status === 402) {
        setPaymentGateMessage(
          json.message || "Upgrade to a paid plan to open this season."
        );
        return;
      }
      if (!res.ok) {
        showNotice("error", json.message || json.error || "Unable to open season.");
        return;
      }
      showNotice(
        "success",
        json.trialStarted
          ? "Season opened! Your 7-day free trial is now live — share an invite link with your pod."
          : "Season opened! Voting is now live."
      );
      await loadBoard(data.selectedSeason.id);
    } finally {
      setOpeningSeason(false);
    }
  };

  const handleCloseSeason = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data?.selectedSeason) return;
    setClosingSeason(true);
    setPaymentGateMessage(null);
    try {
      const res = await fetch(
        `/api/host/boards/${encodeURIComponent(boardId)}/seasons/${encodeURIComponent(data.selectedSeason.id)}/close`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ confirmTitle: confirmCloseTitle }),
        }
      );
      const json = (await res.json()) as {
        ok?: boolean;
        winnersCount?: number;
        error?: string;
        message?: string;
      };
      if (res.status === 402) {
        setPaymentGateMessage(
          json.message || "Upgrade to Crown Winners and lock your Hall of Fame."
        );
        return;
      }
      if (!res.ok) {
        showNotice("error", json.message || json.error || "Unable to close season.");
        return;
      }
      setConfirmCloseTitle("");
      showNotice(
        "success",
        `Season closed and ${json.winnersCount ?? 0} official award ${
          json.winnersCount === 1 ? "winner" : "winners"
        } crowned! Ceremony is now locked to a permanent snapshot.`
      );
      await loadBoard(data.selectedSeason.id);
    } finally {
      setClosingSeason(false);
    }
  };

  const handleStartNextSeason = async (e: React.FormEvent) => {
    e.preventDefault();
    setStartingNext(true);
    setPaymentGateMessage(null);
    try {
      const res = await fetch(
        `/api/host/boards/${encodeURIComponent(boardId)}/seasons/next`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: nextSeasonTitle.trim() || undefined,
            preset: nextSeasonPreset,
            copyAwards: nextSeasonPreset === "clone",
            monthlyTemplateKey:
              nextSeasonPreset === "monthly_meme" ? nextMonthlyTemplateKey : undefined,
            copyNominees: copyNomineesNext,
          }),
        }
      );
      const json = (await res.json()) as {
        ok?: boolean;
        season?: { id: string; number: number; title: string };
        awardsCount?: number;
        rosterCount?: number;
        nomineesCount?: number;
        error?: string;
        message?: string;
      };
      if (res.status === 402) {
        setPaymentGateMessage(
          json.message || "An active paid subscription is required to start the next season."
        );
        return;
      }
      if (!res.ok || !json.season) {
        showNotice("error", json.message || json.error || "Unable to start next season.");
        return;
      }
      const carriedNomineesText =
        (json.nomineesCount ?? 0) > 0
          ? ` and ${json.nomineesCount} carried-over nominees (0 votes/comments)`
          : " (0 votes)";
      showNotice(
        "success",
        `Created ${json.season.title} draft with ${json.rosterCount ?? 0} players, ${json.awardsCount ?? 0} ${
          json.awardsCount === 1 ? "award" : "awards"
        }${carriedNomineesText}.`
      );
      await loadBoard(json.season.id);
    } finally {
      setStartingNext(false);
    }
  };

  const handleApplyDraftPreset = async () => {
    if (!data?.selectedSeason || data.selectedSeason.status !== "DRAFT") return;
    setApplyingDraftPreset(true);
    try {
      const res = await fetch(`/api/host/boards/${encodeURIComponent(boardId)}/awards`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          seasonId: data.selectedSeason.id,
          preset: draftPresetChoice,
          monthlyTemplateKey:
            draftPresetChoice === "monthly_meme" ? draftMonthlyKey : undefined,
        }),
      });
      const json = (await res.json()) as {
        awards?: AwardDTO[];
        error?: string;
        message?: string;
      };
      if (!res.ok) {
        showNotice("error", json.message || json.error || "Unable to apply season preset.");
        return;
      }
      showNotice(
        "success",
        `Applied preset to draft (${json.awards?.length ?? 0} ${
          json.awards?.length === 1 ? "category" : "categories"
        }).`
      );
      await loadBoard(data.selectedSeason.id);
    } finally {
      setApplyingDraftPreset(false);
    }
  };

  const handleBillingCheckout = async () => {
    setBillingLoading(true);
    try {
      const res = await fetch("/api/host/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ boardId }),
      });
      const json = (await res.json()) as {
        url?: string;
        error?: string;
        message?: string;
      };
      if (res.ok && json.url) {
        window.location.href = json.url;
        return;
      }
      showNotice(
        res.status === 501 ? "info" : "error",
        json.message || json.error || "Unable to open Stripe Checkout right now."
      );
    } finally {
      setBillingLoading(false);
    }
  };

  const handleBillingPortal = async () => {
    setPortalLoading(true);
    try {
      const res = await fetch("/api/host/billing/portal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ boardId }),
      });
      const json = (await res.json()) as {
        url?: string;
        error?: string;
        message?: string;
      };
      if (res.ok && json.url) {
        window.location.href = json.url;
        return;
      }
      showNotice(
        res.status === 501 ? "info" : "error",
        json.message || json.error || "Unable to open Stripe Billing Portal."
      );
    } finally {
      setPortalLoading(false);
    }
  };

  const handleToggleHideEntry = async (entryId: string, shouldHide: boolean) => {
    if (!data) return;
    setTogglingEntryId(entryId);
    try {
      const action = shouldHide ? "hide" : "unhide";
      const res = await fetch(
        `/api/b/${encodeURIComponent(data.board.slug)}/entries/${encodeURIComponent(entryId)}/${action}`,
        { method: "POST" }
      );
      const json = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) {
        showNotice("error", json.message || json.error || `Unable to ${action} deck.`);
        return;
      }
      showNotice(
        "info",
        shouldHide
          ? "Deck hidden from player voting grids, ballots, results, and ceremony."
          : "Deck restored to player voting grids and standings."
      );
      await loadBoard();
    } finally {
      setTogglingEntryId(null);
    }
  };

  const handleUpdateReportStatus = async (
    reportId: string,
    status: "dismissed" | "actioned"
  ) => {
    setUpdatingReportId(reportId);
    try {
      const res = await fetch(
        `/api/host/boards/${encodeURIComponent(boardId)}/reports/${encodeURIComponent(reportId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status }),
        }
      );
      if (!res.ok) {
        showNotice("error", "Unable to update moderation report.");
        return;
      }
      showNotice(
        "info",
        status === "dismissed" ? "Report dismissed." : "Report marked as actioned."
      );
      await loadBoard();
    } finally {
      setUpdatingReportId(null);
    }
  };

  const handleToggleRequireVerifiedPlayers = async () => {
    if (!data || savingVerifiedToggle) return;
    const nextValue = !data.board.requireVerifiedPlayers;
    setSavingVerifiedToggle(true);
    try {
      const res = await fetch(`/api/host/boards/${encodeURIComponent(boardId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requireVerifiedPlayers: nextValue }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        board?: { requireVerifiedPlayers: boolean; joinMode: string };
        error?: string;
        message?: string;
      };
      if (!res.ok) {
        showNotice(
          "error",
          json.message || json.error || "Unable to update player sign-in requirement."
        );
        return;
      }
      setData((prev) =>
        prev
          ? {
              ...prev,
              board: {
                ...prev.board,
                requireVerifiedPlayers: json.board?.requireVerifiedPlayers ?? nextValue,
                joinMode: json.board?.joinMode ?? prev.board.joinMode,
              },
            }
          : prev
      );
      showNotice(
        "success",
        nextValue
          ? "Verified player sign-in enabled — players must sign in with Discord or email before claiming a seat."
          : "Verified player sign-in disabled — open seats can be claimed freely. Already-bound seats stay protected unless rebound via a personal recovery link."
      );
    } catch {
      showNotice("error", "Network error while updating board settings.");
    } finally {
      setSavingVerifiedToggle(false);
    }
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingInvite(true);
    setCopiedJoinUrl(false);
    try {
      const res = await fetch(`/api/host/boards/${encodeURIComponent(boardId)}/invites`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          maxUses: inviteReservedMemberId ? 1 : inviteMaxUses,
          reservedMemberId: inviteReservedMemberId || null,
        }),
      });
      const json = (await res.json()) as {
        joinUrl?: string;
        joinPath?: string;
        error?: string;
        message?: string;
      };
      if (!res.ok || !json.joinUrl) {
        showNotice("error", json.message || json.error || "Unable to create invite link.");
        return;
      }
      setGeneratedJoinUrl(json.joinUrl);
      setInviteReservedMemberId("");
      showNotice("success", "Invite link generated! Copy and share it in your pod chat.");
      await loadBoard();
    } finally {
      setCreatingInvite(false);
    }
  };

  const handleRevokeInvite = async (inviteId: string) => {
    const res = await fetch(
      `/api/host/boards/${encodeURIComponent(boardId)}/invites/${encodeURIComponent(inviteId)}`,
      { method: "DELETE" }
    );
    if (!res.ok) {
      showNotice("error", "Unable to revoke invite.");
      return;
    }
    showNotice("info", "Invite link revoked.");
    await loadBoard();
  };

  const handleAddPlayer = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newPlayerName.trim();
    if (!cleaned) return;
    setAddingPlayer(true);
    try {
      const res = await fetch(`/api/host/boards/${encodeURIComponent(boardId)}/roster`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: cleaned,
          seasonId: data?.selectedSeason?.id,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        showNotice("error", json.error || "Unable to add player.");
        return;
      }
      setNewPlayerName("");
      showNotice("success", `Added ${cleaned} to the board roster.`);
      await loadBoard();
    } finally {
      setAddingPlayer(false);
    }
  };

  const handleRosterAction = async (
    memberId: string,
    action: "retire" | "restore" | "revoke_sessions"
  ) => {
    const res = await fetch(
      `/api/host/boards/${encodeURIComponent(boardId)}/roster/${encodeURIComponent(memberId)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          seasonId: data?.selectedSeason?.id,
        }),
      }
    );
    if (!res.ok) {
      showNotice("error", "Unable to update player.");
      return;
    }
    showNotice(
      "info",
      action === "retire"
        ? "Player retired from upcoming seasons (historical crowns preserved)."
        : action === "restore"
          ? "Player restored to active roster."
          : "Revoked active device sessions for that player."
    );
    await loadBoard();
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

  const handleSaveAwards = async () => {
    if (!data?.selectedSeason) return;
    setSavingAwards(true);
    try {
      const res = await fetch(`/api/host/boards/${encodeURIComponent(boardId)}/awards`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          seasonId: data.selectedSeason.id,
          awards: editableAwards.map((a, idx) => ({
            id: a.id,
            title: a.title.trim(),
            citation: a.citation.trim(),
            sortOrder: idx + 1,
          })),
        }),
      });
      const json = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) {
        showNotice("error", json.message || json.error || "Unable to save award changes.");
        return;
      }
      showNotice("success", `Saved all ${editableAwards.length} award categories.`);
      await loadBoard();
    } finally {
      setSavingAwards(false);
    }
  };

  const handleCreateAward = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data?.selectedSeason || !newAwardTitle.trim() || !newAwardCitation.trim()) return;
    setCreatingAward(true);
    try {
      const res = await fetch(`/api/host/boards/${encodeURIComponent(boardId)}/awards`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          seasonId: data.selectedSeason.id,
          title: newAwardTitle.trim(),
          citation: newAwardCitation.trim(),
        }),
      });
      const json = (await res.json()) as { error?: string; message?: string };
      if (!res.ok) {
        showNotice("error", json.message || json.error || "Unable to add award category.");
        return;
      }
      setNewAwardTitle("");
      setNewAwardCitation("");
      setAddAwardOpen(false);
      showNotice("success", "New award category added.");
      await loadBoard();
    } finally {
      setCreatingAward(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    const res = await fetch(
      `/api/host/boards/${encodeURIComponent(boardId)}/comments/${encodeURIComponent(commentId)}`,
      { method: "DELETE" }
    );
    if (!res.ok) {
      showNotice("error", "Unable to delete Table Talk note.");
      return;
    }
    setConfirmDeleteCommentId(null);
    showNotice("info", "Table Talk note removed.");
    await loadBoard();
  };

  if (loading) {
    return (
      <div className="bb-container" style={{ padding: "52px 20px", textAlign: "center" }}>
        <div className="bb-panel" style={{ padding: 36 }}>
          <span className="font-display" style={{ color: "var(--bb-cyan)" }}>
            LOADING BOARD CONTROL ROOM...
          </span>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bb-container" style={{ padding: "52px 20px", textAlign: "center" }}>
        <div className="bb-panel bb-panel--pink" style={{ maxWidth: 480, margin: "0 auto", padding: 32 }}>
          <h1 className="font-display bb-title-shadow" style={{ marginTop: 0 }}>
            ACCESS REQUIRED
          </h1>
          <p style={{ color: "var(--bb-ink-soft)", marginBottom: 20 }}>
            {error || "Board could not be loaded."}
          </p>
          <Link href="/host" className="bb-btn-primary">
            Back to Host Studio
          </Link>
        </div>
      </div>
    );
  }

  const season = data.selectedSeason;
  const hasAnyActiveSeason = data.seasons.some(
    (s) => s.status === "DRAFT" || s.status === "OPEN"
  );
  const canEditAwards = season?.status === "DRAFT" || (season?.status === "OPEN" && data.writeAccess?.canWrite);
  const openReports = (data.reports ?? []).filter((r) => r.status === "open");
  const isPastDueGrace =
    data.billing.effectiveStatus === "past_due" && Boolean(data.writeAccess?.canWrite);
  const isPastDueFrozen =
    data.billing.effectiveStatus === "past_due" && !data.writeAccess?.canWrite;

  const billingSummaryText =
    data.billing.source === "internal"
      ? "Internal · Permanently active"
      : data.billing.effectiveStatus === "pending"
        ? data.billing.trialEligible
          ? "7-day free trial starts when you open Season 1"
          : "Free trial already used — upgrade required to open Season 1"
        : data.billing.effectiveStatus === "trialing"
          ? `Trialing · ${data.billing.trialDaysLeft ?? 0} ${
              data.billing.trialDaysLeft === 1 ? "day" : "days"
            } left (ends ${formatDate(data.billing.trialEndsAt)})`
          : data.billing.effectiveStatus === "active"
            ? `Active · Paid through ${formatDate(data.billing.paidThrough) || "current period"}${
                data.billing.cancelAtPeriodEnd ? " (canceling at period end)" : ""
              }`
            : isPastDueGrace
              ? `Past Due · 72h grace ends ${formatDateTime(data.billing.graceEndsAt) || "soon"}`
              : isPastDueFrozen
                ? `Past Due · Grace window expired — read-only archive`
                : `${data.billing.effectiveStatus.toUpperCase()} · Board is read-only archive`;

  return (
    <div>
      {/* BOARD HEADER */}
      <section className="bb-stage-banner-section" style={{ padding: "24px 0 26px" }}>
        <div className="bb-container">
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 14,
            }}
          >
            <div>
              <div className="bb-eyebrow" style={{ marginBottom: 4 }}>
                <Link href="/host" style={{ color: "var(--bb-cyan)" }}>
                  ← MY BOARDS
                </Link>{" "}
                / b/{data.board.slug}
              </div>
              <h1
                className="font-display bb-title-shadow"
                style={{ margin: 0, fontSize: "clamp(1.4rem, 2.8vw, 2.1rem)" }}
              >
                {data.board.name.toUpperCase()}
              </h1>
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
              {data.seasons.length > 0 && (
                <select
                  aria-label="Select season"
                  value={season?.id ?? ""}
                  onChange={(e) => {
                    setSelectedSeasonId(e.target.value);
                    void loadBoard(e.target.value);
                  }}
                  className="bb-select"
                  style={{ width: "auto", padding: "7px 12px", fontSize: "0.84rem" }}
                >
                  {data.seasons.map((s) => (
                    <option key={s.id} value={s.id} style={{ backgroundColor: "#10192e" }}>
                      Season {s.number} · {s.title} ({s.status})
                    </option>
                  ))}
                </select>
              )}
              <Link
                href={
                  season
                    ? `/b/${encodeURIComponent(data.board.slug)}/s/${season.number}`
                    : `/b/${encodeURIComponent(data.board.slug)}`
                }
                className="bb-btn-secondary"
                style={{ padding: "8px 13px", fontSize: "0.74rem" }}
              >
                Player Lobby →
              </Link>
              <Link
                href={`/b/${encodeURIComponent(data.board.slug)}/hall`}
                className="bb-btn-secondary"
                style={{ padding: "8px 13px", fontSize: "0.74rem" }}
              >
                Hall of Fame →
              </Link>
              {season && (
                <Link
                  href={`/b/${encodeURIComponent(data.board.slug)}/s/${season.number}/ceremony`}
                  className="bb-btn-secondary"
                  style={{ padding: "8px 13px", fontSize: "0.74rem" }}
                >
                  Ceremony →
                </Link>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className="bb-container" style={{ paddingTop: 24, display: "flex", flexDirection: "column", gap: 24 }}>
        {bannerNotice && (
          <div
            role="status"
            data-testid="host-banner-notice"
            style={{
              padding: "12px 16px",
              borderRadius: 4,
              backgroundColor: "var(--bb-surface-deep)",
              border: `2px solid ${
                bannerNotice.tone === "success"
                  ? "var(--bb-lime)"
                  : bannerNotice.tone === "error"
                    ? "var(--bb-pink)"
                    : "var(--bb-cyan)"
              }`,
              color:
                bannerNotice.tone === "success"
                  ? "var(--bb-lime)"
                  : bannerNotice.tone === "error"
                    ? "var(--bb-pink)"
                    : "var(--bb-cyan)",
              fontWeight: 600,
              fontSize: "0.9rem",
            }}
          >
            {bannerNotice.text}
          </div>
        )}

        {isPastDueGrace && (
          <div
            role="alert"
            data-testid="host-past-due-banner"
            style={{
              padding: "13px 16px",
              borderRadius: 4,
              backgroundColor: "#2c2210",
              border: "2px solid var(--bb-amber)",
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <div>
              <div
                className="font-display"
                style={{ color: "var(--bb-amber)", fontSize: "0.78rem", marginBottom: 3 }}
              >
                ⚠ RENEWAL PAYMENT FAILED · 72-HOUR GRACE ACTIVE
              </div>
              <div style={{ fontSize: "0.86rem", color: "var(--bb-ink)" }}>
                Board freezes to read-only archive at{" "}
                <strong>{formatDateTime(data.billing.graceEndsAt) || "grace expiry"}</strong>{" "}
                unless payment is updated.
              </div>
            </div>
            <button
              type="button"
              disabled={portalLoading}
              onClick={() => void handleBillingPortal()}
              className="bb-btn-primary"
              style={{ padding: "8px 14px", fontSize: "0.74rem" }}
              data-testid="fix-payment-portal-btn"
            >
              {portalLoading ? "OPENING PORTAL..." : "Fix payment →"}
            </button>
          </div>
        )}

        {/* TOP 2-COLUMN GRID: SEASON LIFECYCLE + BILLING CARD */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(310px, 1fr))",
            gap: 18,
          }}
        >
          {/* SEASON LIFECYCLE CARD */}
          <section
            className="bb-panel bb-panel--lime"
            style={{ padding: "20px" }}
            data-testid="season-lifecycle-card"
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                marginBottom: 10,
              }}
            >
              <h2 className="font-display" style={{ margin: 0, fontSize: "1.08rem" }}>
                SEASON {season?.number ?? 1} LIFECYCLE
              </h2>
              <span
                className="font-display"
                data-testid="season-status-badge"
                style={{
                  padding: "3px 9px",
                  borderRadius: 2,
                  fontSize: "0.7rem",
                  backgroundColor: "var(--bb-surface-deep)",
                  border: `1px solid ${
                    season?.status === "OPEN"
                      ? "var(--bb-lime)"
                      : season?.status === "CLOSED"
                        ? "var(--bb-cyan)"
                        : "var(--bb-amber)"
                  }`,
                  color:
                    season?.status === "OPEN"
                      ? "var(--bb-lime)"
                      : season?.status === "CLOSED"
                        ? "var(--bb-cyan)"
                        : "var(--bb-amber)",
                }}
              >
                {season?.status ?? "DRAFT"}
              </span>
            </div>

            <div style={{ fontWeight: 700, marginBottom: 12, color: "var(--bb-ink)" }}>
              {season?.title}
            </div>

            {/* Readiness Strip */}
            <div
              className="tabular-nums"
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(4, 1fr)",
                gap: 8,
                marginBottom: 16,
              }}
            >
              {[
                { label: "Players", val: data.readiness.activeMembers },
                { label: "Claimed", val: data.readiness.claimedMembers },
                { label: "Voters", val: data.readiness.distinctVoters },
                {
                  label: "Podiums",
                  val: `${data.readiness.qualifiedAwards}/${data.readiness.totalAwards}`,
                },
              ].map((stat) => (
                <div
                  key={stat.label}
                  style={{
                    padding: "8px 6px",
                    textAlign: "center",
                    borderRadius: 3,
                    backgroundColor: "var(--bb-surface-deep)",
                    border: "1px solid var(--bb-border-subtle)",
                  }}
                >
                  <div className="font-display" style={{ fontSize: "1rem", color: "var(--bb-cyan)" }}>
                    {stat.val}
                  </div>
                  <div style={{ fontSize: "0.68rem", color: "var(--bb-ink-muted)" }}>
                    {stat.label}
                  </div>
                </div>
              ))}
            </div>

            {paymentGateMessage && (
              <div
                role="alert"
                data-testid="payment-required-alert"
                style={{
                  marginBottom: 14,
                  padding: "12px 14px",
                  borderRadius: 4,
                  backgroundColor: "#2b1428",
                  border: "2px solid var(--bb-pink)",
                  color: "var(--bb-ink)",
                  fontSize: "0.86rem",
                }}
              >
                <div
                  className="font-display"
                  style={{ color: "var(--bb-pink)", fontSize: "0.74rem", marginBottom: 4 }}
                >
                  UPGRADE REQUIRED (402)
                </div>
                <p style={{ margin: "0 0 10px" }}>{paymentGateMessage}</p>
                <button
                  type="button"
                  disabled={billingLoading}
                  onClick={() => void handleBillingCheckout()}
                  className="bb-btn-primary"
                  style={{ padding: "7px 14px", fontSize: "0.72rem" }}
                >
                  {billingLoading ? "REDIRECTING..." : "Upgrade to Pro ($5/mo) →"}
                </button>
              </div>
            )}

            {/* DRAFT -> OPEN */}
            {season?.status === "DRAFT" && (
              <div>
                <p style={{ margin: "0 0 12px", fontSize: "0.84rem", color: "var(--bb-ink-soft)" }}>
                  {data.billing.isPaidActive
                    ? "Your subscription is active. Opening locks your starter roster snapshot and enables live voting."
                    : data.billing.trialEligible && season.number === 1
                      ? "7-day free trial starts when you open Season 1 — no card required. Live voting opens immediately."
                      : "Upgrade to a paid plan ($5/month per board) to open this season."}
                </p>
                <button
                  type="button"
                  disabled={openingSeason}
                  onClick={() => void handleOpenSeason()}
                  className="bb-btn-primary"
                  style={{ width: "100%" }}
                  data-testid="open-season-btn"
                >
                  {openingSeason
                    ? "OPENING SEASON..."
                    : `OPEN SEASON ${season.number} & START VOTING →`}
                </button>
              </div>
            )}

            {/* OPEN -> CLOSE & CROWN */}
            {season?.status === "OPEN" && (
              <form onSubmit={handleCloseSeason}>
                <div
                  style={{
                    marginBottom: 10,
                    padding: "10px 12px",
                    borderRadius: 4,
                    backgroundColor: "var(--bb-surface-deep)",
                    border: "1px solid var(--bb-border)",
                    fontSize: "0.8rem",
                    color: "var(--bb-ink-soft)",
                  }}
                >
                  <strong style={{ color: "var(--bb-ink)" }}>Close Preview:</strong>{" "}
                  {data.readiness.qualifiedAwards} of {data.readiness.totalAwards} categories
                  have ≥3 distinct supporters. Categories below 3 voters will close as{" "}
                  <em>&ldquo;No winner&rdquo;</em>. Closing is irreversible.
                  <div
                    data-testid="lifecycle-entitlement-note"
                    style={{
                      marginTop: 6,
                      fontWeight: 700,
                      color: data.billing.isPaidActive ? "var(--bb-lime)" : "var(--bb-cyan)",
                    }}
                  >
                    {data.billing.isPaidActive
                      ? "✓ Pro active — Crown Winners and Season 2+ are unlocked."
                      : "Upgrade to Pro ($5/mo) to Crown Winners and unlock Season 2+."}
                  </div>
                </div>

                <label htmlFor="confirm-close-title" className="bb-label">
                  Type &ldquo;{season.title}&rdquo; to confirm irreversible close
                </label>
                <div style={{ display: "flex", gap: 8 }}>
                  <input
                    id="confirm-close-title"
                    type="text"
                    value={confirmCloseTitle}
                    onChange={(e) => setConfirmCloseTitle(e.target.value)}
                    placeholder={season.title}
                    className="bb-input"
                    style={{ flex: 1 }}
                  />
                  <button
                    type="submit"
                    disabled={closingSeason || !confirmCloseTitle.trim()}
                    className="bb-btn-primary"
                    style={{ flexShrink: 0, fontSize: "0.74rem" }}
                    data-testid="close-season-btn"
                  >
                    {closingSeason ? "CROWNING..." : "👑 CROWN WINNERS"}
                  </button>
                </div>
              </form>
            )}

            {/* CLOSED -> START NEXT SEASON */}
            {season?.status === "CLOSED" && (
              <div>
                <div
                  style={{
                    padding: "10px 12px",
                    borderRadius: 4,
                    backgroundColor: "#142b24",
                    border: "1px solid var(--bb-lime)",
                    marginBottom: 14,
                    fontSize: "0.84rem",
                  }}
                >
                  <strong style={{ color: "var(--bb-lime)" }}>
                    👑 Crowned · {formatDate(season.closedAt)}
                  </strong>{" "}
                  — Permanent results snapshot locked.{" "}
                  <Link
                    href={`/b/${encodeURIComponent(data.board.slug)}/s/${season.number}/ceremony`}
                    style={{ color: "var(--bb-cyan)", fontWeight: 700 }}
                  >
                    View Ceremony →
                  </Link>
                </div>

                {!hasAnyActiveSeason && (
                  <form onSubmit={handleStartNextSeason} data-testid="start-next-season-form">
                    <label htmlFor="next-season-title" className="bb-label">
                      Start Season {season.number + 1} Draft
                    </label>
                    <input
                      id="next-season-title"
                      type="text"
                      maxLength={80}
                      value={nextSeasonTitle}
                      onChange={(e) => setNextSeasonTitle(e.target.value)}
                      placeholder={`Season ${season.number + 1}`}
                      className="bb-input"
                      style={{ marginBottom: 12 }}
                    />

                    <div className="bb-label" style={{ marginBottom: 6 }}>
                      Season Template Preset
                    </div>
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))",
                        gap: 8,
                        marginBottom: 10,
                      }}
                    >
                      {[
                        ...SEASON_PRESET_META,
                        {
                          id: "clone" as const,
                          label: `Clone Season ${season.number}`,
                          badge: "EXACT COPY",
                          description: "Keep the exact custom order & titles from last season.",
                        },
                      ].map((opt) => {
                        const active = nextSeasonPreset === opt.id;
                        return (
                          <label
                            key={opt.id}
                            data-testid={`next-preset-${opt.id}`}
                            style={{
                              display: "flex",
                              gap: 7,
                              padding: "8px 10px",
                              borderRadius: 4,
                              backgroundColor: "var(--bb-surface-deep)",
                              border: active
                                ? "2px solid var(--bb-lime)"
                                : "1px solid var(--bb-border)",
                              cursor: "pointer",
                              alignItems: "flex-start",
                            }}
                          >
                            <input
                              type="radio"
                              name="next-season-preset"
                              value={opt.id}
                              checked={active}
                              onChange={() => setNextSeasonPreset(opt.id)}
                              style={{ marginTop: 2 }}
                            />
                            <div>
                              <div
                                className="font-display"
                                style={{
                                  fontSize: "0.7rem",
                                  color: active ? "var(--bb-lime)" : "var(--bb-ink)",
                                }}
                              >
                                {opt.label}
                              </div>
                              <div
                                style={{
                                  fontSize: "0.7rem",
                                  color: "var(--bb-ink-muted)",
                                  marginTop: 2,
                                  lineHeight: 1.3,
                                }}
                              >
                                {opt.badge}
                              </div>
                            </div>
                          </label>
                        );
                      })}
                    </div>

                    {nextSeasonPreset === "monthly_meme" && (
                      <div style={{ marginBottom: 10 }}>
                        <label htmlFor="next-monthly-template" className="bb-label">
                          Monthly Spotlight Award (1 of 11 Templates)
                        </label>
                        <select
                          id="next-monthly-template"
                          value={nextMonthlyTemplateKey}
                          onChange={(e) => setNextMonthlyTemplateKey(e.target.value)}
                          className="bb-select"
                          data-testid="next-monthly-template-select"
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

                    <label
                      style={{
                        display: "flex",
                        alignItems: "flex-start",
                        gap: 8,
                        fontSize: "0.82rem",
                        color: "var(--bb-ink-soft)",
                        marginBottom: 12,
                        cursor: "pointer",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={copyNomineesNext}
                        onChange={(e) => setCopyNomineesNext(e.target.checked)}
                        data-testid="copy-nominees-checkbox"
                        style={{ marginTop: 3 }}
                      />
                      <span>
                        <strong style={{ color: "var(--bb-ink)" }}>
                          Copy eligible nominees from Season {season.number}
                        </strong>{" "}
                        — clones active pilots&apos; commanders into the new draft with 0 votes
                        and 0 comments (handy for recurring monthly pods).
                      </span>
                    </label>
                    <button
                      type="submit"
                      disabled={startingNext}
                      className="bb-btn-primary"
                      style={{ width: "100%" }}
                      data-testid="start-next-season-btn"
                    >
                      {startingNext
                        ? "CREATING SEASON..."
                        : `START SEASON ${season.number + 1} DRAFT →`}
                    </button>
                  </form>
                )}
              </div>
            )}
          </section>

          {/* BILLING / ENTITLEMENT CARD */}
          <section
            className="bb-panel bb-panel--cyan"
            style={{
              padding: "20px",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              gap: 14,
            }}
            data-testid="host-billing-card"
          >
            <div>
              <div className="bb-eyebrow" style={{ marginBottom: 6 }}>
                BILLING &amp; ENTITLEMENT
              </div>
              <h2 className="font-display" style={{ margin: "0 0 8px", fontSize: "1.08rem" }}>
                {data.billing.source === "internal"
                  ? "INTERNAL SPONSORED"
                  : data.billing.effectiveStatus.replace(/_/g, " ").toUpperCase()}
              </h2>
              <p
                style={{
                  margin: "0 0 12px",
                  fontSize: "0.9rem",
                  color: "var(--bb-ink)",
                  fontWeight: 600,
                }}
              >
                {billingSummaryText}
              </p>
              <ul
                style={{
                  margin: 0,
                  paddingLeft: 18,
                  color: "var(--bb-ink-soft)",
                  fontSize: "0.82rem",
                  lineHeight: 1.55,
                }}
              >
                <li>US$5 / month per board · Free players · Unlimited sequential seasons</li>
                <li>7-day free trial starts when you open Season 1 (no card required)</li>
                <li>
                  Upgrade to Crown Winners, lock permanent Hall of Fame snapshots, and start
                  Season 2+
                </li>
                <li>Expired boards stay readable as a permanent read-only archive</li>
              </ul>
            </div>

            {data.billing.source !== "internal" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {!data.billing.isPaidActive ? (
                  <>
                    <button
                      type="button"
                      disabled={billingLoading}
                      onClick={() => void handleBillingCheckout()}
                      className="bb-btn-primary"
                      style={{ width: "100%" }}
                      data-testid="billing-checkout-btn"
                    >
                      {billingLoading
                        ? "REDIRECTING TO STRIPE..."
                        : data.billing.effectiveStatus === "canceled" ||
                            data.billing.effectiveStatus === "expired"
                          ? "Reactivate Pro ($5/mo) →"
                          : "Upgrade to Pro ($5/mo) →"}
                    </button>
                    {data.billing.hasStripeCustomer && (
                      <button
                        type="button"
                        disabled={portalLoading}
                        onClick={() => void handleBillingPortal()}
                        className="bb-btn-secondary"
                        style={{ width: "100%" }}
                        data-testid="billing-portal-btn"
                      >
                        {portalLoading ? "OPENING PORTAL..." : "Manage billing"}
                      </button>
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={portalLoading}
                    onClick={() => void handleBillingPortal()}
                    className={
                      data.billing.effectiveStatus === "past_due"
                        ? "bb-btn-primary"
                        : "bb-btn-secondary"
                    }
                    style={{ width: "100%" }}
                    data-testid="billing-portal-btn"
                  >
                    {portalLoading
                      ? "OPENING BILLING PORTAL..."
                      : data.billing.effectiveStatus === "past_due"
                        ? "Fix payment in Billing Portal →"
                        : "Manage billing"}
                  </button>
                )}
              </div>
            )}
          </section>
        </div>

        {/* INVITE LINKS & PLAYER ACCESS CARD */}
        <section
          className="bb-panel bb-panel--pink"
          style={{ padding: "20px" }}
          data-testid="host-invites-card"
        >
          <h2 className="font-display" style={{ margin: "0 0 4px", fontSize: "1.12rem" }}>
            PLAYER ACCESS &amp; INVITE LINKS
          </h2>
          <p style={{ margin: "0 0 14px", fontSize: "0.84rem", color: "var(--bb-ink-soft)" }}>
            Generate a revocable chat link for WhatsApp or Discord, or issue a personal one-use
            recovery link reserved for a specific player.
          </p>

          {/* Verified Player Sign-In Toggle */}
          <div
            data-testid="verified-players-setting-box"
            style={{
              marginBottom: 16,
              padding: "14px 16px",
              borderRadius: 4,
              backgroundColor: "#0e172a",
              border: data.board.requireVerifiedPlayers
                ? "2px solid #c3fb56"
                : "2px solid #0A1020",
              boxShadow: data.board.requireVerifiedPlayers
                ? "4px 4px 0 #48e3f5"
                : "3px 3px 0 #0A1020",
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 14,
            }}
          >
            <div style={{ flex: "1 1 280px", minWidth: 0 }}>
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  gap: 8,
                  marginBottom: 4,
                }}
              >
                <span
                  className="font-display"
                  style={{
                    fontSize: "0.86rem",
                    color: "#f2f6ff",
                    letterSpacing: "0.02em",
                  }}
                >
                  Require Discord / email sign-in to claim a seat
                </span>
                <span
                  className="font-display"
                  data-testid="verified-players-status-pill"
                  style={{
                    padding: "2px 7px",
                    borderRadius: 2,
                    fontSize: "0.62rem",
                    border: data.board.requireVerifiedPlayers
                      ? "1px solid #c3fb56"
                      : "1px solid #48e3f5",
                    color: data.board.requireVerifiedPlayers ? "#c3fb56" : "#48e3f5",
                    backgroundColor: "#0A1020",
                  }}
                >
                  {data.board.requireVerifiedPlayers ? "VERIFIED LOGIN ON" : "TRUSTED POD MODE"}
                </span>
              </div>
              <p
                style={{
                  margin: 0,
                  fontSize: "0.8rem",
                  lineHeight: 1.45,
                  color: "var(--bb-ink-soft)",
                }}
              >
                When enabled, players must sign in with Discord or an email magic link before
                claiming a seat. Claimed seats bind to the player&apos;s verified account (so
                they can reclaim their seat on another device), and personal recovery links
                can rebind a seat to a different account.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={data.board.requireVerifiedPlayers}
              aria-label="Require Discord / email sign-in to claim a seat"
              disabled={savingVerifiedToggle}
              onClick={() => void handleToggleRequireVerifiedPlayers()}
              data-testid="require-verified-players-toggle"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 10,
                padding: "8px 14px",
                borderRadius: 4,
                border: "2px solid #0A1020",
                backgroundColor: data.board.requireVerifiedPlayers ? "#c3fb56" : "#1a2842",
                color: data.board.requireVerifiedPlayers ? "#0e172a" : "#f2f6ff",
                boxShadow: data.board.requireVerifiedPlayers
                  ? "3px 3px 0 #ff65a5"
                  : "3px 3px 0 #48e3f5",
                fontWeight: 800,
                fontSize: "0.74rem",
                cursor: savingVerifiedToggle ? "wait" : "pointer",
                flexShrink: 0,
              }}
              className="font-display"
            >
              <span
                aria-hidden="true"
                style={{
                  width: 34,
                  height: 18,
                  borderRadius: 999,
                  backgroundColor: data.board.requireVerifiedPlayers ? "#0e172a" : "#0A1020",
                  border: "1px solid #0A1020",
                  position: "relative",
                  display: "inline-block",
                }}
              >
                <span
                  style={{
                    position: "absolute",
                    top: 2,
                    left: data.board.requireVerifiedPlayers ? 17 : 2,
                    width: 12,
                    height: 12,
                    borderRadius: "50%",
                    backgroundColor: data.board.requireVerifiedPlayers ? "#c3fb56" : "#48e3f5",
                    transition: "left 0.14s ease",
                  }}
                />
              </span>
              <span>
                {savingVerifiedToggle
                  ? "SAVING..."
                  : data.board.requireVerifiedPlayers
                    ? "ON"
                    : "OFF"}
              </span>
            </button>
          </div>

          <form
            onSubmit={handleCreateInvite}
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 10,
              alignItems: "flex-end",
              marginBottom: 14,
            }}
          >
            <div style={{ flex: "1 1 200px" }}>
              <label htmlFor="invite-reserved-member" className="bb-label">
                Reserved Player (Optional)
              </label>
              <select
                id="invite-reserved-member"
                value={inviteReservedMemberId}
                onChange={(e) => setInviteReservedMemberId(e.target.value)}
                className="bb-select"
              >
                <option value="" style={{ backgroundColor: "#10192e" }}>
                  Anyone in pod (shared multi-use link)
                </option>
                {data.roster
                  .filter((m) => !m.retiredAt)
                  .map((m) => (
                    <option key={m.id} value={m.id} style={{ backgroundColor: "#10192e" }}>
                      Reserved 1-use link for {m.name}
                    </option>
                  ))}
              </select>
            </div>

            {!inviteReservedMemberId && (
              <div style={{ width: 120 }}>
                <label htmlFor="invite-max-uses" className="bb-label">
                  Max Uses
                </label>
                <input
                  id="invite-max-uses"
                  type="number"
                  min={1}
                  max={200}
                  value={inviteMaxUses}
                  onChange={(e) => setInviteMaxUses(Number(e.target.value) || 1)}
                  className="bb-input"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={creatingInvite}
              className="bb-btn-primary"
              data-testid="generate-invite-btn"
            >
              {creatingInvite ? "GENERATING..." : "+ Generate Join Link"}
            </button>
          </form>

          {generatedJoinUrl && (
            <div
              data-testid="generated-invite-box"
              style={{
                marginBottom: 14,
                padding: "12px 14px",
                borderRadius: 4,
                backgroundColor: "var(--bb-surface-deep)",
                border: "2px solid var(--bb-lime)",
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
              }}
            >
              <code
                data-testid="generated-invite-url"
                style={{
                  color: "var(--bb-lime)",
                  fontSize: "0.84rem",
                  wordBreak: "break-all",
                  flex: 1,
                }}
              >
                {generatedJoinUrl}
              </code>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(generatedJoinUrl);
                    setCopiedJoinUrl(true);
                  }}
                  className="bb-btn-primary"
                  style={{ padding: "6px 12px", fontSize: "0.72rem" }}
                >
                  {copiedJoinUrl ? "Copied ✓" : "Copy join link"}
                </button>
                <a
                  href={generatedJoinUrl}
                  className="bb-btn-secondary"
                  style={{ padding: "6px 12px", fontSize: "0.72rem" }}
                  data-testid="open-generated-invite-link"
                >
                  Open →
                </a>
              </div>
            </div>
          )}

          {data.invites.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {data.invites.map((inv) => {
                const active = !inv.revokedAt && inv.usedCount < inv.maxUses;
                return (
                  <div
                    key={inv.id}
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                      padding: "9px 12px",
                      borderRadius: 4,
                      backgroundColor: "var(--bb-surface-deep)",
                      border: "1px solid var(--bb-border-subtle)",
                      fontSize: "0.84rem",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                      <strong style={{ color: active ? "var(--bb-lime)" : "var(--bb-ink-muted)" }}>
                        {inv.revokedAt ? "REVOKED" : active ? "ACTIVE" : "EXHAUSTED"}
                      </strong>
                      <span>
                        {inv.reservedMember
                          ? `Reserved for ${inv.reservedMember.name}`
                          : "Shared pod invite"}
                      </span>
                      <span className="tabular-nums" style={{ color: "var(--bb-ink-muted)" }}>
                        {inv.usedCount} / {inv.maxUses} used
                      </span>
                      {inv.expiresAt && (
                        <span style={{ color: "var(--bb-ink-muted)", fontSize: "0.78rem" }}>
                          Expires {formatDate(inv.expiresAt)}
                        </span>
                      )}
                    </div>
                    {!inv.revokedAt && (
                      <button
                        type="button"
                        onClick={() => void handleRevokeInvite(inv.id)}
                        className="bb-btn-danger"
                        style={{ padding: "5px 10px", fontSize: "0.7rem" }}
                      >
                        Revoke
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* ROSTER MANAGEMENT */}
        <section className="bb-panel bb-panel--cyan" style={{ padding: "20px" }}>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              marginBottom: 14,
            }}
          >
            <div>
              <h2 className="font-display" style={{ margin: 0, fontSize: "1.12rem" }}>
                ROSTER MANAGEMENT ({data.roster.filter((m) => !m.retiredAt).length} ACTIVE)
              </h2>
              <p style={{ margin: "2px 0 0", fontSize: "0.82rem", color: "var(--bb-ink-muted)" }}>
                Add players, retire inactive seats for the next season, or revoke a lost device
                session.
              </p>
            </div>
            <form onSubmit={handleAddPlayer} style={{ display: "flex", gap: 8 }}>
              <input
                type="text"
                maxLength={40}
                value={newPlayerName}
                onChange={(e) => setNewPlayerName(e.target.value)}
                placeholder="Add player name..."
                className="bb-input"
                style={{ width: 200, padding: "7px 10px" }}
              />
              <button
                type="submit"
                disabled={addingPlayer || !newPlayerName.trim()}
                className="bb-btn-primary"
                style={{ padding: "7px 14px", fontSize: "0.74rem" }}
              >
                + Add
              </button>
            </form>
          </div>

          {data.roster.length === 0 ? (
            <p style={{ margin: 0, color: "var(--bb-ink-muted)", fontSize: "0.88rem" }}>
              No players yet — add names above or share a join link.
            </p>
          ) : (
            <div className="standings-table-wrap">
              <table className="standings-table">
                <thead>
                  <tr>
                    <th>Player</th>
                    <th>Status</th>
                    <th>Voted Rounds</th>
                    <th>Decks</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {data.roster.map((m) => (
                    <tr key={m.id}>
                      <td>
                        <span className="pilot-chip">
                          <span className="pilot-dot" style={{ backgroundColor: m.color }} />
                          {m.name}
                        </span>
                      </td>
                      <td style={{ fontSize: "0.82rem" }}>
                        {m.retiredAt ? (
                          <span style={{ color: "var(--bb-ink-muted)" }}>Retired</span>
                        ) : m.isVerifiedClaim ? (
                          <span style={{ color: "var(--bb-lime)", fontWeight: 700 }}>
                            ✓ Verified account bound
                          </span>
                        ) : m.isClaimed ? (
                          <span style={{ color: "var(--bb-lime)", fontWeight: 700 }}>
                            ✓ Session claimed
                          </span>
                        ) : (
                          <span style={{ color: "var(--bb-cyan)" }}>Unclaimed seat</span>
                        )}
                      </td>
                      <td className="tabular-nums">{m.categoriesVoted}</td>
                      <td className="tabular-nums">{m.ownedCount}</td>
                      <td>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          {m.isClaimed && !m.retiredAt && (
                            <button
                              type="button"
                              onClick={() => void handleRosterAction(m.id, "revoke_sessions")}
                              className="bb-btn-secondary"
                              style={{ padding: "4px 9px", fontSize: "0.68rem" }}
                            >
                              Reset device
                            </button>
                          )}
                          {m.retiredAt ? (
                            <button
                              type="button"
                              onClick={() => void handleRosterAction(m.id, "restore")}
                              className="bb-btn-secondary"
                              style={{ padding: "4px 9px", fontSize: "0.68rem" }}
                            >
                              Restore
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void handleRosterAction(m.id, "retire")}
                              className="bb-btn-danger"
                              style={{ padding: "4px 9px", fontSize: "0.68rem" }}
                            >
                              Retire
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* AWARDS EDITOR */}
        <section className="bb-panel bb-panel--lime" style={{ padding: "20px" }}>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              marginBottom: 14,
            }}
          >
            <div>
              <h2 className="font-display" style={{ margin: 0, fontSize: "1.12rem" }}>
                SEASON {season?.number ?? 1} AWARDS ({editableAwards.length})
              </h2>
              <p style={{ margin: "2px 0 0", fontSize: "0.82rem", color: "var(--bb-ink-muted)" }}>
                {canEditAwards
                  ? "Edit titles, citations, reorder categories, or add custom awards."
                  : "Awards are locked while this season is closed or read-only."}
              </p>
            </div>
            {canEditAwards && (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={() => setAddAwardOpen((v) => !v)}
                  className="bb-btn-secondary"
                  style={{ padding: "8px 13px", fontSize: "0.74rem" }}
                >
                  {addAwardOpen ? "Close" : "+ Add category"}
                </button>
                <button
                  type="button"
                  disabled={savingAwards}
                  onClick={() => void handleSaveAwards()}
                  className="bb-btn-primary"
                  style={{ padding: "8px 15px", fontSize: "0.74rem" }}
                >
                  {savingAwards ? "SAVING..." : `SAVE ALL ${editableAwards.length}`}
                </button>
              </div>
            )}
          </div>

          {season?.status === "DRAFT" && (
            <div
              data-testid="draft-preset-switcher"
              style={{
                marginBottom: 14,
                padding: "12px 14px",
                borderRadius: 4,
                backgroundColor: "var(--bb-surface-deep)",
                border: "1px solid var(--bb-cyan)",
                display: "flex",
                flexWrap: "wrap",
                alignItems: "flex-end",
                gap: 10,
              }}
            >
              <div style={{ flex: "1 1 200px" }}>
                <label htmlFor="draft-preset-select" className="bb-label">
                  Swap Draft Preset
                </label>
                <select
                  id="draft-preset-select"
                  value={draftPresetChoice}
                  onChange={(e) => setDraftPresetChoice(e.target.value as SeasonPresetId)}
                  className="bb-select"
                >
                  {SEASON_PRESET_META.map((opt) => (
                    <option key={opt.id} value={opt.id} style={{ backgroundColor: "#10192e" }}>
                      {opt.label} ({opt.badge})
                    </option>
                  ))}
                </select>
              </div>

              {draftPresetChoice === "monthly_meme" && (
                <div style={{ flex: "1 1 220px" }}>
                  <label htmlFor="draft-monthly-template" className="bb-label">
                    Monthly Award Pick
                  </label>
                  <select
                    id="draft-monthly-template"
                    value={draftMonthlyKey}
                    onChange={(e) => setDraftMonthlyKey(e.target.value)}
                    className="bb-select"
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

              <button
                type="button"
                disabled={applyingDraftPreset}
                onClick={() => void handleApplyDraftPreset()}
                className="bb-btn-secondary"
                style={{ padding: "8px 14px", fontSize: "0.74rem" }}
                data-testid="apply-draft-preset-btn"
              >
                {applyingDraftPreset ? "APPLYING..." : "Apply Preset"}
              </button>
            </div>
          )}

          {addAwardOpen && canEditAwards && (
            <form
              onSubmit={handleCreateAward}
              style={{
                marginBottom: 14,
                padding: 14,
                borderRadius: 4,
                backgroundColor: "var(--bb-surface-deep)",
                border: "2px solid var(--bb-cyan)",
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                gap: 10,
                alignItems: "end",
              }}
            >
              <div>
                <label className="bb-label">Title</label>
                <input
                  type="text"
                  maxLength={120}
                  value={newAwardTitle}
                  onChange={(e) => setNewAwardTitle(e.target.value)}
                  placeholder="e.g. Most Unhinged Wincon"
                  className="bb-input"
                />
              </div>
              <div>
                <label className="bb-label">One-Line Citation</label>
                <input
                  type="text"
                  maxLength={240}
                  value={newAwardCitation}
                  onChange={(e) => setNewAwardCitation(e.target.value)}
                  placeholder="Won via a 9-card Rube Goldberg machine."
                  className="bb-input"
                />
              </div>
              <button
                type="submit"
                disabled={creatingAward || !newAwardTitle.trim() || !newAwardCitation.trim()}
                className="bb-btn-primary"
              >
                {creatingAward ? "ADDING..." : "CREATE CATEGORY"}
              </button>
            </form>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {editableAwards.map((award, idx) => {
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
                        disabled={!canEditAwards || idx === 0}
                        onClick={() => moveAward(idx, -1)}
                        className="bb-btn-secondary"
                        style={{ padding: "3px 8px", fontSize: "0.68rem" }}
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
                        disabled={!canEditAwards || idx === editableAwards.length - 1}
                        onClick={() => moveAward(idx, 1)}
                        className="bb-btn-secondary"
                        style={{ padding: "3px 8px", fontSize: "0.68rem" }}
                      >
                        ↓
                      </button>
                    </div>

                    <AwardHeroBanner
                      sortOrder={award.artKey ?? award.sortOrder}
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
                        disabled={!canEditAwards}
                        value={award.title}
                        onChange={(e) =>
                          setEditableAwards((prev) =>
                            prev.map((a) =>
                              a.id === award.id ? { ...a, title: e.target.value } : a
                            )
                          )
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
                        disabled={!canEditAwards}
                        value={award.citation}
                        onChange={(e) =>
                          setEditableAwards((prev) =>
                            prev.map((a) =>
                              a.id === award.id ? { ...a, citation: e.target.value } : a
                            )
                          )
                        }
                        className="bb-input"
                        style={{ padding: "7px 10px", fontSize: "0.86rem" }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* OPEN REPORTS & DECK MODERATION */}
        <section
          className="bb-panel bb-panel--pink"
          style={{ padding: "20px" }}
          data-testid="host-moderation-section"
        >
          <DecoDivider label={`OPEN REPORTS (${openReports.length})`} />
          <div data-testid="host-open-reports" style={{ marginBottom: 22 }}>
            {openReports.length === 0 ? (
              <p style={{ margin: 0, color: "var(--bb-ink-muted)", fontSize: "0.86rem" }}>
                No open player reports right now. Reports submitted from deck dossiers appear here.
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {openReports.map((rep) => (
                  <div
                    key={rep.id}
                    data-testid="host-report-row"
                    style={{
                      padding: "11px 14px",
                      borderRadius: 4,
                      backgroundColor: "var(--bb-surface-deep)",
                      border: "1px solid var(--bb-pink)",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 10,
                        marginBottom: 6,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          alignItems: "center",
                          gap: 8,
                          fontSize: "0.82rem",
                        }}
                      >
                        <span
                          className="font-display"
                          style={{
                            fontSize: "0.66rem",
                            padding: "2px 7px",
                            borderRadius: 2,
                            backgroundColor: "#2b1428",
                            border: "1px solid var(--bb-pink)",
                            color: "var(--bb-pink)",
                          }}
                        >
                          {rep.targetType.toUpperCase()}
                        </span>
                        <strong style={{ color: "var(--bb-ink)" }}>{rep.targetLabel}</strong>
                        <span style={{ color: "var(--bb-ink-muted)" }}>
                          reported by {rep.reporterName} · {formatRelativeCommentTime(rep.createdAt)}
                        </span>
                      </div>

                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        {rep.targetType === "entry" && (
                          <button
                            type="button"
                            disabled={togglingEntryId === rep.targetId}
                            onClick={() =>
                              void handleToggleHideEntry(rep.targetId, !rep.targetHidden)
                            }
                            className="bb-btn-danger"
                            style={{ padding: "4px 10px", fontSize: "0.68rem" }}
                            data-testid={`report-hide-entry-${rep.targetId}`}
                          >
                            {rep.targetHidden ? "Unhide deck" : "Hide deck"}
                          </button>
                        )}
                        {rep.targetType === "comment" && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteComment(rep.targetId)}
                            className="bb-btn-danger"
                            style={{ padding: "4px 10px", fontSize: "0.68rem" }}
                          >
                            Remove note
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={updatingReportId === rep.id}
                          onClick={() => void handleUpdateReportStatus(rep.id, "dismissed")}
                          className="bb-btn-secondary"
                          style={{ padding: "4px 10px", fontSize: "0.68rem" }}
                          data-testid={`dismiss-report-${rep.id}`}
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                    <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--bb-ink-soft)" }}>
                      &ldquo;{rep.reason}&rdquo;
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <DecoDivider
            label={`DECK MODERATION · HIDE / UNHIDE (${data.entries.length} DECKS)`}
          />
          <div data-testid="host-decks-moderation">
            {data.entries.length === 0 ? (
              <p style={{ margin: 0, color: "var(--bb-ink-muted)", fontSize: "0.86rem" }}>
                No decks nominated in this season yet.
              </p>
            ) : (
              <div className="standings-table-wrap">
                <table className="standings-table">
                  <thead>
                    <tr>
                      <th>Deck / Commander</th>
                      <th>Pilot</th>
                      <th>Visibility</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.entries.map((entry) => {
                      const isHidden = Boolean(entry.hiddenAt);
                      return (
                        <tr
                          key={entry.id}
                          data-testid={`host-entry-row-${entry.id}`}
                          style={{ opacity: isHidden ? 0.72 : 1 }}
                        >
                          <td>
                            <div style={{ fontWeight: 700, color: "var(--bb-ink)" }}>
                              {entry.deckName || entry.commanderName}
                            </div>
                            {entry.deckName && (
                              <div style={{ fontSize: "0.76rem", color: "var(--bb-ink-muted)" }}>
                                {entry.commanderName}
                              </div>
                            )}
                          </td>
                          <td>
                            <span className="pilot-chip">
                              <span
                                className="pilot-dot"
                                style={{ backgroundColor: entry.owner.color }}
                              />
                              {entry.owner.name}
                            </span>
                          </td>
                          <td>
                            {isHidden ? (
                              <span
                                className="font-display"
                                data-testid={`entry-hidden-badge-${entry.id}`}
                                style={{
                                  fontSize: "0.66rem",
                                  padding: "2px 7px",
                                  borderRadius: 2,
                                  backgroundColor: "#2b1428",
                                  border: "1px solid var(--bb-pink)",
                                  color: "var(--bb-pink)",
                                }}
                              >
                                HIDDEN
                              </span>
                            ) : (
                              <span style={{ color: "var(--bb-lime)", fontSize: "0.8rem", fontWeight: 700 }}>
                                Visible
                              </span>
                            )}
                          </td>
                          <td>
                            <button
                              type="button"
                              disabled={togglingEntryId === entry.id}
                              onClick={() => void handleToggleHideEntry(entry.id, !isHidden)}
                              className={isHidden ? "bb-btn-secondary" : "bb-btn-danger"}
                              style={{ padding: "4px 10px", fontSize: "0.68rem" }}
                              data-testid={`toggle-hide-entry-${entry.id}`}
                            >
                              {togglingEntryId === entry.id
                                ? "..."
                                : isHidden
                                  ? "Unhide"
                                  : "Hide"}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        {/* POD ROAST NOTEBOOK (HOST VIEW) */}
        <div>
          <DecoDivider label="POD ROAST NOTEBOOK — PIN & MODERATE" />
          <BoardRoastNotebook
            boardSlug={data.board.slug}
            seasonId={season?.id ?? null}
            entries={data.entries.filter((e) => !e.hiddenAt)}
            variant="host"
          />
        </div>

        {/* TABLE TALK MODERATION */}
        <section className="bb-panel bb-panel--pink" style={{ padding: "20px" }}>
          <DecoDivider label={`TABLE TALK MODERATION (${data.recentComments.length})`} />
          {data.recentComments.length === 0 ? (
            <p style={{ margin: 0, color: "var(--bb-ink-muted)", fontSize: "0.88rem" }}>
              No Table Talk notes posted in this season yet.
            </p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {data.recentComments.map((c) => {
                const meta = DECK_COMMENT_KIND_META[c.kind];
                return (
                  <div
                    key={c.id}
                    style={{
                      padding: "10px 14px",
                      borderRadius: 4,
                      backgroundColor: "var(--bb-surface-deep)",
                      border: "1px solid var(--bb-border-subtle)",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        justifyContent: "space-between",
                        gap: 8,
                        marginBottom: 6,
                        fontSize: "0.8rem",
                      }}
                    >
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                        <span style={{ color: "var(--bb-cyan)", fontWeight: 700 }}>
                          {meta.icon} {meta.shortLabel}
                        </span>
                        <span>
                          on{" "}
                          <strong>{c.entry.deckName || c.entry.commanderName}</strong>
                        </span>
                        <span style={{ color: c.isAnonymous ? "var(--bb-pink)" : "var(--bb-lime)" }}>
                          {c.isAnonymous ? "🎭 Anonymous · " : ""}
                          Real author: {c.realAuthor?.name ?? "Unknown"}
                        </span>
                        <span style={{ color: "var(--bb-ink-muted)" }}>
                          {formatRelativeCommentTime(c.createdAt)}
                        </span>
                      </div>

                      {confirmDeleteCommentId === c.id ? (
                        <div style={{ display: "flex", gap: 6 }}>
                          <button
                            type="button"
                            onClick={() => void handleDeleteComment(c.id)}
                            className="bb-btn-danger"
                            style={{ padding: "4px 9px", fontSize: "0.68rem" }}
                          >
                            Confirm delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteCommentId(null)}
                            className="bb-btn-secondary"
                            style={{ padding: "4px 9px", fontSize: "0.68rem" }}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteCommentId(c.id)}
                          className="bb-btn-danger"
                          style={{ padding: "4px 9px", fontSize: "0.68rem" }}
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--bb-ink)" }}>
                      {c.content}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
