"use client";

import React from "react";
import Link from "next/link";
import { useGala } from "./GalaContext";
import { DecoDivider } from "./Ornaments";

export function GalaFooter() {
  const { snowEnabled, toggleSnow } = useGala();

  return (
    <footer
      style={{
        position: "relative",
        zIndex: 5,
        marginTop: 56,
        padding: "24px 0 36px",
        borderTop: "1px solid var(--gold-border-subtle)",
        background: "rgba(14, 5, 7, 0.78)",
      }}
    >
      <div className="gala-container">
        <DecoDivider label="THE ACADEMY OF KITCHEN-TABLE SALT" />
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
            fontSize: "0.82rem",
            color: "var(--ink-muted)",
          }}
        >
          <p style={{ margin: 0, maxWidth: 540 }}>
            The 2026 Jankies — An Unreasonably Prestigious Holiday Commander Ceremony.
            Card art &amp; Oracle data courtesy of Scryfall. Open voting, no deadline,
            friendship warranty void upon Turn 1 Sol Ring.
          </p>

          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 14 }}>
            <Link href="/hall" style={{ color: "var(--ink-linen)" }}>
              Hall of Jank
            </Link>
            <Link href="/ceremony" style={{ color: "var(--ink-linen)" }}>
              Live Ceremony
            </Link>
            <Link href="/admin" style={{ color: "var(--ink-linen)" }}>
              Committee Vault
            </Link>
            <button
              type="button"
              onClick={toggleSnow}
              aria-pressed={snowEnabled}
              className="btn-velvet-ghost"
              style={{ padding: "6px 12px", fontSize: "0.72rem" }}
            >
              ❄ Snow: {snowEnabled ? "On" : "Off"}
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}
