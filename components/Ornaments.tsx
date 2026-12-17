import React from "react";
import { MANA_COLORS } from "@/lib/constants";

/**
 * Cycles the 3 signature Bracket Battle accents cleanly across categories.
 */
export function getAwardAccent(index: number): {
  key: "cyan" | "lime" | "pink";
  hex: string;
} {
  const mod = ((index % 3) + 3) % 3;
  if (mod === 0) return { key: "cyan", hex: "#39ecff" };
  if (mod === 1) return { key: "lime", hex: "#c0fc49" };
  return { key: "pink", hex: "#ff64ac" };
}

/**
 * Flat arcade mascot / icon fallback for categories without raster key art
 * (and for custom admin-added categories). Uses Style 5's thick silhouette lines
 * and electric accent fills.
 */
export function AwardCategoryIcon({
  sortOrder,
  size = 64,
  accentHex,
}: {
  sortOrder: number;
  size?: number;
  accentHex?: string;
}) {
  const pop = accentHex ?? getAwardAccent(Math.max(0, sortOrder - 1)).hex;

  // Expressive Style 5 cartoon mascots for key categories + clean arcade emblems for the rest
  switch (sortOrder) {
    case 1: // Saltmine — Angry Salt Shaker mascot (from Style 5 mockup)
      return (
        <svg aria-hidden="true" viewBox="0 0 170 170" width={size} height={size}>
          <g stroke="#10192e" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
            <path d="M64 120Q61 144 47 145M94 119Q100 141 119 139M46 86Q18 87 25 109M115 84Q142 92 146 69" stroke={pop} />
            <path fill={pop} d="M62 142Q38 125 32 151H61ZM108 139Q134 117 137 143L111 149Z" />
            <path fill="#f2f7ff" d="M30 105Q40 116 24 122Q8 120 19 105ZM139 69Q132 57 144 60Q153 46 156 65Q155 76 139 69Z" />
            <g transform="rotate(-10 82 85)">
              <path fill="#f2f7ff" d="M54 53H110L122 116Q82 132 42 116Z" />
              <path fill={pop} d="M48 53V39Q80 15 116 39V53Z" />
              <path d="M60 42h2m12-6h2m13 0h2m11 6h2" />
              <path d="M61 73l12 5m18 0 12-5M69 81v5m26-5v5" />
              <path fill="#ff64ac" d="M68 104Q82 83 96 104Z" />
            </g>
            <path stroke={pop} d="M18 32v17M10 41h16m107-19 8-13m0 21 15-6" />
          </g>
        </svg>
      );
    case 4: // Bracket 2 Liar — Smug "2" Card mascot (from Style 5 mockup)
      return (
        <svg aria-hidden="true" viewBox="0 0 170 170" width={size} height={size}>
          <g stroke="#10192e" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
            <path d="M64 120Q61 144 47 145M94 119Q100 141 119 139M46 86Q18 87 25 109M115 84Q142 92 146 69" stroke={pop} />
            <path fill={pop} d="M62 142Q38 125 32 151H61ZM108 139Q134 117 137 143L111 149Z" />
            <g transform="rotate(8 82 85)">
              <rect x="44" y="19" width="78" height="109" rx="6" fill={pop} transform="rotate(10 83 74)" />
              <rect x="39" y="21" width="78" height="105" rx="6" fill="#f2f7ff" />
              <path fill={pop} d="M61 48C61 22 103 27 94 46L81 56H97V64H61V55L80 43Q82 37 73 44L72 48Z" />
              <path d="M61 73l12 5m18 0 12-5M69 81v5m26-5v5" />
              <path fill="#ff64ac" d="M68 94Q78 116 97 92Z" />
            </g>
            <path stroke={pop} d="M18 32v17M10 41h16m107-19 8-13" />
          </g>
        </svg>
      );
    case 11: // The Longest Turn Deck — Frantic Alarm Clock mascot (from Style 5 mockup)
      return (
        <svg aria-hidden="true" viewBox="0 0 170 170" width={size} height={size}>
          <g stroke="#10192e" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
            <path d="M64 120Q61 144 47 145M94 119Q100 141 119 139M46 86Q18 87 25 109M115 84Q142 92 146 69" stroke={pop} />
            <path fill={pop} d="M62 142Q38 125 32 151H61ZM108 139Q134 117 137 143L111 149Z" />
            <g transform="rotate(-6 82 85)">
              <path fill={pop} d="M72 36V18H92V36M31 53Q15 33 49 23L61 36M105 36L117 23Q149 33 133 53" />
              <circle cx="82" cy="81" r="49" fill={pop} />
              <circle cx="82" cy="81" r="39" fill="#f2f7ff" />
              <path d="M82 48V68L97 58" />
              <path d="M61 73l12 5m18 0 12-5M69 81v5m26-5v5" />
              <path fill="#ff64ac" d="M76 99a6 8 0 1 0 12 0a6 8 0 1 0 -12 0" />
            </g>
            <path stroke={pop} d="M18 32v17M10 41h16m107-19 8-13m0 21 15-6" />
          </g>
        </svg>
      );
    default: // Clean arcade die / bracket trophy mascot for any other or custom category
      return (
        <svg aria-hidden="true" viewBox="0 0 170 170" width={size} height={size}>
          <g stroke="#10192e" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
            <rect x="44" y="34" width="88" height="88" rx="8" fill={pop} transform="translate(8 8)" />
            <rect x="38" y="28" width="88" height="88" rx="8" fill="#f2f7ff" />
            <circle cx="62" cy="52" r="7" fill="#10192e" />
            <circle cx="102" cy="52" r="7" fill="#10192e" />
            <circle cx="82" cy="72" r="7" fill={pop} />
            <circle cx="62" cy="92" r="7" fill="#10192e" />
            <circle cx="102" cy="92" r="7" fill="#10192e" />
            <path stroke={pop} d="M22 44v14M15 51h14m118 46v14m-7-7h14" />
          </g>
        </svg>
      );
  }
}

export function BracketTrophyIcon({ size = 48 }: { size?: number }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 64 64" width={size} height={size}>
      <rect x="18" y="48" width="28" height="8" rx="2" fill="#ff64ac" stroke="#10192e" strokeWidth="3" />
      <rect x="27" y="38" width="10" height="10" fill="#39ecff" stroke="#10192e" strokeWidth="3" />
      <path
        d="M16 10h32v14c0 9-6.5 16-16 16S16 33 16 24V10z"
        fill="#c0fc49"
        stroke="#10192e"
        strokeWidth="3"
      />
      <path
        d="M16 16H8c0 8 3 13 8 14M48 16h8c0 8-3 13-8 14"
        fill="none"
        stroke="#39ecff"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <polygon points="32,16 34.4,21 40,21.6 35.8,25.2 37,30.6 32,27.8 27,30.6 28.2,25.2 24,21.6 29.6,21" fill="#10192e" />
    </svg>
  );
}

export function DecoDivider({ label }: { label?: string }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 14,
        margin: "24px 0 18px",
      }}
    >
      {label && (
        <span
          className="font-display"
          style={{
            fontSize: "0.86rem",
            color: "var(--bb-cyan)",
            textTransform: "uppercase",
            whiteSpace: "nowrap",
          }}
        >
          {label}
        </span>
      )}
      <span
        style={{
          flex: 1,
          height: 1,
          backgroundColor: "var(--bb-border)",
        }}
      />
    </div>
  );
}

export function SteppedMeter({
  pct,
  segments = 12,
  tone = "lime",
  compact = false,
}: {
  pct: number;
  segments?: number;
  tone?: "lime" | "cyan" | "pink";
  compact?: boolean;
}) {
  const clamped = Math.max(0, Math.min(100, pct));
  const litCount = clamped > 0 ? Math.max(1, Math.round((clamped / 100) * segments)) : 0;

  return (
    <div
      className={compact ? "bb-stepped-meter bb-stepped-meter--sm" : "bb-stepped-meter"}
      style={{ gridTemplateColumns: `repeat(${segments}, minmax(0, 1fr))` }}
      aria-hidden="true"
    >
      {Array.from({ length: segments }).map((_, i) => (
        <span
          key={i}
          className="bb-stepped-seg"
          data-tone={tone}
          data-lit={i < litCount ? "true" : "false"}
        />
      ))}
    </div>
  );
}

export function ManaPipBadges({
  colors,
  size = 18,
}: {
  colors: string[];
  size?: number;
}) {
  const list = colors.length > 0 ? colors : ["C"];
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: size <= 13 ? 2 : 4 }}>
      {list.map((code) => {
        const meta =
          MANA_COLORS.find((m) => m.code === code) ?? MANA_COLORS[MANA_COLORS.length - 1];
        return (
          <span
            key={code}
            title={meta.label}
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: size,
              height: size,
              borderRadius: "2px",
              backgroundColor: meta.bg,
              color: meta.fg,
              border: `1px solid ${meta.border}`,
              fontSize: Math.max(9, Math.round(size * 0.56)),
              fontWeight: 800,
              lineHeight: 1,
            }}
          >
            {code}
          </span>
        );
      })}
    </span>
  );
}

export function SealedBracketIcon({ size = 44 }: { size?: number }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 64 64" width={size} height={size}>
      <rect x="12" y="26" width="40" height="30" rx="3" fill="#182741" stroke="#39ecff" strokeWidth="3.5" />
      <path d="M21 26V18a11 11 0 0 1 22 0v8" fill="none" stroke="#c0fc49" strokeWidth="4" strokeLinecap="square" />
      <circle cx="32" cy="40" r="4.5" fill="#ff64ac" />
      <rect x="30" y="42" width="4" height="7" fill="#ff64ac" />
    </svg>
  );
}

export function SealedEnvelopeState({
  sealedCount = 0,
  revealThreshold = 3,
  heading = "STANDINGS LOCKED",
  compact = false,
  action,
}: {
  sealedCount?: number;
  revealThreshold?: number;
  heading?: string;
  compact?: boolean;
  action?: React.ReactNode;
}) {
  const deckLabel = sealedCount === 1 ? "deck" : "decks";
  return (
    <div
      className="sealed-envelope-card"
      style={compact ? { padding: "16px 16px 14px" } : undefined}
    >
      <div style={{ marginBottom: compact ? 6 : 10 }}>
        <SealedBracketIcon size={compact ? 38 : 48} />
      </div>
      <div
        className="font-display"
        style={{
          fontSize: compact ? "0.96rem" : "1.14rem",
          color: "var(--bb-cyan)",
          marginBottom: 6,
        }}
      >
        {heading}
      </div>
      <p
        style={{
          margin: "0 auto",
          maxWidth: 480,
          fontSize: compact ? "0.86rem" : "0.94rem",
          color: "var(--bb-ink-soft)",
          lineHeight: 1.42,
        }}
      >
        Public standings unlock once a deck hits {revealThreshold} distinct voters —
        zero bandwagoning allowed.
      </p>
      {sealedCount > 0 && (
        <p
          className="tabular-nums"
          style={{
            margin: "10px auto 0",
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "4px 10px",
            borderRadius: 2,
            backgroundColor: "var(--bb-surface-deep)",
            border: "1px solid var(--bb-lime)",
            fontSize: "0.78rem",
            color: "var(--bb-lime)",
            fontWeight: 700,
          }}
        >
          <span>🔒</span>
          <span>
            {sealedCount} {deckLabel} building momentum in the bracket.
          </span>
        </p>
      )}
      {action && <div style={{ marginTop: 14 }}>{action}</div>}
    </div>
  );
}

export function SealedMoreNote({
  sealedCount,
  revealThreshold = 3,
}: {
  sealedCount: number;
  revealThreshold?: number;
}) {
  if (sealedCount <= 0) return null;
  const deckLabel = sealedCount === 1 ? "deck" : "decks";
  return (
    <p className="sealed-momentum-note tabular-nums">
      🔒 {sealedCount} more {deckLabel} still locked — unseals at {revealThreshold} votes.
    </p>
  );
}
