"use client";

import React from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { useGala } from "./GalaContext";
import { CommanderCard3D } from "./CommanderCard3D";
import { AwardHeroBanner } from "./AwardHeroBanner";
import {
  DecoDivider,
  JankyChaliceTrophy,
  LaurelCrest,
  SealedEnvelopeState,
} from "./Ornaments";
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
    actor,
    openNominateModal,
    openProfilePicker,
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
      {/* GRAND VELVET CURTAIN MARQUEE HERO */}
      <section className="stage-hero" style={{ padding: "54px 0 58px" }}>
        <div className="spotlight-cone-left" aria-hidden="true" />
        <div className="spotlight-cone-right" aria-hidden="true" />
        <div
          className="deco-sunburst"
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 0,
            pointerEvents: "none",
          }}
        />

        {/* Decorative Art-Deco corner arch frame */}
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: "18px clamp(12px, 5vw, 72px)",
            border: "1px solid rgba(201, 162, 39, 0.28)",
            borderRadius: 8,
            pointerEvents: "none",
          }}
        />

        <div
          className="gala-container"
          style={{ position: "relative", zIndex: 3, textAlign: "center" }}
        >
          <div style={{ marginBottom: 8 }}>
            <LaurelCrest size={56}>
              <JankyChaliceTrophy size={32} />
            </LaurelCrest>
          </div>

          <div
            className="font-script"
            style={{
              fontSize: "var(--text-script)",
              color: "var(--gold-champagne)",
              marginBottom: 4,
              textShadow: "0 2px 14px rgba(0,0,0,0.8)",
            }}
          >
            An Unreasonably Prestigious Ceremony Honoring Commander Decks
          </div>

          <h1
            className="font-marquee text-gold-foil"
            style={{
              margin: "0 auto 12px",
              fontSize: "var(--text-marquee)",
              fontWeight: 900,
              maxWidth: 960,
            }}
          >
            THE 2026 JANKIES
          </h1>

          <p
            className="font-editorial"
            style={{
              margin: "0 auto 28px",
              maxWidth: 640,
              fontSize: "var(--text-subtitle)",
              fontStyle: "italic",
              color: "var(--ink-linen)",
            }}
          >
            Honoring questionable keeps, unforgivable stax, suspiciously tuned
            &ldquo;casual 7s,&rdquo; and glorious holiday table chaos. Open voting —
            no deadline — change your mind anytime.
          </p>

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "center",
              gap: 14,
            }}
          >
            {nextUnvotedAward ? (
              <Link href={`/awards/${nextUnvotedAward.id}`} className="btn-gold-foil">
                <span>✦</span>
                <span>CAST YOUR BALLOTS</span>
                <span>✦</span>
              </Link>
            ) : (
              <a href="#award-plaques" className="btn-gold-foil">
                CAST YOUR BALLOTS
              </a>
            )}

            <Link href="/ceremony" className="btn-velvet-ghost">
              LIVE CEREMONY STANDINGS
            </Link>

            <button
              type="button"
              onClick={() => openNominateModal()}
              className="btn-velvet-ghost"
            >
              + NOMINATE A COMMANDER
            </button>
          </div>

          {/* Live Gala Telemetry Strip */}
          <div
            style={{
              marginTop: 26,
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "center",
              gap: "8px 22px",
              fontSize: "0.78rem",
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: "var(--ink-linen)",
            }}
          >
            <span className="tabular-nums">
              <strong style={{ color: "var(--gold-champagne)" }}>
                {awards.length || 10}
              </strong>{" "}
              CATEGORIES
            </span>
            <span style={{ color: "var(--gold-antique)" }}>◆</span>
            <span className="tabular-nums">
              <strong style={{ color: "var(--gold-champagne)" }}>
                {entries.length}
              </strong>{" "}
              INDICTED DECKS
            </span>
            <span style={{ color: "var(--gold-antique)" }}>◆</span>
            <span className="tabular-nums">
              <strong style={{ color: "var(--gold-champagne)" }}>
                {bootstrap?.totalEnvelopesSealed ?? 0}
              </strong>{" "}
              BALLOTS SEALED
            </span>
            <span style={{ color: "var(--gold-antique)" }}>◆</span>
            <span className="tabular-nums">
              <strong style={{ color: "var(--gold-champagne)" }}>
                {bootstrap?.members.length ?? 0}
              </strong>{" "}
              VIP GUESTS
            </span>
          </div>
        </div>
      </section>

      <div className="gala-container" style={{ paddingTop: 34 }}>
        {/* DECK OF THE YEAR SPOTLIGHT */}
        <section aria-label="Deck of the Year Spotlight" style={{ marginBottom: 42 }}>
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
                    {overallLeader.totalScore} PTS • ♥ {overallLeader.upvoteCount}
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
                    className="font-editorial"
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
                    VIEW FULL GRAND PRIX
                  </Link>
                  <button
                    type="button"
                    onClick={() => inspectEntry(overallLeader.entry)}
                    className="btn-velvet-ghost"
                    style={{ padding: "10px 16px" }}
                  >
                    INSPECT DOSSIER
                  </button>
                </div>
              </div>
            </div>
          ) : entries.length > 0 ? (
            <SealedEnvelopeState
              heading="DECK OF THE YEAR ENVELOPE SEALED"
              sealedCount={overallSealedCount}
              revealThreshold={revealThreshold}
              action={
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "center",
                    gap: 10,
                  }}
                >
                  {nextUnvotedAward && (
                    <Link
                      href={`/awards/${nextUnvotedAward.id}`}
                      className="btn-gold-foil"
                      style={{ padding: "10px 18px" }}
                    >
                      CAST YOUR BALLOTS
                    </Link>
                  )}
                  <Link
                    href="/ceremony"
                    className="btn-velvet-ghost"
                    style={{ padding: "10px 16px" }}
                  >
                    LIVE CEREMONY STANDINGS
                  </Link>
                </div>
              }
            />
          ) : (
            <div
              className="jankies-plaque"
              style={{ padding: "32px 24px", textAlign: "center" }}
            >
              <div
                className="font-script"
                style={{ fontSize: "1.8rem", color: "var(--gold-champagne)" }}
              >
                The Velvet Rope Awaits
              </div>
              <h2
                className="font-display text-gold-foil"
                style={{ margin: "6px 0 10px", fontSize: "1.35rem" }}
              >
                NO DECKS HAVE WALKED THE RED CARPET YET
              </h2>
              <p
                className="font-editorial"
                style={{
                  margin: "0 auto 20px",
                  maxWidth: 540,
                  fontStyle: "italic",
                  color: "var(--ink-linen)",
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
                + NOMINATE THE FIRST COMMANDER
              </button>
            </div>
          )}
        </section>

        {/* 10 AWARD PLAQUES GRID */}
        <section id="award-plaques" aria-label="The 10 Official Award Categories">
          <DecoDivider label={`THE ${awards.length || 10} OFFICIAL CATEGORIES`} />

          {!actor && !loading && (
            <div
              style={{
                marginBottom: 20,
                padding: "12px 16px",
                borderRadius: 6,
                background: "rgba(56, 10, 19, 0.72)",
                border: "1px solid var(--gold-border-subtle)",
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
              }}
            >
              <span style={{ fontSize: "0.9rem", color: "var(--ink-linen)" }}>
                <strong style={{ color: "var(--gold-champagne)" }}>
                  Your seat is getting cold:
                </strong>{" "}
                Pick your name to seal ballots across all {awards.length || 10} categories.
              </span>
              <button
                type="button"
                onClick={openProfilePicker}
                className="btn-velvet-ghost"
                style={{ padding: "7px 14px", fontSize: "0.74rem" }}
              >
                CHECK IN AS GUEST
              </button>
            </div>
          )}

          {loading && awards.length === 0 ? (
            <div className="lobby-plaques-grid">
              {Array.from({ length: 10 }).map((_, i) => (
                <div
                  key={i}
                  className="jankies-plaque"
                  style={{ minHeight: 230, padding: 24, opacity: 0.55 }}
                />
              ))}
            </div>
          ) : (
            <div className="lobby-plaques-grid">
              {awards.map((award, idx) => {
                const stats = totalsByAward[award.id];
                const isSealed = Boolean(stats?.viewerVoted);
                const leader = stats?.leader ?? null;

                return (
                  <motion.div
                    key={award.id}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: Math.min(idx * 0.03, 0.25), duration: 0.3 }}
                  >
                    <Link
                      href={`/awards/${award.id}`}
                      className="jankies-plaque jankies-plaque-interactive jankies-plaque--with-banner"
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "space-between",
                        height: "100%",
                      }}
                    >
                      {/* 16:9 Cinematic Award Hero Banner flush with top border */}
                      <AwardHeroBanner
                        sortOrder={award.sortOrder}
                        title={award.title}
                        priority
                        variant="plaque"
                      />

                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          justifyContent: "space-between",
                          flex: 1,
                          padding: "14px 18px 16px",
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
                              marginBottom: 8,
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
                          <div style={{ margin: "2px 0 14px" }}>
                            <h2
                              className="font-display text-gold-foil"
                              style={{
                                margin: "0 0 5px",
                                fontSize: "var(--text-plaque-h2)",
                                fontWeight: 700,
                                lineHeight: 1.24,
                              }}
                            >
                              {award.title}
                            </h2>
                            <p
                              className="font-editorial"
                              style={{
                                margin: 0,
                                fontSize: "0.88rem",
                                fontStyle: "italic",
                                color: "var(--ink-linen)",
                                lineHeight: 1.4,
                              }}
                            >
                              {award.citation}
                            </p>
                          </div>
                        </div>

                        {/* Footer: Leader mini-card OR Sealed-envelope status & Enter Stage chevron */}
                        <div
                          style={{
                            paddingTop: 12,
                            borderTop: "1px solid var(--gold-border-subtle)",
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
                                    fontSize: "0.76rem",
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
                                  {leader.totalScore} pts • {stats?.voterCount ?? 0} ballots
                                </div>
                              </div>
                            </div>
                          ) : (
                            <span
                              className="tabular-nums"
                              style={{
                                fontSize: "0.74rem",
                                color: "var(--ink-linen)",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 5,
                                minWidth: 0,
                              }}
                            >
                              <span aria-hidden="true">🔒</span>
                              <span>
                                {(stats?.sealedCount ?? 0) > 0
                                  ? `Sealed • ${stats!.sealedCount} ${
                                      stats!.sealedCount === 1 ? "deck" : "decks"
                                    } in vault`
                                  : `Envelope sealed • Unseals at ${revealThreshold} votes`}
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
                            ENTER STAGE →
                          </span>
                        </div>
                      </div>
                    </Link>
                  </motion.div>
                );
              })}
            </div>
          )}
        </section>

        {/* WHISPERS ON THE RED CARPET — LIVE ACTIVITY FEED */}
        <section
          aria-label="Whispers on the Red Carpet"
          style={{ marginTop: 48 }}
        >
          <DecoDivider label="WHISPERS ON THE RED CARPET (LIVE)" />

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
                className="font-editorial"
                style={{
                  margin: "12px 0 6px",
                  fontStyle: "italic",
                  color: "var(--ink-muted)",
                  textAlign: "center",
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
