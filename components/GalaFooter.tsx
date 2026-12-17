"use client";

import React from "react";
import Link from "next/link";

export function GalaFooter() {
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
              ⚄ THE 2026 JANKIES • BRACKET BATTLE
            </div>
            <p style={{ margin: 0, lineHeight: 1.45 }}>
              Card art and Oracle data courtesy of Scryfall / Wizards of the Coast. Open
              voting, no deadline — friendship warranty void upon Turn 1 Sol Ring.
            </p>
          </div>

          <nav
            aria-label="Footer Navigation"
            style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 16 }}
          >
            <Link href="/" style={{ color: "var(--bb-ink-soft)", fontWeight: 600 }}>
              Awards
            </Link>
            <Link href="/ceremony" style={{ color: "var(--bb-ink-soft)", fontWeight: 600 }}>
              Standings
            </Link>
            <Link href="/hall" style={{ color: "var(--bb-ink-soft)", fontWeight: 600 }}>
              Hall of Jank
            </Link>
            <Link href="/admin" style={{ color: "var(--bb-cyan)", fontWeight: 700 }}>
              Admin Vault
            </Link>
          </nav>
        </div>
      </div>
    </footer>
  );
}
