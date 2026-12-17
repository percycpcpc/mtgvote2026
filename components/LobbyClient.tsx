"use client";

import React from "react";
import Link from "next/link";
import { useGala } from "./GalaContext";
import { CommanderCard3D } from "./CommanderCard3D";
import { AwardHeroBanner } from "./AwardHeroBanner";
import { DecoDivider, SealedEnvelopeState } from "./Ornaments";
import type { VoteEventDTO } from "@/lib/types";

function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
  if (diffSec < 45) return "just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function describeEvent(ev: VoteEventDTO): string {
  switch (ev.action) {
    case "rank_1":
      return "sealed a ballot";
    case "rank_2":
    case "rank_3":
    case "unrank":
      return "amended a Top 3";
    case "upvote":
      return "dropped Table Salt ♥ into the vault";
    case "remove_upvote":
      return "retracted a ♥ vote";
    default:
      return "updated their ballot";
  }
}

function dedupeDispatchEvents(events: VoteEventDTO[]): VoteEventDTO[] {
  const seen = new Set<string>();
  const out: VoteEventDTO[] = [];
  for (const ev of events) {
    const isBallotAction =
      ev.action === "rank_1" ||
      ev.action === "rank_2" ||
      ev.action === "rank_3" ||
      ev.action === "unrank";
    const bucket = Math.floor(Date.parse(ev.createdAt) / 5000);
    const key = isBallotAction
      ? `ballot::${ev.memberName}::${ev.awardTitle}::${bucket}`
      : `${ev.action}::${ev.memberName}::${ev.awardTitle}::${ev.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(ev);
    if (out.length >= 12) break;
  }
  return out;
}

export function LobbyClient() {
  const {
    bootstrap,
    loading,
    openNominateModal,
    inspectEntry,
  } = useGala();

  const awards = bootstrap?.awards ?? [];
  const entries = bootstrap?.entries ?? [];
  const totalsByAward = bootstrap?.totalsByAward ?? {};
  const recentEvents = dedupeDispatchEvents(bootstrap?.recentEvents ?? []);
  const overallLeader = bootstrap?.overallLeader ?? null;
  const overallSealedCount = bootstrap?.overallSealedCount ?? 0;
  const revealThreshold = bootstrap?.revealThreshold ?? 3;
  const votedIds = new Set(bootstrap?.viewerVotedAwardIds ?? []);

  const nextUnvotedAward =
    awards.find((a) => !votedIds.has(a.id)) ?? awards[0] ?? null;

  return (
    <div>
      {/* COMPACT VELVET MARQUEE HERO */}
      <section className="stage-hero lobby-hero">
        <div className="spotlight-cone-left" aria-hidden="true" />
        <div className="spotlight-cone-right" aria-hidden="true" />

        <div
          className="gala-container"
          style={{ position: "relative", zIndex: 3, textAlign: "center" }}
        >
          <h1 className="font-marquee text-gold-foil lobby-hero-title">
            THE 2026 JANKIES
          </h1>

          <p className="lobby-hero-tagline">
            Questionable keeps, unforgivable stax, and suspiciously tuned
            &ldquo;Bracket 2&rdquo; decks.
          </p>

          <div className="lobby-hero-actions">
            {nextUnvotedAward ? (
              <Link
                href={`/awards/${nextUnvotedAward.id}`}
                className="btn-gold-foil lobby-hero-cta"
              >
                Start voting
              </Link>
            ) : (
              <a href="#award-plaques" className="btn-gold-foil lobby-hero-cta">
                Start voting
              </a>
            )}

            <Link href="/ceremony" className="lobby-hero-link">
              View standings →
            </Link>
          </div>
        </div>
      </section>

      <div className="gala-container lobby-content-wrap">
        {/* 10 AWARD PLAQUES GRID (FIRST IN VIEWPORT) */}
        <section id="award-plaques" aria-label="The 10 Official Award Categories">
          <div className="lobby-section-bar">
            <h2 className="font-display lobby-section-heading">
              {awards.length || 10} OFFICIAL CATEGORIES
            </h2>
            <button
              type="button"
              onClick={() => openNominateModal()}
              className="lobby-nominate-link"
            >
              + Nominate a deck
            </button>
          </div>

          {loading && awards.length === 0 ? (
            <div className="lobby-plaques-grid">
              {Array.from({ length: 10 }).map((_, i) => (
                <div
                  key={i}
                  className="jankies-plaque jankies-plaque--with-banner"
                  style={{ opacity: 0.55 }}
                >
                  <div className="award-hero-frame award-hero-frame--plaque">
                    <div className="award-hero-media" data-loaded="true" />
                  </div>
                  <div style={{ height: 170 }} />
                </div>
              ))}
            </div>
          ) : (
            <div className="lobby-plaques-grid">
              {awards.map((award, idx) => {
                const stats = totalsByAward[award.id];
                const isSealed = Boolean(stats?.viewerVoted);
                const leader = stats?.leader ?? null;

                return (
                  <Link
                    key={award.id}
                    href={`/awards/${award.id}`}
                    className="jankies-plaque jankies-plaque-interactive jankies-plaque--with-banner"
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                      height: "100%",
                    }}
                  >
                    {/* 16:9 Cinematic Award Hero Banner: priority for first 2 only */}
                    <AwardHeroBanner
                      sortOrder={award.sortOrder}
                      title={award.title}
                      priority={idx < 2}
                      variant="plaque"
                    />

                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "space-between",
                        flex: 1,
                        padding: "13px 16px 14px",
                      }}
                    >
                      <div>
                        {/* Top bar: Category index + Sealed/Vote badge */}
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 8,
                            marginBottom: 7,
                          }}
                        >
                          <span
                            className="font-display tabular-nums"
                            style={{
                              fontSize: "0.66rem",
                              color: "var(--ink-muted)",
                              letterSpacing: "0.12em",
                            }}
                          >
                            CATEGORY {String(idx + 1).padStart(2, "0")} OF {awards.length}
                          </span>
                          {isSealed ? (
                            <span className="badge-sealed">✓ BALLOT SEALED</span>
                          ) : (
                            <span className="badge-vote-now">VOTE NOW</span>
                          )}
                        </div>

                        {/* Title + Citation */}
                        <div style={{ margin: "2px 0 12px" }}>
                          <h3
                            className="font-display text-gold-foil"
                            style={{
                              margin: "0 0 5px",
                              fontSize: "var(--text-plaque-h2)",
                              fontWeight: 700,
                              lineHeight: 1.24,
                            }}
                          >
                            {award.title}
                          </h3>
                          <p
                            style={{
                              margin: 0,
                              fontSize: "0.86rem",
                              color: "var(--ink-linen)",
                              lineHeight: 1.4,
                            }}
                          >
                            {award.citation}
                          </p>
                        </div>
                      </div>

                      {/* Footer: Leader mini-card OR Sealed-envelope status & Enter Stage */}
                      <div
                        style={{
                          paddingTop: 11,
                          borderTop: "1px solid rgba(201, 162, 39, 0.22)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 10,
                        }}
                      >
                        {leader ? (
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 8,
                              minWidth: 0,
                            }}
                          >
                            <img
                              src={leader.artCropUrl}
                              alt=""
                              loading="lazy"
                              style={{
                                width: 32,
                                height: 32,
                                borderRadius: 4,
                                objectFit: "cover",
                                border: "1px solid var(--gold-primary)",
                                flexShrink: 0,
                              }}
                            />
                            <div style={{ minWidth: 0 }}>
                              <div
                                style={{
                                  fontSize: "0.78rem",
                                  fontWeight: 700,
                                  color: "var(--ink-ivory)",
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
                                  fontSize: "0.7rem",
                                  color: "var(--gold-champagne)",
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
                              fontSize: "0.75rem",
                              color: "var(--ink-muted)",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 5,
                              minWidth: 0,
                            }}
                          >
                            <span aria-hidden="true">🔒</span>
                            <span>
                              {(stats?.sealedCount ?? 0) > 0
                                ? `Sealed · ${stats!.sealedCount} ${
                                    stats!.sealedCount === 1 ? "deck" : "decks"
                                  } in vault`
                                : `Unseals at ${revealThreshold} votes`}
                            </span>
                          </span>
                        )}

                        <span
                          className="font-display"
                          style={{
                            fontSize: "0.7rem",
                            color: "var(--gold-champagne)",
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

        {/* DECK OF THE YEAR SPOTLIGHT (BELOW THE 10 AWARD PLAQUES) */}
        <section
          aria-label="Deck of the Year Spotlight"
          style={{ marginTop: 42 }}
        >
          <DecoDivider label="DECK OF THE YEAR — GRAND PRIX" />

          {entries.length > 0 && overallLeader ? (
            <div
              className="jankies-plaque"
              style={{
                padding: "24px 26px",
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
                gap: 24,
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
                  width={182}
                  onClick={() => inspectEntry(overallLeader.entry)}
                />
              </div>

              <div style={{ gridColumn: "span 1" }}>
                <div
                  className="font-display"
                  style={{
                    fontSize: "0.72rem",
                    color: "var(--gold-primary)",
                    letterSpacing: "0.14em",
                  }}
                >
                  ★ CURRENT GRAND PRIX FRONT-RUNNER
                </div>
                <div
                  className="font-script"
                  style={{
                    fontSize: "1.75rem",
                    color: "var(--gold-champagne)",
                    marginTop: 2,
                  }}
                >
                  Deck of the Year Spotlight
                </div>
                <h2
                  className="font-editorial"
                  style={{
                    margin: "4px 0 8px",
                    fontSize: "clamp(1.35rem, 2.2vw, 1.9rem)",
                    color: "var(--ink-ivory)",
                    lineHeight: 1.18,
                  }}
                >
                  {overallLeader.entry.deckName || overallLeader.entry.commanderName}
                </h2>
                {overallLeader.entry.deckName && (
                  <div
                    style={{
                      fontSize: "0.88rem",
                      color: "var(--gold-champagne)",
                      marginBottom: 8,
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
                    gap: 10,
                    marginBottom: 12,
                  }}
                >
                  <span className="pilot-chip">
                    <span
                      className="pilot-dot"
                      style={{
                        backgroundColor: overallLeader.owner.color,
                        color: overallLeader.owner.color,
                      }}
                    />
                    PILOT: {overallLeader.owner.name}
                  </span>
                  <span
                    className="tabular-nums font-display"
                    style={{
                      padding: "4px 10px",
                      borderRadius: 4,
                      background: "rgba(201,162,39,0.18)",
                      border: "1px solid var(--gold-border-strong)",
                      color: "var(--gold-pale)",
                      fontSize: "0.76rem",
                      fontWeight: 700,
                    }}
                  >
                    {overallLeader.totalScore} PTS · ♥ {overallLeader.upvoteCount}
                  </span>
                  {overallLeader.leadingAwardsCount > 0 && (
                    <span
                      className="tabular-nums"
                      style={{
                        fontSize: "0.78rem",
                        color: "var(--accent-holly-light)",
                        fontWeight: 600,
                      }}
                    >
                      Leading {overallLeader.leadingAwardsCount}{" "}
                      {overallLeader.leadingAwardsCount === 1 ? "category" : "categories"}
                    </span>
                  )}
                </div>

                {overallLeader.entry.tagline && (
                  <p
                    style={{
                      margin: "0 0 16px",
                      fontStyle: "italic",
                      color: "var(--ink-linen)",
                    }}
                  >
                    &ldquo;{overallLeader.entry.tagline}&rdquo;
                  </p>
                )}

                <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                  <Link href="/ceremony" className="btn-gold-foil" style={{ padding: "10px 18px" }}>
                    View full standings
                  </Link>
                  <button
                    type="button"
                    onClick={() => inspectEntry(overallLeader.entry)}
                    className="btn-velvet-ghost"
                    style={{ padding: "10px 16px" }}
                  >
                    Inspect dossier
                  </button>
                </div>
              </div>
            </div>
          ) : entries.length > 0 ? (
            <SealedEnvelopeState
              heading="DECK OF THE YEAR ENVELOPE SEALED"
              sealedCount={overallSealedCount}
              revealThreshold={revealThreshold}
            />
          ) : (
            <div
              className="jankies-plaque"
              style={{ padding: "28px 22px", textAlign: "center" }}
            >
              <h2
                className="font-display text-gold-foil"
                style={{ margin: "0 0 8px", fontSize: "1.25rem" }}
              >
                NO DECKS HAVE WALKED THE RED CARPET YET
              </h2>
              <p
                style={{
                  margin: "0 auto 18px",
                  maxWidth: 500,
                  color: "var(--ink-linen)",
                  fontSize: "0.92rem",
                }}
              >
                Nominate a crime against the format before the Committee intervenes.
                Just pick a Commander and its Pilot — zero decklist entry required.
              </p>
              <button
                type="button"
                onClick={() => openNominateModal()}
                className="btn-gold-foil"
              >
                + Nominate the first commander
              </button>
            </div>
          )}
        </section>

        {/* WHISPERS ON THE RED CARPET — LIVE ACTIVITY FEED */}
        <section
          aria-label="Whispers on the Red Carpet"
          style={{ marginTop: 42 }}
        >
          <DecoDivider label="WHISPERS ON THE RED CARPET" />

          <div className="jankies-plaque" style={{ padding: "20px 22px" }}>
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
                  style={{
                    margin: 0,
                    fontSize: "0.95rem",
                    color: "var(--gold-champagne)",
                  }}
                >
                  LIVE ACADEMY DISPATCH
                </h3>
                <p style={{ margin: "2px 0 0", fontSize: "0.82rem", color: "var(--ink-muted)" }}>
                  Live whispers from the voting booth — standings unseal once a deck hits{" "}
                  {revealThreshold} votes.
                </p>
              </div>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: "0.72rem",
                  color: "var(--accent-holly-light)",
                  fontFamily: "var(--font-display)",
                  letterSpacing: "0.1em",
                }}
              >
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: "9999px",
                    background: "var(--accent-holly-light)",
                    boxShadow: "0 0 8px var(--accent-holly-light)",
                  }}
                />
                LIVE WIRE
              </span>
            </div>

            {recentEvents.length === 0 ? (
              <p
                style={{
                  margin: "12px 0 6px",
                  color: "var(--ink-muted)",
                  textAlign: "center",
                  fontSize: "0.9rem",
                }}
              >
                The microphones are hot, waiting for the first petty ballot to drop.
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
                      borderRadius: 4,
                      background: "rgba(20, 9, 11, 0.58)",
                      border: "1px solid rgba(201, 162, 39, 0.16)",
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
                          style={{
                            backgroundColor: ev.memberColor,
                            color: ev.memberColor,
                          }}
                        />
                        {ev.memberName}
                      </span>
                      <span style={{ color: "var(--ink-ivory)" }}>
                        {describeEvent(ev)}
                      </span>
                      <span style={{ color: "var(--ink-muted)" }}>in</span>
                      <span style={{ color: "var(--gold-champagne)", fontWeight: 600 }}>
                        {ev.awardTitle}
                      </span>
                    </div>
                    <span
                      className="tabular-nums"
                      style={{ fontSize: "0.75rem", color: "var(--ink-muted)" }}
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
