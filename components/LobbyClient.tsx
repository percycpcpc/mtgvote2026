"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import { useGala } from "./GalaContext";
import { CommanderCard3D } from "./CommanderCard3D";
import { AwardHeroBanner } from "./AwardHeroBanner";
import { DecoDivider, SealedEnvelopeState } from "./Ornaments";
import { dedupeDispatchEvents, describeVoteEvent } from "@/lib/events";
import { handleScryfallImageError } from "@/lib/scryfall-urls";
import { formatDeckDisplayName } from "@/lib/voting-helpers";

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
  const {
    bootstrap,
    loading,
    actor,
    openProfilePicker,
    openNominateModal,
    inspectEntry,
  } = useGala();

  const awards = useMemo(() => bootstrap?.awards ?? [], [bootstrap?.awards]);
  const entries = useMemo(() => bootstrap?.entries ?? [], [bootstrap?.entries]);
  const members = useMemo(() => bootstrap?.members ?? [], [bootstrap?.members]);
  const totalsByAward = bootstrap?.totalsByAward ?? {};
  const recentEvents = dedupeDispatchEvents(bootstrap?.recentEvents ?? []);
  const overallLeader = bootstrap?.overallLeader ?? null;
  const overallStandings = bootstrap?.overallStandings ?? [];
  const overallSealedCount = bootstrap?.overallSealedCount ?? 0;
  const revealThreshold = bootstrap?.revealThreshold ?? 3;

  const votedIds = useMemo(
    () => new Set(bootstrap?.viewerVotedAwardIds ?? []),
    [bootstrap?.viewerVotedAwardIds]
  );

  const totalAwards = awards.length || 11;
  const votedCount = useMemo(() => {
    if (awards.length === 0) return votedIds.size;
    return awards.filter((a) => votedIds.has(a.id)).length;
  }, [awards, votedIds]);

  const allAwardsVoted = awards.length > 0 && votedCount >= awards.length;
  const nextUnvotedAward =
    awards.find((a) => !votedIds.has(a.id)) ?? awards[0] ?? null;

  const primaryCta = useMemo(() => {
    if (allAwardsVoted) {
      return {
        label: "Review votes →",
        href: "/ceremony",
      };
    }
    if (votedCount > 0 && nextUnvotedAward) {
      return {
        label: "Continue voting →",
        href: `/awards/${nextUnvotedAward.id}`,
      };
    }
    return {
      label: "Start voting →",
      href: nextUnvotedAward ? `/awards/${nextUnvotedAward.id}` : "#award-plaques",
    };
  }, [allAwardsVoted, votedCount, nextUnvotedAward]);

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
                {playerCount} friends. Zero chill. Vote for the funniest, saltiest,
                most unhinged decks of 2026.
              </p>

              {/* Personal Voting Progress Bar (replaces Salt Meter as hero focus) */}
              <div
                className="bb-hero-progress-card"
                aria-label="Your voting progress"
                data-testid="lobby-progress-card"
              >
                <div className="bb-hero-progress-top tabular-nums">
                  {actor ? (
                    <>
                      <span className="bb-hero-progress-title">
                        <span
                          className="pilot-dot"
                          style={{ backgroundColor: actor.color }}
                          aria-hidden="true"
                        />
                        <span>{actor.name}&apos;s ballot</span>
                      </span>
                      <span className="bb-hero-progress-count">
                        {votedCount} of {totalAwards} awards voted
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="bb-hero-progress-title">
                        Browse freely
                      </span>
                      <button
                        type="button"
                        onClick={() => openProfilePicker()}
                        className="bb-hero-progress-signin"
                      >
                        Sign in to track progress →
                      </button>
                    </>
                  )}
                </div>

                <div
                  className="bb-progress-segments"
                  style={{
                    gridTemplateColumns: `repeat(${totalAwards}, minmax(0, 1fr))`,
                  }}
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={totalAwards}
                  aria-valuenow={votedCount}
                  aria-label={`${votedCount} of ${totalAwards} awards voted`}
                >
                  {Array.from({ length: totalAwards }).map((_, idx) => {
                    const award = awards[idx];
                    const done = award ? votedIds.has(award.id) : idx < votedCount;
                    return (
                      <span
                        key={award?.id ?? idx}
                        className="bb-progress-seg"
                        data-done={done ? "true" : "false"}
                        title={
                          award
                            ? `${String(idx + 1).padStart(2, "0")}. ${award.title}${
                                done ? " — Voted" : ""
                              }`
                            : undefined
                        }
                      />
                    );
                  })}
                </div>
              </div>

              <div className="bb-hero-actions">
                <Link
                  href={primaryCta.href}
                  className="bb-btn-cta-skew"
                  data-testid="lobby-primary-cta"
                >
                  <span>{primaryCta.label}</span>
                </Link>

                <Link href="/ceremony" className="bb-hero-text-link">
                  View standings →
                </Link>

                <Link href="/hall" className="bb-hero-text-link bb-hero-text-link--muted">
                  Hall of Jank →
                </Link>
              </div>
            </div>

            {/* RIGHT SIDE: SKEWED VS COMMANDER CARDS */}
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
                    <img
                      src={vsLeft.artCropUrl}
                      alt={vsLeft.commanderName}
                      onError={(e) =>
                        handleScryfallImageError(
                          e.currentTarget,
                          "art",
                          vsLeft.imageUrl
                        )
                      }
                    />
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
                    <img
                      src={vsRight.artCropUrl}
                      alt={vsRight.commanderName}
                      onError={(e) =>
                        handleScryfallImageError(
                          e.currentTarget,
                          "art",
                          vsRight.imageUrl
                        )
                      }
                    />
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
              {(vsLeft || vsRight) && (
                <div className="scryfall-art-credit" style={{ marginTop: 8 }}>
                  Art: Scryfall / WotC · Tap card to inspect
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className="bb-container bb-lobby-content">
        {/* 11 AWARD CARDS GRID */}
        <section
          id="award-plaques"
          aria-label={`The ${totalAwards} Official Award Categories`}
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
              SELECT AWARD ({totalAwards})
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
                  style={{ minHeight: 132, opacity: 0.5 }}
                />
              ))}
            </div>
          ) : (
            <div className="bb-awards-grid">
              {awards.map((award, idx) => {
                const stats = totalsByAward[award.id];
                const isVoted =
                  votedIds.has(award.id) || Boolean(stats?.viewerVoted);
                const leader = stats?.leader ?? null;

                return (
                  <Link
                    key={award.id}
                    href={`/awards/${award.id}`}
                    className="bb-award-card"
                    data-voted={isVoted ? "true" : "false"}
                  >
                    <div className="bb-award-thumb">
                      <AwardHeroBanner
                        sortOrder={award.sortOrder}
                        title={award.title}
                        priority={idx < 3}
                        variant="plaque"
                      />
                    </div>

                    <div className="bb-award-card-body">
                      <div>
                        <div className="bb-award-card-top">
                          <span className="bb-award-index tabular-nums">
                            AWARD {String(idx + 1).padStart(2, "0")}
                          </span>
                          {isVoted ? (
                            <span className="bb-award-voted-badge">
                              ✓ Voted · Edit vote
                            </span>
                          ) : (
                            <span className="bb-award-open-label">Open</span>
                          )}
                        </div>

                        <h3 className="bb-award-title">{award.title}</h3>
                        <p className="bb-award-citation">{award.citation}</p>
                      </div>

                      <div className="bb-award-footer">
                        {leader ? (
                          <div className="bb-award-leader-meta">
                            <img
                              src={leader.artCropUrl}
                              alt=""
                              loading="lazy"
                              className="bb-award-leader-thumb"
                              onError={(e) =>
                                handleScryfallImageError(
                                  e.currentTarget,
                                  "art",
                                  leader.displayImageUrl
                                )
                              }
                            />
                            <div style={{ minWidth: 0 }}>
                              <div className="bb-award-leader-name">
                                1st:{" "}
                                {formatDeckDisplayName(
                                  leader.deckName,
                                  leader.commanderName
                                )}
                              </div>
                              <div className="bb-award-leader-pts tabular-nums">
                                {leader.totalScore} pts ·{" "}
                                {stats?.voterCount ?? 0} voters
                              </div>
                            </div>
                          </div>
                        ) : (
                          <span className="bb-award-sealed-status tabular-nums">
                            🔒{" "}
                            {(stats?.sealedCount ?? 0) > 0
                              ? `${stats!.sealedCount} ${
                                  stats!.sealedCount === 1 ? "deck" : "decks"
                                } locked`
                              : `Unseals at ${revealThreshold} votes`}
                          </span>
                        )}

                        <span className="bb-award-cta-link">
                          {isVoted ? "Open →" : "Vote →"}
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
        <section
          aria-label="Deck of the Year Spotlight"
          style={{ marginTop: 42 }}
        >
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
                  style={{
                    margin: "0 0 6px",
                    fontSize: "clamp(1.3rem, 2.3vw, 1.85rem)",
                    fontWeight: 700,
                    color: "var(--bb-ink-dark)",
                    lineHeight: 1.15,
                  }}
                >
                  {formatDeckDisplayName(
                    overallLeader.entry.deckName,
                    overallLeader.entry.commanderName
                  )}
                </h2>
                {overallLeader.entry.deckName &&
                  overallLeader.entry.deckName !==
                    overallLeader.entry.commanderName && (
                    <div
                      style={{
                        fontSize: "0.88rem",
                        color: "#334c70",
                        fontWeight: 600,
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
                      borderRadius: 4,
                      backgroundColor: "var(--bb-ink-dark)",
                      color: "var(--bb-ink)",
                      fontSize: "0.76rem",
                      fontWeight: 700,
                    }}
                  >
                    <span
                      className="pilot-dot"
                      style={{ backgroundColor: overallLeader.owner.color }}
                    />
                    Pilot: {overallLeader.owner.name}
                  </span>
                  <span
                    className="tabular-nums font-display"
                    style={{
                      padding: "4px 10px",
                      borderRadius: 4,
                      backgroundColor: "var(--bb-lime)",
                      border: "1px solid var(--bb-ink-dark)",
                      color: "var(--bb-ink-dark)",
                      fontSize: "0.74rem",
                    }}
                  >
                    {overallLeader.totalScore} PTS · 🧂{" "}
                    {overallLeader.upvoteCount}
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
                      borderRadius: 4,
                      backgroundColor: "var(--bb-ink-dark)",
                      color: "var(--bb-cyan)",
                      border: "2px solid var(--bb-ink-dark)",
                      fontFamily: "var(--font-display)",
                      fontSize: "0.74rem",
                    }}
                  >
                    Inspect deck
                  </button>
                  <Link
                    href="/hall"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      padding: "10px 14px",
                      borderRadius: 4,
                      border: "1.5px solid #2b4263",
                      color: "#162844",
                      fontWeight: 700,
                      fontSize: "0.82rem",
                    }}
                  >
                    Browse Hall of Jank →
                  </Link>
                </div>
              </div>
            </div>
          ) : entries.length > 0 ? (
            <SealedEnvelopeState
              heading="OVERALL LEADER LOCKED"
              sealedCount={overallSealedCount}
              revealThreshold={revealThreshold}
              action={
                <Link href="/hall" className="bb-btn-secondary">
                  Browse Hall of Jank →
                </Link>
              }
            />
          ) : (
            <div
              className="bb-panel bb-panel--pink"
              style={{ padding: "28px 22px", textAlign: "center" }}
            >
              <h2
                className="font-display"
                style={{
                  margin: "0 0 8px",
                  fontSize: "1.2rem",
                  color: "var(--bb-ink)",
                }}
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
                Throw the first commander onto the ballot. Just pick a card and
                its pilot — no full decklists needed.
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

          <div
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
                marginBottom: 14,
              }}
            >
              <div>
                <h3
                  className="font-display"
                  style={{
                    margin: 0,
                    fontSize: "0.95rem",
                    color: "var(--bb-ink)",
                  }}
                >
                  BALLOT FEED
                </h3>
                <p
                  style={{
                    margin: "2px 0 0",
                    fontSize: "0.82rem",
                    color: "var(--bb-ink-muted)",
                  }}
                >
                  Deck picks stay hidden until a nominee hits {revealThreshold}{" "}
                  distinct voters.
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
                All quiet at the table — waiting for the first petty ballot to
                drop.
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
                      <span
                        style={{ color: "var(--bb-cyan)", fontWeight: 700 }}
                      >
                        {ev.awardTitle}
                      </span>
                    </div>
                    <span
                      className="tabular-nums"
                      style={{
                        fontSize: "0.75rem",
                        color: "var(--bb-ink-muted)",
                      }}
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
