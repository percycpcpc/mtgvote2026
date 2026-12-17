"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import { useGala } from "./GalaContext";
import { CommanderCard3D } from "./CommanderCard3D";
import { AwardHeroBanner } from "./AwardHeroBanner";
import {
  DecoDivider,
  SealedEnvelopeState,
  SteppedMeter,
  getAwardAccent,
} from "./Ornaments";
import { dedupeDispatchEvents, describeVoteEvent } from "@/lib/events";

function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
  if (diffSec < 45) return "just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function shortCommander(name: string): string {
  return name.split(",")[0].split("//")[0].trim();
}

export function LobbyClient() {
  const { bootstrap, loading, openNominateModal, inspectEntry } = useGala();

  const awards = bootstrap?.awards ?? [];
  const entries = bootstrap?.entries ?? [];
  const members = bootstrap?.members ?? [];
  const totalsByAward = bootstrap?.totalsByAward ?? {};
  const recentEvents = dedupeDispatchEvents(bootstrap?.recentEvents ?? []);
  const overallLeader = bootstrap?.overallLeader ?? null;
  const overallStandings = bootstrap?.overallStandings ?? [];
  const overallSealedCount = bootstrap?.overallSealedCount ?? 0;
  const revealThreshold = bootstrap?.revealThreshold ?? 3;
  const votedIds = new Set(bootstrap?.viewerVotedAwardIds ?? []);
  const sealedBallots = bootstrap?.totalEnvelopesSealed ?? 0;

  const nextUnvotedAward =
    awards.find((a) => !votedIds.has(a.id)) ?? awards[0] ?? null;

  // Pick two standout contenders for the hero VS matchup
  const [vsLeft, vsRight] = useMemo(() => {
    if (overallStandings.length >= 2) {
      return [overallStandings[0].entry, overallStandings[1].entry];
    }
    if (entries.length >= 2) {
      return [entries[0], entries[1]];
    }
    if (entries.length === 1) {
      return [entries[0], null];
    }
    return [null, null];
  }, [overallStandings, entries]);

  // Fun salt-meter readout grounded in actual ballot/deck activity (minimum 84% for arcade energy)
  const saltPct = useMemo(() => {
    if (entries.length === 0) return 84;
    const totalUpvotes = Object.values(totalsByAward).reduce(
      (sum, t) => sum + (t.upvoteCount ?? 0),
      0
    );
    const raw = 78 + Math.min(21, Math.round(sealedBallots * 1.1 + totalUpvotes * 0.7));
    return Math.min(99, Math.max(84, raw));
  }, [entries.length, sealedBallots, totalsByAward]);

  const playerCount = members.length || 13;

  return (
    <div>
      {/* SPLIT BRACKET BATTLE HERO */}
      <section className="bb-lobby-hero">
        <div className="bb-container">
          <div className="bb-lobby-hero-grid">
            <div className="bb-lobby-hero-left">
              <div className="bb-hero-status tabular-nums">
                <span className="bb-hero-status-dot" aria-hidden="true" />
                <span>LIVE</span>
                <span aria-hidden="true">/</span>
                <span>COMMANDER CUP</span>
                <span aria-hidden="true">/</span>
                <span>{playerCount} PLYR</span>
                {entries.length > 0 && (
                  <>
                    <span aria-hidden="true">/</span>
                    <span>{entries.length} DECKS</span>
                  </>
                )}
              </div>

              <h1 className="bb-hero-h1">
                THE 2026 <em>JANKIES</em>
              </h1>

              <p className="bb-hero-tagline">
                {playerCount} friends. Zero chill. Vote for the funniest, saltiest, most
                unhinged decks of 2026.
              </p>

              <div className="bb-hero-actions">
                {nextUnvotedAward ? (
                  <Link
                    href={`/awards/${nextUnvotedAward.id}`}
                    className="bb-btn-cta-skew"
                  >
                    <span>Start voting →</span>
                  </Link>
                ) : (
                  <a href="#award-plaques" className="bb-btn-cta-skew">
                    <span>Start voting →</span>
                  </a>
                )}

                <Link href="/ceremony" className="bb-hero-text-link">
                  View standings →
                </Link>
              </div>
            </div>

            {/* RIGHT SIDE: SKEWED VS COMMANDER CARDS + STEPPED SALT METER */}
            <div className="bb-vs-wrap" aria-label="Featured Deck Matchup">
              <div className="bb-vs-scene">
                {vsLeft ? (
                  <figure
                    className="bb-vs-card"
                    onClick={() => inspectEntry(vsLeft)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        inspectEntry(vsLeft);
                      }
                    }}
                    aria-label={`Inspect ${vsLeft.commanderName} piloted by ${vsLeft.owner.name}`}
                  >
                    <img src={vsLeft.artCropUrl} alt={vsLeft.commanderName} />
                    <figcaption>
                      {vsLeft.owner.name} • {shortCommander(vsLeft.commanderName)}
                    </figcaption>
                  </figure>
                ) : (
                  <figure className="bb-vs-card" style={{ cursor: "default" }}>
                    <div
                      style={{
                        aspectRatio: "1.53",
                        backgroundColor: "var(--bb-surface-deep)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        color: "var(--bb-cyan)",
                        fontSize: "0.78rem",
                      }}
                    >
                      PLAYER 1
                    </div>
                    <figcaption>OPEN SLOT</figcaption>
                  </figure>
                )}

                {vsRight ? (
                  <figure
                    className="bb-vs-card bb-vs-card--right"
                    onClick={() => inspectEntry(vsRight)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        inspectEntry(vsRight);
                      }
                    }}
                    aria-label={`Inspect ${vsRight.commanderName} piloted by ${vsRight.owner.name}`}
                  >
                    <img src={vsRight.artCropUrl} alt={vsRight.commanderName} />
                    <figcaption>
                      {vsRight.owner.name} • {shortCommander(vsRight.commanderName)}
                    </figcaption>
                  </figure>
                ) : (
                  <figure
                    className="bb-vs-card bb-vs-card--right"
                    style={{ cursor: "default" }}
                  >
                    <div
                      style={{
                        aspectRatio: "1.53",
                        backgroundColor: "var(--bb-surface-deep)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        color: "var(--bb-pink)",
                        fontSize: "0.78rem",
                      }}
                    >
                      PLAYER 2
                    </div>
                    <figcaption>CHALLENGER</figcaption>
                  </figure>
                )}

                <span className="bb-vs-badge" aria-hidden="true">
                  VS
                </span>
              </div>

              <div className="bb-meter-wrap">
                <div className="bb-meter-label-row tabular-nums">
                  <span>SALT METER</span>
                  <span>{saltPct}%</span>
                </div>
                <SteppedMeter pct={saltPct} segments={14} tone="lime" />
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="bb-container bb-lobby-content">
        {/* 11 AWARD CARDS GRID */}
        <section
          id="award-plaques"
          aria-label={`The ${awards.length || 11} Official Award Categories`}
        >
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
            <h2 className="bb-section-heading" style={{ flex: 1, margin: 0 }}>
              SELECT AWARD ({awards.length || 11})
            </h2>
            <button
              type="button"
              onClick={() => openNominateModal()}
              className="bb-btn-secondary"
              style={{ flexShrink: 0 }}
            >
              + Nominate a deck
            </button>
          </div>

          {loading && awards.length === 0 ? (
            <div className="bb-awards-grid">
              {Array.from({ length: 11 }).map((_, i) => (
                <div
                  key={i}
                  className="bb-award-card"
                  data-accent={getAwardAccent(i).key}
                  style={{ minHeight: 132, opacity: 0.5 }}
                />
              ))}
            </div>
          ) : (
            <div className="bb-awards-grid">
              {awards.map((award, idx) => {
                const stats = totalsByAward[award.id];
                const isSealed = Boolean(stats?.viewerVoted);
                const leader = stats?.leader ?? null;
                const accent = getAwardAccent(idx);

                return (
                  <Link
                    key={award.id}
                    href={`/awards/${award.id}`}
                    className="bb-award-card"
                    data-accent={accent.key}
                    data-sealed={isSealed ? "true" : "false"}
                  >
                    {isSealed && (
                      <span
                        className="bb-award-card-check"
                        title="Ballot sealed"
                        aria-label="Ballot sealed"
                      >
                        ✓
                      </span>
                    )}

                    <div className="bb-award-thumb">
                      <AwardHeroBanner
                        sortOrder={award.sortOrder}
                        title={award.title}
                        priority={idx < 3}
                        variant="plaque"
                        accentHex={accent.hex}
                      />
                    </div>

                    <div className="bb-award-card-body">
                      <div>
                        <div className="bb-award-card-top">
                          <span className="bb-award-index tabular-nums">
                            {String(idx + 1).padStart(2, "0")} •{" "}
                            {isSealed ? "SEALED" : "OPEN"}
                          </span>
                        </div>

                        <h3 className="bb-award-title">{award.title}</h3>
                        <p className="bb-award-citation">{award.citation}</p>
                      </div>

                      <div className="bb-award-footer">
                        {leader ? (
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 7,
                              minWidth: 0,
                            }}
                          >
                            <img
                              src={leader.artCropUrl}
                              alt=""
                              loading="lazy"
                              style={{
                                width: 26,
                                height: 26,
                                borderRadius: 2,
                                objectFit: "cover",
                                border: `1px solid ${accent.hex}`,
                                flexShrink: 0,
                              }}
                            />
                            <div style={{ minWidth: 0 }}>
                              <div
                                style={{
                                  fontSize: "0.75rem",
                                  fontWeight: 700,
                                  color: "var(--bb-ink)",
                                  whiteSpace: "nowrap",
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                }}
                              >
                                1st: {leader.deckName || leader.commanderName}
                              </div>
                              <div
                                className="tabular-nums"
                                style={{
                                  fontSize: "0.68rem",
                                  color: "var(--bb-lime)",
                                  fontWeight: 700,
                                }}
                              >
                                {leader.totalScore} pts · {stats?.voterCount ?? 0} ballots
                              </div>
                            </div>
                          </div>
                        ) : (
                          <span
                            className="tabular-nums"
                            style={{
                              fontSize: "0.72rem",
                              color: "var(--bb-ink-muted)",
                              whiteSpace: "nowrap",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                            }}
                          >
                            🔒{" "}
                            {(stats?.sealedCount ?? 0) > 0
                              ? `${stats!.sealedCount} ${
                                  stats!.sealedCount === 1 ? "deck" : "decks"
                                } locked`
                              : `Unseals at ${revealThreshold} votes`}
                          </span>
                        )}

                        <span
                          className="font-display"
                          style={{
                            fontSize: "0.68rem",
                            color: accent.hex,
                            whiteSpace: "nowrap",
                            flexShrink: 0,
                          }}
                        >
                          VOTE →
                        </span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        {/* DECK OF THE YEAR SPOTLIGHT */}
        <section aria-label="Deck of the Year Spotlight" style={{ marginTop: 42 }}>
          <DecoDivider label="OVERALL LEADER — DECK OF THE YEAR" />

          {entries.length > 0 && overallLeader ? (
            <div
              className="bb-panel bb-panel--paper"
              style={{
                padding: "22px 24px",
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
                gap: 22,
                alignItems: "center",
              }}
            >
              <div style={{ display: "flex", justifyContent: "center" }}>
                <CommanderCard3D
                  commanderName={overallLeader.entry.commanderName}
                  deckName={overallLeader.entry.deckName}
                  artCropUrl={overallLeader.entry.artCropUrl}
                  colors={overallLeader.entry.colors}
                  setCode={overallLeader.entry.setCode}
                  podiumRank={1}
                  portrait
                  width={186}
                  onClick={() => inspectEntry(overallLeader.entry)}
                />
              </div>

              <div>
                <div
                  className="font-display"
                  style={{
                    fontSize: "0.72rem",
                    color: "var(--bb-pink-shadow)",
                    marginBottom: 4,
                  }}
                >
                  ★ CURRENT GRAND PRIX #1
                </div>
                <h2
                  className="font-display"
                  style={{
                    margin: "0 0 6px",
                    fontSize: "clamp(1.3rem, 2.3vw, 1.9rem)",
                    color: "var(--bb-ink-dark)",
                    lineHeight: 1.12,
                  }}
                >
                  {overallLeader.entry.deckName || overallLeader.entry.commanderName}
                </h2>
                {overallLeader.entry.deckName && (
                  <div
                    style={{
                      fontSize: "0.88rem",
                      color: "#334c70",
                      fontWeight: 700,
                      marginBottom: 10,
                    }}
                  >
                    Commander: {overallLeader.entry.commanderName}
                  </div>
                )}

                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    gap: 8,
                    marginBottom: 12,
                  }}
                >
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "4px 10px",
                      borderRadius: 2,
                      backgroundColor: "var(--bb-ink-dark)",
                      color: "var(--bb-ink)",
                      fontSize: "0.74rem",
                      fontWeight: 700,
                      textTransform: "uppercase",
                    }}
                  >
                    <span
                      className="pilot-dot"
                      style={{ backgroundColor: overallLeader.owner.color }}
                    />
                    PILOT: {overallLeader.owner.name}
                  </span>
                  <span
                    className="tabular-nums font-display"
                    style={{
                      padding: "4px 10px",
                      borderRadius: 2,
                      backgroundColor: "var(--bb-lime)",
                      border: "1px solid var(--bb-ink-dark)",
                      color: "var(--bb-ink-dark)",
                      fontSize: "0.74rem",
                    }}
                  >
                    {overallLeader.totalScore} PTS · 🧂 {overallLeader.upvoteCount}
                  </span>
                  {overallLeader.leadingAwardsCount > 0 && (
                    <span
                      className="tabular-nums"
                      style={{
                        fontSize: "0.8rem",
                        color: "#1e3a5f",
                        fontWeight: 700,
                      }}
                    >
                      Leading {overallLeader.leadingAwardsCount}{" "}
                      {overallLeader.leadingAwardsCount === 1
                        ? "category"
                        : "categories"}
                    </span>
                  )}
                </div>

                {overallLeader.entry.tagline && (
                  <p
                    style={{
                      margin: "0 0 16px",
                      color: "#223450",
                      fontWeight: 500,
                      lineHeight: 1.4,
                    }}
                  >
                    &ldquo;{overallLeader.entry.tagline}&rdquo;
                  </p>
                )}

                <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                  <Link
                    href="/ceremony"
                    className="bb-btn-primary"
                    style={{ padding: "10px 18px", fontSize: "0.78rem" }}
                  >
                    Full standings →
                  </Link>
                  <button
                    type="button"
                    onClick={() => inspectEntry(overallLeader.entry)}
                    style={{
                      padding: "10px 16px",
                      borderRadius: 2,
                      backgroundColor: "var(--bb-ink-dark)",
                      color: "var(--bb-cyan)",
                      border: "2px solid var(--bb-ink-dark)",
                      fontFamily: "var(--font-display)",
                      fontSize: "0.74rem",
                    }}
                  >
                    Inspect dossier
                  </button>
                </div>
              </div>
            </div>
          ) : entries.length > 0 ? (
            <SealedEnvelopeState
              heading="OVERALL LEADER LOCKED"
              sealedCount={overallSealedCount}
              revealThreshold={revealThreshold}
            />
          ) : (
            <div className="bb-panel bb-panel--pink" style={{ padding: "28px 22px", textAlign: "center" }}>
              <h2
                className="font-display"
                style={{ margin: "0 0 8px", fontSize: "1.2rem", color: "var(--bb-ink)" }}
              >
                NO DECKS ON THE BRACKET YET
              </h2>
              <p
                style={{
                  margin: "0 auto 18px",
                  maxWidth: 480,
                  color: "var(--bb-ink-soft)",
                  fontSize: "0.92rem",
                }}
              >
                Throw the first commander onto the ballot. Just pick a card and its
                pilot — no full decklists needed.
              </p>
              <button
                type="button"
                onClick={() => openNominateModal()}
                className="bb-btn-primary"
              >
                + Nominate the first deck
              </button>
            </div>
          )}
        </section>

        {/* LIVE TABLE WIRE */}
        <section aria-label="Live Voting Feed" style={{ marginTop: 40 }}>
          <DecoDivider label="TABLE WIRE — RECENT ACTIVITY" />

          <div className="bb-panel bb-panel--cyan" style={{ padding: "18px 20px" }}>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                marginBottom: 14,
              }}
            >
              <div>
                <h3
                  className="font-display"
                  style={{ margin: 0, fontSize: "0.95rem", color: "var(--bb-ink)" }}
                >
                  BALLOT FEED
                </h3>
                <p style={{ margin: "2px 0 0", fontSize: "0.82rem", color: "var(--bb-ink-muted)" }}>
                  Deck picks stay hidden until a nominee hits {revealThreshold} distinct voters.
                </p>
              </div>
              <span
                className="font-display"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: "0.72rem",
                  color: "var(--bb-lime)",
                }}
              >
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 9999,
                    backgroundColor: "var(--bb-lime)",
                  }}
                />
                LIVE
              </span>
            </div>

            {recentEvents.length === 0 ? (
              <p
                style={{
                  margin: "10px 0 4px",
                  color: "var(--bb-ink-muted)",
                  textAlign: "center",
                  fontSize: "0.9rem",
                }}
              >
                All quiet at the table — waiting for the first petty ballot to drop.
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {recentEvents.slice(0, 12).map((ev) => (
                  <div
                    key={ev.id}
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      padding: "9px 12px",
                      borderRadius: 2,
                      backgroundColor: "var(--bb-surface-deep)",
                      border: "1px solid var(--bb-border-subtle)",
                      fontSize: "0.875rem",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <span className="pilot-chip">
                        <span
                          className="pilot-dot"
                          style={{ backgroundColor: ev.memberColor }}
                        />
                        {ev.memberName}
                      </span>
                      <span style={{ color: "var(--bb-ink)" }}>
                        {describeVoteEvent(ev)}
                      </span>
                      <span style={{ color: "var(--bb-ink-muted)" }}>in</span>
                      <span style={{ color: "var(--bb-cyan)", fontWeight: 700 }}>
                        {ev.awardTitle}
                      </span>
                    </div>
                    <span
                      className="tabular-nums"
                      style={{ fontSize: "0.75rem", color: "var(--bb-ink-muted)" }}
                    >
                      {formatRelativeTime(ev.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
