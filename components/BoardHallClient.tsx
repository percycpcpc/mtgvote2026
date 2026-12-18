"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { DecoDivider } from "./Ornaments";
import { HallOfJankClient } from "./HallOfJankClient";

interface CrownLeader {
  rank: number;
  memberId: string;
  name: string;
  color: string;
  crowns: number;
  seasonsPlayed: number;
  wins: Array<{
    seasonNumber: number;
    seasonTitle: string;
    awardTitle: string;
    commanderName: string;
    deckName: string;
    totalScore: number;
    templateKey: string | null;
  }>;
}

interface ClosedSeasonWinners {
  id: string;
  number: number;
  title: string;
  closedAt: string | null;
  winners: Array<{
    id: string;
    awardId: string | null;
    awardTitle: string;
    commanderName: string;
    deckName: string;
    totalScore: number;
    templateKey: string | null;
    ownerName: string;
    ownerColor: string;
  }>;
}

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
  crownLeaderboard: CrownLeader[];
  closedSeasons: ClosedSeasonWinners[];
}

export function BoardHallClient({ slug }: { slug: string }) {
  const [hall, setHall] = useState<BoardHallResponse | null>(null);
  const [loading, setLoading] = useState(true);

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

  return (
    <div>
      {/* CROSS-SEASON HALL OF FAME CROWNS */}
      <section className="bb-stage-banner-section" style={{ padding: "26px 0 30px" }}>
        <div className="bb-container">
          <div style={{ textAlign: "center", marginBottom: 22 }}>
            <div className="bb-eyebrow" style={{ marginBottom: 6 }}>
              {hall?.board.name.toUpperCase() ?? "BOARD"} · ALL-TIME ARCHIVE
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
                maxWidth: 580,
                color: "var(--bb-ink-soft)",
                fontSize: "0.94rem",
              }}
            >
              Official award crowns earned across every closed season. Tied crown totals share
              rank — no raw cross-season point inflation.
            </p>
          </div>

          {/* Season Switcher Strip */}
          {hall && hall.seasons.length > 0 && (
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "center",
                gap: 8,
                marginBottom: 22,
              }}
            >
              {hall.seasons.map((s) => (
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
          ) : hall && hall.crownLeaderboard.length > 0 ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              <div className="bb-panel bb-panel--lime" style={{ padding: "18px 20px" }}>
                <h2
                  className="font-display"
                  style={{ margin: "0 0 12px", fontSize: "1.1rem", color: "var(--bb-lime)" }}
                >
                  ALL-TIME CROWN LEADERBOARD
                </h2>
                <div className="standings-table-wrap">
                  <table className="standings-table">
                    <thead>
                      <tr>
                        <th>Rank</th>
                        <th>Pilot</th>
                        <th>Crowns</th>
                        <th>Seasons Played</th>
                        <th>Winning Categories</th>
                      </tr>
                    </thead>
                    <tbody>
                      {hall.crownLeaderboard.map((row) => (
                        <tr key={row.memberId}>
                          <td
                            className="font-display tabular-nums"
                            style={{ color: row.rank === 1 ? "var(--bb-lime)" : "var(--bb-cyan)" }}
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
                            style={{ color: "var(--bb-lime)" }}
                          >
                            👑 {row.crowns}
                          </td>
                          <td className="tabular-nums" style={{ color: "var(--bb-ink-soft)" }}>
                            {row.seasonsPlayed}
                          </td>
                          <td style={{ fontSize: "0.84rem", color: "var(--bb-ink-soft)" }}>
                            {row.wins
                              .map(
                                (w) =>
                                  `S${w.seasonNumber}: ${w.awardTitle} (${w.deckName || w.commanderName})`
                              )
                              .join(" · ")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {hall.closedSeasons.map((cs) => (
                <div
                  key={cs.id}
                  className="bb-panel bb-panel--cyan"
                  style={{ padding: "18px 20px" }}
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
                    <h3
                      className="font-display"
                      style={{ margin: 0, fontSize: "1rem", color: "var(--bb-ink)" }}
                    >
                      👑 SEASON {cs.number} · {cs.title}
                    </h3>
                    <Link
                      href={`/b/${encodeURIComponent(slug)}/s/${cs.number}/ceremony`}
                      style={{ color: "var(--bb-cyan)", fontWeight: 700, fontSize: "0.82rem" }}
                    >
                      Open permanent ceremony →
                    </Link>
                  </div>
                  {cs.winners.length === 0 ? (
                    <p style={{ margin: 0, color: "var(--bb-ink-muted)", fontSize: "0.88rem" }}>
                      No awards reached the 3-supporter threshold in this season.
                    </p>
                  ) : (
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
                        gap: 10,
                      }}
                    >
                      {cs.winners.map((w) => (
                        <div
                          key={w.id}
                          style={{
                            padding: "10px 12px",
                            borderRadius: 4,
                            backgroundColor: "var(--bb-surface-deep)",
                            border: "1px solid var(--bb-border)",
                          }}
                        >
                          <div
                            className="font-display"
                            style={{ fontSize: "0.72rem", color: "var(--bb-cyan)", marginBottom: 4 }}
                          >
                            {w.awardTitle}
                          </div>
                          <div style={{ fontWeight: 700, color: "var(--bb-ink)", fontSize: "0.92rem" }}>
                            {w.deckName || w.commanderName}
                          </div>
                          <div
                            className="tabular-nums"
                            style={{
                              marginTop: 4,
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              fontSize: "0.78rem",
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
                            <span style={{ color: "var(--bb-lime)", fontWeight: 700 }}>
                              {w.totalScore} PTS
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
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
                Once your host closes Season 1 and crowns winners, every winning deck and
                pilot crown is permanently archived right here.
              </p>
            </div>
          )}
        </div>
      </section>

      <div className="bb-container" style={{ marginTop: 18 }}>
        <DecoDivider label="CURRENT SEASON DECK GALLERY" />
      </div>
      <HallOfJankClient />
    </div>
  );
}
