"use client";

import React, { useState } from "react";
import { formatDeckDisplayName } from "@/lib/voting-helpers";
import type { AwardStandingDTO, EntryDTO } from "@/lib/types";
import { handleScryfallImageError } from "@/lib/scryfall-urls";
import { CommanderCard3D } from "../CommanderCard3D";
import { SealedMoreNote, SteppedMeter } from "../Ornaments";
import { WinnerShareModal, type WinnerShareTarget } from "../WinnerShareModal";

interface RevealedStandingsPanelProps {
  standings: AwardStandingDTO[];
  sealedCount: number;
  revealThreshold: number;
  boardSlug?: string;
  awardId?: string;
  awardTitle?: string;
  seasonClosed?: boolean;
  onInspect: (entry: EntryDTO) => void;
}

export function RevealedStandingsPanel({
  standings,
  sealedCount,
  revealThreshold,
  boardSlug,
  awardId,
  awardTitle,
  seasonClosed = false,
  onInspect,
}: RevealedStandingsPanelProps) {
  const [shareTarget, setShareTarget] = useState<WinnerShareTarget | null>(null);

  if (standings.length === 0) return null;

  const top3 = standings.slice(0, 3);
  const maxScore = Math.max(1, standings[0]?.totalScore ?? 1);
  const canShareWinner = Boolean(boardSlug && awardId && awardTitle && top3[0]);

  const openShareModal = () => {
    if (!boardSlug || !awardId || !awardTitle) return;
    setShareTarget({
      boardSlug,
      awardId,
      awardTitle,
      winnerLabel: top3[0]
        ? `${formatDeckDisplayName(top3[0].entry.deckName, top3[0].entry.commanderName)} (${top3[0].owner.name})`
        : null,
      seasonClosed,
    });
  };

  return (
    <section
      className="vote-standings-drawer"
      aria-label="Revealed category standings"
    >
      <div className="vote-standings-header">
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            width: "100%",
          }}
        >
          <h2 className="font-display vote-standings-heading">
            REVEALED STANDINGS ({standings.length})
          </h2>
          {canShareWinner && (
            <button
              type="button"
              onClick={openShareModal}
              className="bb-btn-secondary"
              style={{
                padding: "5px 11px",
                fontSize: "0.7rem",
                borderColor: "var(--bb-lime)",
                color: "var(--bb-lime)",
              }}
              data-testid="revealed-standings-share-btn"
            >
              Share Card
            </button>
          )}
        </div>
        <span className="vote-standings-sub">
          Only decks with {revealThreshold}+ distinct voters appear here. Art: Scryfall / WotC — tap any card to view full card.
        </span>
      </div>

      <div className="podium-trio" style={{ marginBottom: 20 }}>
        <PodiumColumn standing={top3[1]} place={2} onInspect={onInspect} />
        <PodiumColumn
          standing={top3[0]}
          place={1}
          onInspect={onInspect}
          onShare={canShareWinner ? openShareModal : undefined}
        />
        <PodiumColumn standing={top3[2]} place={3} onInspect={onInspect} />
      </div>

      <div className="bb-panel bb-panel--cyan" style={{ padding: "14px 14px 10px" }}>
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
                const barTone = idx === 0 ? "lime" : idx === 1 ? "cyan" : "pink";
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
                        onClick={() => onInspect(s.entry)}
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
                          onError={(e) =>
                            handleScryfallImageError(
                              e.currentTarget,
                              "art",
                              s.entry.imageUrl
                            )
                          }
                          style={{
                            width: 34,
                            height: 34,
                            borderRadius: 4,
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
                            {formatDeckDisplayName(
                              s.entry.deckName,
                              s.entry.commanderName
                            )}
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
                      <span
                        style={{ color: "var(--bb-ink-muted)", fontSize: "0.74rem" }}
                      >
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
                        style={{ display: "flex", alignItems: "center", gap: 10 }}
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

      <WinnerShareModal target={shareTarget} onClose={() => setShareTarget(null)} />
    </section>
  );
}

function PodiumColumn({
  standing,
  place,
  onInspect,
  onShare,
}: {
  standing?: AwardStandingDTO;
  place: 1 | 2 | 3;
  onInspect: (entry: EntryDTO) => void;
  onShare?: () => void;
}) {
  const height = place === 1 ? 94 : place === 2 ? 78 : 68;
  const cardWidth = place === 1 ? 140 : 118;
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
      style={{ display: "flex", flexDirection: "column", alignItems: "center" }}
    >
      {standing ? (
        <div style={{ marginBottom: 8 }}>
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
            marginBottom: 8,
            borderRadius: 4,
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
              {formatDeckDisplayName(
                standing.entry.deckName,
                standing.entry.commanderName
              )}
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
            {place === 1 && onShare && (
              <div style={{ marginTop: 6 }}>
                <button
                  type="button"
                  onClick={onShare}
                  className="bb-btn-secondary"
                  style={{
                    padding: "3px 8px",
                    fontSize: "0.64rem",
                    borderColor: "var(--bb-lime)",
                    color: "var(--bb-lime)",
                  }}
                >
                  Share Card
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
