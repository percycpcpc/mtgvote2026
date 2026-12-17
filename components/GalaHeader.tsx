"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useGala } from "./GalaContext";

const NAV_ITEMS = [
  {
    href: "/",
    label: "Awards",
    match: (p: string) => p === "/" || p.startsWith("/awards/"),
    desktopOnly: false,
  },
  {
    href: "/ceremony",
    label: "Standings",
    match: (p: string) => p.startsWith("/ceremony"),
    desktopOnly: false,
  },
  {
    href: "/hall",
    label: "Hall of Jank",
    match: (p: string) => p.startsWith("/hall"),
    desktopOnly: false,
  },
  {
    href: "/admin",
    label: "Vault",
    match: (p: string) => p.startsWith("/admin"),
    desktopOnly: true,
  },
];

export function GalaHeader() {
  const pathname = usePathname();
  const { bootstrap, actor, openProfilePicker } = useGala();

  const totalAwards = bootstrap?.awards.length || 11;
  const votedCount = bootstrap?.viewerVotedAwardIds.length || 0;
  const isAwardRoute = pathname.startsWith("/awards/");

  return (
    <header className="bb-header" data-route={isAwardRoute ? "award" : "default"}>
      <div className="bb-container bb-header-inner">
        <Link href="/" className="bb-brand" aria-label="The 2026 Jankies Home">
          <span className="bb-brand-die" aria-hidden="true">
            ⚄
          </span>
          <span className="bb-brand-label">Jankies</span>
          <span className="bb-brand-edition">2026 AWARDS</span>
        </Link>

        <nav className="bb-nav-links" aria-label="Main Navigation">
          {NAV_ITEMS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={
                item.desktopOnly
                  ? "bb-nav-link bb-nav-link--desktop-only"
                  : "bb-nav-link"
              }
              data-active={item.match(pathname) ? "true" : "false"}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="bb-header-right">
          {actor && (
            <div
              className="bb-header-progress"
              aria-label={`${votedCount} of ${totalAwards} awards voted`}
            >
              <span
                className="bb-mini-meter"
                style={{
                  gridTemplateColumns: `repeat(${totalAwards}, 8px)`,
                }}
                aria-hidden="true"
              >
                {Array.from({ length: totalAwards }).map((_, idx) => (
                  <span
                    key={idx}
                    className="bb-mini-meter-seg"
                    data-done={idx < votedCount ? "true" : "false"}
                  />
                ))}
              </span>
              <span className="bb-header-progress-text tabular-nums">
                {votedCount} / {totalAwards} voted
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={() => openProfilePicker()}
            className="bb-voter-pill"
            title={
              actor
                ? `Signed in as ${actor.name} — switch player`
                : "Sign in to vote"
            }
          >
            {actor ? (
              <>
                <span
                  className="pilot-dot"
                  style={{ backgroundColor: actor.color }}
                />
                <span className="bb-voter-pill-name">{actor.name}</span>
                <span className="tabular-nums bb-voter-pill-count">
                  {votedCount}/{totalAwards}
                </span>
              </>
            ) : (
              <span>Sign in</span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
