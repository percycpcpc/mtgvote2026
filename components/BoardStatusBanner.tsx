"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useGala } from "./GalaContext";

function formatShortDate(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function daysRemaining(iso?: string | null): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso) - Date.now();
  if (Number.isNaN(ms)) return null;
  return Math.max(0, Math.ceil(ms / (24 * 60 * 60 * 1000)));
}

export function BoardStatusBanner() {
  const pathname = usePathname();
  const {
    bootstrap,
    routes,
    writeAccess,
    isSeasonClosed,
    legacyCandidate,
    confirmLegacyClaim,
    dismissLegacyClaim,
    claimingLegacy,
  } = useGala();

  const season = bootstrap?.season ?? null;
  const isCeremonyRoute = pathname.includes("/ceremony");
  const showReadOnlyBanner =
    Boolean(writeAccess && !writeAccess.canWrite && !isSeasonClosed);
  const showClosedBanner = Boolean(
    isSeasonClosed && routes.isMultiTenant && !isCeremonyRoute
  );
  const showTrialBanner = Boolean(
    routes.isMultiTenant &&
      writeAccess?.canWrite &&
      writeAccess.effectiveStatus === "trialing" &&
      writeAccess.trialEndsAt
  );
  const showPastDueBanner = Boolean(
    writeAccess?.canWrite &&
      writeAccess.effectiveStatus === "past_due" &&
      !isSeasonClosed
  );

  const trialDays = daysRemaining(writeAccess?.trialEndsAt);

  if (
    !legacyCandidate &&
    !showReadOnlyBanner &&
    !showClosedBanner &&
    !showTrialBanner &&
    !showPastDueBanner
  ) {
    return null;
  }

  return (
    <div style={{ position: "relative", zIndex: 3 }}>
      {/* Smooth one-time migration prompt for legacy localStorage players */}
      {legacyCandidate && (
        <div
          role="region"
          aria-label="Confirm player identity"
          data-testid="legacy-claim-banner"
          style={{
            backgroundColor: "#14243e",
            borderBottom: "2px solid var(--bb-cyan)",
            padding: "10px 0",
          }}
        >
          <div
            className="bb-container"
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "0.88rem" }}>
              <span
                className="pilot-dot"
                style={{ backgroundColor: legacyCandidate.color }}
              />
              <span>
                <strong>Confirm you&rsquo;re {legacyCandidate.name}</strong> to upgrade your
                device to a secure player session.
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <button
                type="button"
                disabled={claimingLegacy}
                onClick={() => void confirmLegacyClaim()}
                className="bb-btn-primary"
                style={{ padding: "6px 13px", fontSize: "0.72rem" }}
              >
                {claimingLegacy
                  ? "Confirming..."
                  : `Confirm I'm ${legacyCandidate.name}`}
              </button>
              <button
                type="button"
                disabled={claimingLegacy}
                onClick={dismissLegacyClaim}
                className="bb-btn-secondary"
                style={{ padding: "6px 11px", fontSize: "0.72rem" }}
              >
                Not me
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Closed / Crowned Season Banner */}
      {showClosedBanner && (
        <div
          role="status"
          data-testid="board-closed-banner"
          style={{
            backgroundColor: "#142b24",
            borderBottom: "2px solid var(--bb-lime)",
            padding: "9px 0",
            fontSize: "0.84rem",
          }}
        >
          <div
            className="bb-container"
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
            }}
          >
            <div>
              <strong className="font-display" style={{ color: "var(--bb-lime)", marginRight: 8 }}>
                👑 CROWNED{season?.closedAt ? ` · ${formatShortDate(season.closedAt)}` : ""}
              </strong>
              <span style={{ color: "var(--bb-ink-soft)" }}>
                Official results locked for {season?.title ?? `Season ${season?.number ?? 1}`}.
              </span>
            </div>
            <Link
              href={routes.ceremony}
              style={{ color: "var(--bb-cyan)", fontWeight: 700, fontSize: "0.82rem" }}
            >
              View crowned podium →
            </Link>
          </div>
        </div>
      )}

      {/* Read-Only / Lapsed / Draft Banner */}
      {showReadOnlyBanner && (
        <div
          role="status"
          data-testid="board-readonly-banner"
          style={{
            backgroundColor: "#2b1428",
            borderBottom: "2px solid var(--bb-pink)",
            padding: "10px 0",
            fontSize: "0.85rem",
          }}
        >
          <div
            className="bb-container"
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
            }}
          >
            <div>
              <strong className="font-display" style={{ color: "var(--bb-pink)", marginRight: 8 }}>
                {season?.status === "DRAFT" ? "🛠 DRAFT SETUP" : "🔒 READ-ONLY ARCHIVE"}
              </strong>
              <span style={{ color: "var(--bb-ink)" }}>
                {season?.status === "DRAFT"
                  ? "This season has not opened yet — voting and nominations start when the host opens it."
                  : writeAccess?.reason === "TRIAL_EXPIRED"
                    ? "This board's 7-day free trial has expired. Voting and edits are disabled until the host upgrades."
                    : "This board's subscription is inactive. Voting and edits are disabled; all results remain readable."}
              </span>
            </div>
            <Link
              href="/host"
              style={{ color: "var(--bb-cyan)", fontWeight: 700, fontSize: "0.82rem" }}
            >
              Host Studio →
            </Link>
          </div>
        </div>
      )}

      {/* Past-Due 72h Grace Window Notice (generic notice for players) */}
      {showPastDueBanner && (
        <div
          role="status"
          data-testid="board-past-due-banner"
          style={{
            backgroundColor: "#2c2210",
            borderBottom: "2px solid var(--bb-amber)",
            padding: "9px 0",
            fontSize: "0.84rem",
          }}
        >
          <div
            className="bb-container"
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
            }}
          >
            <div>
              <strong
                className="font-display"
                style={{ color: "var(--bb-amber)", marginRight: 8 }}
              >
                ⚠ PAYMENT GRACE PERIOD
              </strong>
              <span style={{ color: "var(--bb-ink)" }}>
                This board&rsquo;s renewal needs host attention. Voting remains open during the
                grace window before archive mode.
              </span>
            </div>
            <Link
              href="/host"
              style={{ color: "var(--bb-cyan)", fontWeight: 700, fontSize: "0.82rem" }}
            >
              Host Studio →
            </Link>
          </div>
        </div>
      )}

      {/* Active Free Trial Strip */}
      {showTrialBanner && (
        <div
          role="status"
          data-testid="board-trial-banner"
          style={{
            backgroundColor: "#132038",
            borderBottom: "1px solid var(--bb-border)",
            padding: "7px 0",
            fontSize: "0.8rem",
            color: "var(--bb-ink-soft)",
          }}
        >
          <div
            className="bb-container"
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
            }}
          >
            <span>
              <strong style={{ color: "var(--bb-cyan)" }}>
                FREE TRIAL{trialDays !== null ? ` · ${trialDays} ${trialDays === 1 ? "day" : "days"} left` : ""}
              </strong>{" "}
              — Live voting is open! Host upgrades to Crown Winners &amp; lock the Hall of Fame.
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
