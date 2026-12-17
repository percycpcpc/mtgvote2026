"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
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
import {
  DecoDivider,
  ManaPipBadges,
  SealedEnvelopeState,
  SealedMoreNote,
  SteppedMeter,
  getAwardAccent,
} from "./Ornaments";

const EMPTY_BALLOT: BallotRanks = { "1": null, "2": null, "3": null };

function sameBallot(a: BallotRanks, b: BallotRanks): boolean {
  return a["1"] === b["1"] && a["2"] === b["2"] && a["3"] === b["3"];
}

function filledCount(b: BallotRanks): number {
  return Number(Boolean(b["1"])) + Number(Boolean(b["2"])) + Number(Boolean(b["3"]));
}

function rankLabelText(rank: 1 | 2 | 3): string {
  return rank === 1 ? "1st" : rank === 2 ? "2nd" : "3rd";
}

function rankAccentHex(rank: 1 | 2 | 3): string {
  return rank === 1 ? "#c0fc49" : rank === 2 ? "#39ecff" : "#ff64ac";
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

  useEffect(() => {
    if (!initialUnseal || consumedInitialUnsealRef.current || loading) return;
    if (filledCount(savedBallot) > 0) {
      consumedInitialUnsealRef.current = true;
      setIsEditingSealed(true);
    }
  }, [initialUnseal, loading, savedBallot]);

  useEffect(() => {
    if (filledCount(savedBallot) === 0) {
      setIsEditingSealed(false);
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
        return 0;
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
      if (next[key] === entryId) {
        next[key] = null;
        return next;
      }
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
        subtitle: "Pick your name so we know who to blame. Your picks stay right here.",
        onSuccess: (member) => {
          addToast(
            `Signed in as ${member.name}. Your picks are ready — tap Seal Ballot to lock them in.`,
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
        addToast(COPY.ballotAmendedToast, "success", "Ballot Updated");
      } else {
        addToast(COPY.ballotSealedToast, "success", "Ballot Sealed");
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
        subtitle: "Pick your name so we know who tossed salt at this deck.",
      });
      return;
    }

    const entryId = entry.id;
    if (upvotingIds[entryId]) return;

    const currentlyUpvoted = viewerUpvotedSet.has(entryId);
    const prevData = data;

    setUpvotingIds((prev) => ({ ...prev, [entryId]: true }));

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
          json.error || "Unable to update Table Salt vote.",
          res.status === 409 ? "audit" : "error",
          res.status === 409 ? "Podium Conflict" : "Vote Error"
        );
        return;
      }

      setData(json);
      if (!currentlyUpvoted && json.selfVoted) {
        addToast(COPY.selfVoteToast, "audit", "Self-Vote Alert");
      } else if (!currentlyUpvoted && json.newlyCreated) {
        addToast(
          `Table Salt logged for ${entry.deckName || entry.commanderName}.`,
          "info",
          "Table Salt +1"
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
      <div className="bb-container" style={{ padding: "64px 20px", textAlign: "center" }}>
        <div
          className="bb-panel bb-panel--pink"
          style={{ padding: 32, maxWidth: 500, margin: "0 auto" }}
        >
          <h1 className="font-display bb-title-shadow" style={{ marginTop: 0 }}>
            CATEGORY NOT FOUND
          </h1>
          <p style={{ color: "var(--bb-ink-soft)" }}>
            No bracket matches this award ID.
          </p>
          <Link href="/" className="bb-btn-primary">
            Back to awards
          </Link>
        </div>
      </div>
    );
  }

  const draftFilled = filledCount(draft);
  const hadSavedBallot = filledCount(savedBallot) > 0;
  const sealCtaLabel = savingBallot
    ? "SEALING..."
    : withdrawingBallot
      ? "UNSEALING..."
      : draftFilled === 0 && hadSavedBallot
        ? "CLEAR BALLOT"
        : hadSavedBallot && isEditingSealed
          ? "RE-SEAL BALLOT"
          : hadSavedBallot && !isDirty
            ? "BALLOT SEALED ✓"
            : hadSavedBallot
              ? `UPDATE BALLOT (${draftFilled}/3)`
              : draftFilled === 3
                ? "SEAL BALLOT →"
                : `SEAL BALLOT (${draftFilled}/3)`;

  const canSubmitBallot =
    !savingBallot &&
    !withdrawingBallot &&
    (isDirty || (draftFilled > 0 && !hadSavedBallot)) &&
    (draftFilled > 0 || hadSavedBallot);

  const formattedIndex = data?.awardIndex
    ? String(data.awardIndex).padStart(2, "0")
    : "—";
  const categoryAccent = getAwardAccent((data?.award.sortOrder ?? 1) - 1);

  return (
    <div className="award-stage-body">
      {/* CATEGORY STAGE HEADER */}
      <section className="bb-stage-banner-section">
        <div className="bb-container">
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              marginBottom: 14,
            }}
          >
            {data?.prevAwardId ? (
              <Link
                href={`/awards/${data.prevAwardId}`}
                className="bb-btn-secondary"
                style={{ padding: "6px 12px", fontSize: "0.68rem", whiteSpace: "nowrap" }}
              >
                ← PREV
              </Link>
            ) : (
              <span />
            )}

            <span
              className="bb-eyebrow tabular-nums"
              style={{ color: categoryAccent.hex, textAlign: "center" }}
            >
              ROUND {formattedIndex} OF {data?.totalAwards ?? 11}
            </span>

            {data?.nextAwardId ? (
              <Link
                href={`/awards/${data.nextAwardId}`}
                className="bb-btn-secondary"
                style={{ padding: "6px 12px", fontSize: "0.68rem", whiteSpace: "nowrap" }}
              >
                NEXT →
              </Link>
            ) : (
              <span />
            )}
          </div>

          <AwardHeroBanner
            sortOrder={data?.award.sortOrder ?? 1}
            title={data?.award.title}
            priority
            variant="stage"
            accentHex={categoryAccent.hex}
          />

          <div style={{ textAlign: "center", marginBottom: 20 }}>
            <h1
              className="font-display bb-title-shadow"
              style={{
                margin: "0 auto 8px",
                fontSize: "var(--text-stage-h1)",
                maxWidth: 880,
                lineHeight: 1.08,
              }}
            >
              {data?.award.title ?? "Loading bracket..."}
            </h1>
            <p
              style={{
                margin: "0 auto 14px",
                maxWidth: 620,
                fontSize: "var(--text-subtitle)",
                color: "var(--bb-ink-soft)",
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
                className="bb-btn-secondary"
              >
                + Nominate a deck
              </button>

              {top3.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMobileLeadersOpen((v) => !v)}
                  className="bb-btn-secondary mobile-leaders-toggle"
                >
                  {mobileLeadersOpen ? "Hide podium ▲" : "Show podium ▼"}
                </button>
              )}
            </div>
          </div>

          {/* TOP-3 LIVE PODIUM OR LOCKED STATE */}
          {top3.length > 0 ? (
            <div
              className="desktop-podium-wrap"
              data-collapsed={mobileLeadersOpen ? "false" : "true"}
            >
              <div className="podium-trio">
                <PodiumColumn
                  standing={top3[1]}
                  place={2}
                  onInspect={inspectEntry}
                />
                <PodiumColumn
                  standing={top3[0]}
                  place={1}
                  onInspect={inspectEntry}
                />
                <PodiumColumn
                  standing={top3[2]}
                  place={3}
                  onInspect={inspectEntry}
                />
              </div>
              <div style={{ maxWidth: 600, margin: "12px auto 0" }}>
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

      {/* LOWER SPLIT: NOMINEES + STICKY BALLOT SHEET */}
      <div className="bb-container" style={{ paddingTop: 26 }}>
        {loading && allEntries.length === 0 ? (
          <div className="bb-panel" style={{ padding: 36, textAlign: "center" }}>
            <span className="font-display" style={{ color: "var(--bb-cyan)" }}>
              LOADING BRACKET...
            </span>
          </div>
        ) : allEntries.length === 0 ? (
          <div
            className="bb-panel bb-panel--pink"
            style={{ padding: "36px 22px", textAlign: "center" }}
          >
            <h2
              className="font-display"
              style={{ margin: "0 0 8px", fontSize: "1.3rem", color: "var(--bb-ink)" }}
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
              No decks have been thrown into this bracket yet. Nominate the first menace
              to kick off voting.
            </p>
            <button
              type="button"
              onClick={() => openNominateModal(() => void fetchResults(false))}
              className="bb-btn-primary"
            >
              + Nominate the first deck
            </button>
          </div>
        ) : (
          <div className="award-stage-split">
            {/* LEFT: NOMINEES + LIVE STANDINGS */}
            <div>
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
                  <h2
                    className="font-display"
                    style={{ margin: 0, fontSize: "1.18rem", color: "var(--bb-ink)" }}
                  >
                    NOMINEES ({allEntries.length})
                  </h2>
                  <p style={{ margin: "2px 0 0", fontSize: "0.82rem", color: "var(--bb-ink-muted)" }}>
                    Shuffled per player — pick your Top 3 (3/2/1 pts) and toss 🧂 Table Salt (+1 pt) at any other menace.
                  </p>
                </div>

                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  <input
                    type="search"
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    placeholder="Filter deck or player..."
                    className="bb-input"
                    style={{ width: 172, padding: "7px 10px", fontSize: "0.84rem" }}
                  />
                  <select
                    aria-label="Order nominees"
                    value={sortBy}
                    onChange={(e) =>
                      setSortBy(
                        e.target.value as "shuffled" | "name" | "owner" | "score"
                      )
                    }
                    className="bb-select"
                    style={{ width: 158, padding: "7px 10px", fontSize: "0.84rem" }}
                  >
                    <option value="shuffled" style={{ backgroundColor: "#10192e" }}>
                      Order: Shuffled
                    </option>
                    {standings.length > 0 && (
                      <option value="score" style={{ backgroundColor: "#10192e" }}>
                        Order: Revealed Rank
                      </option>
                    )}
                    <option value="name" style={{ backgroundColor: "#10192e" }}>
                      Order: Deck Name
                    </option>
                    <option value="owner" style={{ backgroundColor: "#10192e" }}>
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
                    <article
                      key={entry.id}
                      className="nominee-card"
                      data-selected={draftRank !== null ? "true" : "false"}
                    >
                      {/* DESKTOP CARD */}
                      <div className="nominee-card-desktop">
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => inspectEntry(entry)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              inspectEntry(entry);
                            }
                          }}
                          aria-label={`Inspect ${entry.deckName || entry.commanderName}`}
                          style={{
                            position: "relative",
                            cursor: "pointer",
                            borderBottom: "2px solid var(--bb-border)",
                            backgroundColor: "var(--bb-surface-deep)",
                          }}
                        >
                          <img
                            src={entry.artCropUrl}
                            alt={entry.commanderName}
                            loading="lazy"
                            style={{
                              width: "100%",
                              display: "block",
                              aspectRatio: "1.53",
                              objectFit: "cover",
                              objectPosition: "center 22%",
                            }}
                          />
                          <div
                            style={{
                              position: "absolute",
                              top: 7,
                              left: 7,
                              right: 7,
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 6,
                              pointerEvents: "none",
                            }}
                          >
                            {draftRank !== null ? (
                              <span
                                className="font-display"
                                style={{
                                  padding: "2px 8px",
                                  borderRadius: 2,
                                  backgroundColor: rankAccentHex(draftRank),
                                  color: "var(--bb-ink-dark)",
                                  border: "1px solid var(--bb-ink-dark)",
                                  fontSize: "0.66rem",
                                }}
                              >
                                YOUR {rankLabelText(draftRank).toUpperCase()}
                              </span>
                            ) : (
                              <span />
                            )}
                            <ManaPipBadges colors={entry.colors} size={16} />
                          </div>
                        </div>

                        <div
                          style={{
                            padding: "12px 13px 13px",
                            display: "flex",
                            flexDirection: "column",
                            flex: 1,
                            justifyContent: "space-between",
                            gap: 10,
                          }}
                        >
                          <div>
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                gap: 6,
                                marginBottom: 6,
                              }}
                            >
                              <span className="pilot-chip">
                                <span
                                  className="pilot-dot"
                                  style={{ backgroundColor: entry.owner.color }}
                                />
                                {entry.owner.name}
                                {isOwnDeck ? " (YOU)" : ""}
                              </span>
                              {revealed ? (
                                <span
                                  className="tabular-nums font-display"
                                  style={{ fontSize: "0.74rem", color: "var(--bb-lime)" }}
                                >
                                  {revealed.totalScore} PTS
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
                              className="font-display"
                              style={{
                                margin: "0 0 3px",
                                fontSize: "0.96rem",
                                color: "var(--bb-ink)",
                                lineHeight: 1.18,
                                cursor: "pointer",
                              }}
                              onClick={() => inspectEntry(entry)}
                            >
                              {entry.deckName || entry.commanderName}
                            </h3>
                            {entry.deckName && (
                              <div
                                style={{
                                  fontSize: "0.74rem",
                                  color: "var(--bb-cyan)",
                                  fontWeight: 600,
                                  marginBottom: 4,
                                }}
                              >
                                {entry.commanderName}
                              </div>
                            )}

                            {entry.tagline && (
                              <p
                                style={{
                                  margin: "0 0 8px",
                                  fontSize: "0.8rem",
                                  color: "var(--bb-ink-soft)",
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
                              }}
                            >
                              {revealed ? (
                                <div
                                  className="tabular-nums"
                                  style={{ fontSize: "0.72rem", color: "var(--bb-ink-muted)" }}
                                >
                                  1st:{revealed.rank1Count} 2nd:{revealed.rank2Count} 3rd:
                                  {revealed.rank3Count} · 🧂{revealed.upvoteCount}
                                </div>
                              ) : (
                                <div
                                  style={{ fontSize: "0.72rem", color: "var(--bb-ink-muted)" }}
                                >
                                  {draftRank !== null
                                    ? `Picked #${draftRank} • Unseals at ${revealThreshold} votes`
                                    : viewerUpvoted
                                      ? `🧂 Salt logged • Unseals at ${revealThreshold} votes`
                                      : `Unseals at ${revealThreshold} votes`}
                                </div>
                              )}

                              <button
                                type="button"
                                className="comment-count-pill tabular-nums"
                                data-has-comments={commentCount > 0 ? "true" : "false"}
                                onClick={() => inspectEntry(entry, { focusComments: true })}
                                aria-label={
                                  commentCount > 0
                                    ? `View ${commentCount} Table Talk ${commentCount === 1 ? "note" : "notes"} for ${entry.deckName || entry.commanderName}`
                                    : `Add Table Talk for ${entry.deckName || entry.commanderName}`
                                }
                              >
                                <span aria-hidden="true">💬</span>
                                {commentCount > 0 && <span>{commentCount}</span>}
                              </button>
                            </div>
                          </div>

                          {/* Action Bar: 1st / 2nd / 3rd + Table Salt */}
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              flexWrap: "wrap",
                              gap: 6,
                              paddingTop: 10,
                              borderTop: "1px solid var(--bb-border-subtle)",
                            }}
                          >
                            {([1, 2, 3] as const).map((rank) => (
                              <button
                                key={rank}
                                type="button"
                                className="rank-pill"
                                data-active={draftRank === rank ? "true" : "false"}
                                aria-pressed={draftRank === rank}
                                onClick={() => assignRank(entry.id, rank)}
                              >
                                {rankLabelText(rank)}
                              </button>
                            ))}

                            <button
                              type="button"
                              className="salt-btn tabular-nums"
                              style={{ marginLeft: "auto" }}
                              data-active={viewerUpvoted ? "true" : "false"}
                              aria-pressed={viewerUpvoted}
                              disabled={Boolean(upvotingIds[entry.id])}
                              title={
                                upvoteLockedBySavedRank
                                  ? "Already in your saved Top 3"
                                  : viewerUpvoted
                                    ? "Remove your Table Salt vote"
                                    : "Drop Table Salt (+1 pt)"
                              }
                              aria-label={`Table Salt ${entry.deckName || entry.commanderName}`}
                              onClick={() => void handleToggleUpvote(entry)}
                            >
                              <span>🧂</span>
                              <span>
                                {revealed
                                  ? `Salt ${revealed.upvoteCount}`
                                  : viewerUpvoted
                                    ? "Salted ✓"
                                    : "Table Salt"}
                              </span>
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* MOBILE HORIZONTAL CARD (390px) */}
                      <div className="nominee-card-mobile">
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => inspectEntry(entry)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              inspectEntry(entry);
                            }
                          }}
                          aria-label={`Inspect ${entry.deckName || entry.commanderName}`}
                          style={{
                            width: 82,
                            flexShrink: 0,
                            position: "relative",
                            cursor: "pointer",
                          }}
                        >
                          <img
                            src={entry.artCropUrl}
                            alt={entry.commanderName}
                            loading="lazy"
                            style={{
                              width: 82,
                              height: 92,
                              display: "block",
                              objectFit: "cover",
                              borderRadius: 2,
                              border:
                                draftRank !== null
                                  ? `2px solid ${rankAccentHex(draftRank)}`
                                  : "1px solid var(--bb-border)",
                            }}
                          />
                          {draftRank !== null && (
                            <span
                              className="font-display"
                              style={{
                                position: "absolute",
                                top: 3,
                                left: 3,
                                padding: "1px 5px",
                                borderRadius: 2,
                                backgroundColor: rankAccentHex(draftRank),
                                color: "var(--bb-ink-dark)",
                                fontSize: "0.56rem",
                              }}
                            >
                              {rankLabelText(draftRank).toUpperCase()}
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
                              className="font-display"
                              style={{
                                margin: 0,
                                fontSize: "0.9rem",
                                color: "var(--bb-ink)",
                                lineHeight: 1.18,
                                minWidth: 0,
                                wordBreak: "break-word",
                              }}
                              onClick={() => inspectEntry(entry)}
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
                                  ? `View ${commentCount} Table Talk ${commentCount === 1 ? "note" : "notes"} for ${entry.deckName || entry.commanderName}`
                                  : `Add Table Talk for ${entry.deckName || entry.commanderName}`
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
                              gap: 6,
                              marginBottom: 8,
                            }}
                          >
                            <span className="pilot-chip" style={{ fontSize: "0.66rem" }}>
                              <span
                                className="pilot-dot"
                                style={{ backgroundColor: entry.owner.color }}
                              />
                              {entry.owner.name}
                            </span>
                            {revealed ? (
                              <span
                                className="tabular-nums font-display"
                                style={{ fontSize: "0.72rem", color: "var(--bb-lime)" }}
                              >
                                {revealed.totalScore} PTS
                              </span>
                            ) : (
                              <span className="badge-sealed-tally">🔒 Sealed</span>
                            )}
                          </div>

                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 5,
                              flexWrap: "wrap",
                            }}
                          >
                            {([1, 2, 3] as const).map((rank) => (
                              <button
                                key={rank}
                                type="button"
                                className="rank-pill"
                                data-active={draftRank === rank ? "true" : "false"}
                                aria-pressed={draftRank === rank}
                                onClick={() => assignRank(entry.id, rank)}
                              >
                                {rankLabelText(rank)}
                              </button>
                            ))}

                            <button
                              type="button"
                              className="salt-btn tabular-nums"
                              data-active={viewerUpvoted ? "true" : "false"}
                              aria-pressed={viewerUpvoted}
                              disabled={Boolean(upvotingIds[entry.id])}
                              aria-label={`Table Salt ${entry.deckName || entry.commanderName}`}
                              onClick={() => void handleToggleUpvote(entry)}
                            >
                              <span>🧂</span>
                              <span>
                                {revealed
                                  ? revealed.upvoteCount
                                  : viewerUpvoted
                                    ? "✓"
                                    : "Salt"}
                              </span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              {/* LIVE CATEGORY STANDINGS */}
              <div style={{ marginTop: 34 }}>
                <DecoDivider label="LIVE CATEGORY STANDINGS" />
                {standings.length === 0 ? (
                  <SealedEnvelopeState
                    sealedCount={sealedCount}
                    revealThreshold={revealThreshold}
                  />
                ) : (
                  <div className="bb-panel bb-panel--cyan" style={{ padding: "16px 16px 12px" }}>
                    <div className="standings-table-wrap">
                      <table className="standings-table">
                        <thead>
                          <tr>
                            <th>Rank</th>
                            <th>Deck &amp; Pilot</th>
                            <th>Podium (1/2/3)</th>
                            <th>Table Salt</th>
                            <th>Score</th>
                          </tr>
                        </thead>
                        <tbody>
                          {standings.map((s, idx) => {
                            const pct = Math.round((s.totalScore / maxScore) * 100);
                            const barTone =
                              idx === 0 ? "lime" : idx === 1 ? "cyan" : "pink";
                            return (
                              <tr key={s.entry.id}>
                                <td
                                  className="font-display tabular-nums"
                                  style={{
                                    color:
                                      idx === 0
                                        ? "var(--bb-lime)"
                                        : idx === 1
                                          ? "var(--bb-cyan)"
                                          : idx === 2
                                            ? "var(--bb-pink)"
                                            : "var(--bb-ink-soft)",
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
                                        borderRadius: 2,
                                        objectFit: "cover",
                                        border: "1px solid var(--bb-border)",
                                        flexShrink: 0,
                                      }}
                                    />
                                    <div>
                                      <div
                                        style={{
                                          fontWeight: 700,
                                          color: "var(--bb-ink)",
                                          fontSize: "0.9rem",
                                        }}
                                      >
                                        {s.entry.deckName || s.entry.commanderName}
                                      </div>
                                      <div
                                        style={{
                                          fontSize: "0.75rem",
                                          color: "var(--bb-ink-muted)",
                                        }}
                                      >
                                        Pilot: {s.owner.name}
                                      </div>
                                    </div>
                                  </button>
                                </td>
                                <td
                                  className="tabular-nums"
                                  style={{ fontSize: "0.84rem", color: "var(--bb-ink-soft)" }}
                                >
                                  {s.podiumPoints} pts{" "}
                                  <span style={{ color: "var(--bb-ink-muted)", fontSize: "0.74rem" }}>
                                    ({s.rank1Count}/{s.rank2Count}/{s.rank3Count})
                                  </span>
                                </td>
                                <td
                                  className="tabular-nums"
                                  style={{ color: "var(--bb-pink)", fontWeight: 700 }}
                                >
                                  🧂 {s.upvoteCount}
                                </td>
                                <td>
                                  <div
                                    style={{
                                      display: "flex",
                                      alignItems: "center",
                                      gap: 10,
                                    }}
                                  >
                                    <div style={{ flex: 1, minWidth: 92 }}>
                                      <SteppedMeter
                                        pct={s.totalScore > 0 ? Math.max(10, pct) : 0}
                                        segments={10}
                                        tone={barTone}
                                        compact
                                      />
                                    </div>
                                    <span
                                      className="font-display tabular-nums"
                                      style={{
                                        color: "var(--bb-lime)",
                                        minWidth: 58,
                                        textAlign: "right",
                                        fontSize: "0.82rem",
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

            {/* RIGHT COLUMN: STICKY DESKTOP BALLOT SHEET (ICE-WHITE PAPER CALLOUT) */}
            <aside
              className="desktop-ballot-col"
              aria-label="Your Ballot Sheet"
              style={{ position: "sticky", top: 76 }}
            >
              <div
                ref={unsealDesktopWrapRef}
                className="bb-panel bb-panel--paper"
                data-editing-sealed={isEditingSealed ? "true" : "false"}
                style={{ padding: "20px 18px 18px" }}
              >
                <div style={{ textAlign: "center", marginBottom: 14 }}>
                  <h2
                    className="font-display"
                    style={{ margin: 0, fontSize: "1.2rem", color: "var(--bb-ink-dark)" }}
                  >
                    YOUR TOP 3
                  </h2>
                  <div
                    style={{
                      fontSize: "0.82rem",
                      color: "#334c70",
                      fontWeight: 600,
                      marginTop: 3,
                    }}
                  >
                    Ranked Choice · 3 / 2 / 1 pts
                  </div>
                  {actor ? (
                    <div
                      style={{
                        marginTop: 6,
                        fontSize: "0.78rem",
                        color: "#334c70",
                        fontWeight: 600,
                      }}
                    >
                      Voting as{" "}
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 5,
                          padding: "1px 7px",
                          borderRadius: 2,
                          backgroundColor: "var(--bb-ink-dark)",
                          color: "var(--bb-ink)",
                        }}
                      >
                        <span
                          className="pilot-dot"
                          style={{ backgroundColor: actor.color }}
                        />
                        {actor.name}
                      </span>
                    </div>
                  ) : (
                    <div
                      style={{
                        marginTop: 6,
                        fontSize: "0.76rem",
                        color: "#435d82",
                        fontWeight: 500,
                      }}
                    >
                      Guest mode — pick your Top 3, then sign in to lock it in.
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
                            style={{
                              background: "transparent",
                              border: "none",
                              color: "var(--bb-ink-dark)",
                              fontSize: "0.76rem",
                              fontWeight: 700,
                              textDecoration: "underline",
                            }}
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

                {/* 3 Podium Slots */}
                <div
                  aria-live="polite"
                  style={{ display: "flex", flexDirection: "column", gap: 9, marginBottom: 14 }}
                >
                  {(["1", "2", "3"] as const).map((slotKey) => {
                    const rankNum = Number(slotKey) as 1 | 2 | 3;
                    const pts = rankNum === 1 ? "+3 PTS" : rankNum === 2 ? "+2 PTS" : "+1 PT";
                    const label = `${rankLabelText(rankNum).toUpperCase()} PLACE`;
                    const selectedId = draft[slotKey];
                    const item = selectedId ? entryById.get(selectedId) : null;
                    const accentHex = rankAccentHex(rankNum);

                    return (
                      <div
                        key={slotKey}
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
                          padding: "9px 11px",
                          borderRadius: 2,
                          border: item
                            ? "2px solid var(--bb-ink-dark)"
                            : "2px dashed #8da6c9",
                          borderLeft: item ? `5px solid ${accentHex}` : "2px dashed #8da6c9",
                          backgroundColor: item ? "var(--bb-ink-dark)" : "#e3ecf9",
                          color: item ? "var(--bb-ink)" : "#435d82",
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
                              fontSize: "0.66rem",
                              color: item ? accentHex : "#334c70",
                            }}
                          >
                            {label} ({pts})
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
                                    color: "var(--bb-cyan)",
                                    fontSize: "0.8rem",
                                    fontWeight: 700,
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
                                    color: "var(--bb-cyan)",
                                    fontSize: "0.8rem",
                                    fontWeight: 700,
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
                                  color: "var(--bb-pink)",
                                  fontSize: "0.95rem",
                                  fontWeight: 800,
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
                          <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
                            <img
                              src={item.artCropUrl}
                              alt=""
                              style={{
                                width: 34,
                                height: 34,
                                borderRadius: 2,
                                objectFit: "cover",
                                border: `1px solid ${accentHex}`,
                                flexShrink: 0,
                              }}
                            />
                            <div style={{ minWidth: 0 }}>
                              <div
                                style={{
                                  fontWeight: 700,
                                  fontSize: "0.84rem",
                                  color: "var(--bb-ink)",
                                  whiteSpace: "nowrap",
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                }}
                              >
                                {item.deckName || item.commanderName}
                              </div>
                              <div style={{ fontSize: "0.72rem", color: "var(--bb-ink-muted)" }}>
                                Pilot: {item.owner.name}
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div style={{ fontSize: "0.78rem", color: "#526d93" }}>
                            Pick your {rankLabelText(rankNum)} choice...
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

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
                      className="bb-btn-primary ballot-cta-primary"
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
                      className="btn-unseal-arcade"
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
                    className="bb-btn-primary"
                    style={{ width: "100%" }}
                    data-testid="desktop-seal-cta"
                  >
                    {sealCtaLabel}
                  </button>
                )}

                {isEditingSealed && !isDirty && (
                  <p style={{ margin: "8px 0 0", fontSize: "0.76rem", color: "#1e3a5f", textAlign: "center" }}>
                    Unlocked — change any slot above to re-seal, or{" "}
                    <button
                      type="button"
                      onClick={handleCancelEditSealed}
                      style={{
                        background: "transparent",
                        border: "none",
                        padding: 0,
                        color: "var(--bb-pink-shadow)",
                        fontWeight: 700,
                        textDecoration: "underline",
                      }}
                    >
                      cancel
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
                      color: "#334c70",
                      fontSize: "0.78rem",
                      fontWeight: 700,
                      textDecoration: "underline",
                      padding: 4,
                    }}
                  >
                    {isEditingSealed ? "Cancel editing & keep sealed ballot" : "Discard changes"}
                  </button>
                )}

                <p
                  style={{
                    margin: "12px 0 0",
                    fontSize: "0.72rem",
                    color: "#435d82",
                    textAlign: "center",
                    lineHeight: 1.4,
                  }}
                >
                  Drag slots to reorder. Partial ballots (1–2 picks) count. Edit anytime!
                </p>
              </div>
            </aside>
          </div>
        )}
      </div>

      {/* MOBILE STICKY BOTTOM TOP-3 DOCK (390px) */}
      {allEntries.length > 0 && (
        <div
          ref={unsealMobileWrapRef}
          className="mobile-ballot-dock"
          data-editing-sealed={isEditingSealed ? "true" : "false"}
          aria-label="Sticky Top-3 Ballot Dock"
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

          {hadSavedBallot && isEditingSealed && (
            <div className="mobile-dock-edit-bar">
              <span>🔓 Unsealed — edit picks &amp; re-seal</span>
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
              marginBottom: 8,
            }}
          >
            {(["1", "2", "3"] as const).map((slotKey) => {
              const rankNum = Number(slotKey) as 1 | 2 | 3;
              const rankLabel = rankLabelText(rankNum).toUpperCase();
              const item = draft[slotKey] ? entryById.get(draft[slotKey]!) : null;
              const accentHex = rankAccentHex(rankNum);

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
                    gap: 5,
                    width: "100%",
                    minWidth: 0,
                    padding: item ? "4px 6px" : "6px 8px",
                    minHeight: 48,
                    borderRadius: 2,
                    overflow: "hidden",
                    textAlign: "left",
                    backgroundColor: item ? "var(--bb-surface-deep)" : "var(--bb-bg)",
                    border: item
                      ? `1px solid ${accentHex}`
                      : "1px dashed var(--bb-border)",
                  }}
                >
                  {item ? (
                    <>
                      <img
                        src={item.artCropUrl}
                        alt={item.commanderName}
                        style={{
                          width: 26,
                          height: 34,
                          borderRadius: 2,
                          objectFit: "cover",
                          border: `1px solid ${accentHex}`,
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
                              fontSize: "0.6rem",
                              lineHeight: 1.1,
                              whiteSpace: "nowrap",
                              color: accentHex,
                            }}
                          >
                            {rankLabel}
                          </span>
                          <span aria-hidden="true" className="mobile-dock-remove">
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
                          fontSize: "0.68rem",
                          whiteSpace: "nowrap",
                          color: accentHex,
                        }}
                      >
                        {rankLabel}
                      </span>
                      <span
                        style={{
                          fontSize: "0.64rem",
                          color: "var(--bb-ink-muted)",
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
            <div className="ballot-cta-row">
              <button
                type="button"
                onClick={(e) => void handleSaveBallot(e)}
                disabled={!canSubmitBallot}
                className="bb-btn-primary ballot-cta-primary"
                style={{ minHeight: 44 }}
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
                className="btn-unseal-arcade"
                data-active={unsealConfirmOpen ? "true" : "false"}
                style={{ minHeight: 44 }}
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
              className="bb-btn-primary"
              style={{ width: "100%", minHeight: 44 }}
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
        Unlock your Top 3 to edit and re-seal, or withdraw your ballot from this
        category completely.
      </p>

      <div className="unseal-popover-actions">
        <button
          type="button"
          onClick={onEditAndReseal}
          disabled={withdrawing}
          className="unseal-popover-edit-btn"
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
                🧂 {viewerUpvoteCount}
              </span>
            ) : null}
          </span>
        </label>

        <button
          type="button"
          onClick={onWithdraw}
          disabled={withdrawing}
          className="unseal-popover-withdraw-btn"
          data-testid="unseal-withdraw-btn"
        >
          {withdrawing ? "WITHDRAWING..." : "🔓 Withdraw ballot"}
        </button>
      </div>
    </div>
  );
}

function PodiumColumn({
  standing,
  place,
  onInspect,
}: {
  standing?: AwardStandingDTO;
  place: 1 | 2 | 3;
  onInspect: (entry: AwardStandingDTO["entry"]) => void;
}) {
  const height = place === 1 ? 104 : place === 2 ? 86 : 74;
  const cardWidth = place === 1 ? 156 : 128;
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
        <div style={{ marginBottom: 10 }}>
          <CommanderCard3D
            commanderName={standing.entry.commanderName}
            deckName={standing.entry.deckName}
            artCropUrl={standing.entry.artCropUrl}
            colors={standing.entry.colors}
            setCode={standing.entry.setCode}
            podiumRank={place}
            portrait
            width={cardWidth}
            onClick={() => onInspect(standing.entry)}
          />
        </div>
      ) : (
        <div
          style={{
            width: cardWidth,
            aspectRatio: "63 / 84",
            marginBottom: 10,
            borderRadius: 2,
            border: "1px dashed var(--bb-border)",
            backgroundColor: "var(--bb-surface)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "var(--bb-ink-muted)",
            fontSize: "0.75rem",
            textAlign: "center",
            padding: 8,
          }}
        >
          Locked Slot
        </div>
      )}

      <div className={blockClass} style={{ width: "100%", minHeight: height }}>
        <div className="podium-rank-tag">{label}</div>
        {standing && (
          <div className="podium-nameplate">
            <div
              style={{
                fontSize: "0.78rem",
                fontWeight: 700,
                color: "var(--bb-ink)",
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
                color: "var(--bb-lime)",
                fontWeight: 700,
                marginTop: 2,
              }}
            >
              {standing.totalScore} PTS · 🧂 {standing.upvoteCount}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
