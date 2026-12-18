"use client";

import React from "react";
import Link from "next/link";
import { useGala } from "./GalaContext";

export function GalaFooter() {
  const { routes, bootstrap } = useGala();
  const titleLabel = routes.isMultiTenant
    ? `⚄ ${(bootstrap?.board?.name ?? "JANKIES").toUpperCase()} • BRACKET BATTLE`
    : "⚄ THE 2026 JANKIES • BRACKET BATTLE";

  return (
    <footer
      style={{
        position: "relative",
        zIndex: 2,
        marginTop: 52,
        padding: "22px 0 32px",
        borderTop: "1px solid var(--bb-border)",
        backgroundColor: "var(--bb-surface-deep)",
      }}
    >
      <div className="bb-container">
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
            fontSize: "0.84rem",
            color: "var(--bb-ink-muted)",
          }}
        >
          <div style={{ maxWidth: 560 }}>
            <div
              className="font-display"
              style={{ fontSize: "0.82rem", color: "var(--bb-cyan)", marginBottom: 4 }}
            >
              {titleLabel}
            </div>
            <p style={{ margin: 0, lineHeight: 1.45 }}>
              Card art and Oracle data courtesy of Scryfall / Wizards of the Coast. Unofficial
              Fan Content, not endorsed by Wizards. Friendship warranty void upon Turn 1 Sol Ring.
            </p>
          </div>

          <nav
            aria-label="Footer Navigation"
            style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 16 }}
          >
            <Link href={routes.lobby} style={{ color: "var(--bb-ink-soft)", fontWeight: 600 }}>
              Awards
            </Link>
            <Link href={routes.ceremony} style={{ color: "var(--bb-ink-soft)", fontWeight: 600 }}>
              Standings
            </Link>
            <Link href={routes.hall} style={{ color: "var(--bb-ink-soft)", fontWeight: 600 }}>
              {routes.isMultiTenant ? "Hall of Fame" : "Hall of Jank"}
            </Link>
            <Link
              href={routes.admin}
              style={{ color: "var(--bb-cyan)", fontWeight: 700 }}
            >
              {routes.isMultiTenant ? "Host Studio" : "Admin Vault"}
            </Link>
          </nav>
        </div>
      </div>
    </footer>
  );
}
