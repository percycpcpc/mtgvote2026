"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { COPY } from "@/lib/constants";
import { useGala } from "./GalaContext";
import { LaurelCrest, TinselSwagValance } from "./Ornaments";

function formatEventTicker(ev: {
  memberName: string;
  action: string;
  commanderName: string;
  awardTitle: string;
}): string {
  switch (ev.action) {
    case "rank_1":
      return `${ev.memberName} crowned ${ev.commanderName} #1 in ${ev.awardTitle}`;
    case "rank_2":
      return `${ev.memberName} ranked ${ev.commanderName} #2 in ${ev.awardTitle}`;
    case "rank_3":
      return `${ev.memberName} slotted ${ev.commanderName} #3 in ${ev.awardTitle}`;
    case "upvote":
      return `${ev.memberName} applauded ${ev.commanderName} in ${ev.awardTitle}`;
    default:
      return `${ev.memberName} amended their ballot in ${ev.awardTitle}`;
  }
}

export function GalaHeader() {
  const pathname = usePathname();
  const { bootstrap, actor, openProfilePicker } = useGala();

  const totalAwards = bootstrap?.awards.length || 10;
  const votedCount = bootstrap?.viewerVotedAwardIds.length || 0;
  const isAwardStage = pathname.startsWith("/awards/");

  const tickerSegments = useMemo(() => {
    const items: string[] = [COPY.tickerHeadline];
    if (bootstrap) {
      if (bootstrap.totalEnvelopesSealed > 0) {
        items.push(
          `${bootstrap.totalEnvelopesSealed} BALLOTS SEALED ACROSS ${totalAwards} CATEGORIES`
        );
      }
      const liveEvents = bootstrap.recentEvents
        .filter((e) => e.action !== "unrank" && e.action !== "remove_upvote")
        .slice(0, 4)
        .map(formatEventTicker);
      items.push(...liveEvents);
    }
    items.push(...COPY.tickerExtras);
    return items;
  }, [bootstrap, totalAwards]);

  const navItems = [
    { href: "/", label: "RED CARPET", match: (p: string) => p === "/" || p.startsWith("/awards/") },
    { href: "/ceremony", label: "LIVE CEREMONY", match: (p: string) => p.startsWith("/ceremony") },
    { href: "/hall", label: "HALL OF JANK", match: (p: string) => p.startsWith("/hall") },
    { href: "/admin", label: "COMMITTEE", match: (p: string) => p.startsWith("/admin") },
  ];

  return (
    <>
      {/* Top Red Carpet Ticker (NO deadline — open voting!) */}
      <div className="ticker-bar" aria-label="Live Red Carpet Wire">
        <div className="ticker-track">
          {tickerSegments.map((seg, idx) => (
            <span key={idx}>
              <span className="ticker-diamond">◆</span>
              {seg}
            </span>
          ))}
        </div>
      </div>

      {/* Main Translucent Velvet Gala Navigation Bar */}
      <header className="gala-header">
        <div
          className={`gala-container gala-header-inner ${isAwardStage ? "gala-header-stage" : ""}`}
        >
          {/* Left: Back link on stage OR Crest + Wordmark */}
          <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
            {isAwardStage ? (
              <Link
                href="/"
                className="font-display"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  fontSize: "0.75rem",
                  fontWeight: 700,
                  color: "var(--gold-champagne)",
                  letterSpacing: "0.08em",
                  whiteSpace: "nowrap",
                }}
              >
                ← LOBBY
              </Link>
            ) : (
              <Link
                href="/"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  minWidth: 0,
                }}
              >
                <span className="header-crest-wrap">
                  <LaurelCrest size={28}>
                    <span style={{ fontSize: "0.68rem", color: "var(--gold-champagne)" }}>★</span>
                  </LaurelCrest>
                </span>
                <span
                  className="font-marquee text-gold-foil header-brand-text"
                  style={{
                    fontWeight: 900,
                    whiteSpace: "nowrap",
                  }}
                >
                  THE 2026 JANKIES
                </span>
              </Link>
            )}
          </div>

          {/* Center: Compact wordmark on mobile award stage OR Desktop Nav Links */}
          {isAwardStage && (
            <Link
              href="/"
              className="font-marquee text-gold-foil mobile-stage-brand"
              style={{
                fontSize: "0.84rem",
                fontWeight: 900,
                whiteSpace: "nowrap",
                textAlign: "center",
              }}
            >
              2026 JANKIES
            </Link>
          )}

          <nav className="gala-nav-links" aria-label="Main Gala Navigation">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="gala-nav-link"
                data-active={item.match(pathname) ? "true" : "false"}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          {/* Right: Voter Identity Pill */}
          <button
            type="button"
            onClick={openProfilePicker}
            className="voter-pill"
            title="Switch guest profile"
          >
            {actor ? (
              <>
                <span
                  className="pilot-dot"
                  style={{ backgroundColor: actor.color, color: actor.color }}
                />
                <span>{actor.name}</span>
                <span
                  className="tabular-nums voter-pill-count"
                  style={{
                    color: "var(--ink-linen)",
                    fontSize: "0.68rem",
                    borderLeft: "1px solid var(--gold-border-subtle)",
                    paddingLeft: 8,
                  }}
                >
                  {votedCount}/{totalAwards} VOTED
                </span>
              </>
            ) : (
              <span>✦ SIGN IN</span>
            )}
          </button>
        </div>
      </header>

      {/* Mobile top sub-navigation on non-stage routes (never collides with mobile ballot dock) */}
      {!isAwardStage && (
        <nav className="mobile-subnav" aria-label="Mobile Navigation">
          {[
            { href: "/", label: "LOBBY", match: (p: string) => p === "/" || p.startsWith("/awards/") },
            { href: "/ceremony", label: "CEREMONY", match: (p: string) => p.startsWith("/ceremony") },
            { href: "/hall", label: "HALL OF JANK", match: (p: string) => p.startsWith("/hall") },
            { href: "/admin", label: "VAULT", match: (p: string) => p.startsWith("/admin") },
          ].map((item) => {
            const active = item.match(pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                className="font-display"
                style={{
                  padding: "6px 11px",
                  borderRadius: 9999,
                  fontSize: "0.64rem",
                  fontWeight: 700,
                  letterSpacing: "0.08em",
                  whiteSpace: "nowrap",
                  flexShrink: 0,
                  background: active
                    ? "linear-gradient(135deg, #c9a227, #f2d675)"
                    : "rgba(38, 9, 14, 0.85)",
                  color: active ? "var(--ink-on-gold)" : "var(--ink-linen)",
                  border: active
                    ? "1px solid #fbf0c4"
                    : "1px solid var(--gold-border-subtle)",
                }}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      )}

      {/* Subtle gold tinsel swag draped below header on Lobby & Ceremony */}
      {(pathname === "/" || pathname === "/ceremony") && <TinselSwagValance />}
    </>
  );
}
