import React from "react";
import { MANA_COLORS } from "@/lib/constants";

export function SharedSvgDefs() {
  return (
    <svg
      aria-hidden="true"
      width="0"
      height="0"
      style={{ position: "absolute", width: 0, height: 0, overflow: "hidden" }}
    >
      <defs>
        <linearGradient id="jankies-gold-grad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fbf0c4" />
          <stop offset="30%" stopColor="#f2d675" />
          <stop offset="55%" stopColor="#c9a227" />
          <stop offset="82%" stopColor="#8a6a14" />
          <stop offset="100%" stopColor="#f2d675" />
        </linearGradient>
        <linearGradient id="jankies-gold-vert" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#fbf0c4" />
          <stop offset="38%" stopColor="#f2d675" />
          <stop offset="70%" stopColor="#c9a227" />
          <stop offset="100%" stopColor="#8a6a14" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export function LaurelCrest({
  size = 56,
  children,
}: {
  size?: number;
  children?: React.ReactNode;
}) {
  return (
    <div
      style={{
        position: "relative",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: size * 1.45,
        height: size,
      }}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 120 76"
        width={size * 1.45}
        height={size}
        style={{ position: "absolute", inset: 0 }}
      >
        {/* Left laurel arm */}
        <g fill="url(#jankies-gold-grad)" stroke="#5c450a" strokeWidth="0.6">
          <path d="M44 68 C22 60, 12 40, 18 14" fill="none" stroke="url(#jankies-gold-grad)" strokeWidth="1.6" />
          <ellipse cx="16" cy="20" rx="6" ry="2.6" transform="rotate(-55 16 20)" />
          <ellipse cx="14" cy="30" rx="6.4" ry="2.7" transform="rotate(-38 14 30)" />
          <ellipse cx="15" cy="40" rx="6.4" ry="2.7" transform="rotate(-18 15 40)" />
          <ellipse cx="20" cy="50" rx="6.2" ry="2.6" transform="rotate(6 20 50)" />
          <ellipse cx="28" cy="59" rx="6" ry="2.5" transform="rotate(26 28 59)" />
          <ellipse cx="38" cy="65" rx="5.5" ry="2.3" transform="rotate(42 38 65)" />
          <ellipse cx="23" cy="26" rx="5.2" ry="2.2" transform="rotate(14 23 26)" />
          <ellipse cx="23" cy="37" rx="5.2" ry="2.2" transform="rotate(28 23 37)" />
          <ellipse cx="28" cy="48" rx="5" ry="2.1" transform="rotate(46 28 48)" />
        </g>
        {/* Right laurel arm (mirrored) */}
        <g
          fill="url(#jankies-gold-grad)"
          stroke="#5c450a"
          strokeWidth="0.6"
          transform="translate(120,0) scale(-1,1)"
        >
          <path d="M44 68 C22 60, 12 40, 18 14" fill="none" stroke="url(#jankies-gold-grad)" strokeWidth="1.6" />
          <ellipse cx="16" cy="20" rx="6" ry="2.6" transform="rotate(-55 16 20)" />
          <ellipse cx="14" cy="30" rx="6.4" ry="2.7" transform="rotate(-38 14 30)" />
          <ellipse cx="15" cy="40" rx="6.4" ry="2.7" transform="rotate(-18 15 40)" />
          <ellipse cx="20" cy="50" rx="6.2" ry="2.6" transform="rotate(6 20 50)" />
          <ellipse cx="28" cy="59" rx="6" ry="2.5" transform="rotate(26 28 59)" />
          <ellipse cx="38" cy="65" rx="5.5" ry="2.3" transform="rotate(42 38 65)" />
          <ellipse cx="23" cy="26" rx="5.2" ry="2.2" transform="rotate(14 23 26)" />
          <ellipse cx="23" cy="37" rx="5.2" ry="2.2" transform="rotate(28 23 37)" />
          <ellipse cx="28" cy="48" rx="5" ry="2.1" transform="rotate(46 28 48)" />
        </g>
        {/* Center bottom diamond tie */}
        <polygon points="60,64 64,68 60,72 56,68" fill="url(#jankies-gold-grad)" />
      </svg>
      <div
        style={{
          position: "relative",
          zIndex: 2,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          marginTop: -4,
        }}
      >
        {children}
      </div>
    </div>
  );
}

export function AwardCategoryIcon({
  sortOrder,
  size = 24,
}: {
  sortOrder: number;
  size?: number;
}) {
  const stroke = "url(#jankies-gold-grad)";
  const fill = "url(#jankies-gold-grad)";

  switch (sortOrder) {
    case 1: // Saltmine Employee — Salt shaker
      return (
        <svg aria-hidden="true" viewBox="0 0 24 24" width={size} height={size}>
          <path d="M8 7h8l1.5 13a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 20L8 7z" fill="none" stroke={stroke} strokeWidth="1.7" />
          <path d="M8.5 7V5a3.5 3.5 0 0 1 7 0v2" fill={fill} />
          <circle cx="10.5" cy="12" r="0.9" fill={fill} />
          <circle cx="13.5" cy="14" r="0.9" fill={fill} />
          <circle cx="11.5" cy="16.5" r="0.9" fill={fill} />
        </svg>
      );
    case 2: // "Wait, That's Legal?" — Scales / gavel
      return (
        <svg aria-hidden="true" viewBox="0 0 24 24" width={size} height={size}>
          <path d="M12 3v17M7 20h10M5 7h14" stroke={stroke} strokeWidth="1.7" strokeLinecap="round" />
          <path d="M5 7l-2.5 6h5L5 7zm14 0l-2.5 6h5L19 7z" fill={fill} opacity="0.9" />
        </svg>
      );
    case 3: // Grinch Who Stole Turn 4 — Padlock / Stax orb
      return (
        <svg aria-hidden="true" viewBox="0 0 24 24" width={size} height={size}>
          <rect x="5" y="10" width="14" height="10" rx="2" fill="none" stroke={stroke} strokeWidth="1.8" />
          <path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke={stroke} strokeWidth="1.8" />
          <circle cx="12" cy="15" r="1.7" fill={fill} />
        </svg>
      );
    case 4: // Cardboard Overlord — Crown
      return (
        <svg aria-hidden="true" viewBox="0 0 24 24" width={size} height={size}>
          <path d="M3 18h18l-1.5-10-4.5 4-3-6-3 6-4.5-4L3 18z" fill={fill} />
          <rect x="4" y="19" width="16" height="2" rx="1" fill={fill} />
        </svg>
      );
    case 5: // "I Swear It's a Casual 7" — D20 / 7 badge
      return (
        <svg aria-hidden="true" viewBox="0 0 24 24" width={size} height={size}>
          <polygon points="12,2 21,7 21,17 12,22 3,17 3,7" fill="none" stroke={stroke} strokeWidth="1.7" />
          <text x="12" y="16" textAnchor="middle" fill="#f2d675" fontSize="11" fontWeight="800" fontFamily="Cinzel, serif">
            7
          </text>
        </svg>
      );
    case 6: // The Christmas Tree — Festive Tree
      return (
        <svg aria-hidden="true" viewBox="0 0 24 24" width={size} height={size}>
          <path d="M12 2l4.5 6.5h-2.2l4 5.5H15l4.2 5H4.8L9 14H5.7l4-5.5H7.5L12 2z" fill={fill} />
          <rect x="10.5" y="19" width="3" height="3.2" fill="#8a6a14" />
        </svg>
      );
    case 7: // "Wait, Whose Turn Is It?" — Hourglass
      return (
        <svg aria-hidden="true" viewBox="0 0 24 24" width={size} height={size}>
          <path d="M6 3h12M6 21h12M7 3v3.5c0 2.5 2.5 4.2 5 5.5 2.5-1.3 5-3 5-5.5V3M7 21v-3.5c0-2.5 2.5-4.2 5-5.5 2.5 1.3 5 3 5 5.5V21" fill="none" stroke={stroke} strokeWidth="1.7" strokeLinecap="round" />
          <path d="M9.5 18.5h5L12 15.5l-2.5 3z" fill={fill} />
        </svg>
      );
    case 8: // Poverty Engine — Penny / Coin
      return (
        <svg aria-hidden="true" viewBox="0 0 24 24" width={size} height={size}>
          <circle cx="12" cy="12" r="8.5" fill="none" stroke={stroke} strokeWidth="1.7" />
          <text x="12" y="16" textAnchor="middle" fill="#f2d675" fontSize="11" fontWeight="800" fontFamily="Cinzel, serif">
            ¢
          </text>
        </svg>
      );
    case 9: // "Why Do You Have Three of Those?" — Three cards fan
      return (
        <svg aria-hidden="true" viewBox="0 0 24 24" width={size} height={size}>
          <rect x="4" y="6" width="8" height="12" rx="1.2" transform="rotate(-14 8 12)" fill="none" stroke={stroke} strokeWidth="1.5" />
          <rect x="8" y="5" width="8" height="12" rx="1.2" fill="#26090e" stroke={stroke} strokeWidth="1.5" />
          <rect x="12" y="6" width="8" height="12" rx="1.2" transform="rotate(14 16 12)" fill="#26090e" stroke={stroke} strokeWidth="1.5" />
        </svg>
      );
    default: // 10: MVP (Most Valuable Potato) — Golden Potato with crown sparkle
      return (
        <svg aria-hidden="true" viewBox="0 0 24 24" width={size} height={size}>
          <path d="M12 5c4.5 0 7.5 3 7.5 7.2 0 4.3-3.3 7.3-7.8 7.3-4.6 0-7.2-2.6-7.2-6.8C4.5 8.1 7.6 5 12 5z" fill={fill} />
          <circle cx="9.5" cy="10.5" r="1" fill="#26090e" />
          <circle cx="14.5" cy="12.5" r="0.9" fill="#26090e" />
          <circle cx="11.5" cy="15.2" r="0.8" fill="#26090e" />
          <path d="M12 1.5l1 2.2 2.2.3-1.6 1.5.4 2.2L12 6.5 10 7.7l.4-2.2-1.6-1.5 2.2-.3z" fill="#fbf0c4" />
        </svg>
      );
  }
}

export function JankyChaliceTrophy({ size = 54 }: { size?: number }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 64 64" width={size} height={size}>
      <path
        d="M20 12h24v15c0 8-5.2 14-12 15.5C25.2 41 20 35 20 27V12z"
        fill="url(#jankies-gold-vert)"
        stroke="#fbf0c4"
        strokeWidth="1.2"
      />
      <path
        d="M20 17h-7c0 8 3.6 13.5 8.5 15M44 17h7c0 8-3.6 13.5-8.5 15"
        fill="none"
        stroke="url(#jankies-gold-grad)"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <rect x="28" y="42" width="8" height="8" fill="url(#jankies-gold-vert)" />
      <path d="M19 50h26l2 6H17l2-6z" fill="url(#jankies-gold-grad)" stroke="#5c450a" strokeWidth="1" />
      {/* Tiny potato crest embossed in center of chalice */}
      <ellipse cx="32" cy="25" rx="5.5" ry="4" fill="#26090e" opacity="0.65" />
      <circle cx="30.2" cy="24.3" r="0.7" fill="#f2d675" />
      <circle cx="33.8" cy="25.6" r="0.7" fill="#f2d675" />
    </svg>
  );
}

export function DecoDivider({ label }: { label?: string }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 14,
        margin: "20px 0",
        color: "var(--gold-primary)",
      }}
    >
      <span
        style={{
          flex: 1,
          height: 1,
          background: "linear-gradient(90deg, transparent, rgba(201,162,39,0.65))",
        }}
      />
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 8,
          fontFamily: "var(--font-display)",
          fontSize: "0.72rem",
          letterSpacing: "0.18em",
          color: "var(--gold-champagne)",
          textTransform: "uppercase",
        }}
      >
        <span>◇</span>
        {label ? <span>{label}</span> : <span>◈</span>}
        <span>◇</span>
      </span>
      <span
        style={{
          flex: 1,
          height: 1,
          background: "linear-gradient(90deg, rgba(201,162,39,0.65), transparent)",
        }}
      />
    </div>
  );
}

export function TinselSwagValance() {
  return (
    <div
      aria-hidden="true"
      style={{
        position: "relative",
        width: "100%",
        height: 22,
        overflow: "hidden",
        pointerEvents: "none",
        marginBottom: -22,
        zIndex: 8,
      }}
    >
      <svg
        viewBox="0 0 1200 32"
        preserveAspectRatio="none"
        width="100%"
        height="22"
      >
        <defs>
          <filter id="bulbGlow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="2.2" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        {[0, 200, 400, 600, 800, 1000].map((x) => (
          <g key={x}>
            {/* Scalloped gold tinsel garland */}
            <path
              d={`M ${x} 0 Q ${x + 100} 26 ${x + 200} 0`}
              fill="none"
              stroke="url(#jankies-gold-grad)"
              strokeWidth="2.4"
              opacity="0.88"
            />
            <path
              d={`M ${x + 8} 0 Q ${x + 100} 20 ${x + 192} 0`}
              fill="none"
              stroke="#18422b"
              strokeWidth="1.6"
              strokeDasharray="4 6"
              opacity="0.8"
            />
            {/* Fairy light dots */}
            <circle cx={x + 50} cy={11} r="2.2" fill="#fbf0c4" filter="url(#bulbGlow)" />
            <circle cx={x + 100} cy={14.5} r="2.7" fill="#f2d675" filter="url(#bulbGlow)" />
            <circle cx={x + 150} cy={11} r="2.2" fill="#fbf0c4" filter="url(#bulbGlow)" />
          </g>
        ))}
      </svg>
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
              borderRadius: "9999px",
              backgroundColor: meta.bg,
              color: meta.fg,
              border: `1px solid ${meta.border}`,
              fontSize: Math.max(9, Math.round(size * 0.56)),
              fontWeight: 800,
              lineHeight: 1,
              boxShadow: "0 1px 3px rgba(0,0,0,0.65)",
            }}
          >
            {code}
          </span>
        );
      })}
    </span>
  );
}

export function SealedEnvelopeIcon({ size = 56 }: { size?: number }) {
  const height = Math.round(size * 0.72);
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 88 64"
      width={size}
      height={height}
      style={{ display: "inline-block" }}
    >
      {/* Envelope body */}
      <rect
        x="4"
        y="8"
        width="80"
        height="50"
        rx="4"
        fill="#26090e"
        stroke="url(#jankies-gold-grad)"
        strokeWidth="2"
      />
      {/* Inner art-deco hairline */}
      <rect
        x="8"
        y="12"
        width="72"
        height="42"
        rx="2"
        fill="none"
        stroke="rgba(242,214,117,0.35)"
        strokeWidth="1"
      />
      {/* Bottom envelope folds */}
      <path
        d="M6 56 L36 33 M82 56 L52 33"
        stroke="rgba(201,162,39,0.5)"
        strokeWidth="1.2"
      />
      {/* Top flap */}
      <path
        d="M5 10 L44 38 L83 10"
        fill="#380a13"
        stroke="url(#jankies-gold-grad)"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      {/* Gold & crimson wax seal */}
      <circle
        cx="44"
        cy="37"
        r="11.5"
        fill="#9f1239"
        stroke="url(#jankies-gold-grad)"
        strokeWidth="2.2"
      />
      <circle
        cx="44"
        cy="37"
        r="8"
        fill="none"
        stroke="#fbf0c4"
        strokeWidth="0.9"
        strokeDasharray="2 1.5"
      />
      {/* Embossed star inside wax seal */}
      <path
        d="M44 31.2 L45.5 35.1 L49.6 35.4 L46.4 37.9 L47.5 41.9 L44 39.6 L40.5 41.9 L41.6 37.9 L38.4 35.4 L42.5 35.1 Z"
        fill="url(#jankies-gold-grad)"
      />
    </svg>
  );
}

export function SealedEnvelopeState({
  sealedCount = 0,
  revealThreshold = 3,
  heading = "THE ENVELOPE REMAINS SEALED",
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
      style={compact ? { padding: "18px 18px 16px" } : undefined}
    >
      <div style={{ marginBottom: compact ? 6 : 10 }}>
        <SealedEnvelopeIcon size={compact ? 48 : 62} />
      </div>
      <div
        className="font-display text-gold-foil"
        style={{
          fontSize: compact ? "0.95rem" : "1.12rem",
          fontWeight: 800,
          letterSpacing: "0.12em",
          marginBottom: 6,
        }}
      >
        {heading}
      </div>
      <p
        className="font-editorial"
        style={{
          margin: "0 auto",
          maxWidth: 500,
          fontStyle: "italic",
          fontSize: compact ? "0.9rem" : "0.98rem",
          color: "var(--ink-linen)",
          lineHeight: 1.45,
        }}
      >
        The envelope remains sealed — a deck must reach {revealThreshold} votes to
        unseal the podium.
      </p>
      {sealedCount > 0 && (
        <p
          className="tabular-nums"
          style={{
            margin: "10px auto 0",
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "4px 12px",
            borderRadius: 9999,
            background: "rgba(201, 162, 39, 0.14)",
            border: "1px solid var(--gold-border-subtle)",
            fontSize: "0.78rem",
            color: "var(--gold-champagne)",
            fontWeight: 600,
          }}
        >
          <span>🔒</span>
          <span>
            {sealedCount} {deckLabel} building momentum in the vault.
          </span>
        </p>
      )}
      {action && <div style={{ marginTop: 16 }}>{action}</div>}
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
      🔒 {sealedCount} more {deckLabel} still sealed — unseal at {revealThreshold} votes.
    </p>
  );
}
