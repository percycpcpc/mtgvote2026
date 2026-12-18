"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AWARD_REVEAL_THRESHOLD, POLL_INTERVAL_MS } from "@/lib/constants";
import type {
  AwardStandingDTO,
  CeremonyResponse,
  EntryDTO,
  OverallStandingDTO,
} from "@/lib/types";
import { handleScryfallImageError } from "@/lib/scryfall-urls";
import { useGala } from "./GalaContext";
import { AwardHeroBanner } from "./AwardHeroBanner";
import { CommanderCard3D } from "./CommanderCard3D";
import { ScrollableTabStrip } from "./ScrollableTabStrip";
import { fireBallotConfetti } from "./SnowTinselCanvas";
import { WinnerShareModal, type WinnerShareTarget } from "./WinnerShareModal";
import {
  BracketTrophyIcon,
  DecoDivider,
  SealedEnvelopeState,
  SealedMoreNote,
  SteppedMeter,
  getAwardAccent,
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
  const {
    bootstrap,
    boardSlug,
    routes,
    buildApiUrl,
    canWrite,
    isSeasonClosed,
    inspectEntry,
    openNominateModal,
  } = useGala();
  const [data, setData] = useState<CeremonyResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabId>("overall");
  const [revealMode, setRevealMode] = useState(false);
  const [revealStep, setRevealStep] = useState<number>(3);
  const [shareTarget, setShareTarget] = useState<WinnerShareTarget | null>(null);

  const effectiveBoardSlug =
    data?.boardSlug ?? boardSlug ?? bootstrap?.board?.slug ?? "2026-jankies";

  const fetchCeremony = useCallback(async () => {
    try {
      const url = buildApiUrl("/api/ceremony");
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as CeremonyResponse;
      setData(json);
    } catch (err) {
      console.error("Failed to load ceremony data:", err);
    } finally {
      setLoading(false);
    }
  }, [buildApiUrl]);

  useEffect(() => {
    void fetchCeremony();
  }, [fetchCeremony]);

  const seasonClosed =
    data?.seasonStatus === "CLOSED" ||
    Boolean(data?.isSnapshot) ||
    isSeasonClosed;
  const effectiveCanWrite =
    data?.writeAccess !== undefined ? data.writeAccess.canWrite : canWrite;

  // Stop polling once season is closed & crowned or board is read-only
  useEffect(() => {
    if (seasonClosed || !effectiveCanWrite) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        void fetchCeremony();
      }
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [fetchCeremony, seasonClosed, effectiveCanWrite]);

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

  const categoryCount = data?.awards.length || 11;

  const title =
    activeTab === "overall"
      ? "DECK OF THE YEAR — OVERALL"
      : activeBoard?.award.title ?? "LIVE STANDINGS";

  const citation =
    activeTab === "overall"
      ? `Combined score across all ${categoryCount} categories — podium points plus Table Salt.`
      : activeBoard?.award.citation ?? "";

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
      ? "REVEAL 3RD PLACE"
      : revealStep === 1
        ? "REVEAL 2ND PLACE"
        : revealStep === 2
          ? "REVEAL THE WINNER →"
          : "ALL WINNERS REVEALED ✓";

  const formattedClosedDate = useMemo(() => {
    const raw = data?.closedAt ?? bootstrap?.season?.closedAt ?? null;
    if (!raw) return null;
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return null;
    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  }, [data?.closedAt, bootstrap?.season?.closedAt]);

  return (
    <div>
      {seasonClosed && (
        <div
          role="status"
          data-testid="crowned-banner"
          style={{
            backgroundColor: "#142b24",
            borderBottom: "2px solid var(--bb-lime)",
            padding: "12px 0",
          }}
        >
          <div
            className="bb-container"
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <span
                className="font-display"
                style={{
                  padding: "4px 10px",
                  borderRadius: 2,
                  backgroundColor: "var(--bb-lime)",
                  color: "var(--bb-ink-dark)",
                  fontSize: "0.78rem",
                }}
              >
                👑 Crowned{formattedClosedDate ? ` · ${formattedClosedDate}` : ""}
              </span>
              <span style={{ color: "var(--bb-ink)", fontSize: "0.88rem", fontWeight: 600 }}>
                {data?.seasonTitle ?? bootstrap?.season?.title ?? "Season Final"} — Permanent Official Snapshot
              </span>
            </div>
            <Link
              href={routes.hall}
              style={{ color: "var(--bb-cyan)", fontWeight: 700, fontSize: "0.84rem" }}
            >
              {routes.isMultiTenant ? "Board Hall of Fame →" : "Hall of Jank →"}
            </Link>
          </div>
        </div>
      )}

      {/* TOP BAR + CATEGORY TABS */}
      <div
        style={{
          backgroundColor: "var(--bb-surface-deep)",
          borderBottom: "1px solid var(--bb-border)",
          padding: "12px 0 10px",
        }}
      >
        <div className="bb-container">
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              marginBottom: 10,
            }}
          >
            <div
              className="tabular-nums"
              style={{
                fontSize: "0.76rem",
                fontWeight: 700,
                letterSpacing: "0.06em",
                textTransform: "uppercase",
                color: "var(--bb-ink-soft)",
              }}
            >
              <span style={{ color: "var(--bb-lime)", marginRight: 6 }}>
                {seasonClosed ? "👑" : "●"}
              </span>
              {seasonClosed ? "OFFICIAL CROWNED RESULTS · " : "LIVE STANDINGS · "}
              <strong style={{ color: "var(--bb-cyan)" }}>
                {data?.activeVoters ?? 0} / {data?.totalMembers ?? 0}
              </strong>{" "}
              PLAYERS VOTED ·{" "}
              <strong style={{ color: "var(--bb-lime)" }}>
                {data?.totalEnvelopesSealed ?? 0}
              </strong>{" "}
              BALLOTS SEALED
            </div>

            <div className="ceremony-ballot-actions">
              <Link
                href={routes.hall}
                className="bb-btn-secondary"
                style={{ padding: "6px 12px", fontSize: "0.7rem" }}
                data-testid="ceremony-hall-link"
              >
                🏆 {routes.isMultiTenant ? "Hall of Fame" : "Hall of Jank"}
              </Link>
              {activeBoard && (
                <button
                  type="button"
                  onClick={() =>
                    setShareTarget({
                      boardSlug: effectiveBoardSlug,
                      awardId: activeBoard.award.id,
                      awardTitle: activeBoard.award.title,
                      winnerLabel: top3[0]
                        ? `${top3[0].entry.deckName || top3[0].entry.commanderName} (${top3[0].owner.name})`
                        : null,
                      seasonClosed,
                    })
                  }
                  className="bb-btn-secondary"
                  style={{
                    padding: "6px 12px",
                    fontSize: "0.7rem",
                    borderColor: "var(--bb-lime)",
                    color: "var(--bb-lime)",
                  }}
                  data-testid="ceremony-share-card-btn"
                >
                  Share Card
                </button>
              )}
              <button
                type="button"
                onClick={handleToggleRevealMode}
                className={revealMode ? "bb-btn-primary" : "bb-btn-secondary"}
                style={{ padding: "6px 12px", fontSize: "0.7rem" }}
              >
                {revealMode ? "REVEAL MODE: ON" : "DRAMATIC REVEAL"}
              </button>
              {!seasonClosed &&
                effectiveCanWrite &&
                activeBoard &&
                (activeBoardViewerSealed ? (
                  <>
                    <span className="badge-sealed">✓ SEALED</span>
                    <Link
                      href={`${routes.award(activeBoard.award.id)}?unseal=1`}
                      className="btn-unseal-arcade"
                      style={{ padding: "6px 12px", fontSize: "0.7rem" }}
                    >
                      🔓 Unseal Ballot
                    </Link>
                  </>
                ) : (
                  <Link
                    href={routes.award(activeBoard.award.id)}
                    className="bb-btn-secondary"
                    style={{ padding: "6px 12px", fontSize: "0.7rem" }}
                  >
                    Vote in this round →
                  </Link>
                ))}
            </div>
          </div>

          <ScrollableTabStrip
            activeKey={activeTab}
            itemCount={(data?.awards ?? []).length + 1}
            role="tablist"
            ariaLabel="Standings Categories"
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
              ★ OVERALL (GRAND PRIX)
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
                {String(idx + 1).padStart(2, "0")}. {board.award.title}
              </button>
            ))}
          </ScrollableTabStrip>
        </div>
      </div>

      {/* PODIUM ARENA */}
      <section className="bb-stage-banner-section" style={{ padding: "28px 0 36px" }}>
        <div className="bb-container">
          <div style={{ textAlign: "center", marginBottom: 26 }}>
            {activeBoard ? (
              <AwardHeroBanner
                sortOrder={activeBoard.award.artKey ?? activeBoard.award.sortOrder}
                title={activeBoard.award.title}
                priority
                variant="ceremony"
                accentHex={getAwardAccent((activeBoard.award.artKey ?? activeBoard.award.sortOrder) - 1).hex}
              />
            ) : (
              <div style={{ marginBottom: 8 }}>
                <BracketTrophyIcon size={54} />
              </div>
            )}

            <div className="bb-eyebrow" style={{ marginBottom: 4 }}>
              AND THE JANKY GOES TO...
            </div>

            <h1
              className="font-display bb-title-shadow"
              style={{
                margin: "0 auto 8px",
                fontSize: "var(--text-stage-h1)",
                maxWidth: 900,
              }}
            >
              {title}
            </h1>
            <p
              style={{
                margin: "0 auto",
                maxWidth: 620,
                fontSize: "var(--text-subtitle)",
                color: "var(--bb-ink-soft)",
              }}
            >
              {citation}
            </p>

            {revealMode && top3.length > 0 && (
              <div style={{ marginTop: 16 }}>
                <button
                  type="button"
                  onClick={handleUnveilNext}
                  disabled={revealStep >= 3}
                  className="bb-btn-primary"
                >
                  {unveilLabel}
                </button>
              </div>
            )}
          </div>

          {loading && unifiedStandings.length === 0 ? (
            <div style={{ textAlign: "center", padding: 32, color: "var(--bb-cyan)" }}>
              TALLYING THE BRACKET...
            </div>
          ) : unifiedStandings.length === 0 ? (
            seasonClosed ? (
              <div
                className="bb-panel bb-panel--cyan"
                style={{ maxWidth: 540, margin: "0 auto", padding: 28, textAlign: "center" }}
                data-testid="closed-no-winner"
              >
                <h2 className="font-display" style={{ marginTop: 0, color: "var(--bb-cyan)" }}>
                  NO WINNER
                </h2>
                <p style={{ color: "var(--bb-ink-soft)", margin: "8px 0 0" }}>
                  No nominee reached the {revealThreshold}-distinct-supporter threshold in
                  this category before the season closed.
                </p>
              </div>
            ) : totalEntries === 0 ? (
              <div
                className="bb-panel bb-panel--pink"
                style={{ maxWidth: 520, margin: "0 auto", padding: 28, textAlign: "center" }}
              >
                <h2 className="font-display" style={{ marginTop: 0, color: "var(--bb-ink)" }}>
                  EMPTY BRACKET
                </h2>
                <p style={{ color: "var(--bb-ink-soft)", margin: "8px 0 18px" }}>
                  No commanders have been nominated yet. Throw a deck on the ballot to
                  start the chaos!
                </p>
                {effectiveCanWrite && (
                  <button
                    type="button"
                    onClick={() => openNominateModal(() => void fetchCeremony())}
                    className="bb-btn-primary"
                  >
                    + Nominate a deck
                  </button>
                )}
              </div>
            ) : (
              <SealedEnvelopeState
                sealedCount={activeSealedCount}
                revealThreshold={revealThreshold}
                action={
                  effectiveCanWrite ? (
                    activeBoard ? (
                      activeBoardViewerSealed ? (
                        <Link
                          href={`${routes.award(activeBoard.award.id)}?unseal=1`}
                          className="btn-unseal-arcade"
                          style={{ padding: "10px 18px" }}
                        >
                          🔓 Unseal or edit your ballot →
                        </Link>
                      ) : (
                        <Link
                          href={routes.award(activeBoard.award.id)}
                          className="bb-btn-primary"
                          style={{ padding: "10px 18px" }}
                        >
                          Vote in this category →
                        </Link>
                      )
                    ) : (
                      <Link
                        href={routes.lobby}
                        className="bb-btn-primary"
                        style={{ padding: "10px 18px" }}
                      >
                        Cast your ballots →
                      </Link>
                    )
                  ) : null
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
                  onInspect={inspectEntry}
                />
                <CeremonyPodiumCard
                  standing={top3[0]}
                  place={1}
                  revealed={isPlaceVisible(1)}
                  onInspect={inspectEntry}
                  onShare={
                    activeBoard
                      ? () =>
                          setShareTarget({
                            boardSlug: effectiveBoardSlug,
                            awardId: activeBoard.award.id,
                            awardTitle: activeBoard.award.title,
                            winnerLabel: top3[0]
                              ? `${top3[0].entry.deckName || top3[0].entry.commanderName} (${top3[0].owner.name})`
                              : null,
                            seasonClosed,
                          })
                      : undefined
                  }
                />
                <CeremonyPodiumCard
                  standing={top3[2]}
                  place={3}
                  revealed={isPlaceVisible(3)}
                  onInspect={inspectEntry}
                />
              </div>
              <div style={{ maxWidth: 600, margin: "14px auto 0" }}>
                <SealedMoreNote
                  sealedCount={activeSealedCount}
                  revealThreshold={revealThreshold}
                />
              </div>
            </div>
          )}
        </div>
      </section>

      {/* STANDINGS LEDGER */}
      {unifiedStandings.length > 0 && (
        <div className="bb-container" style={{ paddingTop: 28 }}>
          <div className="bb-panel bb-panel--lime" style={{ padding: "22px 20px 16px" }}>
            <div style={{ marginBottom: 14 }}>
              <h2
                className="font-display"
                style={{ margin: 0, fontSize: "1.25rem", color: "var(--bb-ink)" }}
              >
                LIVE SCOREBOARD
              </h2>
              <p style={{ margin: "4px 0 0", fontSize: "0.82rem", color: "var(--bb-ink-muted)" }}>
                Tie-breaks: podium points first, then Table Salt upvotes, then earliest nomination. Art: Scryfall / WotC — tap any card to view full card.
              </p>
            </div>

            {revealMode && revealStep < 3 ? (
              <div style={{ padding: "26px 14px", textAlign: "center" }}>
                <div
                  className="font-display"
                  style={{ color: "var(--bb-cyan)", marginBottom: 6 }}
                >
                  SCOREBOARD HIDDEN FOR DRAMATIC REVEAL
                </div>
                <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--bb-ink-muted)" }}>
                  Reveal all three podium spots above (or turn off Reveal Mode) to view
                  the full breakdown.
                </p>
              </div>
            ) : (
              <div className="standings-table-wrap">
                <table className="standings-table">
                  <thead>
                    <tr>
                      <th>Rank</th>
                      <th>Deck &amp; Pilot</th>
                      <th>1st-Place Votes</th>
                      <th>Table Salt</th>
                      <th>Total Score</th>
                    </tr>
                  </thead>
                  <tbody>
                    {unifiedStandings.map((s, idx) => {
                      const pct = Math.round((s.totalScore / maxScore) * 100);
                      const tone = idx === 0 ? "lime" : idx === 1 ? "cyan" : "pink";
                      return (
                        <tr key={s.entry.id}>
                          <td
                            className="font-display tabular-nums"
                            style={{
                              fontSize: "0.95rem",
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
                                gap: 11,
                                background: "transparent",
                                border: "none",
                                padding: 0,
                                textAlign: "left",
                              }}
                            >
                              <img
                                src={s.entry.artCropUrl}
                                alt=""
                                onError={(e) =>
                                  handleScryfallImageError(
                                    e.currentTarget,
                                    "art",
                                    s.entry.imageUrl
                                  )
                                }
                                style={{
                                  width: 38,
                                  height: 38,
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
                                    fontSize: "0.94rem",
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
                                    color: "var(--bb-ink-muted)",
                                  }}
                                >
                                  <span>Pilot: {s.owner.name}</span>
                                  {s.extraMeta && (
                                    <span style={{ color: "var(--bb-lime)", fontWeight: 700 }}>
                                      • {s.extraMeta}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </button>
                          </td>
                          <td
                            className="tabular-nums"
                            style={{ color: "var(--bb-ink)", fontSize: "0.88rem" }}
                          >
                            {s.rank1Count} {s.rank1Count === 1 ? "First" : "Firsts"}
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
                              <div style={{ flex: 1, minWidth: 100 }}>
                                <SteppedMeter
                                  pct={s.totalScore > 0 ? Math.max(10, pct) : 0}
                                  segments={10}
                                  tone={tone}
                                  compact
                                />
                              </div>
                              <span
                                className="font-display tabular-nums"
                                style={{
                                  color: "var(--bb-lime)",
                                  minWidth: 62,
                                  textAlign: "right",
                                  fontSize: "0.84rem",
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

          <DecoDivider
            label={
              seasonClosed
                ? "OFFICIAL ARCHIVED RESULTS · PERMANENT SNAPSHOT"
                : "OPEN VOTING — LIVE POLLING EVERY 6 SECONDS"
            }
          />
        </div>
      )}

      <WinnerShareModal target={shareTarget} onClose={() => setShareTarget(null)} />
    </div>
  );
}

function CeremonyPodiumCard({
  standing,
  place,
  revealed,
  onInspect,
  onShare,
}: {
  standing?: UnifiedStanding;
  place: 1 | 2 | 3;
  revealed: boolean;
  onInspect: (entry: EntryDTO) => void;
  onShare?: () => void;
}) {
  const cardWidth = place === 1 ? "min(172px, 48vw)" : "min(134px, 38vw)";
  const pedestalMinHeight = place === 1 ? 126 : place === 2 ? 100 : 88;
  const blockClass =
    place === 1
      ? "podium-block"
      : place === 2
        ? "podium-block podium-block--silver"
        : "podium-block podium-block--bronze";
  const label = place === 1 ? "1ST" : place === 2 ? "2ND" : "3RD";
  const accent =
    place === 1 ? "var(--bb-lime)" : place === 2 ? "var(--bb-cyan)" : "var(--bb-pink)";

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
            border: `2px solid ${accent}`,
            backgroundColor: "var(--bb-surface)",
            boxShadow: `4px 4px 0 ${accent}`,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: 12,
            textAlign: "center",
          }}
        >
          <div
            className="font-display"
            style={{
              padding: "6px 12px",
              borderRadius: 2,
              backgroundColor: accent,
              color: "var(--bb-ink-dark)",
              fontSize: "0.86rem",
              marginBottom: 8,
            }}
          >
            {label}
          </div>
          <span
            className="font-display"
            style={{ fontSize: "0.66rem", color: "var(--bb-ink-soft)" }}
          >
            {standing ? "READY TO REVEAL" : "LOCKED SLOT"}
          </span>
        </div>
      )}

      <div className={blockClass} style={{ width: "100%", minHeight: pedestalMinHeight }}>
        <div className="podium-rank-tag">{label} PLACE</div>

        {standing && revealed ? (
          <div className="podium-nameplate">
            <div
              style={{
                fontSize: "0.82rem",
                fontWeight: 700,
                color: "var(--bb-ink)",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {standing.entry.deckName || standing.entry.commanderName}
            </div>
            <div style={{ fontSize: "0.72rem", color: "var(--bb-ink-muted)", marginTop: 1 }}>
              Pilot: {standing.owner.name}
            </div>
            <div
              className="tabular-nums font-display"
              style={{
                marginTop: 5,
                display: "inline-block",
                padding: "2px 8px",
                borderRadius: 2,
                backgroundColor: "var(--bb-bg)",
                border: `1px solid ${accent}`,
                fontSize: "0.7rem",
                color: accent,
              }}
            >
              {standing.totalScore} PTS · 🧂 {standing.upvoteCount}
            </div>
            {place === 1 && onShare && (
              <div style={{ marginTop: 8 }}>
                <button
                  type="button"
                  onClick={onShare}
                  className="bb-btn-secondary"
                  style={{
                    padding: "4px 10px",
                    fontSize: "0.66rem",
                    borderColor: "var(--bb-lime)",
                    color: "var(--bb-lime)",
                  }}
                  data-testid="podium-winner-share-btn"
                >
                  Share Card
                </button>
              </div>
            )}
          </div>
        ) : (
          <div
            style={{
              marginTop: 6,
              fontSize: "0.74rem",
              color: "var(--bb-ink-muted)",
            }}
          >
            {standing ? "Click reveal above" : "Needs 3 votes"}
          </div>
        )}
      </div>
    </div>
  );
}
