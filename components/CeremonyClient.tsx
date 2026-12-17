"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { AWARD_REVEAL_THRESHOLD, POLL_INTERVAL_MS } from "@/lib/constants";
import type {
  AwardStandingDTO,
  CeremonyResponse,
  EntryDTO,
  OverallStandingDTO,
} from "@/lib/types";
import { useGala } from "./GalaContext";
import { AwardHeroBanner } from "./AwardHeroBanner";
import { CommanderCard3D } from "./CommanderCard3D";
import { ScrollableTabStrip } from "./ScrollableTabStrip";
import { fireBallotConfetti } from "./SnowTinselCanvas";
import {
  DecoDivider,
  JankyChaliceTrophy,
  LaurelCrest,
  SealedEnvelopeState,
  SealedMoreNote,
} from "./Ornaments";

type TabId = "overall" | string;

interface UnifiedStanding {
  entry: EntryDTO;
  owner: { id: string; name: string; color: string };
  rank1Count: number;
  podiumPoints: number;
  upvoteCount: number;
  totalScore: number;
  extraMeta?: string;
}

export function CeremonyClient() {
  const { actorId, bootstrap, inspectEntry, openNominateModal } = useGala();
  const [data, setData] = useState<CeremonyResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabId>("overall");
  const [revealMode, setRevealMode] = useState(false);
  // 0 = all masked, 1 = 3rd unveiled, 2 = 2nd unveiled, 3 = 1st unveiled
  const [revealStep, setRevealStep] = useState<number>(3);

  const fetchCeremony = useCallback(async () => {
    try {
      const url = actorId
        ? `/api/ceremony?viewerId=${encodeURIComponent(actorId)}`
        : "/api/ceremony";
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as CeremonyResponse;
      setData(json);
    } catch (err) {
      console.error("Failed to load ceremony data:", err);
    } finally {
      setLoading(false);
    }
  }, [actorId]);

  useEffect(() => {
    void fetchCeremony();
  }, [fetchCeremony]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        void fetchCeremony();
      }
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [fetchCeremony]);

  const activeBoard = useMemo(() => {
    if (!data || activeTab === "overall") return null;
    return data.awards.find((a) => a.award.id === activeTab) ?? null;
  }, [data, activeTab]);

  const viewerVotedAwardIds = useMemo(
    () => new Set(bootstrap?.viewerVotedAwardIds ?? []),
    [bootstrap?.viewerVotedAwardIds]
  );

  const activeBoardViewerSealed = Boolean(
    activeBoard &&
      (activeBoard.viewerVoted ?? viewerVotedAwardIds.has(activeBoard.award.id))
  );

  const unifiedStandings: UnifiedStanding[] = useMemo(() => {
    if (!data) return [];
    if (activeTab === "overall") {
      return data.overallStandings.map((s: OverallStandingDTO) => ({
        entry: s.entry,
        owner: s.owner,
        rank1Count: s.rank1Count,
        podiumPoints: s.podiumPoints,
        upvoteCount: s.upvoteCount,
        totalScore: s.totalScore,
        extraMeta:
          s.leadingAwardsCount > 0
            ? `Leads ${s.leadingAwardsCount} ${s.leadingAwardsCount === 1 ? "award" : "awards"}`
            : undefined,
      }));
    }
    return (activeBoard?.standings ?? []).map((s: AwardStandingDTO) => ({
      entry: s.entry,
      owner: s.owner,
      rank1Count: s.rank1Count,
      podiumPoints: s.podiumPoints,
      upvoteCount: s.upvoteCount,
      totalScore: s.totalScore,
    }));
  }, [data, activeTab, activeBoard]);

  const title =
    activeTab === "overall"
      ? "DECK OF THE YEAR — GRAND PRIX"
      : activeBoard?.award.title ?? "LIVE CEREMONY";

  const citation =
    activeTab === "overall"
      ? "Combined glory across all 10 official categories — podium points plus table salt."
      : activeBoard?.award.citation ?? "";

  const isChristmasTree = Boolean(
    activeBoard?.award.title.toLowerCase().includes("christmas tree")
  );

  const activeSealedCount =
    activeTab === "overall"
      ? (data?.overallSealedCount ?? 0)
      : (activeBoard?.sealedCount ?? 0);
  const revealThreshold = data?.revealThreshold ?? AWARD_REVEAL_THRESHOLD;
  const totalEntries = data?.totalEntries ?? 0;

  const top3 = unifiedStandings.slice(0, 3);
  const maxScore = Math.max(1, unifiedStandings[0]?.totalScore ?? 1);

  const handleToggleRevealMode = () => {
    if (revealMode) {
      setRevealMode(false);
      setRevealStep(3);
    } else {
      setRevealMode(true);
      setRevealStep(0);
    }
  };

  const handleSelectTab = (tab: TabId) => {
    setActiveTab(tab);
    if (revealMode) {
      setRevealStep(0);
    }
  };

  const handleUnveilNext = (e: React.MouseEvent<HTMLButtonElement>) => {
    const next = Math.min(3, revealStep + 1);
    setRevealStep(next);
    if (next === 3) {
      fireBallotConfetti(e.clientX, e.clientY);
    }
  };

  const isPlaceVisible = (place: 1 | 2 | 3) => {
    if (!revealMode) return true;
    if (place === 3) return revealStep >= 1;
    if (place === 2) return revealStep >= 2;
    return revealStep >= 3;
  };

  const unveilLabel =
    revealStep === 0
      ? "UNVEIL 3RD PLACE ENVELOPE"
      : revealStep === 1
        ? "UNVEIL 2ND PLACE ENVELOPE"
        : revealStep === 2
          ? "DIM LIGHTS & UNVEIL THE WINNER"
          : "ALL WINNERS UNVEILED ✦";

  return (
    <div>
      {/* CATEGORY SWITCHER RIBBON */}
      <div
        style={{
          background: "rgba(20, 9, 11, 0.85)",
          borderBottom: "1px solid var(--gold-border-subtle)",
          padding: "12px 0 8px",
        }}
      >
        <div className="gala-container">
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              marginBottom: 8,
            }}
          >
            <div
              className="tabular-nums"
              style={{
                fontSize: "0.75rem",
                letterSpacing: "0.1em",
                textTransform: "uppercase",
                color: "var(--ink-linen)",
              }}
            >
              <span style={{ color: "var(--accent-holly-light)", marginRight: 6 }}>●</span>
              LIVE CEREMONY •{" "}
              <strong style={{ color: "var(--gold-champagne)" }}>
                {data?.activeVoters ?? 0} OF {data?.totalMembers ?? 0}
              </strong>{" "}
              GUESTS VOTED •{" "}
              <strong style={{ color: "var(--gold-champagne)" }}>
                {data?.totalEnvelopesSealed ?? 0}
              </strong>{" "}
              BALLOTS SEALED
            </div>

            <div className="ceremony-ballot-actions">
              <button
                type="button"
                onClick={handleToggleRevealMode}
                className={revealMode ? "btn-gold-foil" : "btn-velvet-ghost"}
                style={{ padding: "6px 14px", fontSize: "0.72rem" }}
              >
                {revealMode ? "✦ REVEAL MODE: ON" : "✦ DRAMATIC REVEAL MODE"}
              </button>
              {activeBoard &&
                (activeBoardViewerSealed ? (
                  <>
                    <span className="badge-sealed">✓ YOUR BALLOT SEALED</span>
                    <Link
                      href={`/awards/${activeBoard.award.id}?unseal=1`}
                      className="btn-unseal-velvet"
                      style={{ padding: "6px 12px", fontSize: "0.72rem" }}
                    >
                      🔓 UNSEAL BALLOT
                    </Link>
                  </>
                ) : (
                  <Link
                    href={`/awards/${activeBoard.award.id}`}
                    className="btn-velvet-ghost"
                    style={{ padding: "6px 12px", fontSize: "0.72rem" }}
                  >
                    VOTE IN THIS CATEGORY →
                  </Link>
                ))}
            </div>
          </div>

          <ScrollableTabStrip
            activeKey={activeTab}
            itemCount={(data?.awards ?? []).length + 1}
            role="tablist"
            ariaLabel="Ceremony Categories"
            trackClassName="ceremony-tabs"
            hintLabel="Scroll categories"
            prevLabel="Scroll categories left"
            nextLabel="Scroll categories right"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "overall"}
              data-active={activeTab === "overall" ? "true" : "false"}
              onClick={() => handleSelectTab("overall")}
              className="ceremony-tab"
            >
              ★ GRAND PRIX (OVERALL)
            </button>
            {(data?.awards ?? []).map((board, idx) => (
              <button
                key={board.award.id}
                type="button"
                role="tab"
                aria-selected={activeTab === board.award.id}
                data-active={activeTab === board.award.id ? "true" : "false"}
                onClick={() => handleSelectTab(board.award.id)}
                className="ceremony-tab"
              >
                {idx + 1}. {board.award.title}
              </button>
            ))}
          </ScrollableTabStrip>
        </div>
      </div>

      {/* CENTERPIECE PODIUM THEATER (ref-04-ceremony-leaderboard.png) */}
      <section className="stage-hero" style={{ padding: "40px 0 50px" }}>
        <div className="spotlight-cone-left" aria-hidden="true" />
        <div className="spotlight-cone-right" aria-hidden="true" />
        <div
          className="deco-sunburst"
          aria-hidden="true"
          style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
        />

        <div className="gala-container" style={{ position: "relative", zIndex: 3 }}>
          <div style={{ textAlign: "center", marginBottom: 30 }}>
            {activeBoard ? (
              <AwardHeroBanner
                sortOrder={activeBoard.award.sortOrder}
                title={activeBoard.award.title}
                priority
                variant="ceremony"
              />
            ) : (
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 14,
                  marginBottom: 6,
                }}
              >
                <LaurelCrest size={56}>
                  <JankyChaliceTrophy size={34} />
                </LaurelCrest>
              </div>
            )}

            <div
              className="font-script"
              style={{
                fontSize: "clamp(1.6rem, 2.5vw, 2.25rem)",
                color: "var(--gold-champagne)",
              }}
            >
              And the Janky goes to...
            </div>

            <h1
              className="font-marquee text-gold-foil"
              style={{
                margin: "4px auto 8px",
                fontSize: "var(--text-stage-h1)",
                fontWeight: 900,
                maxWidth: 920,
              }}
            >
              {title}
            </h1>
            <p
              className="font-editorial"
              style={{
                margin: "0 auto",
                maxWidth: 620,
                fontStyle: "italic",
                fontSize: "var(--text-subtitle)",
                color: "var(--ink-linen)",
              }}
            >
              {citation}
            </p>

            {revealMode && top3.length > 0 && (
              <div style={{ marginTop: 18 }}>
                <button
                  type="button"
                  onClick={handleUnveilNext}
                  disabled={revealStep >= 3}
                  className="btn-gold-foil"
                >
                  {unveilLabel}
                </button>
              </div>
            )}
          </div>

          {loading && unifiedStandings.length === 0 ? (
            <div style={{ textAlign: "center", padding: 36, color: "var(--gold-champagne)" }}>
              POLISHING THE CHALICE...
            </div>
          ) : unifiedStandings.length === 0 ? (
            totalEntries === 0 ? (
              <div
                className="jankies-plaque"
                style={{ maxWidth: 540, margin: "0 auto", padding: 32, textAlign: "center" }}
              >
                <div
                  className="font-script"
                  style={{ fontSize: "1.7rem", color: "var(--gold-champagne)" }}
                >
                  The Velvet Rope Awaits
                </div>
                <p style={{ color: "var(--ink-linen)", margin: "8px 0 18px" }}>
                  No commanders have been nominated yet. Indict a deck to kick off the ceremony!
                </p>
                <button
                  type="button"
                  onClick={() => openNominateModal(() => void fetchCeremony())}
                  className="btn-gold-foil"
                >
                  + NOMINATE A COMMANDER
                </button>
              </div>
            ) : (
              <SealedEnvelopeState
                sealedCount={activeSealedCount}
                revealThreshold={revealThreshold}
                action={
                  activeBoard ? (
                    activeBoardViewerSealed ? (
                      <Link
                        href={`/awards/${activeBoard.award.id}?unseal=1`}
                        className="btn-unseal-velvet"
                        style={{ padding: "10px 18px" }}
                      >
                        🔓 UNSEAL OR EDIT YOUR BALLOT →
                      </Link>
                    ) : (
                      <Link
                        href={`/awards/${activeBoard.award.id}`}
                        className="btn-gold-foil"
                        style={{ padding: "10px 18px" }}
                      >
                        CAST YOUR BALLOT IN THIS CATEGORY →
                      </Link>
                    )
                  ) : (
                    <Link
                      href="/"
                      className="btn-gold-foil"
                      style={{ padding: "10px 18px" }}
                    >
                      CAST YOUR BALLOTS →
                    </Link>
                  )
                }
              />
            )
          ) : (
            <div>
              <div className="podium-trio">
                <CeremonyPodiumCard
                  standing={top3[1]}
                  place={2}
                  revealed={isPlaceVisible(2)}
                  extraBling={isChristmasTree}
                  onInspect={inspectEntry}
                />
                <CeremonyPodiumCard
                  standing={top3[0]}
                  place={1}
                  revealed={isPlaceVisible(1)}
                  extraBling={isChristmasTree}
                  onInspect={inspectEntry}
                />
                <CeremonyPodiumCard
                  standing={top3[2]}
                  place={3}
                  revealed={isPlaceVisible(3)}
                  extraBling={isChristmasTree}
                  onInspect={inspectEntry}
                />
              </div>
              <div style={{ maxWidth: 620, margin: "14px auto 0" }}>
                <SealedMoreNote
                  sealedCount={activeSealedCount}
                  revealThreshold={revealThreshold}
                />
              </div>
            </div>
          )}
        </div>
      </section>

      {/* OFFICIAL ACADEMY STANDINGS LEDGER */}
      {unifiedStandings.length > 0 && (
        <div className="gala-container" style={{ paddingTop: 32 }}>
          <div className="jankies-plaque" style={{ padding: "24px 22px 16px" }}>
            <div style={{ textAlign: "center", marginBottom: 14 }}>
              <h2
                className="font-display text-gold-foil"
                style={{ margin: 0, fontSize: "1.35rem", fontWeight: 800 }}
              >
                OFFICIAL ACADEMY STANDINGS
              </h2>
              <p style={{ margin: "4px 0 0", fontSize: "0.82rem", color: "var(--ink-muted)" }}>
                Live tallies — tie-breaks favor podium points, then heart upvotes, then earliest nomination.
              </p>
            </div>

            {revealMode && revealStep < 3 ? (
              <div
                style={{
                  padding: "28px 16px",
                  textAlign: "center",
                  color: "var(--ink-linen)",
                }}
              >
                <div
                  className="font-display"
                  style={{ color: "var(--gold-champagne)", marginBottom: 6 }}
                >
                  LEDGER PAUSED FOR DRAMATIC REVEAL
                </div>
                <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--ink-muted)" }}>
                  Unveil all three podium envelopes above (or turn off Reveal Mode) to inspect
                  the complete ledger.
                </p>
              </div>
            ) : (
              <div className="standings-table-wrap">
                <table className="standings-table">
                  <thead>
                    <tr>
                      <th>Rank</th>
                      <th>Nominated Deck &amp; Pilot</th>
                      <th>1st-Place Votes</th>
                      <th>Heart Upvotes</th>
                      <th>Total Points</th>
                    </tr>
                  </thead>
                  <tbody>
                    {unifiedStandings.map((s, idx) => {
                      const pct = Math.round((s.totalScore / maxScore) * 100);
                      return (
                        <tr key={s.entry.id}>
                          <td
                            className="font-display tabular-nums"
                            style={{
                              fontWeight: 800,
                              fontSize: "0.95rem",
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
                                gap: 12,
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
                                  width: 40,
                                  height: 40,
                                  borderRadius: 5,
                                  objectFit: "cover",
                                  border: "1px solid var(--gold-border-strong)",
                                  flexShrink: 0,
                                }}
                              />
                              <div>
                                <div
                                  style={{
                                    fontWeight: 700,
                                    color: "var(--ink-ivory)",
                                    fontSize: "0.95rem",
                                  }}
                                >
                                  {s.entry.deckName || s.entry.commanderName}
                                </div>
                                <div
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 8,
                                    marginTop: 2,
                                    fontSize: "0.78rem",
                                    color: "var(--ink-linen)",
                                  }}
                                >
                                  <span>Pilot: {s.owner.name}</span>
                                  {s.extraMeta && (
                                    <span style={{ color: "var(--accent-holly-light)" }}>
                                      • {s.extraMeta}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </button>
                          </td>
                          <td
                            className="tabular-nums"
                            style={{ color: "var(--ink-ivory)", fontSize: "0.9rem" }}
                          >
                            {s.rank1Count} {s.rank1Count === 1 ? "First" : "Firsts"}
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
                                gap: 12,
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
                                  minWidth: 64,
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
            )}
            <SealedMoreNote
              sealedCount={activeSealedCount}
              revealThreshold={revealThreshold}
            />
          </div>

          <DecoDivider label="OPEN VOTING — LIVE UPDATES EVERY 6 SECONDS" />
        </div>
      )}
    </div>
  );
}

function CeremonyPodiumCard({
  standing,
  place,
  revealed,
  extraBling,
  onInspect,
}: {
  standing?: UnifiedStanding;
  place: 1 | 2 | 3;
  revealed: boolean;
  extraBling: boolean;
  onInspect: (entry: EntryDTO) => void;
}) {
  const cardWidth =
    place === 1 ? "min(174px, 50vw)" : "min(134px, 38vw)";
  const pedestalMinHeight = place === 1 ? 132 : place === 2 ? 104 : 90;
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
        position: "relative",
      }}
    >
      {standing && revealed ? (
        <motion.div
          layout
          initial={{ opacity: 0, y: 24, scale: 0.92 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: "spring", stiffness: 300, damping: 28 }}
          style={{ marginBottom: 12, position: "relative" }}
        >
          <CommanderCard3D
            commanderName={standing.entry.commanderName}
            deckName={standing.entry.deckName}
            artCropUrl={standing.entry.artCropUrl}
            colors={standing.entry.colors}
            setCode={standing.entry.setCode}
            podiumRank={place}
            extraBling={extraBling || place === 1}
            width={cardWidth}
            onClick={() => onInspect(standing.entry)}
          />
        </motion.div>
      ) : (
        <div
          style={{
            width: cardWidth,
            aspectRatio: "63 / 88",
            marginBottom: 12,
            borderRadius: 10,
            border: "2px solid var(--gold-border-strong)",
            background:
              "radial-gradient(circle at 50% 45%, rgba(107,15,30,0.9), rgba(20,9,11,0.96))",
            boxShadow: "0 18px 34px rgba(0,0,0,0.8)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: 14,
            textAlign: "center",
          }}
        >
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: "9999px",
              background: "radial-gradient(circle, #e11d48 0%, #881337 100%)",
              border: "2px solid var(--gold-champagne)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontFamily: "var(--font-display)",
              fontSize: "0.75rem",
              fontWeight: 800,
              color: "#fbf0c4",
              marginBottom: 10,
              boxShadow: "0 0 18px rgba(225,29,72,0.5)",
            }}
          >
            {label}
          </div>
          <span
            className="font-display"
            style={{ fontSize: "0.68rem", color: "var(--gold-champagne)" }}
          >
            {standing ? "ENVELOPE SEALED" : "SEALED SLOT"}
          </span>
        </div>
      )}

      <div className={blockClass} style={{ width: "100%", minHeight: pedestalMinHeight }}>
        <div
          className="font-display"
          style={{ fontSize: place === 1 ? "1.12rem" : "0.92rem", fontWeight: 900 }}
        >
          {label} PLACE
        </div>

        {standing && revealed ? (
          <div className="podium-nameplate">
            <div
              style={{
                fontSize: "0.82rem",
                fontWeight: 700,
                color: "var(--ink-ivory)",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {standing.entry.deckName || standing.entry.commanderName}
            </div>
            <div style={{ fontSize: "0.7rem", color: "var(--ink-linen)", marginTop: 1 }}>
              Pilot: {standing.owner.name}
            </div>
            <div
              className="tabular-nums font-display"
              style={{
                marginTop: 5,
                display: "inline-block",
                padding: "2px 8px",
                borderRadius: 9999,
                background: "rgba(201,162,39,0.22)",
                border: "1px solid var(--gold-border-strong)",
                fontSize: "0.72rem",
                fontWeight: 800,
                color: "var(--gold-pale)",
              }}
            >
              {standing.totalScore} PTS • ♥ {standing.upvoteCount}
            </div>
          </div>
        ) : (
          <div className="podium-nameplate" style={{ color: "var(--ink-muted)", fontSize: "0.75rem" }}>
            {standing ? "Ready to Unveil" : "Unseals at 3 Votes"}
          </div>
        )}
      </div>
    </div>
  );
}
