"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { COPY, POLL_INTERVAL_MS } from "@/lib/constants";
import type {
  AwardResultsResponse,
  AwardStandingDTO,
  BallotRanks,
} from "@/lib/types";
import { useGala } from "./GalaContext";
import { CommanderCard3D } from "./CommanderCard3D";
import { fireBallotConfetti } from "./SnowTinselCanvas";
import { AwardCategoryIcon, DecoDivider, LaurelCrest } from "./Ornaments";

const EMPTY_BALLOT: BallotRanks = { "1": null, "2": null, "3": null };

function sameBallot(a: BallotRanks, b: BallotRanks): boolean {
  return a["1"] === b["1"] && a["2"] === b["2"] && a["3"] === b["3"];
}

function filledCount(b: BallotRanks): number {
  return Number(Boolean(b["1"])) + Number(Boolean(b["2"])) + Number(Boolean(b["3"]));
}

export function AwardStageClient({ awardId }: { awardId: string }) {
  const {
    actorId,
    actor,
    addToast,
    openProfilePicker,
    openNominateModal,
    inspectEntry,
    refreshBootstrap,
  } = useGala();

  const [data, setData] = useState<AwardResultsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [draft, setDraft] = useState<BallotRanks>(EMPTY_BALLOT);
  const [savedBallot, setSavedBallot] = useState<BallotRanks>(EMPTY_BALLOT);
  const [savingBallot, setSavingBallot] = useState(false);
  const [upvotingIds, setUpvotingIds] = useState<Record<string, boolean>>({});
  const [poppingHeartId, setPoppingHeartId] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<"score" | "name" | "owner">("score");
  const [searchText, setSearchText] = useState("");
  const [mobileLeadersOpen, setMobileLeadersOpen] = useState(false);
  const [dragRank, setDragRank] = useState<"1" | "2" | "3" | null>(null);

  const isDirtyRef = useRef(false);
  const isDirty = !sameBallot(draft, savedBallot);
  isDirtyRef.current = isDirty;

  const fetchResults = useCallback(
    async (syncDraft = false) => {
      try {
        const url = actorId
          ? `/api/awards/${encodeURIComponent(awardId)}/results?viewerId=${encodeURIComponent(actorId)}`
          : `/api/awards/${encodeURIComponent(awardId)}/results`;
        const res = await fetch(url, { cache: "no-store" });
        if (res.status === 404) {
          setNotFound(true);
          return;
        }
        if (!res.ok) return;
        const json = (await res.json()) as AwardResultsResponse;
        setData(json);
        setSavedBallot(json.viewerBallot);
        if (syncDraft || !isDirtyRef.current) {
          setDraft(json.viewerBallot);
        }
      } catch (err) {
        console.error("Failed to fetch award results:", err);
      } finally {
        setLoading(false);
      }
    },
    [awardId, actorId]
  );

  useEffect(() => {
    setLoading(true);
    setNotFound(false);
    void fetchResults(true);
  }, [fetchResults]);

  // Poll every 6s while tab visible
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        void fetchResults(false);
      }
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [fetchResults]);

  const standings = data?.standings ?? [];
  const entryById = useMemo(() => {
    const map = new Map<string, AwardStandingDTO>();
    for (const s of standings) map.set(s.entry.id, s);
    return map;
  }, [standings]);

  const isChristmasTree = Boolean(
    data?.award.title.toLowerCase().includes("christmas tree")
  );

  const filteredStandings = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    const list = standings.filter((s) => {
      if (!q) return true;
      return (
        s.entry.commanderName.toLowerCase().includes(q) ||
        s.entry.deckName.toLowerCase().includes(q) ||
        s.owner.name.toLowerCase().includes(q) ||
        s.entry.tagline.toLowerCase().includes(q)
      );
    });
    if (sortBy === "name") {
      return [...list].sort((a, b) =>
        (a.entry.deckName || a.entry.commanderName).localeCompare(
          b.entry.deckName || b.entry.commanderName
        )
      );
    }
    if (sortBy === "owner") {
      return [...list].sort((a, b) => a.owner.name.localeCompare(b.owner.name));
    }
    return list;
  }, [standings, searchText, sortBy]);

  const top3 = standings.slice(0, 3);
  const maxScore = Math.max(1, standings[0]?.totalScore ?? 1);

  const getDraftRank = (entryId: string): 1 | 2 | 3 | null => {
    if (draft["1"] === entryId) return 1;
    if (draft["2"] === entryId) return 2;
    if (draft["3"] === entryId) return 3;
    return null;
  };

  const assignRank = (entryId: string, rank: 1 | 2 | 3) => {
    if (!actorId) {
      openProfilePicker();
      addToast("Sign in with your guest badge to fill out your ballot.", "audit");
      return;
    }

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
      openProfilePicker();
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

  const handleToggleUpvote = async (item: AwardStandingDTO) => {
    if (!actorId) {
      openProfilePicker();
      addToast("Check in with your guest badge before applauding a deck.", "audit");
      return;
    }

    const entryId = item.entry.id;
    if (upvotingIds[entryId]) return;

    const currentlyUpvoted = item.viewerUpvoted;
    const prevData = data;

    // Optimistic UI update
    setUpvotingIds((prev) => ({ ...prev, [entryId]: true }));
    if (!currentlyUpvoted) {
      setPoppingHeartId(entryId);
      window.setTimeout(() => setPoppingHeartId(null), 320);
    }

    setData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        standings: prev.standings.map((s) => {
          if (s.entry.id !== entryId) return s;
          const delta = currentlyUpvoted ? -1 : 1;
          return {
            ...s,
            viewerUpvoted: !currentlyUpvoted,
            upvoteCount: Math.max(0, s.upvoteCount + delta),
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
        // Rollback optimistic change on 409 or error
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
          `Standing ovation of boos recorded for ${item.entry.deckName || item.entry.commanderName}.`,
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
    : draftFilled === 0 && hadSavedBallot
      ? "CLEAR MY BALLOT"
      : hadSavedBallot && !isDirty
        ? "BALLOT SEALED ✓"
        : hadSavedBallot
          ? `AMEND MY TESTIMONY (${draftFilled}/3)`
          : draftFilled === 3
            ? "SEAL & CAST OFFICIAL BALLOT"
            : `SEAL BALLOT (${draftFilled}/3 SLOTS)`;

  const canSubmitBallot =
    !savingBallot &&
    (isDirty || (draftFilled > 0 && !hadSavedBallot)) &&
    (draftFilled > 0 || hadSavedBallot);

  return (
    <div className="award-stage-body">
      {/* UPPER THEATRICAL STAGE */}
      <section className="stage-hero" style={{ padding: "32px 0 40px" }}>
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
              gap: 12,
              marginBottom: 14,
            }}
          >
            {data?.prevAwardId ? (
              <Link
                href={`/awards/${data.prevAwardId}`}
                className="btn-velvet-ghost"
                style={{ padding: "6px 12px", fontSize: "0.7rem" }}
              >
                ← PREV
              </Link>
            ) : (
              <span />
            )}

            <span
              className="font-display tabular-nums"
              style={{
                fontSize: "0.75rem",
                color: "var(--gold-champagne)",
                letterSpacing: "0.16em",
              }}
            >
              CATEGORY {data?.awardIndex ?? "—"} OF {data?.totalAwards ?? 10}
            </span>

            {data?.nextAwardId ? (
              <Link
                href={`/awards/${data.nextAwardId}`}
                className="btn-velvet-ghost"
                style={{ padding: "6px 12px", fontSize: "0.7rem" }}
              >
                NEXT →
              </Link>
            ) : (
              <span />
            )}
          </div>

          {/* Award Title & Citation */}
          <div style={{ textAlign: "center", marginBottom: 24 }}>
            <LaurelCrest size={54}>
              <AwardCategoryIcon sortOrder={data?.award.sortOrder ?? 1} size={24} />
            </LaurelCrest>

            <h1
              className="font-display text-gold-foil"
              style={{
                margin: "8px auto 8px",
                fontSize: "var(--text-stage-h1)",
                fontWeight: 800,
                maxWidth: 880,
                lineHeight: 1.14,
              }}
            >
              {data?.award.title ?? "Loading Stage..."}
            </h1>
            <p
              className="font-editorial"
              style={{
                margin: "0 auto 18px",
                maxWidth: 620,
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

          {/* TOP-3 LIVE PODIUM PREVIEW */}
          {top3.length > 0 && (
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
            </div>
          )}
        </div>
      </section>

      {/* LOWER TWO-COLUMN SPLIT: NOMINEES + STICKY BALLOT */}
      <div className="gala-container" style={{ paddingTop: 30 }}>
        {loading && standings.length === 0 ? (
          <div className="jankies-plaque" style={{ padding: 40, textAlign: "center" }}>
            <span className="font-display" style={{ color: "var(--gold-champagne)" }}>
              OPENING THE VELVET CURTAINS...
            </span>
          </div>
        ) : standings.length === 0 ? (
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
                    OFFICIAL NOMINEES ({standings.length})
                  </h2>
                  <p style={{ margin: "2px 0 0", fontSize: "0.8rem", color: "var(--ink-muted)" }}>
                    Rank your Top 3 (3/2/1 pts) and applaud any other menace (+1 pt ♥).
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
                    aria-label="Sort nominees"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as "score" | "name" | "owner")}
                    className="gala-select"
                    style={{ width: 140, padding: "7px 10px", fontSize: "0.82rem" }}
                  >
                    <option value="score" style={{ background: "#1a080b" }}>
                      Sort: Live Rank
                    </option>
                    <option value="name" style={{ background: "#1a080b" }}>
                      Sort: Deck Name
                    </option>
                    <option value="owner" style={{ background: "#1a080b" }}>
                      Sort: Pilot
                    </option>
                  </select>
                </div>
              </div>

              <div className="nominees-grid">
                {filteredStandings.map((item) => {
                  const draftRank = getDraftRank(item.entry.id);
                  const isOwnDeck = Boolean(actorId && item.owner.id === actorId);
                  const upvoteLockedBySavedRank = item.viewerRank !== null;

                  return (
                    <motion.div
                      key={item.entry.id}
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
                        <div style={{ marginBottom: 12 }}>
                          <CommanderCard3D
                            commanderName={item.entry.commanderName}
                            deckName={item.entry.deckName}
                            artCropUrl={item.entry.artCropUrl}
                            colors={item.entry.colors}
                            setCode={item.entry.setCode}
                            podiumRank={draftRank ?? undefined}
                            extraBling={isChristmasTree}
                            onClick={() => inspectEntry(item.entry)}
                          />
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
                                  backgroundColor: item.owner.color,
                                  color: item.owner.color,
                                }}
                              />
                              {item.owner.name}
                              {isOwnDeck ? " (YOU)" : ""}
                            </span>
                            <span
                              className="tabular-nums"
                              style={{
                                fontSize: "0.78rem",
                                fontWeight: 700,
                                color: "var(--gold-champagne)",
                              }}
                              title="Total points (Podium pts + Upvotes)"
                            >
                              {item.totalScore} pts
                            </span>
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
                            {item.entry.deckName || item.entry.commanderName}
                          </h3>

                          {item.entry.tagline && (
                            <p
                              style={{
                                margin: "0 0 8px",
                                fontSize: "0.8rem",
                                fontStyle: "italic",
                                color: "var(--ink-linen)",
                                lineHeight: 1.35,
                              }}
                            >
                              &ldquo;{item.entry.tagline}&rdquo;
                            </p>
                          )}

                          <div
                            className="tabular-nums"
                            style={{
                              fontSize: "0.72rem",
                              color: "var(--ink-muted)",
                              marginBottom: 10,
                            }}
                          >
                            🥇{item.rank1Count} 🥈{item.rank2Count} 🥉{item.rank3Count} · ♥
                            {item.upvoteCount}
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
                            data-active={item.viewerUpvoted ? "true" : "false"}
                            data-pop={poppingHeartId === item.entry.id ? "true" : "false"}
                            disabled={Boolean(upvotingIds[item.entry.id])}
                            title={
                              upvoteLockedBySavedRank
                                ? "Currently on your saved Top 3 podium"
                                : "Applaud this monstrosity (+1 pt)"
                            }
                            aria-label={`Applaud ${item.entry.deckName || item.entry.commanderName}`}
                            onClick={() => void handleToggleUpvote(item)}
                          >
                            <span>♥</span>
                            <span>{item.upvoteCount}</span>
                          </button>

                          <div style={{ display: "flex", gap: 5 }}>
                            {([1, 2, 3] as const).map((rank) => (
                              <button
                                key={rank}
                                type="button"
                                className="rank-pill"
                                data-active={draftRank === rank ? "true" : "false"}
                                aria-pressed={draftRank === rank}
                                onClick={() => assignRank(item.entry.id, rank)}
                              >
                                #{rank}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* MOBILE HORIZONTAL-SPLIT CARD LAYOUT (ref-03-mobile-ballot.png) */}
                      <div className="nominee-card-mobile">
                        <div style={{ width: 76, flexShrink: 0 }}>
                          <CommanderCard3D
                            commanderName={item.entry.commanderName}
                            deckName={item.entry.deckName}
                            artCropUrl={item.entry.artCropUrl}
                            colors={item.entry.colors}
                            setCode={item.entry.setCode}
                            podiumRank={draftRank ?? undefined}
                            extraBling={isChristmasTree}
                            compact
                            width={76}
                            onClick={() => inspectEntry(item.entry)}
                          />
                        </div>

                        <div style={{ flex: 1, minWidth: 0 }}>
                          <h3
                            className="font-editorial"
                            style={{
                              margin: "0 0 4px",
                              fontSize: "1.02rem",
                              color: "var(--ink-ivory)",
                              lineHeight: 1.2,
                            }}
                          >
                            {item.entry.deckName || item.entry.commanderName}
                          </h3>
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
                                  backgroundColor: item.owner.color,
                                  color: item.owner.color,
                                }}
                              />
                              PILOT: {item.owner.name}
                            </span>
                            <span
                              className="tabular-nums"
                              style={{
                                fontSize: "0.76rem",
                                fontWeight: 700,
                                color: "var(--gold-champagne)",
                              }}
                            >
                              {item.totalScore} pts
                            </span>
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
                              data-active={item.viewerUpvoted ? "true" : "false"}
                              data-pop={poppingHeartId === item.entry.id ? "true" : "false"}
                              disabled={Boolean(upvotingIds[item.entry.id])}
                              onClick={() => void handleToggleUpvote(item)}
                            >
                              <span>♥</span>
                              <span>{item.upvoteCount}</span>
                            </button>

                            {([1, 2, 3] as const).map((rank) => (
                              <button
                                key={rank}
                                type="button"
                                className="rank-pill"
                                data-active={draftRank === rank ? "true" : "false"}
                                aria-pressed={draftRank === rank}
                                onClick={() => assignRank(item.entry.id, rank)}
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
                <div className="jankies-plaque" style={{ padding: "18px 18px 10px" }}>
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
                                      style={{ width: `${s.totalScore > 0 ? Math.max(8, pct) : 0}%` }}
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
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: STICKY DESKTOP BALLOT PANEL */}
            <aside
              className="desktop-ballot-col"
              aria-label="Your Official Ballot"
              style={{ position: "sticky", top: 112 }}
            >
              <div className="jankies-plaque" style={{ padding: "22px 20px 20px" }}>
                <div style={{ textAlign: "center", marginBottom: 14 }}>
                  <h2
                    className="font-display text-gold-foil"
                    style={{ margin: 0, fontSize: "1.22rem", fontWeight: 800 }}
                  >
                    YOUR BALLOT
                  </h2>
                  <div
                    className="font-script"
                    style={{
                      fontSize: "1.45rem",
                      color: "var(--gold-champagne)",
                      marginTop: 2,
                    }}
                  >
                    Ranked Choice • Top 3
                  </div>
                  {actor && (
                    <div
                      style={{
                        marginTop: 6,
                        fontSize: "0.74rem",
                        color: "var(--ink-muted)",
                      }}
                    >
                      Voting as <strong style={{ color: actor.color }}>{actor.name}</strong>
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
                              src={item.entry.artCropUrl}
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
                                {item.entry.deckName || item.entry.commanderName}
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

                <button
                  type="button"
                  onClick={(e) => void handleSaveBallot(e)}
                  disabled={!canSubmitBallot}
                  className="btn-gold-foil"
                  style={{ width: "100%" }}
                >
                  {sealCtaLabel}
                </button>

                {isDirty && (
                  <button
                    type="button"
                    onClick={() => setDraft(savedBallot)}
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
                    Discard unsaved changes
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
      {standings.length > 0 && (
        <div className="mobile-ballot-dock" aria-label="Sticky Ballot Dock">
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

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
              gap: 8,
              marginBottom: 10,
            }}
          >
            {(["1", "2", "3"] as const).map((slotKey) => {
              const rankLabel = slotKey === "1" ? "1ST" : slotKey === "2" ? "2ND" : "3RD";
              const item = draft[slotKey] ? entryById.get(draft[slotKey]!) : null;
              return (
                <button
                  key={slotKey}
                  type="button"
                  onClick={() => {
                    if (item) removeSlot(slotKey);
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 6,
                    padding: "6px 8px",
                    minHeight: 46,
                    borderRadius: 5,
                    background: item
                      ? "rgba(56, 10, 19, 0.92)"
                      : "rgba(20, 9, 11, 0.72)",
                    border: item
                      ? "1px solid var(--gold-border-strong)"
                      : "1px dashed rgba(201,162,39,0.45)",
                  }}
                >
                  <span
                    className="font-display"
                    style={{
                      fontSize: "0.72rem",
                      fontWeight: 800,
                      color:
                        slotKey === "1"
                          ? "var(--gold-champagne)"
                          : slotKey === "2"
                            ? "var(--accent-silver)"
                            : "var(--accent-bronze)",
                    }}
                  >
                    {rankLabel}
                  </span>
                  {item ? (
                    <img
                      src={item.entry.artCropUrl}
                      alt={item.entry.commanderName}
                      style={{
                        width: 30,
                        height: 36,
                        borderRadius: 4,
                        objectFit: "cover",
                        border: "1px solid var(--gold-primary)",
                      }}
                    />
                  ) : (
                    <span style={{ fontSize: "0.66rem", color: "var(--ink-muted)" }}>
                      + ADD
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={(e) => void handleSaveBallot(e)}
            disabled={!canSubmitBallot}
            className="btn-gold-foil"
            style={{ width: "100%", minHeight: 48 }}
          >
            {sealCtaLabel}
          </button>
        </div>
      )}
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
          }}
        >
          Open Slot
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
