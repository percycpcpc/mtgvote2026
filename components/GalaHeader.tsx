"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useGala } from "./GalaContext";

const NAV_ITEMS = [
  { href: "/", label: "Awards", match: (p: string) => p === "/" || p.startsWith("/awards/") },
  { href: "/ceremony", label: "Standings", match: (p: string) => p.startsWith("/ceremony") },
  { href: "/hall", label: "Hall", match: (p: string) => p.startsWith("/hall") },
  { href: "/admin", label: "Vault", match: (p: string) => p.startsWith("/admin") },
];

export function GalaHeader() {
  const pathname = usePathname();
  const { bootstrap, actor, openProfilePicker } = useGala();

  const totalAwards = bootstrap?.awards.length || 10;
  const entriesCount = bootstrap?.entries.length ?? 0;
  const votedCount = bootstrap?.viewerVotedAwardIds.length || 0;
  const sealedBallots = bootstrap?.totalEnvelopesSealed ?? 0;

  return (
    <>
      {/* Compact static status bar on desktop only (omitted on narrow screens) */}
      <div className="status-strip" aria-label="Gala Status">
        <div className="gala-container status-strip-inner">
          <span className="tabular-nums">
            OPEN VOTING · NO DEADLINE · {entriesCount}{" "}
            {entriesCount === 1 ? "DECK" : "DECKS"} NOMINATED
            {sealedBallots > 0 ? ` · ${sealedBallots} BALLOTS SEALED` : ""}
          </span>
        </div>
      </div>

      {/* Single-row sticky navigation bar (desktop 60px, mobile 54px) */}
      <header className="gala-header">
        <div className="gala-container gala-header-inner">
          <Link href="/" className="header-brand-link" aria-label="The 2026 Jankies Home">
            <span className="font-marquee text-gold-foil header-brand-text">
              <span className="header-brand-prefix">THE 2026 </span>JANKIES
            </span>
          </Link>

          <nav className="gala-nav-links" aria-label="Main Navigation">
            {NAV_ITEMS.map((item) => (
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

          <button
            type="button"
            onClick={() => openProfilePicker()}
            className="voter-pill"
            title={actor ? `Signed in as ${actor.name} — switch player` : "Sign in to vote"}
          >
            {actor ? (
              <>
                <span
                  className="pilot-dot"
                  style={{ backgroundColor: actor.color, color: actor.color }}
                />
                <span className="voter-pill-name">{actor.name}</span>
                <span className="tabular-nums voter-pill-count">
                  {votedCount}/{totalAwards}
                </span>
              </>
            ) : (
              <span>Sign in</span>
            )}
          </button>
        </div>
      </header>
    </>
  );
}
