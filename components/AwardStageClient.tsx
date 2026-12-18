"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AWARD_REVEAL_THRESHOLD, COPY, POLL_INTERVAL_MS } from "@/lib/constants";
import { seededShuffle } from "@/lib/shuffle";
import {
  EMPTY_BALLOT,
  applySaltSelection,
  filledCount,
  formatDeckDisplayName,
  getEntryRank,
  getNextAward,
  getRankedIds,
  moveBallotSlot,
  removeBallotSlot,
  sameBallot,
  swapBallotSlots,
  toggleRankPick,
  type BallotSlotKey,
} from "@/lib/voting-helpers";
import type {
  AwardResultsResponse,
  AwardStandingDTO,
  BallotRanks,
  EntryDTO,
} from "@/lib/types";
import { useGala } from "./GalaContext";
import { fireBallotConfetti } from "./SnowTinselCanvas";
import { AwardBanner, MobileAwardStickyBar } from "./voting/AwardBanner";
import { NextAwardCard } from "./voting/NextAwardCard";
import { NomineeCard } from "./voting/NomineeCard";
import { PaperBallot } from "./voting/PaperBallot";
import { RevealedStandingsPanel } from "./voting/RevealedStandingsPanel";

export function AwardStageClient({
  awardId,
  initialUnseal = false,
}: {
  awardId: string;
  initialUnseal?: boolean;
}) {
  const {
    bootstrap,
    boardSlug,
    routes,
    buildApiUrl,
    canWrite,
    writeAccess,
    isSeasonClosed,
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
  const [queuedSaltAdds, setQueuedSaltAdds] = useState<string[]>([]);
  const [queuedSaltRemovals, setQueuedSaltRemovals] = useState<string[]>([]);

  const [savingBallot, setSavingBallot] = useState(false);
  const [withdrawingBallot, setWithdrawingBallot] = useState(false);
  const [isEditingSealed, setIsEditingSealed] = useState(false);
  const [unsealConfirmOpen, setUnsealConfirmOpen] = useState(false);
  const [includeUpvotesOnWithdraw, setIncludeUpvotesOnWithdraw] = useState(false);
  const [upvotingIds, setUpvotingIds] = useState<Record<string, boolean>>({});

  const [ballotFeedback, setBallotFeedback] = useState<string | null>(null);
  const [ballotError, setBallotError] = useState<string | null>(null);
  const [mobileBallotOpen, setMobileBallotOpen] = useState(false);
  const [standingsOpen, setStandingsOpen] = useState(false);

  const [sortBy, setSortBy] = useState<"shuffled" | "name" | "owner" | "score">(
    "shuffled"
  );
  const [searchText, setSearchText] = useState("");

  const isDirtyRef = useRef(false);
  const draftRef = useRef<BallotRanks>(EMPTY_BALLOT);
  const queuedSaltAddsRef = useRef<string[]>([]);
  const prevAwardIdRef = useRef<string | null>(null);
  const prevActorIdRef = useRef<string | null>(null);
  const fetchSeqRef = useRef(0);
  const consumedInitialUnsealRef = useRef(false);
  const ballotContainerRef = useRef<HTMLDivElement | null>(null);
  const standingsSectionRef = useRef<HTMLDivElement | null>(null);

  const isDirty = !sameBallot(draft, savedBallot);
  isDirtyRef.current = isDirty;
  draftRef.current = draft;
  queuedSaltAddsRef.current = queuedSaltAdds;

  const fetchResults = useCallback(
    async (syncDraft = false) => {
      const seq = ++fetchSeqRef.current;
      try {
        const url = buildApiUrl(`/api/awards/${encodeURIComponent(awardId)}/results`);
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
    [awardId, buildApiUrl]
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
      setQueuedSaltAdds([]);
      setQueuedSaltRemovals([]);
      setIsEditingSealed(false);
      setUnsealConfirmOpen(false);
      setIncludeUpvotesOnWithdraw(false);
      setBallotFeedback(null);
      setBallotError(null);
      setMobileBallotOpen(false);
      setStandingsOpen(false);
      setSearchText("");
      consumedInitialUnsealRef.current = false;
      void fetchResults(true);
      return;
    }

    setUnsealConfirmOpen(false);
    setIncludeUpvotesOnWithdraw(false);
    setBallotError(null);
    consumedInitialUnsealRef.current = false;

    // Signing in from guest mode with provisional Top-3 (or Table Salt) MUST preserve draft
    if (
      wasGuest &&
      actorId &&
      (filledCount(draftRef.current) > 0 || queuedSaltAddsRef.current.length > 0)
    ) {
      setIsEditingSealed(true);
      void fetchResults(false);
      return;
    }

    setIsEditingSealed(false);
    setQueuedSaltAdds([]);
    setQueuedSaltRemovals([]);
    void fetchResults(true);
  }, [awardId, actorId, fetchResults]);

  useEffect(() => {
    if (!initialUnseal || consumedInitialUnsealRef.current || loading) return;
    if (filledCount(savedBallot) > 0) {
      consumedInitialUnsealRef.current = true;
      setIsEditingSealed(true);
    }
  }, [initialUnseal, loading, savedBallot]);

  useEffect(() => {
    if (filledCount(savedBallot) === 0) {
      setUnsealConfirmOpen(false);
      setIncludeUpvotesOnWithdraw(false);
    }
  }, [savedBallot]);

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
      const inBallot = ballotContainerRef.current?.contains(target) ?? false;
      if (!inBallot) {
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

  const effectiveCanWrite =
    data?.writeAccess !== undefined ? data.writeAccess.canWrite : canWrite;
  const effectiveReadOnlyReason =
    data?.writeAccess?.reason ??
    writeAccess?.reason ??
    (data?.seasonStatus === "CLOSED" || isSeasonClosed ? "SEASON_CLOSED" : null);
  const isReadOnly = !effectiveCanWrite;

  useEffect(() => {
    if (isReadOnly) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        void fetchResults(false);
      }
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [fetchResults, isReadOnly]);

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

  const serverSaltedIds = useMemo(
    () => data?.viewerUpvotedEntryIds ?? [],
    [data?.viewerUpvotedEntryIds]
  );

  const effectiveSaltedIds = useMemo(() => {
    const rankedSet = new Set(getRankedIds(draft));
    const removalSet = new Set(queuedSaltRemovals);
    const merged: string[] = [];
    for (const id of serverSaltedIds) {
      if (!removalSet.has(id) && !rankedSet.has(id) && !merged.includes(id)) {
        merged.push(id);
      }
    }
    for (const id of queuedSaltAdds) {
      if (!rankedSet.has(id) && !merged.includes(id)) {
        merged.push(id);
      }
    }
    return merged;
  }, [serverSaltedIds, queuedSaltAdds, queuedSaltRemovals, draft]);

  const effectiveSaltedSet = useMemo(
    () => new Set(effectiveSaltedIds),
    [effectiveSaltedIds]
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
        formatDeckDisplayName(a.deckName, a.commanderName).localeCompare(
          formatDeckDisplayName(b.deckName, b.commanderName)
        )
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
        return 0;
      });
    }
    return list;
  }, [shuffledEntries, searchText, sortBy, revealedIndexById]);

  const hadSavedBallot = filledCount(savedBallot) > 0;
  const hasPendingSaltChanges =
    queuedSaltAdds.length > 0 || queuedSaltRemovals.length > 0;
  const isLockedSavedView =
    hadSavedBallot && !isEditingSealed && !isDirty && !hasPendingSaltChanges;

  const anySaltBusy = useMemo(
    () => Object.values(upvotingIds).some(Boolean),
    [upvotingIds]
  );

  const sendSaltRequest = useCallback(
    async (
      entryId: string,
      method: "POST" | "DELETE",
      entryLabel: string,
      silent = false
    ): Promise<boolean> => {
      if (!actorId) return false;
      const prevData = data;
      const adding = method === "POST";

      setUpvotingIds((prev) => ({ ...prev, [entryId]: true }));
      setData((prev) => {
        if (!prev) return prev;
        const nextIds = adding
          ? Array.from(new Set([...prev.viewerUpvotedEntryIds, entryId]))
          : prev.viewerUpvotedEntryIds.filter((id) => id !== entryId);
        return {
          ...prev,
          viewerUpvotedEntryIds: nextIds,
          standings: prev.standings.map((s) => {
            if (s.entry.id !== entryId) return s;
            const delta = adding ? 1 : -1;
            return {
              ...s,
              viewerUpvoted: adding,
              upvoteCount: Math.max(0, s.upvoteCount + delta),
              voteCount: Math.max(0, s.voteCount + delta),
              totalScore: Math.max(0, s.totalScore + delta),
            };
          }),
        };
      });

      try {
        const res = await fetch(
          buildApiUrl(`/api/awards/${encodeURIComponent(awardId)}/upvote`),
          {
            method,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ entryId }),
          }
        );
        const json = (await res.json()) as AwardResultsResponse & {
          error?: string;
          message?: string;
          selfVoted?: boolean;
          newlyCreated?: boolean;
        };

        if (!res.ok) {
          if (prevData) setData(prevData);
          const msg = json.message || json.error || "Unable to update Table Salt vote.";
          setBallotError(msg);
          addToast(
            msg,
            res.status === 409 ? "audit" : "error",
            res.status === 409 ? "Podium Conflict" : "Vote Error"
          );
          return false;
        }

        setData(json);
        if (!silent) {
          if (adding && json.selfVoted) {
            addToast(COPY.selfVoteToast, "audit", "Self-Vote Alert");
          } else if (adding && json.newlyCreated) {
            addToast(
              `Table Salt +1 logged for ${entryLabel}.`,
              "info",
              "Table Salt +1"
            );
          }
        }
        void refreshBootstrap();
        return true;
      } catch {
        if (prevData) setData(prevData);
        setBallotError(COPY.networkRetryError);
        addToast(COPY.networkRetryError, "error");
        return false;
      } finally {
        setUpvotingIds((prev) => ({ ...prev, [entryId]: false }));
      }
    },
    [actorId, awardId, buildApiUrl, data, addToast, refreshBootstrap]
  );

  const handleTogglePick = useCallback(
    (entry: EntryDTO) => {
      if (isLockedSavedView || isReadOnly) return;
      const label = formatDeckDisplayName(entry.deckName, entry.commanderName);
      const res = toggleRankPick(draft, effectiveSaltedIds, entry.id, label);

      if (res.blocked) {
        const msg = res.feedback || "Remove a pick to make room.";
        setBallotFeedback(msg);
        addToast(msg, "info", "Ballot Full (3/3)");
        return;
      }

      setDraft(res.ranks);
      setBallotError(null);

      if (res.removedSalt) {
        const msg =
          res.feedback ||
          `Removed Table Salt from ${label} so it can take a podium spot.`;
        setBallotFeedback(msg);
        setQueuedSaltAdds((prev) => prev.filter((id) => id !== entry.id));

        if (actorId && serverSaltedIds.includes(entry.id)) {
          setQueuedSaltRemovals((prev) =>
            prev.includes(entry.id) ? prev : [...prev, entry.id]
          );
          void sendSaltRequest(entry.id, "DELETE", label, true).then((ok) => {
            if (ok) {
              setQueuedSaltRemovals((prev) => prev.filter((id) => id !== entry.id));
            }
          });
        }
        addToast(msg, "info", "Podium Promotion");
      } else {
        setBallotFeedback(null);
      }
    },
    [
      isLockedSavedView,
      isReadOnly,
      draft,
      effectiveSaltedIds,
      actorId,
      serverSaltedIds,
      sendSaltRequest,
      addToast,
    ]
  );

  const handleSaltChange = useCallback(
    async (entryId: string | null, mode: "dropdown" | "toggle") => {
      if (isLockedSavedView || isReadOnly) return;
      const targetEntry = entryId ? entryById.get(entryId) ?? null : null;
      const label = targetEntry
        ? formatDeckDisplayName(targetEntry.deckName, targetEntry.commanderName)
        : "";

      const res = applySaltSelection(
        draft,
        effectiveSaltedIds,
        entryId,
        label,
        mode
      );

      setBallotError(null);

      if (res.removedFromRank) {
        setDraft(res.ranks);
      }

      if (res.feedback) {
        setBallotFeedback(res.feedback);
        addToast(res.feedback, "info", "Table Salt +1");
      } else {
        setBallotFeedback(null);
      }

      // Guest mode: stage Table Salt locally and persist after sign-in + save
      if (!actorId) {
        setQueuedSaltAdds(res.saltedIds);
        if (res.addedEntryId && label) {
          setBallotFeedback(
            `Table Salt (+1) selected for ${label}. Sign in when saving to lock it in.`
          );
        }
        return;
      }

      // Handle removals
      for (const removeId of res.removedEntryIds) {
        setQueuedSaltAdds((prev) => prev.filter((id) => id !== removeId));
        if (serverSaltedIds.includes(removeId)) {
          const rmEntry = entryById.get(removeId);
          const rmLabel = rmEntry
            ? formatDeckDisplayName(rmEntry.deckName, rmEntry.commanderName)
            : "deck";
          await sendSaltRequest(removeId, "DELETE", rmLabel, true);
        }
      }

      // Handle addition
      if (res.addedEntryId) {
        const addId = res.addedEntryId;
        setQueuedSaltRemovals((prev) => prev.filter((id) => id !== addId));

        // If this deck is still in the server's saved Top 3 (removed only in unsaved draft),
        // queue the upvote and apply it cleanly right after PUT /ballot succeeds.
        const stillInServerBallot = getEntryRank(savedBallot, addId) !== null;
        if (stillInServerBallot) {
          setQueuedSaltAdds((prev) =>
            prev.includes(addId) ? prev : [...prev, addId]
          );
          const queuedMsg = res.feedback
            ? `${res.feedback} Save changes to apply.`
            : `Table Salt (+1) queued for ${label} — save changes to apply.`;
          setBallotFeedback(queuedMsg);
          return;
        }

        await sendSaltRequest(addId, "POST", label);
      }
    },
    [
      isLockedSavedView,
      isReadOnly,
      entryById,
      draft,
      effectiveSaltedIds,
      actorId,
      serverSaltedIds,
      savedBallot,
      sendSaltRequest,
      addToast,
    ]
  );

  const handleMoveSlot = (slot: BallotSlotKey, direction: "up" | "down") => {
    if (isLockedSavedView) return;
    setDraft((prev) => moveBallotSlot(prev, slot, direction));
    setBallotError(null);
  };

  const handleRemoveSlot = (slot: BallotSlotKey) => {
    if (isLockedSavedView) return;
    setDraft((prev) => removeBallotSlot(prev, slot));
    setBallotError(null);
    setBallotFeedback(null);
  };

  const handleSwapSlots = (from: BallotSlotKey, to: BallotSlotKey) => {
    if (isLockedSavedView) return;
    setDraft((prev) => swapBallotSlots(prev, from, to));
    setBallotError(null);
  };

  const handleEnterEditSealed = () => {
    setUnsealConfirmOpen(false);
    setIncludeUpvotesOnWithdraw(false);
    setBallotError(null);
    setBallotFeedback(null);
    setIsEditingSealed(true);
  };

  const handleCancelEdit = () => {
    setDraft(savedBallot);
    setQueuedSaltAdds([]);
    setQueuedSaltRemovals([]);
    setIsEditingSealed(false);
    setUnsealConfirmOpen(false);
    setBallotError(null);
    setBallotFeedback(null);
  };

  const handleSaveBallot = async (
    event?: React.MouseEvent<HTMLButtonElement>
  ) => {
    if (isReadOnly) return;
    if (isLockedSavedView) {
      handleEnterEditSealed();
      return;
    }

    if (!actorId) {
      openProfilePicker({
        title: "Who's saving this ballot?",
        subtitle:
          "Pick your name so we know who to blame. Your picks stay right here.",
        onSuccess: (member) => {
          setBallotFeedback(
            `Signed in as ${member.name}. Tap Save vote to lock in your picks.`
          );
          addToast(
            `Signed in as ${member.name}. Your picks are ready — tap Save vote to lock them in.`,
            "info",
            "Ready to Save"
          );
        },
      });
      return;
    }

    const originX = event ? event.clientX : undefined;
    const originY = event ? event.clientY : undefined;

    setSavingBallot(true);
    setBallotError(null);

    try {
      const res = await fetch(
        buildApiUrl(`/api/awards/${encodeURIComponent(awardId)}/ballot`),
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ranks: draft,
          }),
        }
      );

      let json: (AwardResultsResponse & {
        error?: string;
        message?: string;
        selfVoted?: boolean;
        removedUpvotesCount?: number;
        isAmendment?: boolean;
        isClear?: boolean;
      }) | null = null;
      try {
        json = await res.json();
      } catch {
        json = null;
      }

      if (!res.ok || !json) {
        const errMsg = json?.message || json?.error || COPY.networkRetryError;
        setBallotError(errMsg);
        addToast(errMsg, "error", "Could Not Save");
        return;
      }

      let latestResult: AwardResultsResponse = json;
      const savedRankedSet = new Set(getRankedIds(json.viewerBallot));
      const saltsToApply = queuedSaltAdds.filter(
        (id) =>
          !savedRankedSet.has(id) &&
          !json!.viewerUpvotedEntryIds.includes(id)
      );

      for (const saltEntryId of saltsToApply) {
        try {
          const upRes = await fetch(
            buildApiUrl(`/api/awards/${encodeURIComponent(awardId)}/upvote`),
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ entryId: saltEntryId }),
            }
          );
          if (upRes.ok) {
            latestResult = (await upRes.json()) as AwardResultsResponse;
          }
        } catch {
          // Best-effort follow-up for staged Table Salt
        }
      }

      setData(latestResult);
      setSavedBallot(latestResult.viewerBallot);
      setDraft(latestResult.viewerBallot);
      setQueuedSaltAdds([]);
      setQueuedSaltRemovals([]);
      setIsEditingSealed(false);
      setUnsealConfirmOpen(false);
      setIncludeUpvotesOnWithdraw(false);
      setBallotError(null);
      setBallotFeedback(null);

      if (!json.isClear) {
        fireBallotConfetti(originX, originY);
      }

      if (json.isClear) {
        addToast(COPY.ballotClearedToast, "info", "Ballot Cleared");
      } else if (json.isAmendment) {
        addToast(COPY.ballotAmendedToast, "success", "Vote Updated");
      } else {
        addToast(COPY.ballotSealedToast, "success", "Vote Saved");
      }

      if (json.removedUpvotesCount && json.removedUpvotesCount > 0) {
        addToast(
          "Your Table Salt upvote was promoted into your Top 3 slot.",
          "info",
          "Podium Promotion"
        );
      }

      if (json.selfVoted) {
        addToast(COPY.selfVoteToast, "audit", "Self-Vote Alert");
      }

      void refreshBootstrap();
    } catch {
      setBallotError(COPY.networkRetryError);
      addToast(COPY.networkRetryError, "error", "Could Not Save");
    } finally {
      setSavingBallot(false);
    }
  };

  const handleToggleUnsealConfirm = () => {
    if (withdrawingBallot || savingBallot) return;
    setUnsealConfirmOpen((prev) => {
      if (!prev) setIncludeUpvotesOnWithdraw(false);
      return !prev;
    });
  };

  const handleWithdrawBallot = async () => {
    if (!actorId || withdrawingBallot) return;

    const prevSaved = savedBallot;
    const prevData = data;
    setWithdrawingBallot(true);
    setBallotError(null);

    try {
      const res = await fetch(
        buildApiUrl(`/api/awards/${encodeURIComponent(awardId)}/ballot`),
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            includeUpvotes: includeUpvotesOnWithdraw,
          }),
        }
      );

      const json = (await res.json()) as AwardResultsResponse & {
        error?: string;
        message?: string;
        unsealed?: boolean;
        removedBallots?: number;
        removedUpvotes?: number;
      };

      if (!res.ok) {
        setSavedBallot(prevSaved);
        if (prevData) setData(prevData);
        const msg = json.message || json.error || COPY.networkRetryError;
        setBallotError(msg);
        addToast(msg, "error");
        return;
      }

      setData(json);
      setSavedBallot(json.viewerBallot);
      setDraft(json.viewerBallot);
      setQueuedSaltAdds([]);
      setQueuedSaltRemovals([]);
      setIsEditingSealed(false);
      setUnsealConfirmOpen(false);
      setIncludeUpvotesOnWithdraw(false);
      setBallotFeedback("Ballot withdrawn. Pick 1–3 decks anytime to vote again.");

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
      setBallotError(COPY.networkRetryError);
      addToast(COPY.networkRetryError, "error");
    } finally {
      setWithdrawingBallot(false);
    }
  };

  const handleToggleStandings = () => {
    setStandingsOpen((prev) => {
      const next = !prev;
      if (next) {
        window.requestAnimationFrame(() => {
          standingsSectionRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "nearest",
          });
        });
      }
      return next;
    });
  };

  if (notFound) {
    return (
      <div
        className="bb-container"
        style={{ padding: "64px 20px", textAlign: "center" }}
      >
        <div
          className="bb-panel bb-panel--pink"
          style={{ padding: 32, maxWidth: 500, margin: "0 auto" }}
        >
          <h1 className="font-display bb-title-shadow" style={{ marginTop: 0 }}>
            CATEGORY NOT FOUND
          </h1>
          <p style={{ color: "var(--bb-ink-soft)" }}>
            No award matches this category ID.
          </p>
          <Link href={routes.lobby} className="bb-btn-primary">
            Back to awards
          </Link>
        </div>
      </div>
    );
  }

  const totalAwards = data?.totalAwards ?? bootstrap?.awards.length ?? 11;
  const votedCount = bootstrap?.viewerVotedAwardIds.length ?? 0;

  const nextAwardInfo = useMemo(
    () =>
      bootstrap?.awards && bootstrap.awards.length > 0
        ? getNextAward(bootstrap.awards, awardId)
        : null,
    [bootstrap?.awards, awardId]
  );

  const isLastAward = useMemo(() => {
    if (bootstrap?.awards && bootstrap.awards.length > 0) {
      const ordered = [...bootstrap.awards].sort(
        (a, b) => a.sortOrder - b.sortOrder
      );
      const idx = ordered.findIndex((a) => a.id === awardId);
      if (idx >= 0) {
        return idx === ordered.length - 1;
      }
    }
    if (data && data.totalAwards > 0) {
      return data.awardIndex >= data.totalAwards;
    }
    return false;
  }, [bootstrap?.awards, awardId, data]);

  const resolvedNextAward = nextAwardInfo?.award ?? null;
  const resolvedNextAwardIndex =
    nextAwardInfo?.index ??
    (!isLastAward && data && data.awardIndex > 0 && data.awardIndex < totalAwards
      ? data.awardIndex + 1
      : null);
  const resolvedNextAwardHref = nextAwardInfo
    ? routes.award(nextAwardInfo.award.id)
    : !isLastAward && data?.nextAwardId && data.awardIndex < totalAwards
      ? routes.award(data.nextAwardId)
      : null;

  return (
    <div className="vote-stage-page">
      {/* Mobile-only compact 52px sticky bar */}
      <MobileAwardStickyBar
        awardIndex={data?.awardIndex ?? 0}
        awardTitle={data?.award.title ?? "Loading..."}
        votedCount={votedCount}
        totalAwards={totalAwards}
        actor={actor}
        onOpenProfilePicker={() => openProfilePicker()}
      />

      {/* Compact retro-arcade Award Banner */}
      <AwardBanner
        award={data?.award ?? null}
        awardIndex={data?.awardIndex ?? 0}
        totalAwards={totalAwards}
        revealedCount={standings.length}
        standingsOpen={standingsOpen}
        canWrite={effectiveCanWrite}
        onToggleStandings={handleToggleStandings}
        onNominate={() => openNominateModal(() => void fetchResults(false))}
      />

      {/* Main Voting Split Stage */}
      <div className="bb-container vote-stage-container">
        {loading && allEntries.length === 0 ? (
          <div className="bb-panel" style={{ padding: 36, textAlign: "center" }}>
            <span className="font-display" style={{ color: "var(--bb-cyan)" }}>
              LOADING NOMINEES...
            </span>
          </div>
        ) : allEntries.length === 0 ? (
          <div
            className="bb-panel bb-panel--pink"
            style={{ padding: "36px 22px", textAlign: "center" }}
          >
            <h2
              className="font-display"
              style={{
                margin: "0 0 8px",
                fontSize: "1.3rem",
                color: "var(--bb-ink)",
              }}
            >
              NO NOMINEES YET
            </h2>
            <p
              style={{
                margin: "0 auto 18px",
                maxWidth: 480,
                color: "var(--bb-ink-soft)",
              }}
            >
              No decks have been nominated yet. Throw the first commander onto the
              ballot to kick off voting.
            </p>
            {effectiveCanWrite && (
              <button
                type="button"
                onClick={() => openNominateModal(() => void fetchResults(false))}
                className="bb-btn-primary"
              >
                + Nominate the first deck
              </button>
            )}
          </div>
        ) : (
          <div className="vote-stage-split">
            {/* LEFT: Nominee toolbar, 3-col card grid, hidden-results note & collapsible standings */}
            <div className="vote-nominees-col">
              <div className="vote-tools">
                <div className="vote-tools-title">
                  <span className="vote-tools-heading">NOMINEES</span>
                  <span className="vote-tools-count tabular-nums">
                    · {filteredEntries.length}{" "}
                    {filteredEntries.length === 1 ? "deck" : "decks"}
                  </span>
                </div>

                <div className="vote-tools-controls">
                  <input
                    type="search"
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    placeholder="Deck or player"
                    aria-label="Search nominees by deck or player"
                    autoComplete="off"
                    className="vote-search-input"
                  />
                  <select
                    aria-label="Sort nominees"
                    value={sortBy}
                    onChange={(e) =>
                      setSortBy(
                        e.target.value as "shuffled" | "name" | "owner" | "score"
                      )
                    }
                    className="vote-sort-select"
                  >
                    <option value="shuffled">Shuffled</option>
                    {standings.length > 0 && (
                      <option value="score">Revealed Rank</option>
                    )}
                    <option value="name">Deck Name</option>
                    <option value="owner">Pilot</option>
                  </select>
                </div>
              </div>

              <div className="vote-grid" data-testid="nominees-grid">
                {filteredEntries.length === 0 ? (
                  <div className="vote-grid-empty">
                    No match for &ldquo;{searchText.trim()}&rdquo;. Try a player or
                    commander name.
                  </div>
                ) : (
                  filteredEntries.map((entry) => {
                    const draftRank = getEntryRank(draft, entry.id);
                    const isSalted = effectiveSaltedSet.has(entry.id);
                    const isOwnDeck = Boolean(
                      actorId && entry.owner.id === actorId
                    );
                    const revealed = revealedByEntryId.get(entry.id) ?? null;
                    const commentCount = getEntryCommentCount(entry);

                    return (
                      <NomineeCard
                        key={entry.id}
                        entry={entry}
                        draftRank={draftRank}
                        isSalted={isSalted}
                        isOwnDeck={isOwnDeck}
                        revealed={revealed}
                        commentCount={commentCount}
                        locked={isLockedSavedView || isReadOnly}
                        saltBusy={Boolean(upvotingIds[entry.id])}
                        onTogglePick={handleTogglePick}
                        onToggleSalt={(item) =>
                          void handleSaltChange(item.id, "toggle")
                        }
                        onInspect={(item) => inspectEntry(item)}
                        onOpenComments={(item) =>
                          inspectEntry(item, { focusComments: true })
                        }
                      />
                    );
                  })
                )}
              </div>

              {/* Hidden-results note shown once below the nominee grid */}
              <div className="vote-hidden-note" data-testid="hidden-results-note">
                <span>
                  Scores stay hidden until a deck gets votes from{" "}
                  {revealThreshold} players.
                </span>
                {standings.length === 0 && sealedCount > 0 && (
                  <span className="vote-hidden-note-meta tabular-nums">
                    {sealedCount} {sealedCount === 1 ? "deck" : "decks"} building
                    momentum.
                  </span>
                )}
                {standings.length > 0 && (
                  <button
                    type="button"
                    onClick={handleToggleStandings}
                    aria-expanded={standingsOpen}
                    className="vote-standings-inline-toggle"
                    data-testid="toggle-standings-btn"
                  >
                    {standingsOpen
                      ? "Hide revealed standings ▴"
                      : `View revealed standings (${standings.length}) ▾`}
                  </button>
                )}
              </div>

              <div ref={standingsSectionRef}>
                {standingsOpen && standings.length > 0 && (
                  <RevealedStandingsPanel
                    standings={standings}
                    sealedCount={sealedCount}
                    revealThreshold={revealThreshold}
                    boardSlug={boardSlug ?? bootstrap?.board?.slug ?? "2026-jankies"}
                    awardId={data?.award.id ?? awardId}
                    awardTitle={data?.award.title ?? "Award"}
                    seasonClosed={
                      data?.seasonStatus === "CLOSED" || isSeasonClosed
                    }
                    onInspect={(item) => inspectEntry(item)}
                  />
                )}
              </div>
            </div>

            {/* RIGHT (Desktop sticky) / BOTTOM FLOW + SHEET (Mobile): Paper Ballot + Next Award CTA */}
            <div className="vote-ballot-col">
              <PaperBallot
                draft={draft}
                entries={allEntries}
                entryById={entryById}
                actor={actor}
                effectiveSaltedIds={effectiveSaltedIds}
                queuedSaltIds={queuedSaltAdds}
                hadSavedBallot={hadSavedBallot}
                isLockedSavedView={isLockedSavedView}
                readOnly={isReadOnly}
                readOnlyReason={effectiveReadOnlyReason}
                isEditingSealed={isEditingSealed}
                isDirty={isDirty}
                savingBallot={savingBallot}
                withdrawingBallot={withdrawingBallot}
                saltBusy={anySaltBusy}
                ballotFeedback={ballotFeedback}
                ballotError={ballotError}
                unsealConfirmOpen={unsealConfirmOpen}
                includeUpvotesOnWithdraw={includeUpvotesOnWithdraw}
                mobileExpanded={mobileBallotOpen}
                onSetMobileExpanded={setMobileBallotOpen}
                onMoveSlot={handleMoveSlot}
                onRemoveSlot={handleRemoveSlot}
                onSwapSlots={handleSwapSlots}
                onSelectSaltDropdown={(id) =>
                  void handleSaltChange(id, "dropdown")
                }
                onRemoveSaltChip={(id) => void handleSaltChange(id, "toggle")}
                onPrimaryAction={(e) => void handleSaveBallot(e)}
                onCancelEdit={handleCancelEdit}
                onToggleUnsealConfirm={handleToggleUnsealConfirm}
                onToggleIncludeUpvotes={setIncludeUpvotesOnWithdraw}
                onEnterEditSealed={handleEnterEditSealed}
                onWithdrawBallot={() => void handleWithdrawBallot()}
                onCloseUnseal={() => setUnsealConfirmOpen(false)}
                onOpenProfilePicker={() => openProfilePicker()}
                containerRef={ballotContainerRef}
              />

              <NextAwardCard
                nextAward={resolvedNextAward}
                nextAwardIndex={resolvedNextAwardIndex}
                nextAwardHref={resolvedNextAwardHref}
                totalAwards={totalAwards}
                votedCount={votedCount}
                isLastAward={isLastAward}
                lobbyHref={routes.lobby}
                loading={!bootstrap && loading}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
