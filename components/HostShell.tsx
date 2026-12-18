"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function HostShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <header className="bb-header">
        <div className="bb-container bb-header-inner">
          <Link href="/host" className="bb-brand" aria-label="Jankies Host Studio">
            <span className="bb-brand-die" aria-hidden="true">
              ⚄
            </span>
            <span className="bb-brand-label">Jankies</span>
            <span className="bb-brand-edition">HOST STUDIO</span>
          </Link>

          <nav className="bb-nav-links" aria-label="Host Navigation">
            <Link
              href="/host"
              className="bb-nav-link"
              data-active={pathname === "/host" ? "true" : "false"}
            >
              My Boards
            </Link>
            <Link href="/" className="bb-nav-link">
              2026 Jankies
            </Link>
          </nav>

          <div className="bb-header-right">
            <Link
              href="/ceremony"
              className="bb-btn-secondary"
              style={{ padding: "6px 12px", fontSize: "0.7rem" }}
            >
              Sample Ceremony →
            </Link>
          </div>
        </div>
      </header>

      <main className="bb-main">{children}</main>

      <footer
        style={{
          marginTop: 52,
          padding: "20px 0 28px",
          borderTop: "1px solid var(--bb-border)",
          backgroundColor: "var(--bb-surface-deep)",
          color: "var(--bb-ink-muted)",
          fontSize: "0.82rem",
        }}
      >
        <div
          className="bb-container"
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <span>
            <strong className="font-display" style={{ color: "var(--bb-cyan)" }}>
              ⚄ JANKIES HOST STUDIO
            </strong>{" "}
            · US$5/month per board · 7-day free trial starts when you open Season 1.
          </span>
          <Link href="/" style={{ color: "var(--bb-ink-soft)", fontWeight: 600 }}>
            Back to The 2026 Jankies →
          </Link>
        </div>
      </footer>
    </div>
  );
}
