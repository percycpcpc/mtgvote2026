"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import type {
  HallCrownLeaderDTO,
  HallRepeatOffenderDTO,
  HallSeasonTimelineItemDTO,
} from "@/lib/hall-of-fame";
import { DecoDivider } from "./Ornaments";
import { WinnerShareModal, type WinnerShareTarget } from "./WinnerShareModal";

interface BoardHallResponse {
  board: { id: string; slug: string; name: string };
  seasons: Array<{
    id: string;
    number: number;
    title: string;
    status: string;
    openedAt: string | null;
    closedAt: string | null;
  }>;
  crownLeaderboard: HallCrownLeaderDTO[];
  seasonTimeline?: HallSeasonTimelineItemDTO[];
  closedSeasons: HallSeasonTimelineItemDTO[];
  repeatOffenders?: HallRepeatOffenderDTO[];
}

function formatClosedDate(iso: string | null): string {
  if (!iso) return "Archived";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Archived";
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function placeLabel(place: 1 | 2 | 3): string {
  if (place === 1) return "1st";
  if (place === 2) return "2nd";
  return "3rd";
}

export function BoardHallClient({ slug }: { slug: string }) {
  const [hall, setHall] = useState<BoardHallResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [shareTarget, setShareTarget] = useState<WinnerShareTarget | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await fetch(`/api/b/${encodeURIComponent(slug)}/hall`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const json = (await res.json()) as BoardHallResponse;
        if (active) setHall(json);
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [slug]);

  const timeline =
    hall?.seasonTimeline ??
    (hall?.closedSeasons ? [...hall.closedSeasons].sort((a, b) => a.number - b.number) : []);
  const repeatOffenders = hall?.repeatOffenders ?? [];
  const hasClosedHistory = timeline.length > 0 || (hall?.crownLeaderboard.length ?? 0) > 0;

  return (
    <div>
      {/* CROSS-SEASON HALL OF FAME */}
      <section className="bb-stage-banner-section" style={{ padding: "26px 0 30px" }}>
        <div className="bb-container">
          <div style={{ textAlign: "center", marginBottom: 22 }}>
            <div className="bb-eyebrow" style={{ marginBottom: 6 }}>
              {hall?.board.name.toUpperCase() ?? "BOARD"} · CROSS-SEASON HALL OF FAME
            </div>
            <h1
              className="font-display bb-title-shadow"
              style={{ margin: "0 0 8px", fontSize: "var(--text-stage-h1)" }}
            >
              HALL OF FAME CROWNS
            </h1>
            <p
              style={{
                margin: "0 auto",
                maxWidth: 620,
                color: "var(--bb-ink-soft)",
                fontSize: "0.94rem",
              }}
            >
              Permanent record of every crowned pilot, repeat offender, and frozen ceremony
              across closed seasons. Live open-season votes are never included here.
            </p>
          </div>

          {/* Season Switcher Strip */}
          {hall && hall.seasons.filter((s) => s.status !== "DRAFT").length > 0 && (
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "center",
                gap: 8,
                marginBottom: 24,
              }}
            >
              {hall.seasons
                .filter((s) => s.status !== "DRAFT")
                .map((s) => (
                <Link
                  key={s.id}
                  href={`/b/${encodeURIComponent(slug)}/s/${s.number}${
                    s.status === "CLOSED" ? "/ceremony" : ""
                  }`}
                  className="ceremony-tab"
                  data-active={s.status === "OPEN" ? "true" : "false"}
                  style={{ padding: "6px 12px" }}
                >
                  {s.status === "CLOSED" ? "👑 " : ""}Season {s.number} · {s.title}
                </Link>
                ))}
            </div>
          )}

          {loading ? (
            <div className="bb-panel" style={{ padding: 24, textAlign: "center" }}>
              <span className="font-display" style={{ color: "var(--bb-cyan)" }}>
                LOADING CROWN ARCHIVE...
              </span>
            </div>
          ) : hasClosedHistory && hall ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
              {/* 1. MOST CROWNED PILOTS LEADERBOARD */}
              {hall.crownLeaderboard.length > 0 && (
                <div
                  className="bb-panel bb-panel--lime"
                  style={{ padding: "18px 20px" }}
                  data-testid="hall-crowned-pilots"
                >
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "baseline",
                      justifyContent: "space-between",
                      gap: 8,
                      marginBottom: 12,
                    }}
                  >
                    <h2
                      className="font-display"
                      style={{ margin: 0, fontSize: "1.12rem", color: "var(--bb-lime)" }}
                    >
                      👑 MOST CROWNED PILOTS
                    </h2>
                    <span style={{ fontSize: "0.78rem", color: "var(--bb-ink-muted)" }}>
                      Ranked by 1st-place crowns, then top-3 podium finishes · Tied records share rank
                    </span>
                  </div>
                  <div className="standings-table-wrap">
                    <table className="standings-table">
                      <thead>
                        <tr>
                          <th>Rank</th>
                          <th>Pilot</th>
                          <th>Crowns (1st)</th>
                          <th>Top-3 Finishes</th>
                          <th>Seasons</th>
                          <th>Crowned Categories</th>
                        </tr>
                      </thead>
                      <tbody>
                        {hall.crownLeaderboard.map((row) => (
                          <tr key={row.memberId} data-testid={`pilot-row-${row.memberId}`}>
                            <td
                              className="font-display tabular-nums"
                              style={{
                                color: row.rank === 1 ? "var(--bb-lime)" : "var(--bb-cyan)",
                              }}
                            >
                              #{row.rank}
                            </td>
                            <td>
                              <span className="pilot-chip">
                                <span
                                  className="pilot-dot"
                                  style={{ backgroundColor: row.color }}
                                />
                                {row.name}
                              </span>
                            </td>
                            <td
                              className="font-display tabular-nums"
                              style={{
                                color: row.crowns > 0 ? "var(--bb-lime)" : "var(--bb-ink-muted)",
                              }}
                            >
                              👑 {row.crowns}
                            </td>
                            <td className="tabular-nums" style={{ fontSize: "0.84rem" }}>
                              <strong style={{ color: "var(--bb-cyan)" }}>{row.podiums}</strong>{" "}
                              <span style={{ color: "var(--bb-ink-muted)", fontSize: "0.76rem" }}>
                                ({row.runnerUps}× 2nd · {row.thirdPlaces}× 3rd)
                              </span>
                            </td>
                            <td className="tabular-nums" style={{ color: "var(--bb-ink-soft)" }}>
                              {row.seasonsPlayed}
                            </td>
                            <td style={{ fontSize: "0.82rem", color: "var(--bb-ink-soft)" }}>
                              {row.wins.length > 0
                                ? row.wins
                                    .map(
                                      (w) =>
                                        `S${w.seasonNumber}: ${w.awardTitle} (${w.deckName || w.commanderName})`
                                    )
                                    .join(" · ")
                                : "Runner-up / podium contender"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* 2. REPEAT OFFENDERS */}
              <div
                className="bb-panel bb-panel--pink"
                style={{ padding: "18px 20px" }}
                data-testid="hall-repeat-offenders"
              >
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "baseline",
                    justifyContent: "space-between",
                    gap: 8,
                    marginBottom: 12,
                  }}
                >
                  <h2
                    className="font-display"
                    style={{ margin: 0, fontSize: "1.1rem", color: "var(--bb-pink)" }}
                  >
                    🔁 REPEAT OFFENDERS
                  </h2>
                  <span style={{ fontSize: "0.78rem", color: "var(--bb-ink-muted)" }}>
                    Commanders that won the same category or podiumed across multiple seasons
                  </span>
                </div>

                {repeatOffenders.length === 0 ? (
                  <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--bb-ink-muted)" }}>
                    No repeat offenders yet — once a deck wins the same award or hits the podium
                    in 2+ closed seasons, its rap sheet appears here.
                  </p>
                ) : (
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fill, minmax(290px, 1fr))",
                      gap: 12,
                    }}
                  >
                    {repeatOffenders.map((off) => (
                      <article
                        key={off.key}
                        data-testid="repeat-offender-card"
                        style={{
                          padding: "12px 14px",
                          borderRadius: 4,
                          backgroundColor: "var(--bb-surface-deep)",
                          border: `1.5px solid ${
                            off.reason === "same_template_wins"
                              ? "var(--bb-lime)"
                              : "var(--bb-pink)"
                          }`,
                          display: "flex",
                          flexDirection: "column",
                          gap: 8,
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 8,
                            flexWrap: "wrap",
                          }}
                        >
                          <span
                            className="font-display"
                            style={{
                              fontSize: "0.66rem",
                              padding: "3px 7px",
                              borderRadius: 2,
                              backgroundColor:
                                off.reason === "same_template_wins"
                                  ? "var(--bb-lime)"
                                  : "var(--bb-pink)",
                              color: "var(--bb-ink-dark)",
                            }}
                          >
                            {off.reason === "same_template_wins"
                              ? "REPEAT CHAMPION"
                              : "MULTI-SEASON PODIUM"}
                          </span>
                          <span
                            className="tabular-nums"
                            style={{ fontSize: "0.74rem", color: "var(--bb-cyan)", fontWeight: 700 }}
                          >
                            {off.seasonsCount} seasons · {off.crownCount}👑 · {off.podiumCount} top-3
                          </span>
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          {off.artCropUrl && (
                            <img
                              src={off.artCropUrl}
                              alt=""
                              style={{
                                width: 46,
                                height: 46,
                                borderRadius: 3,
                                objectFit: "cover",
                                border: "1px solid var(--bb-border)",
                                flexShrink: 0,
                              }}
                            />
                          )}
                          <div style={{ minWidth: 0 }}>
                            <div
                              style={{
                                fontWeight: 700,
                                color: "var(--bb-ink)",
                                fontSize: "0.95rem",
                              }}
                            >
                              {off.deckName || off.commanderName}
                            </div>
                            {off.deckName && off.deckName !== off.commanderName && (
                              <div style={{ fontSize: "0.76rem", color: "var(--bb-cyan)" }}>
                                {off.commanderName}
                              </div>
                            )}
                            <div
                              style={{
                                marginTop: 3,
                                fontSize: "0.76rem",
                                color: "var(--bb-ink-muted)",
                              }}
                            >
                              <span
                                className="pilot-dot"
                                style={{ backgroundColor: off.ownerColor, marginRight: 5 }}
                              />
                              {off.ownerName}
                            </div>
                          </div>
                        </div>

                        {off.repeatTemplateWins.length > 0 && (
                          <div
                            style={{
                              fontSize: "0.78rem",
                              color: "var(--bb-lime)",
                              fontWeight: 700,
                            }}
                          >
                            {off.repeatTemplateWins
                              .map(
                                (tw) =>
                                  `${tw.count}× ${tw.awardTitle} (${tw.seasonNumbers
                                    .map((n) => `S${n}`)
                                    .join(", ")})`
                              )
                              .join(" · ")}
                          </div>
                        )}

                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                          {off.appearances.map((ap, idx) => (
                            <span
                              key={`${ap.seasonNumber}-${ap.awardTitle}-${idx}`}
                              className="tabular-nums"
                              style={{
                                fontSize: "0.72rem",
                                padding: "2px 7px",
                                borderRadius: 2,
                                backgroundColor: "var(--bb-surface)",
                                border: "1px solid var(--bb-border-subtle)",
                                color:
                                  ap.place === 1 ? "var(--bb-lime)" : "var(--bb-ink-soft)",
                              }}
                            >
                              S{ap.seasonNumber} · {placeLabel(ap.place)} {ap.awardTitle}
                            </span>
                          ))}
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>

              {/* 3. SEASON TIMELINE (SEASON 1 -> SEASON N) */}
              <div data-testid="hall-season-timeline">
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: 8,
                    marginBottom: 12,
                  }}
                >
                  <h2
                    className="font-display"
                    style={{ margin: 0, fontSize: "1.1rem", color: "var(--bb-cyan)" }}
                  >
                    📅 SEASON TIMELINE (SEASON 1 → SEASON {timeline[timeline.length - 1]?.number ?? 1})
                  </h2>
                  <span style={{ fontSize: "0.78rem", color: "var(--bb-ink-muted)" }}>
                    {timeline.length} closed {timeline.length === 1 ? "season" : "seasons"} archived
                  </span>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                  {timeline.map((cs) => (
                    <article
                      key={cs.id}
                      className="bb-panel bb-panel--cyan"
                      style={{ padding: "18px 20px" }}
                      data-testid={`timeline-season-${cs.number}`}
                    >
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 10,
                          marginBottom: 12,
                        }}
                      >
                        <div>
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
                              className="font-display"
                              style={{ margin: 0, fontSize: "1.02rem", color: "var(--bb-ink)" }}
                            >
                              👑 SEASON {cs.number} · {cs.title}
                            </h3>
                            <span
                              className="tabular-nums"
                              style={{
                                fontSize: "0.72rem",
                                padding: "2px 8px",
                                borderRadius: 2,
                                backgroundColor: "#142b24",
                                border: "1px solid var(--bb-lime)",
                                color: "var(--bb-lime)",
                                fontWeight: 700,
                              }}
                            >
                              Crowned {formatClosedDate(cs.closedAt)}
                            </span>
                            <span
                              className="tabular-nums"
                              style={{
                                fontSize: "0.72rem",
                                padding: "2px 8px",
                                borderRadius: 2,
                                backgroundColor: "var(--bb-surface-deep)",
                                border: "1px solid var(--bb-cyan)",
                                color: "var(--bb-cyan)",
                                fontWeight: 700,
                              }}
                            >
                              {cs.winnerCount} {cs.winnerCount === 1 ? "winner" : "winners"}
                            </span>
                            {cs.noWinnerCount > 0 && (
                              <span
                                className="tabular-nums"
                                style={{
                                  fontSize: "0.72rem",
                                  padding: "2px 8px",
                                  borderRadius: 2,
                                  backgroundColor: "var(--bb-surface-deep)",
                                  border: "1px solid var(--bb-border)",
                                  color: "var(--bb-ink-muted)",
                                  fontWeight: 700,
                                }}
                              >
                                {cs.noWinnerCount} No winner
                              </span>
                            )}
                          </div>
                        </div>

                        <Link
                          href={`/b/${encodeURIComponent(slug)}/s/${cs.number}/ceremony`}
                          className="bb-btn-secondary"
                          style={{ padding: "6px 12px", fontSize: "0.72rem" }}
                        >
                          Frozen Ceremony →
                        </Link>
                      </div>

                      {cs.winners.length === 0 ? (
                        <p
                          style={{
                            margin: 0,
                            color: "var(--bb-ink-muted)",
                            fontSize: "0.88rem",
                          }}
                        >
                          No awards reached the 3-supporter threshold in this season.
                        </p>
                      ) : (
                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: "repeat(auto-fill, minmax(248px, 1fr))",
                            gap: 10,
                          }}
                        >
                          {cs.winners.map((w) => (
                            <div
                              key={w.id}
                              style={{
                                padding: "11px 12px",
                                borderRadius: 4,
                                backgroundColor: "var(--bb-surface-deep)",
                                border: "1px solid var(--bb-border)",
                                display: "flex",
                                flexDirection: "column",
                                justifyContent: "space-between",
                                gap: 6,
                              }}
                            >
                              <div>
                                <div
                                  className="font-display"
                                  style={{
                                    fontSize: "0.7rem",
                                    color: "var(--bb-cyan)",
                                    marginBottom: 4,
                                  }}
                                >
                                  {w.awardTitle}
                                </div>
                                <div
                                  style={{
                                    fontWeight: 700,
                                    color: "var(--bb-ink)",
                                    fontSize: "0.92rem",
                                  }}
                                >
                                  {w.deckName || w.commanderName}
                                </div>
                                {w.deckName && w.deckName !== w.commanderName && (
                                  <div
                                    style={{
                                      fontSize: "0.74rem",
                                      color: "var(--bb-ink-muted)",
                                      marginTop: 2,
                                    }}
                                  >
                                    {w.commanderName}
                                  </div>
                                )}
                              </div>
                              <div
                                className="tabular-nums"
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "space-between",
                                  gap: 8,
                                  fontSize: "0.76rem",
                                  color: "var(--bb-ink-muted)",
                                }}
                              >
                                <span>
                                  <span
                                    className="pilot-dot"
                                    style={{ backgroundColor: w.ownerColor, marginRight: 5 }}
                                  />
                                  {w.ownerName}
                                </span>
                                <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                                  <span style={{ color: "var(--bb-lime)", fontWeight: 700 }}>
                                    {w.totalScore} PTS
                                  </span>
                                  {w.awardId && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setShareTarget({
                                          boardSlug: slug,
                                          awardId: w.awardId!,
                                          awardTitle: w.awardTitle,
                                          winnerLabel: `${w.deckName || w.commanderName} (${w.ownerName})`,
                                          seasonClosed: true,
                                        })
                                      }
                                      style={{
                                        padding: "2px 6px",
                                        borderRadius: 2,
                                        border: "1px solid var(--bb-cyan)",
                                        background: "transparent",
                                        color: "var(--bb-cyan)",
                                        fontSize: "0.66rem",
                                        fontWeight: 700,
                                        cursor: "pointer",
                                      }}
                                    >
                                      Share
                                    </button>
                                  )}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {cs.noWinnerAwards.length > 0 && (
                        <div
                          data-testid={`timeline-no-winner-${cs.number}`}
                          style={{
                            marginTop: 12,
                            padding: "10px 12px",
                            borderRadius: 4,
                            backgroundColor: "var(--bb-surface-deep)",
                            border: "1px dashed var(--bb-border)",
                          }}
                        >
                          <div
                            className="font-display"
                            style={{
                              fontSize: "0.7rem",
                              color: "var(--bb-ink-muted)",
                              marginBottom: 6,
                            }}
                          >
                            NO WINNER HONORS (BELOW 3-SUPPORTER THRESHOLD)
                          </div>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                            {cs.noWinnerAwards.map((nw, idx) => (
                              <span
                                key={nw.awardId ?? `${nw.awardTitle}-${idx}`}
                                style={{
                                  fontSize: "0.76rem",
                                  padding: "3px 8px",
                                  borderRadius: 2,
                                  backgroundColor: "var(--bb-surface)",
                                  border: "1px solid var(--bb-border-subtle)",
                                  color: "var(--bb-ink-soft)",
                                }}
                              >
                                {nw.awardTitle} — <em>No winner</em>
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div
              className="bb-panel bb-panel--cyan"
              style={{ maxWidth: 620, margin: "0 auto", padding: 24, textAlign: "center" }}
            >
              <div className="font-display" style={{ color: "var(--bb-cyan)", marginBottom: 6 }}>
                NO CROWNED SEASONS YET
              </div>
              <p style={{ margin: 0, color: "var(--bb-ink-soft)", fontSize: "0.9rem" }}>
                Once your host closes Season 1 and crowns winners, every winning deck, repeat
                offender, and pilot crown is permanently archived right here.
              </p>
            </div>
          )}
        </div>
      </section>

      <WinnerShareModal target={shareTarget} onClose={() => setShareTarget(null)} />
    </div>
  );
}
