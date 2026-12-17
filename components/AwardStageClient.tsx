"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { AWARD_REVEAL_THRESHOLD, COPY, POLL_INTERVAL_MS } from "@/lib/constants";
import { seededShuffle } from "@/lib/shuffle";
import type {
  AwardResultsResponse,
  AwardStandingDTO,
  BallotRanks,
  EntryDTO,
} from "@/lib/types";
import { useGala } from "./GalaContext";
import { AwardHeroBanner } from "./AwardHeroBanner";
import { CommanderCard3D } from "./CommanderCard3D";
import { fireBallotConfetti } from "./SnowTinselCanvas";
import { DecoDivider, SealedEnvelopeState, SealedMoreNote } from "./Ornaments";

const EMPTY_BALLOT: BallotRanks = { "1": null, "2": null, "3": null };

function sameBallot(a: BallotRanks, b: BallotRanks): boolean {
  return a["1"] === b["1"] && a["2"] === b["2"] && a["3"] === b["3"];
}

function filledCount(b: BallotRanks): number {
  return Number(Boolean(b["1"])) + Number(Boolean(b["2"])) + Number(Boolean(b["3"]));
}

function rankMedal(rank: 1 | 2 | 3): string {
  return rank === 1 ? "🥇" : rank === 2 ? "🥈" : "🥉";
}

export function AwardStageClient({
  awardId,
  initialUnseal = false,
}: {
  awardId: string;
  initialUnseal?: boolean;
}) {
  const {
    actorId,
    actor,
    addToast,
    openProfilePicker,
    openNominateModal,
    inspectEntry,
    getEntryCommentCount,
    refreshBootstrap,
  } = useGala();

  const [data, setData] = useState<AwardResultsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [draft, setDraft] = useState<BallotRanks>(EMPTY_BALLOT);
  const [savedBallot, setSavedBallot] = useState<BallotRanks>(EMPTY_BALLOT);
  const [savingBallot, setSavingBallot] = useState(false);
  const [withdrawingBallot, setWithdrawingBallot] = useState(false);
  const [isEditingSealed, setIsEditingSealed] = useState(false);
  const [unsealConfirmOpen, setUnsealConfirmOpen] = useState(false);
  const [includeUpvotesOnWithdraw, setIncludeUpvotesOnWithdraw] = useState(false);
  const [upvotingIds, setUpvotingIds] = useState<Record<string, boolean>>({});
  const [poppingHeartId, setPoppingHeartId] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<"shuffled" | "name" | "owner" | "score">("shuffled");
  const [searchText, setSearchText] = useState("");
  const [mobileLeadersOpen, setMobileLeadersOpen] = useState(false);
  const [dragRank, setDragRank] = useState<"1" | "2" | "3" | null>(null);

  const isDirtyRef = useRef(false);
  const draftRef = useRef<BallotRanks>(EMPTY_BALLOT);
  const prevAwardIdRef = useRef<string | null>(null);
  const prevActorIdRef = useRef<string | null>(null);
  const fetchSeqRef = useRef(0);
  const consumedInitialUnsealRef = useRef(false);
  const unsealDesktopWrapRef = useRef<HTMLDivElement>(null);
  const unsealMobileWrapRef = useRef<HTMLDivElement>(null);

  const isDirty = !sameBallot(draft, savedBallot);
  isDirtyRef.current = isDirty;
  draftRef.current = draft;

  const fetchResults = useCallback(
    async (syncDraft = false) => {
      const seq = ++fetchSeqRef.current;
      try {
        const url = actorId
          ? `/api/awards/${encodeURIComponent(awardId)}/results?viewerId=${encodeURIComponent(actorId)}`
          : `/api/awards/${encodeURIComponent(awardId)}/results`;
        const res = await fetch(url, { cache: "no-store" });
        if (seq !== fetchSeqRef.current) return;
        if (res.status === 404) {
          setNotFound(true);
          return;
        }
        if (!res.ok) return;
        const json = (await res.json()) as AwardResultsResponse;
        if (seq !== fetchSeqRef.current) return;
        setData(json);
        setSavedBallot(json.viewerBallot);
        if (syncDraft || !isDirtyRef.current) {
          setDraft(json.viewerBallot);
        }
      } catch (err) {
        console.error("Failed to fetch award results:", err);
      } finally {
        if (seq === fetchSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [awardId, actorId]
  );

  useEffect(() => {
    const isSameAward = prevAwardIdRef.current === awardId;
    const wasGuest = prevActorIdRef.current === null;
    prevAwardIdRef.current = awardId;
    prevActorIdRef.current = actorId;

    if (!isSameAward) {
      setLoading(true);
      setNotFound(false);
      setDraft(EMPTY_BALLOT);
      setSavedBallot(EMPTY_BALLOT);
      setIsEditingSealed(false);
      setUnsealConfirmOpen(false);
      setIncludeUpvotesOnWithdraw(false);
      consumedInitialUnsealRef.current = false;
      void fetchResults(true);
      return;
    }

    setIsEditingSealed(false);
    setUnsealConfirmOpen(false);
    setIncludeUpvotesOnWithdraw(false);
    consumedInitialUnsealRef.current = false;

    // Signing in from guest mode with provisional Top-3 picks MUST preserve draft
    if (wasGuest && actorId && filledCount(draftRef.current) > 0) {
      void fetchResults(false);
      return;
    }

    void fetchResults(true);
  }, [awardId, actorId, fetchResults]);

  // Honor ?unseal=1 deep-link from Ceremony once viewer's saved ballot has loaded
  useEffect(() => {
    if (!initialUnseal || consumedInitialUnsealRef.current || loading) return;
    if (filledCount(savedBallot) > 0) {
      consumedInitialUnsealRef.current = true;
      setIsEditingSealed(true);
    }
  }, [initialUnseal, loading, savedBallot]);

  // Reset unseal states if the voter no longer has a saved ballot
  useEffect(() => {
    if (filledCount(savedBallot) === 0) {
      setIsEditingSealed(false);
      setUnsealConfirmOpen(false);
      setIncludeUpvotesOnWithdraw(false);
    }
  }, [savedBallot]);

  // Dismiss unseal popover on Escape or outside click
  useEffect(() => {
    if (!unsealConfirmOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !withdrawingBallot) {
        setUnsealConfirmOpen(false);
      }
    };
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (withdrawingBallot) return;
      const target = e.target as Node | null;
      if (!target) return;
      const inDesktop = unsealDesktopWrapRef.current?.contains(target) ?? false;
      const inMobile = unsealMobileWrapRef.current?.contains(target) ?? false;
      if (!inDesktop && !inMobile) {
        setUnsealConfirmOpen(false);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
    };
  }, [unsealConfirmOpen, withdrawingBallot]);

  // Poll every 6s while tab visible
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        void fetchResults(false);
      }
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [fetchResults]);

  const allEntries = useMemo(() => data?.entries ?? [], [data?.entries]);
  const standings = useMemo(() => data?.standings ?? [], [data?.standings]);
  const sealedCount = data?.sealedCount ?? 0;
  const revealThreshold = data?.revealThreshold ?? AWARD_REVEAL_THRESHOLD;

  const entryById = useMemo(() => {
    const map = new Map<string, EntryDTO>();
    for (const e of allEntries) map.set(e.id, e);
    return map;
  }, [allEntries]);

  const revealedByEntryId = useMemo(() => {
    const map = new Map<string, AwardStandingDTO>();
    for (const s of standings) map.set(s.entry.id, s);
    return map;
  }, [standings]);

  const revealedIndexById = useMemo(() => {
    const map = new Map<string, number>();
    standings.forEach((s, i) => map.set(s.entry.id, i));
    return map;
  }, [standings]);

  const viewerUpvotedSet = useMemo(
    () => new Set(data?.viewerUpvotedEntryIds ?? []),
    [data?.viewerUpvotedEntryIds]
  );

  const isChristmasTree = Boolean(
    data?.award.title.toLowerCase().includes("christmas tree")
  );

  // Deterministic seeded shuffle per (awardId, viewer) — polling never reshuffles cards
  const shuffledEntries = useMemo(
    () => seededShuffle(allEntries, `${awardId}:${actorId ?? "guest"}`),
    [allEntries, awardId, actorId]
  );

  const filteredEntries = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    const list = shuffledEntries.filter((entry) => {
      if (!q) return true;
      return (
        entry.commanderName.toLowerCase().includes(q) ||
        entry.deckName.toLowerCase().includes(q) ||
        entry.owner.name.toLowerCase().includes(q) ||
        entry.tagline.toLowerCase().includes(q)
      );
    });
    if (sortBy === "name") {
      return [...list].sort((a, b) =>
        (a.deckName || a.commanderName).localeCompare(b.deckName || b.commanderName)
      );
    }
    if (sortBy === "owner") {
      return [...list].sort((a, b) => a.owner.name.localeCompare(b.owner.name));
    }
    if (sortBy === "score") {
      return [...list].sort((a, b) => {
        const idxA = revealedIndexById.get(a.id);
        const idxB = revealedIndexById.get(b.id);
        if (idxA !== undefined && idxB !== undefined) return idxA - idxB;
        if (idxA !== undefined) return -1;
        if (idxB !== undefined) return 1;
        return 0; // preserve stable shuffled order for sealed entries
      });
    }
    return list;
  }, [shuffledEntries, searchText, sortBy, revealedIndexById]);

  const top3 = standings.slice(0, 3);
  const maxScore = Math.max(1, standings[0]?.totalScore ?? 1);

  const getDraftRank = (entryId: string): 1 | 2 | 3 | null => {
    if (draft["1"] === entryId) return 1;
    if (draft["2"] === entryId) return 2;
    if (draft["3"] === entryId) return 3;
    return null;
  };

  const getSavedRank = (entryId: string): 1 | 2 | 3 | null => {
    if (savedBallot["1"] === entryId) return 1;
    if (savedBallot["2"] === entryId) return 2;
    if (savedBallot["3"] === entryId) return 3;
    return null;
  };

  const assignRank = (entryId: string, rank: 1 | 2 | 3) => {
    const key = String(rank) as "1" | "2" | "3";
    setDraft((prev) => {
      const next: BallotRanks = { ...prev };
      // If clicking the exact rank this entry already holds, toggle it off
      if (next[key] === entryId) {
        next[key] = null;
        return next;
      }
      // Remove entryId from any other slot it currently occupies
      for (const slot of ["1", "2", "3"] as const) {
        if (next[slot] === entryId) {
          next[slot] = null;
        }
      }
      next[key] = entryId;
      return next;
    });
  };

  const removeSlot = (slot: "1" | "2" | "3") => {
    setDraft((prev) => ({ ...prev, [slot]: null }));
  };

  const swapSlots = (a: "1" | "2" | "3", b: "1" | "2" | "3") => {
    if (a === b) return;
    setDraft((prev) => ({
      ...prev,
      [a]: prev[b],
      [b]: prev[a],
    }));
  };

  const handleSaveBallot = async (
    event?: React.MouseEvent<HTMLButtonElement>
  ) => {
    if (!actorId) {
      openProfilePicker({
        title: "Who's sealing this ballot?",
        subtitle: "Pick your name so we know who to blame.",
        onSuccess: (member) => {
          addToast(
            `Signed in as ${member.name}. Your picks are ready — tap Seal Ballot to submit.`,
            "info",
            "Ready to Seal"
          );
        },
      });
      return;
    }

    const originX = event ? event.clientX : undefined;
    const originY = event ? event.clientY : undefined;

    const prevSaved = savedBallot;
    const prevData = data;
    setSavingBallot(true);

    try {
      const res = await fetch(`/api/awards/${encodeURIComponent(awardId)}/ballot`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actorId,
          ranks: draft,
        }),
      });
      const json = (await res.json()) as AwardResultsResponse & {
        error?: string;
        selfVoted?: boolean;
        removedUpvotesCount?: number;
        isAmendment?: boolean;
        isClear?: boolean;
      };

      if (!res.ok) {
        setSavedBallot(prevSaved);
        if (prevData) setData(prevData);
        addToast(json.error || COPY.networkRetryError, "error");
        return;
      }

      setData(json);
      setSavedBallot(json.viewerBallot);
      setDraft(json.viewerBallot);
      setIsEditingSealed(false);
      setUnsealConfirmOpen(false);
      setIncludeUpvotesOnWithdraw(false);

      if (!json.isClear) {
        fireBallotConfetti(originX, originY);
      }

      if (json.isClear) {
        addToast(COPY.ballotClearedToast, "info", "Ballot Cleared");
      } else if (json.isAmendment) {
        addToast(COPY.ballotAmendedToast, "success", "Ballot Amended");
      } else {
        addToast(COPY.ballotSealedToast, "success", "Ballot Sealed");
      }

      if (json.removedUpvotesCount && json.removedUpvotesCount > 0) {
        addToast(
          "Your previous heart upvote was promoted into your Top 3 podium slot.",
          "info",
          "Podium Promotion"
        );
      }

      if (json.selfVoted) {
        addToast(COPY.selfVoteToast, "audit", "Academy Audit");
      }

      void refreshBootstrap();
    } catch {
      setSavedBallot(prevSaved);
      if (prevData) setData(prevData);
      addToast(COPY.networkRetryError, "error");
    } finally {
      setSavingBallot(false);
    }
  };

  const handleToggleUnsealConfirm = () => {
    if (withdrawingBallot || savingBallot) return;
    setUnsealConfirmOpen((prev) => {
      if (!prev) {
        setIncludeUpvotesOnWithdraw(false);
      }
      return !prev;
    });
  };

  const handleEnterEditSealed = () => {
    setUnsealConfirmOpen(false);
    setIncludeUpvotesOnWithdraw(false);
    setIsEditingSealed(true);
  };

  const handleCancelEditSealed = () => {
    setDraft(savedBallot);
    setIsEditingSealed(false);
    setUnsealConfirmOpen(false);
  };

  const handleWithdrawBallot = async () => {
    if (!actorId || withdrawingBallot) return;

    const prevSaved = savedBallot;
    const prevData = data;
    setWithdrawingBallot(true);

    try {
      const res = await fetch(
        `/api/awards/${encodeURIComponent(awardId)}/ballot`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            actorId,
            includeUpvotes: includeUpvotesOnWithdraw,
          }),
        }
      );

      const json = (await res.json()) as AwardResultsResponse & {
        error?: string;
        unsealed?: boolean;
        removedBallots?: number;
        removedUpvotes?: number;
      };

      if (!res.ok) {
        setSavedBallot(prevSaved);
        if (prevData) setData(prevData);
        addToast(json.error || COPY.networkRetryError, "error");
        return;
      }

      setData(json);
      setSavedBallot(json.viewerBallot);
      setDraft(json.viewerBallot);
      setIsEditingSealed(false);
      setUnsealConfirmOpen(false);
      setIncludeUpvotesOnWithdraw(false);

      // Do NOT fire confetti on ballot withdrawal
      addToast(COPY.ballotWithdrawnToast, "info", "Ballot Unsealed");

      if (json.removedUpvotes && json.removedUpvotes > 0) {
        addToast(
          `Also removed ${json.removedUpvotes} Table Salt ${
            json.removedUpvotes === 1 ? "upvote" : "upvotes"
          } in this category.`,
          "info",
          "Table Salt Cleared"
        );
      }

      void refreshBootstrap();
    } catch {
      setSavedBallot(prevSaved);
      if (prevData) setData(prevData);
      addToast(COPY.networkRetryError, "error");
    } finally {
      setWithdrawingBallot(false);
    }
  };

  const handleToggleUpvote = async (entry: EntryDTO) => {
    if (!actorId) {
      openProfilePicker({
        title: "Who's dropping Table Salt?",
        subtitle: "Pick your name so we know who applauded this deck.",
      });
      return;
    }

    const entryId = entry.id;
    if (upvotingIds[entryId]) return;

    const currentlyUpvoted = viewerUpvotedSet.has(entryId);
    const prevData = data;

    // Optimistic UI update
    setUpvotingIds((prev) => ({ ...prev, [entryId]: true }));
    if (!currentlyUpvoted) {
      setPoppingHeartId(entryId);
      window.setTimeout(() => setPoppingHeartId(null), 320);
    }

    setData((prev) => {
      if (!prev) return prev;
      const nextUpvotedIds = currentlyUpvoted
        ? prev.viewerUpvotedEntryIds.filter((id) => id !== entryId)
        : Array.from(new Set([...prev.viewerUpvotedEntryIds, entryId]));

      return {
        ...prev,
        viewerUpvotedEntryIds: nextUpvotedIds,
        standings: prev.standings.map((s) => {
          if (s.entry.id !== entryId) return s;
          const delta = currentlyUpvoted ? -1 : 1;
          return {
            ...s,
            viewerUpvoted: !currentlyUpvoted,
            upvoteCount: Math.max(0, s.upvoteCount + delta),
            voteCount: Math.max(0, s.voteCount + delta),
            totalScore: Math.max(0, s.totalScore + delta),
          };
        }),
      };
    });

    try {
      const res = await fetch(`/api/awards/${encodeURIComponent(awardId)}/upvote`, {
        method: currentlyUpvoted ? "DELETE" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actorId, entryId }),
      });

      const json = (await res.json()) as AwardResultsResponse & {
        error?: string;
        selfVoted?: boolean;
        newlyCreated?: boolean;
      };

      if (!res.ok) {
        if (prevData) setData(prevData);
        addToast(
          json.error || "Unable to update upvote.",
          res.status === 409 ? "audit" : "error",
          res.status === 409 ? "Podium Conflict" : "Stage Error"
        );
        return;
      }

      setData(json);
      if (!currentlyUpvoted && json.selfVoted) {
        addToast(COPY.selfVoteToast, "audit", "Academy Audit");
      } else if (!currentlyUpvoted && json.newlyCreated) {
        addToast(
          `Standing ovation of boos recorded for ${entry.deckName || entry.commanderName}.`,
          "info",
          "Table Salt Recorded"
        );
      }
      void refreshBootstrap();
    } catch {
      if (prevData) setData(prevData);
      addToast(COPY.networkRetryError, "error");
    } finally {
      setUpvotingIds((prev) => ({ ...prev, [entryId]: false }));
    }
  };

  if (notFound) {
    return (
      <div className="gala-container" style={{ padding: "72px 20px", textAlign: "center" }}>
        <div className="jankies-plaque" style={{ padding: 36, maxWidth: 520, margin: "0 auto" }}>
          <h1 className="font-display text-gold-foil" style={{ marginTop: 0 }}>
            CATEGORY NOT FOUND
          </h1>
          <p style={{ color: "var(--ink-linen)" }}>
            The Academy has no record of this envelope.
          </p>
          <Link href="/" className="btn-gold-foil">
            RETURN TO RED CARPET
          </Link>
        </div>
      </div>
    );
  }

  const draftFilled = filledCount(draft);
  const hadSavedBallot = filledCount(savedBallot) > 0;
  const sealCtaLabel = savingBallot
    ? "SEALING IN WAX..."
    : withdrawingBallot
      ? "UNSEALING..."
      : draftFilled === 0 && hadSavedBallot
        ? "CLEAR MY BALLOT"
        : hadSavedBallot && isEditingSealed
          ? "RE-SEAL BALLOT"
          : hadSavedBallot && !isDirty
            ? "BALLOT SEALED ✓"
            : hadSavedBallot
              ? `AMEND MY TESTIMONY (${draftFilled}/3)`
              : draftFilled === 3
                ? "SEAL & CAST OFFICIAL BALLOT"
                : `SEAL BALLOT (${draftFilled}/3 SLOTS)`;

  const canSubmitBallot =
    !savingBallot &&
    !withdrawingBallot &&
    (isDirty || (draftFilled > 0 && !hadSavedBallot)) &&
    (draftFilled > 0 || hadSavedBallot);

  const formattedIndex = data?.awardIndex
    ? String(data.awardIndex).padStart(2, "0")
    : "—";

  return (
    <div className="award-stage-body">
      {/* UPPER THEATRICAL STAGE */}
      <section className="stage-hero" style={{ padding: "24px 0 40px" }}>
        <div className="spotlight-cone-left" aria-hidden="true" />
        <div className="spotlight-cone-right" aria-hidden="true" />
        <div
          className="deco-sunburst"
          aria-hidden="true"
          style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
        />

        <div className="gala-container" style={{ position: "relative", zIndex: 3 }}>
          {/* Category Eyebrow + Prev/Next */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              marginBottom: 16,
            }}
          >
            {data?.prevAwardId ? (
              <Link
                href={`/awards/${data.prevAwardId}`}
                className="btn-velvet-ghost"
                style={{ padding: "7px 12px", fontSize: "0.7rem", whiteSpace: "nowrap" }}
              >
                ← PREV
              </Link>
            ) : (
              <span />
            )}

            <span
              className="font-display tabular-nums"
              style={{
                fontSize: "0.74rem",
                color: "var(--gold-champagne)",
                letterSpacing: "0.16em",
                textAlign: "center",
              }}
            >
              CATEGORY {formattedIndex} OF {data?.totalAwards ?? 10}
            </span>

            {data?.nextAwardId ? (
              <Link
                href={`/awards/${data.nextAwardId}`}
                className="btn-velvet-ghost"
                style={{ padding: "7px 12px", fontSize: "0.7rem", whiteSpace: "nowrap" }}
              >
                NEXT →
              </Link>
            ) : (
              <span />
            )}
          </div>

          {/* Cinematic 16:9 Award Hero Banner */}
          <AwardHeroBanner
            sortOrder={data?.award.sortOrder ?? 1}
            title={data?.award.title}
            priority
            variant="stage"
          />

          {/* Award Title & Citation directly below the banner (keeps artwork unobstructed) */}
          <div style={{ textAlign: "center", marginBottom: 24 }}>
            <h1
              className="font-marquee text-gold-foil"
              style={{
                margin: "0 auto 10px",
                fontSize: "var(--text-stage-h1)",
                fontWeight: 900,
                maxWidth: 920,
                lineHeight: 1.14,
              }}
            >
              {data?.award.title ?? "Loading Stage..."}
            </h1>
            <p
              className="font-editorial"
              style={{
                margin: "0 auto 18px",
                maxWidth: 640,
                fontSize: "var(--text-subtitle)",
                fontStyle: "italic",
                color: "var(--ink-linen)",
              }}
            >
              {data?.award.citation ?? ""}
            </p>

            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "center",
                gap: 10,
              }}
            >
              <button
                type="button"
                onClick={() => openNominateModal(() => void fetchResults(false))}
                className="btn-velvet-ghost"
                style={{ padding: "8px 16px", fontSize: "0.74rem" }}
              >
                + NOMINATE A COMMANDER
              </button>

              {top3.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMobileLeadersOpen((v) => !v)}
                  className="btn-velvet-ghost mobile-leaders-toggle"
                  style={{ padding: "8px 14px", fontSize: "0.72rem" }}
                >
                  {mobileLeadersOpen ? "HIDE CURRENT LEADERS ▲" : "SHOW CURRENT LEADERS ▼"}
                </button>
              )}
            </div>
          </div>

          {/* TOP-3 LIVE PODIUM PREVIEW OR SEALED ENVELOPE STATE */}
          {top3.length > 0 ? (
            <div
              className="desktop-podium-wrap"
              data-collapsed={mobileLeadersOpen ? "false" : "true"}
            >
              <div className="podium-trio">
                {/* 2ND PLACE (Left) */}
                <PodiumColumn
                  standing={top3[1]}
                  place={2}
                  extraBling={isChristmasTree}
                  onInspect={inspectEntry}
                />
                {/* 1ST PLACE (Center, tallest) */}
                <PodiumColumn
                  standing={top3[0]}
                  place={1}
                  extraBling={isChristmasTree}
                  onInspect={inspectEntry}
                />
                {/* 3RD PLACE (Right) */}
                <PodiumColumn
                  standing={top3[2]}
                  place={3}
                  extraBling={isChristmasTree}
                  onInspect={inspectEntry}
                />
              </div>
              <div style={{ maxWidth: 620, margin: "12px auto 0" }}>
                <SealedMoreNote
                  sealedCount={sealedCount}
                  revealThreshold={revealThreshold}
                />
              </div>
            </div>
          ) : (
            !loading &&
            allEntries.length > 0 && (
              <SealedEnvelopeState
                sealedCount={sealedCount}
                revealThreshold={revealThreshold}
                compact
              />
            )
          )}
        </div>
      </section>

      {/* LOWER TWO-COLUMN SPLIT: NOMINEES + STICKY BALLOT */}
      <div className="gala-container" style={{ paddingTop: 30 }}>
        {loading && allEntries.length === 0 ? (
          <div className="jankies-plaque" style={{ padding: 40, textAlign: "center" }}>
            <span className="font-display" style={{ color: "var(--gold-champagne)" }}>
              OPENING THE VELVET CURTAINS...
            </span>
          </div>
        ) : allEntries.length === 0 ? (
          <div
            className="jankies-plaque"
            style={{ padding: "40px 24px", textAlign: "center" }}
          >
            <div
              className="font-script"
              style={{ fontSize: "1.8rem", color: "var(--gold-champagne)" }}
            >
              The Velvet Rope Awaits
            </div>
            <h2
              className="font-display text-gold-foil"
              style={{ margin: "6px 0 8px", fontSize: "1.35rem" }}
            >
              NO NOMINEES ON STAGE YET
            </h2>
            <p
              className="font-editorial"
              style={{
                margin: "0 auto 20px",
                maxWidth: 500,
                fontStyle: "italic",
                color: "var(--ink-linen)",
              }}
            >
              No decks have dared walk this red carpet yet. Nominate a crime against the
              format before the Committee intervenes.
            </p>
            <button
              type="button"
              onClick={() => openNominateModal(() => void fetchResults(false))}
              className="btn-gold-foil"
            >
              + NOMINATE THE FIRST DECK
            </button>
          </div>
        ) : (
          <div className="award-stage-split">
            {/* LEFT COLUMN: NOMINEE GALLERY + LIVE LEDGER */}
            <div>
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
                    style={{
                      margin: 0,
                      fontSize: "1.05rem",
                      color: "var(--gold-champagne)",
                    }}
                  >
                    OFFICIAL NOMINEES ({allEntries.length})
                  </h2>
                  <p style={{ margin: "2px 0 0", fontSize: "0.8rem", color: "var(--ink-muted)" }}>
                    Shuffled for fair voting — rank your Top 3 (3/2/1 pts) and applaud any other menace (+1 pt ♥).
                  </p>
                </div>

                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  <input
                    type="search"
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    placeholder="Filter deck or pilot..."
                    className="gala-input"
                    style={{ width: 175, padding: "7px 11px", fontSize: "0.82rem" }}
                  />
                  <select
                    aria-label="Order nominees"
                    value={sortBy}
                    onChange={(e) =>
                      setSortBy(
                        e.target.value as "shuffled" | "name" | "owner" | "score"
                      )
                    }
                    className="gala-select"
                    style={{ width: 156, padding: "7px 10px", fontSize: "0.82rem" }}
                  >
                    <option value="shuffled" style={{ background: "#1a080b" }}>
                      Order: Shuffled
                    </option>
                    {standings.length > 0 && (
                      <option value="score" style={{ background: "#1a080b" }}>
                        Order: Revealed Rank
                      </option>
                    )}
                    <option value="name" style={{ background: "#1a080b" }}>
                      Order: Deck Name
                    </option>
                    <option value="owner" style={{ background: "#1a080b" }}>
                      Order: Pilot
                    </option>
                  </select>
                </div>
              </div>

              <div className="nominees-grid">
                {filteredEntries.map((entry) => {
                  const revealed = revealedByEntryId.get(entry.id) ?? null;
                  const draftRank = getDraftRank(entry.id);
                  const savedRank = getSavedRank(entry.id);
                  const viewerUpvoted = viewerUpvotedSet.has(entry.id);
                  const isOwnDeck = Boolean(actorId && entry.owner.id === actorId);
                  const upvoteLockedBySavedRank = savedRank !== null;
                  const commentCount = getEntryCommentCount(entry);

                  return (
                    <motion.div
                      key={entry.id}
                      layout
                      transition={{ type: "spring", stiffness: 360, damping: 30 }}
                      className="jankies-plaque"
                      style={{
                        padding: 14,
                        borderColor:
                          draftRank !== null
                            ? "var(--gold-champagne)"
                            : undefined,
                        boxShadow:
                          draftRank !== null
                            ? "inset 0 1px 0 rgba(251,240,196,0.45), inset 0 0 0 5px var(--bg-velvet-deep), inset 0 0 0 6px rgba(242,214,117,0.55), 0 18px 38px rgba(0,0,0,0.85), 0 0 22px rgba(242,214,117,0.2)"
                            : undefined,
                      }}
                    >
                      {/* DESKTOP CARD LAYOUT */}
                      <div className="nominee-card-desktop">
                        <div style={{ marginBottom: 12, position: "relative" }}>
                          <CommanderCard3D
                            commanderName={entry.commanderName}
                            deckName={entry.deckName}
                            artCropUrl={entry.artCropUrl}
                            colors={entry.colors}
                            setCode={entry.setCode}
                            podiumRank={draftRank ?? undefined}
                            extraBling={isChristmasTree}
                            onClick={() => inspectEntry(entry)}
                          />
                          {draftRank !== null && (
                            <span
                              className="font-display"
                              style={{
                                position: "absolute",
                                top: -10,
                                left: "50%",
                                transform: "translateX(-50%)",
                                zIndex: 6,
                                padding: "2px 10px",
                                borderRadius: 9999,
                                background: "rgba(20, 9, 11, 0.96)",
                                border: "1px solid var(--gold-champagne)",
                                color: "var(--gold-pale)",
                                fontSize: "0.66rem",
                                fontWeight: 800,
                                whiteSpace: "nowrap",
                                boxShadow: "0 4px 12px rgba(0,0,0,0.8)",
                                pointerEvents: "none",
                              }}
                            >
                              {rankMedal(draftRank)} YOUR #{draftRank}
                            </span>
                          )}
                        </div>

                        <div style={{ flex: 1 }}>
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 6,
                              marginBottom: 4,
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
                              {entry.owner.name}
                              {isOwnDeck ? " (YOU)" : ""}
                            </span>
                            {revealed ? (
                              <span
                                className="tabular-nums"
                                style={{
                                  fontSize: "0.78rem",
                                  fontWeight: 700,
                                  color: "var(--gold-champagne)",
                                }}
                                title="Total points (Podium pts + Upvotes)"
                              >
                                {revealed.totalScore} pts
                              </span>
                            ) : (
                              <span
                                className="badge-sealed-tally"
                                title={`Public tally unseals once this deck reaches ${revealThreshold} votes`}
                              >
                                🔒 Sealed
                              </span>
                            )}
                          </div>

                          <h3
                            className="font-editorial"
                            style={{
                              margin: "6px 0 3px",
                              fontSize: "1.02rem",
                              color: "var(--ink-ivory)",
                              lineHeight: 1.25,
                            }}
                          >
                            {entry.deckName || entry.commanderName}
                          </h3>

                          {entry.tagline && (
                            <p
                              style={{
                                margin: "0 0 8px",
                                fontSize: "0.8rem",
                                fontStyle: "italic",
                                color: "var(--ink-linen)",
                                lineHeight: 1.35,
                              }}
                            >
                              &ldquo;{entry.tagline}&rdquo;
                            </p>
                          )}

                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 8,
                              marginBottom: 10,
                            }}
                          >
                            {revealed ? (
                              <div
                                className="tabular-nums"
                                style={{
                                  fontSize: "0.72rem",
                                  color: "var(--ink-muted)",
                                  minWidth: 0,
                                }}
                              >
                                🥇{revealed.rank1Count} 🥈{revealed.rank2Count} 🥉
                                {revealed.rank3Count} · ♥{revealed.upvoteCount}
                              </div>
                            ) : (
                              <div
                                style={{
                                  fontSize: "0.72rem",
                                  color: "var(--ink-muted)",
                                  fontStyle: "italic",
                                  minWidth: 0,
                                }}
                              >
                                {draftRank !== null
                                  ? `${rankMedal(draftRank)} On your ballot • Unseals at ${revealThreshold} votes`
                                  : viewerUpvoted
                                    ? `♥ Your salt recorded • Unseals at ${revealThreshold} votes`
                                    : `Public tally unseals at ${revealThreshold} votes`}
                              </div>
                            )}

                            <button
                              type="button"
                              className="comment-count-pill tabular-nums"
                              data-has-comments={commentCount > 0 ? "true" : "false"}
                              onClick={() => inspectEntry(entry, { focusComments: true })}
                              aria-label={
                                commentCount > 0
                                  ? `View ${commentCount} table talk ${commentCount === 1 ? "note" : "notes"} for ${entry.deckName || entry.commanderName}`
                                  : `Add table talk for ${entry.deckName || entry.commanderName}`
                              }
                              title={
                                commentCount > 0
                                  ? `${commentCount} table talk ${commentCount === 1 ? "note" : "notes"}`
                                  : "Add table talk"
                              }
                            >
                              <span aria-hidden="true">💬</span>
                              {commentCount > 0 && <span>{commentCount}</span>}
                            </button>
                          </div>
                        </div>

                        {/* Action Bar: Heart + #1/#2/#3 */}
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 6,
                            paddingTop: 10,
                            borderTop: "1px solid var(--gold-border-subtle)",
                          }}
                        >
                          <button
                            type="button"
                            className="heart-btn tabular-nums"
                            data-active={viewerUpvoted ? "true" : "false"}
                            data-pop={poppingHeartId === entry.id ? "true" : "false"}
                            aria-pressed={viewerUpvoted}
                            disabled={Boolean(upvotingIds[entry.id])}
                            title={
                              upvoteLockedBySavedRank
                                ? "Currently on your saved Top 3 podium"
                                : viewerUpvoted
                                  ? "You applauded this deck — click to retract"
                                  : "Applaud this monstrosity (+1 pt)"
                            }
                            aria-label={`Applaud ${entry.deckName || entry.commanderName}`}
                            onClick={() => void handleToggleUpvote(entry)}
                          >
                            <span>♥</span>
                            {revealed ? (
                              <span>{revealed.upvoteCount}</span>
                            ) : viewerUpvoted ? (
                              <span style={{ fontSize: "0.72rem" }}>✓</span>
                            ) : null}
                          </button>

                          <div style={{ display: "flex", gap: 5 }}>
                            {([1, 2, 3] as const).map((rank) => (
                              <button
                                key={rank}
                                type="button"
                                className="rank-pill"
                                data-active={draftRank === rank ? "true" : "false"}
                                aria-pressed={draftRank === rank}
                                onClick={() => assignRank(entry.id, rank)}
                              >
                                #{rank}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* MOBILE HORIZONTAL-SPLIT CARD LAYOUT (390px) */}
                      <div className="nominee-card-mobile">
                        <div style={{ width: 76, flexShrink: 0, position: "relative" }}>
                          <CommanderCard3D
                            commanderName={entry.commanderName}
                            deckName={entry.deckName}
                            artCropUrl={entry.artCropUrl}
                            colors={entry.colors}
                            setCode={entry.setCode}
                            podiumRank={draftRank ?? undefined}
                            extraBling={isChristmasTree}
                            compact
                            width={76}
                            onClick={() => inspectEntry(entry)}
                          />
                          {draftRank !== null && (
                            <span
                              style={{
                                position: "absolute",
                                top: -6,
                                left: -6,
                                zIndex: 6,
                                fontSize: "0.85rem",
                                lineHeight: 1,
                                filter: "drop-shadow(0 2px 4px rgba(0,0,0,0.85))",
                                pointerEvents: "none",
                              }}
                              aria-label={`Your rank #${draftRank}`}
                            >
                              {rankMedal(draftRank)}
                            </span>
                          )}
                        </div>

                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div
                            style={{
                              display: "flex",
                              alignItems: "flex-start",
                              justifyContent: "space-between",
                              gap: 6,
                              marginBottom: 4,
                            }}
                          >
                            <h3
                              className="font-editorial"
                              style={{
                                margin: 0,
                                fontSize: "1.02rem",
                                color: "var(--ink-ivory)",
                                lineHeight: 1.2,
                                minWidth: 0,
                                wordBreak: "break-word",
                              }}
                            >
                              {entry.deckName || entry.commanderName}
                            </h3>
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
                              {commentCount > 0 && <span>{commentCount}</span>}
                            </button>
                          </div>
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 8,
                              marginBottom: 8,
                            }}
                          >
                            <span className="pilot-chip" style={{ fontSize: "0.68rem" }}>
                              <span
                                className="pilot-dot"
                                style={{
                                  backgroundColor: entry.owner.color,
                                  color: entry.owner.color,
                                }}
                              />
                              PILOT: {entry.owner.name}
                            </span>
                            {revealed ? (
                              <span
                                className="tabular-nums"
                                style={{
                                  fontSize: "0.76rem",
                                  fontWeight: 700,
                                  color: "var(--gold-champagne)",
                                }}
                              >
                                {revealed.totalScore} pts
                              </span>
                            ) : (
                              <span className="badge-sealed-tally">🔒 Sealed</span>
                            )}
                          </div>

                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 6,
                              flexWrap: "wrap",
                            }}
                          >
                            <button
                              type="button"
                              className="heart-btn tabular-nums"
                              data-active={viewerUpvoted ? "true" : "false"}
                              data-pop={poppingHeartId === entry.id ? "true" : "false"}
                              aria-pressed={viewerUpvoted}
                              disabled={Boolean(upvotingIds[entry.id])}
                              onClick={() => void handleToggleUpvote(entry)}
                            >
                              <span>♥</span>
                              {revealed ? (
                                <span>{revealed.upvoteCount}</span>
                              ) : viewerUpvoted ? (
                                <span>✓</span>
                              ) : null}
                            </button>

                            {([1, 2, 3] as const).map((rank) => (
                              <button
                                key={rank}
                                type="button"
                                className="rank-pill"
                                data-active={draftRank === rank ? "true" : "false"}
                                aria-pressed={draftRank === rank}
                                onClick={() => assignRank(entry.id, rank)}
                              >
                                {rank === 1 ? "1ST" : rank === 2 ? "2ND" : "3RD"}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </div>

              {/* LIVE STANDINGS LEDGER */}
              <div style={{ marginTop: 34 }}>
                <DecoDivider label="LIVE CATEGORY STANDINGS" />
                {standings.length === 0 ? (
                  <SealedEnvelopeState
                    sealedCount={sealedCount}
                    revealThreshold={revealThreshold}
                  />
                ) : (
                  <div className="jankies-plaque" style={{ padding: "18px 18px 14px" }}>
                    <div className="standings-table-wrap">
                      <table className="standings-table">
                        <thead>
                          <tr>
                            <th>Rank</th>
                            <th>Nominated Deck &amp; Pilot</th>
                            <th>Podium (1/2/3)</th>
                            <th>Table Salt ♥</th>
                            <th>Total Pts</th>
                          </tr>
                        </thead>
                        <tbody>
                          {standings.map((s, idx) => {
                            const pct = Math.round((s.totalScore / maxScore) * 100);
                            return (
                              <tr key={s.entry.id}>
                                <td
                                  className="font-display tabular-nums"
                                  style={{
                                    fontWeight: 800,
                                    color:
                                      idx === 0
                                        ? "var(--gold-champagne)"
                                        : idx === 1
                                          ? "var(--accent-silver)"
                                          : idx === 2
                                            ? "var(--accent-bronze)"
                                            : "var(--ink-linen)",
                                  }}
                                >
                                  #{idx + 1}
                                </td>
                                <td>
                                  <button
                                    type="button"
                                    onClick={() => inspectEntry(s.entry)}
                                    style={{
                                      display: "flex",
                                      alignItems: "center",
                                      gap: 10,
                                      background: "transparent",
                                      border: "none",
                                      padding: 0,
                                      textAlign: "left",
                                    }}
                                  >
                                    <img
                                      src={s.entry.artCropUrl}
                                      alt=""
                                      style={{
                                        width: 34,
                                        height: 34,
                                        borderRadius: 4,
                                        objectFit: "cover",
                                        border: "1px solid var(--gold-border-subtle)",
                                        flexShrink: 0,
                                      }}
                                    />
                                    <div>
                                      <div
                                        style={{
                                          fontWeight: 700,
                                          color: "var(--ink-ivory)",
                                          fontSize: "0.9rem",
                                        }}
                                      >
                                        {s.entry.deckName || s.entry.commanderName}
                                      </div>
                                      <div
                                        style={{
                                          fontSize: "0.75rem",
                                          color: "var(--ink-muted)",
                                        }}
                                      >
                                        Pilot: {s.owner.name}
                                      </div>
                                    </div>
                                  </button>
                                </td>
                                <td
                                  className="tabular-nums"
                                  style={{ fontSize: "0.84rem", color: "var(--ink-linen)" }}
                                >
                                  {s.podiumPoints} pts{" "}
                                  <span style={{ color: "var(--ink-muted)", fontSize: "0.75rem" }}>
                                    ({s.rank1Count}/{s.rank2Count}/{s.rank3Count})
                                  </span>
                                </td>
                                <td
                                  className="tabular-nums"
                                  style={{ color: "#fda4af", fontWeight: 700 }}
                                >
                                  ♥ {s.upvoteCount}
                                </td>
                                <td>
                                  <div
                                    style={{
                                      display: "flex",
                                      alignItems: "center",
                                      gap: 10,
                                    }}
                                  >
                                    <div className="gold-progress-track">
                                      <div
                                        className="gold-progress-fill"
                                        style={{
                                          width: `${s.totalScore > 0 ? Math.max(8, pct) : 0}%`,
                                        }}
                                      />
                                    </div>
                                    <span
                                      className="font-display tabular-nums"
                                      style={{
                                        color: "var(--gold-champagne)",
                                        fontWeight: 800,
                                        minWidth: 54,
                                        textAlign: "right",
                                      }}
                                    >
                                      {s.totalScore} PTS
                                    </span>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    <SealedMoreNote
                      sealedCount={sealedCount}
                      revealThreshold={revealThreshold}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* RIGHT COLUMN: STICKY DESKTOP BALLOT PANEL */}
            <aside
              className="desktop-ballot-col"
              aria-label="Your Official Ballot"
              style={{ position: "sticky", top: 76 }}
            >
              <div
                ref={unsealDesktopWrapRef}
                className="jankies-plaque"
                data-editing-sealed={isEditingSealed ? "true" : "false"}
                style={{
                  padding: "22px 20px 20px",
                  borderColor: isEditingSealed ? "var(--gold-champagne)" : undefined,
                }}
              >
                <div style={{ textAlign: "center", marginBottom: 14 }}>
                  <h2
                    className="font-display text-gold-foil"
                    style={{ margin: 0, fontSize: "1.22rem", fontWeight: 800 }}
                  >
                    YOUR BALLOT
                  </h2>
                  <div
                    style={{
                      fontSize: "0.82rem",
                      color: "var(--ink-linen)",
                      marginTop: 4,
                    }}
                  >
                    Ranked Choice · Top 3
                  </div>
                  {actor ? (
                    <div
                      style={{
                        marginTop: 6,
                        fontSize: "0.74rem",
                        color: "var(--ink-muted)",
                      }}
                    >
                      Voting as <strong style={{ color: actor.color }}>{actor.name}</strong>
                    </div>
                  ) : (
                    <div
                      style={{
                        marginTop: 6,
                        fontSize: "0.74rem",
                        color: "var(--ink-muted)",
                      }}
                    >
                      Guest mode — pick your Top 3, then sign in to seal
                    </div>
                  )}

                  {hadSavedBallot && (
                    <div className="ballot-summary-status-row">
                      {isEditingSealed ? (
                        <>
                          <span className="badge-unsealed-edit">
                            🔓 UNSEALED · DRAFT
                          </span>
                          <button
                            type="button"
                            onClick={handleCancelEditSealed}
                            className="ballot-summary-link-btn"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <span className="badge-sealed">✓ SEALED</span>
                          <button
                            type="button"
                            onClick={handleToggleUnsealConfirm}
                            aria-expanded={unsealConfirmOpen}
                            aria-haspopup="dialog"
                            className="ballot-summary-unseal-link"
                            data-testid="summary-unseal-btn"
                          >
                            🔓 Unseal
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {/* 3 Podium Slots (drag-and-drop reorder supported) */}
                <div
                  aria-live="polite"
                  style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 16 }}
                >
                  {(["1", "2", "3"] as const).map((slotKey) => {
                    const rankNum = Number(slotKey) as 1 | 2 | 3;
                    const pts = rankNum === 1 ? "+3 PTS" : rankNum === 2 ? "+2 PTS" : "+1 PT";
                    const label =
                      rankNum === 1
                        ? "1ST PLACE"
                        : rankNum === 2
                          ? "2ND PLACE"
                          : "3RD PLACE";
                    const selectedId = draft[slotKey];
                    const item = selectedId ? entryById.get(selectedId) : null;

                    return (
                      <motion.div
                        key={slotKey}
                        layout
                        draggable={Boolean(item)}
                        onDragStart={() => setDragRank(slotKey)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => {
                          if (dragRank) {
                            swapSlots(dragRank, slotKey);
                            setDragRank(null);
                          }
                        }}
                        style={{
                          padding: "10px 12px",
                          borderRadius: 5,
                          border: item
                            ? "1px solid var(--gold-border-strong)"
                            : "1px dashed rgba(201,162,39,0.42)",
                          background: item
                            ? "linear-gradient(135deg, rgba(74,8,18,0.85), rgba(20,9,11,0.92))"
                            : "rgba(20, 9, 11, 0.5)",
                          cursor: item ? "grab" : "default",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            marginBottom: item ? 6 : 2,
                          }}
                        >
                          <span
                            className="font-display"
                            style={{
                              fontSize: "0.68rem",
                              fontWeight: 800,
                              color:
                                rankNum === 1
                                  ? "var(--gold-champagne)"
                                  : rankNum === 2
                                    ? "var(--accent-silver)"
                                    : "var(--accent-bronze)",
                            }}
                          >
                            {rankMedal(rankNum)} {label} ({pts})
                          </span>
                          {item && (
                            <div style={{ display: "flex", gap: 4 }}>
                              {rankNum > 1 && (
                                <button
                                  type="button"
                                  aria-label={`Move ${label} up`}
                                  onClick={() =>
                                    swapSlots(slotKey, String(rankNum - 1) as "1" | "2" | "3")
                                  }
                                  style={{
                                    background: "transparent",
                                    border: "none",
                                    color: "var(--ink-linen)",
                                    fontSize: "0.75rem",
                                    padding: "0 4px",
                                  }}
                                >
                                  ↑
                                </button>
                              )}
                              {rankNum < 3 && (
                                <button
                                  type="button"
                                  aria-label={`Move ${label} down`}
                                  onClick={() =>
                                    swapSlots(slotKey, String(rankNum + 1) as "1" | "2" | "3")
                                  }
                                  style={{
                                    background: "transparent",
                                    border: "none",
                                    color: "var(--ink-linen)",
                                    fontSize: "0.75rem",
                                    padding: "0 4px",
                                  }}
                                >
                                  ↓
                                </button>
                              )}
                              <button
                                type="button"
                                aria-label={`Remove ${label} nominee`}
                                onClick={() => removeSlot(slotKey)}
                                style={{
                                  background: "transparent",
                                  border: "none",
                                  color: "#fda4af",
                                  fontSize: "0.95rem",
                                  lineHeight: 1,
                                  padding: "0 4px",
                                }}
                              >
                                ×
                              </button>
                            </div>
                          )}
                        </div>

                        {item ? (
                          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                            <img
                              src={item.artCropUrl}
                              alt=""
                              style={{
                                width: 36,
                                height: 36,
                                borderRadius: 4,
                                objectFit: "cover",
                                border: "1px solid var(--gold-primary)",
                                flexShrink: 0,
                              }}
                            />
                            <div style={{ minWidth: 0 }}>
                              <div
                                style={{
                                  fontWeight: 700,
                                  fontSize: "0.86rem",
                                  color: "var(--ink-ivory)",
                                  whiteSpace: "nowrap",
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                }}
                              >
                                {item.deckName || item.commanderName}
                              </div>
                              <div style={{ fontSize: "0.72rem", color: "var(--ink-muted)" }}>
                                Pilot: {item.owner.name}
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div
                            style={{
                              fontSize: "0.8rem",
                              fontStyle: "italic",
                              color: "var(--ink-muted)",
                            }}
                          >
                            Select your {label.toLowerCase()} nominee...
                          </div>
                        )}
                      </motion.div>
                    );
                  })}
                </div>

                {draftFilled === 0 && !hadSavedBallot && (
                  <p
                    style={{
                      margin: "0 0 14px",
                      fontSize: "0.8rem",
                      color: "var(--ink-muted)",
                      textAlign: "center",
                      fontStyle: "italic",
                    }}
                  >
                    An unblemished envelope — pick 1 to 3 nominees from the floor.
                  </p>
                )}

                {unsealConfirmOpen && hadSavedBallot && (
                  <UnsealBallotPopover
                    variant="desktop"
                    includeUpvotes={includeUpvotesOnWithdraw}
                    viewerUpvoteCount={viewerUpvotedSet.size}
                    withdrawing={withdrawingBallot}
                    onToggleIncludeUpvotes={setIncludeUpvotesOnWithdraw}
                    onEditAndReseal={handleEnterEditSealed}
                    onWithdraw={() => void handleWithdrawBallot()}
                    onClose={() => setUnsealConfirmOpen(false)}
                  />
                )}

                {hadSavedBallot ? (
                  <div className="ballot-cta-row">
                    <button
                      type="button"
                      onClick={(e) => void handleSaveBallot(e)}
                      disabled={!canSubmitBallot}
                      className="btn-gold-foil ballot-cta-primary"
                      data-testid="desktop-seal-cta"
                    >
                      {sealCtaLabel}
                    </button>
                    <button
                      type="button"
                      onClick={handleToggleUnsealConfirm}
                      disabled={savingBallot || withdrawingBallot}
                      aria-expanded={unsealConfirmOpen}
                      aria-haspopup="dialog"
                      className="btn-unseal-velvet"
                      data-active={unsealConfirmOpen ? "true" : "false"}
                      data-testid="desktop-unseal-btn"
                    >
                      🔓 Unseal
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => void handleSaveBallot(e)}
                    disabled={!canSubmitBallot}
                    className="btn-gold-foil"
                    style={{ width: "100%" }}
                    data-testid="desktop-seal-cta"
                  >
                    {sealCtaLabel}
                  </button>
                )}

                {isEditingSealed && !isDirty && (
                  <p className="ballot-edit-hint">
                    Picks unlocked — adjust any slot above to enable Re-seal, or{" "}
                    <button
                      type="button"
                      onClick={handleCancelEditSealed}
                      className="ballot-inline-reset-btn"
                    >
                      cancel editing
                    </button>
                    .
                  </p>
                )}

                {isDirty && (
                  <button
                    type="button"
                    onClick={handleCancelEditSealed}
                    style={{
                      width: "100%",
                      marginTop: 8,
                      background: "transparent",
                      border: "none",
                      color: "var(--ink-muted)",
                      fontSize: "0.78rem",
                      textDecoration: "underline",
                      padding: 4,
                    }}
                  >
                    {isEditingSealed ? "Cancel editing & keep sealed ballot" : "Discard unsaved changes"}
                  </button>
                )}

                <p
                  style={{
                    margin: "12px 0 0",
                    fontSize: "0.72rem",
                    color: "var(--ink-muted)",
                    textAlign: "center",
                    lineHeight: 1.4,
                  }}
                >
                  Drag slots to reorder. Partial ballots (1–2 slots) are valid. Open
                  voting — edit anytime!
                </p>
              </div>
            </aside>
          </div>
        )}
      </div>

      {/* MOBILE STICKY BOTTOM BALLOT DOCK (390px) */}
      {allEntries.length > 0 && (
        <div
          ref={unsealMobileWrapRef}
          className="mobile-ballot-dock"
          data-editing-sealed={isEditingSealed ? "true" : "false"}
          aria-label="Sticky Ballot Dock"
        >
          {unsealConfirmOpen && hadSavedBallot && (
            <UnsealBallotPopover
              variant="mobile"
              includeUpvotes={includeUpvotesOnWithdraw}
              viewerUpvoteCount={viewerUpvotedSet.size}
              withdrawing={withdrawingBallot}
              onToggleIncludeUpvotes={setIncludeUpvotesOnWithdraw}
              onEditAndReseal={handleEnterEditSealed}
              onWithdraw={() => void handleWithdrawBallot()}
              onClose={() => setUnsealConfirmOpen(false)}
            />
          )}

          {/* Center diamond ornament along top rail */}
          <div
            aria-hidden="true"
            style={{
              position: "absolute",
              top: -9,
              left: "50%",
              transform: "translateX(-50%)",
              background: "var(--bg-obsidian)",
              padding: "0 8px",
              color: "var(--gold-champagne)",
              fontSize: "0.85rem",
              lineHeight: 1,
            }}
          >
            ◈
          </div>

          {hadSavedBallot && isEditingSealed && (
            <div className="mobile-dock-edit-bar">
              <span>🔓 Ballot unsealed — edit picks &amp; re-seal</span>
              <button
                type="button"
                onClick={handleCancelEditSealed}
                className="ballot-summary-link-btn"
              >
                Cancel
              </button>
            </div>
          )}

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
              gap: 6,
              marginBottom: 10,
            }}
          >
            {(["1", "2", "3"] as const).map((slotKey) => {
              const rankNum = Number(slotKey) as 1 | 2 | 3;
              const rankLabel = slotKey === "1" ? "1ST" : slotKey === "2" ? "2ND" : "3RD";
              const item = draft[slotKey] ? entryById.get(draft[slotKey]!) : null;
              const rankColor =
                slotKey === "1"
                  ? "var(--gold-champagne)"
                  : slotKey === "2"
                    ? "var(--accent-silver)"
                    : "var(--accent-bronze)";
              return (
                <button
                  key={slotKey}
                  type="button"
                  onClick={() => {
                    if (item) removeSlot(slotKey);
                  }}
                  aria-label={
                    item
                      ? `Remove ${item.commanderName} from ${rankLabel} place`
                      : `${rankLabel} place slot — empty`
                  }
                  title={item ? `Tap to remove ${item.commanderName}` : undefined}
                  className="mobile-dock-slot"
                  data-filled={item ? "true" : "false"}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: item ? "flex-start" : "space-between",
                    gap: 6,
                    width: "100%",
                    minWidth: 0,
                    padding: item ? "5px 6px" : "6px 8px",
                    minHeight: 50,
                    borderRadius: 5,
                    overflow: "hidden",
                    textAlign: "left",
                    background: item
                      ? "rgba(56, 10, 19, 0.92)"
                      : "rgba(20, 9, 11, 0.72)",
                    border: item
                      ? "1px solid var(--gold-border-strong)"
                      : "1px dashed rgba(201,162,39,0.45)",
                  }}
                >
                  {item ? (
                    <>
                      <img
                        src={item.artCropUrl}
                        alt={item.commanderName}
                        style={{
                          width: 28,
                          height: 36,
                          borderRadius: 4,
                          objectFit: "cover",
                          border: "1px solid var(--gold-primary)",
                          flexShrink: 0,
                        }}
                      />
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          justifyContent: "center",
                          gap: 2,
                          minWidth: 0,
                          flex: 1,
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 4,
                            minWidth: 0,
                          }}
                        >
                          <span
                            className="font-display"
                            style={{
                              fontSize: "0.62rem",
                              fontWeight: 800,
                              lineHeight: 1.1,
                              letterSpacing: "0.06em",
                              whiteSpace: "nowrap",
                              color: rankColor,
                            }}
                          >
                            {rankMedal(rankNum)} {rankLabel}
                          </span>
                          <span
                            aria-hidden="true"
                            className="mobile-dock-remove"
                          >
                            ×
                          </span>
                        </div>
                        <span className="mobile-dock-commander">
                          {item.commanderName}
                        </span>
                      </div>
                    </>
                  ) : (
                    <>
                      <span
                        className="font-display"
                        style={{
                          fontSize: "0.7rem",
                          fontWeight: 800,
                          whiteSpace: "nowrap",
                          color: rankColor,
                        }}
                      >
                        {rankMedal(rankNum)} {rankLabel}
                      </span>
                      <span
                        style={{
                          fontSize: "0.64rem",
                          color: "var(--ink-muted)",
                          whiteSpace: "nowrap",
                        }}
                      >
                        + ADD
                      </span>
                    </>
                  )}
                </button>
              );
            })}
          </div>

          {hadSavedBallot ? (
            <div className="ballot-cta-row ballot-cta-row--mobile">
              <button
                type="button"
                onClick={(e) => void handleSaveBallot(e)}
                disabled={!canSubmitBallot}
                className="btn-gold-foil ballot-cta-primary"
                style={{ minHeight: 46 }}
                data-testid="mobile-seal-cta"
              >
                {sealCtaLabel}
              </button>
              <button
                type="button"
                onClick={handleToggleUnsealConfirm}
                disabled={savingBallot || withdrawingBallot}
                aria-expanded={unsealConfirmOpen}
                aria-haspopup="dialog"
                className="btn-unseal-velvet"
                data-active={unsealConfirmOpen ? "true" : "false"}
                style={{ minHeight: 46 }}
                data-testid="mobile-unseal-btn"
              >
                🔓 Unseal
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={(e) => void handleSaveBallot(e)}
              disabled={!canSubmitBallot}
              className="btn-gold-foil"
              style={{ width: "100%", minHeight: 48 }}
              data-testid="mobile-seal-cta"
            >
              {sealCtaLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function UnsealBallotPopover({
  variant,
  includeUpvotes,
  viewerUpvoteCount,
  withdrawing,
  onToggleIncludeUpvotes,
  onEditAndReseal,
  onWithdraw,
  onClose,
}: {
  variant: "desktop" | "mobile";
  includeUpvotes: boolean;
  viewerUpvoteCount: number;
  withdrawing: boolean;
  onToggleIncludeUpvotes: (checked: boolean) => void;
  onEditAndReseal: () => void;
  onWithdraw: () => void;
  onClose: () => void;
}) {
  const titleId = `unseal-dialog-title-${variant}`;
  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      className={`unseal-confirm-popover unseal-confirm-popover--${variant}`}
      data-testid="unseal-confirm-popover"
    >
      <div className="unseal-popover-header">
        <span id={titleId} className="font-display unseal-popover-title">
          🔓 UNSEAL BALLOT?
        </span>
        <button
          type="button"
          onClick={onClose}
          disabled={withdrawing}
          aria-label="Close unseal options"
          className="unseal-popover-close"
        >
          ×
        </button>
      </div>

      <p className="unseal-popover-copy">
        Unlock your current Top 3 to edit and re-seal, or withdraw your ballot
        from this category.
      </p>

      <div className="unseal-popover-actions">
        <button
          type="button"
          onClick={onEditAndReseal}
          disabled={withdrawing}
          className="btn-velvet-ghost unseal-popover-edit-btn"
          data-testid="unseal-edit-btn"
        >
          ✎ Edit &amp; re-seal
        </button>

        <label className="unseal-salt-toggle">
          <input
            type="checkbox"
            checked={includeUpvotes}
            disabled={withdrawing}
            onChange={(e) => onToggleIncludeUpvotes(e.target.checked)}
            className="unseal-salt-checkbox"
            data-testid="unseal-include-upvotes-toggle"
          />
          <span className="unseal-salt-label">
            Also remove my Table Salt upvotes in this category
            {viewerUpvoteCount > 0 ? (
              <span className="unseal-salt-count tabular-nums">
                ♥ {viewerUpvoteCount}
              </span>
            ) : null}
          </span>
        </label>

        <button
          type="button"
          onClick={onWithdraw}
          disabled={withdrawing}
          className="btn-danger-velvet unseal-popover-withdraw-btn"
          data-testid="unseal-withdraw-btn"
        >
          {withdrawing ? "UNSEALING & WITHDRAWING..." : "🔓 Withdraw ballot"}
        </button>
      </div>
    </div>
  );
}

function PodiumColumn({
  standing,
  place,
  extraBling,
  onInspect,
}: {
  standing?: AwardStandingDTO;
  place: 1 | 2 | 3;
  extraBling: boolean;
  onInspect: (entry: AwardStandingDTO["entry"]) => void;
}) {
  const height = place === 1 ? 106 : place === 2 ? 84 : 72;
  const cardWidth = place === 1 ? 148 : 120;
  const blockClass =
    place === 1
      ? "podium-block"
      : place === 2
        ? "podium-block podium-block--silver"
        : "podium-block podium-block--bronze";
  const label = place === 1 ? "1ST" : place === 2 ? "2ND" : "3RD";

  return (
    <div
      className={`podium-slot-${place}`}
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
      }}
    >
      {standing ? (
        <motion.div
          layout
          transition={{ type: "spring", stiffness: 300, damping: 28 }}
          style={{ marginBottom: 10 }}
        >
          <CommanderCard3D
            commanderName={standing.entry.commanderName}
            deckName={standing.entry.deckName}
            artCropUrl={standing.entry.artCropUrl}
            colors={standing.entry.colors}
            setCode={standing.entry.setCode}
            podiumRank={place}
            extraBling={extraBling}
            width={cardWidth}
            onClick={() => onInspect(standing.entry)}
          />
        </motion.div>
      ) : (
        <div
          style={{
            width: cardWidth,
            aspectRatio: "63 / 88",
            marginBottom: 10,
            borderRadius: 10,
            border: "1px dashed var(--gold-border-subtle)",
            background: "rgba(20,9,11,0.45)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "var(--ink-muted)",
            fontSize: "0.75rem",
            textAlign: "center",
            padding: 8,
          }}
        >
          Sealed Slot
        </div>
      )}

      <div className={blockClass} style={{ width: "100%", minHeight: height }}>
        <div
          className="font-display"
          style={{ fontSize: place === 1 ? "1.05rem" : "0.88rem", fontWeight: 900 }}
        >
          {label}
        </div>
        {standing && (
          <div className="podium-nameplate">
            <div
              style={{
                fontSize: "0.76rem",
                fontWeight: 700,
                color: "var(--ink-ivory)",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {standing.entry.deckName || standing.entry.commanderName}
            </div>
            <div
              className="tabular-nums"
              style={{
                fontSize: "0.7rem",
                color: "var(--gold-champagne)",
                marginTop: 2,
              }}
            >
              {standing.totalScore} PTS • ♥ {standing.upvoteCount}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
