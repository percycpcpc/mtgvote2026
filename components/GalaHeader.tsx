"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { COPY } from "@/lib/constants";
import { useGala } from "./GalaContext";
import { LaurelCrest, TinselSwagValance } from "./Ornaments";
import { ScrollableTabStrip } from "./ScrollableTabStrip";

function formatEventTicker(ev: {
  memberName: string;
  action: string;
  awardTitle: string;
}): string {
  switch (ev.action) {
    case "rank_1":
      return `${ev.memberName} sealed a ballot in ${ev.awardTitle}`;
    case "rank_2":
    case "rank_3":
    case "unrank":
      return `${ev.memberName} amended a Top 3 in ${ev.awardTitle}`;
    case "upvote":
      return `${ev.memberName} dropped Table Salt ♥ in ${ev.awardTitle}`;
    default:
      return `${ev.memberName} updated their ballot in ${ev.awardTitle}`;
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
      const seenTickerKeys = new Set<string>();
      const liveEvents: string[] = [];
      for (const ev of bootstrap.recentEvents) {
        if (ev.action === "unrank" || ev.action === "remove_upvote") continue;
        const burstKey = `${ev.memberName}::${ev.awardTitle}::${Math.floor(Date.parse(ev.createdAt) / 5000)}`;
        if (seenTickerKeys.has(burstKey)) continue;
        seenTickerKeys.add(burstKey);
        liveEvents.push(formatEventTicker(ev));
        if (liveEvents.length >= 4) break;
      }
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
        <ScrollableTabStrip
          as="nav"
          ariaLabel="Mobile Navigation"
          activeKey={pathname}
          itemCount={4}
          shellClassName="mobile-subnav-shell"
          trackClassName="mobile-subnav"
          prevLabel="Scroll navigation left"
          nextLabel="Scroll navigation right"
          compactArrows
          scrollActiveOnMount
        >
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
                data-active={active ? "true" : "false"}
                className="font-display mobile-subnav-pill"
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
        </ScrollableTabStrip>
      )}

      {/* Subtle gold tinsel swag draped below header on Lobby & Ceremony */}
      {(pathname === "/" || pathname === "/ceremony") && <TinselSwagValance />}
    </>
  );
}
