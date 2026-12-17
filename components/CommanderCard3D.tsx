"use client";

import React, { useRef } from "react";
import { ManaPipBadges } from "./Ornaments";

interface CommanderCard3DProps {
  commanderName: string;
  deckName?: string;
  artCropUrl: string;
  colors?: string[];
  setCode?: string;
  podiumRank?: 1 | 2 | 3;
  extraBling?: boolean;
  compact?: boolean;
  onClick?: () => void;
  width?: number | string;
}

export function CommanderCard3D({
  commanderName,
  deckName,
  artCropUrl,
  colors = [],
  setCode,
  podiumRank,
  extraBling = false,
  compact = false,
  onClick,
  width = "100%",
}: CommanderCard3DProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number>(0);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse") return;
    const el = cardRef.current;
    if (!el) return;

    const rect = el.getBoundingClientRect();
    const px = Math.min(Math.max((e.clientX - rect.left) / rect.width, 0), 1);
    const py = Math.min(Math.max((e.clientY - rect.top) / rect.height, 0), 1);

    // Clamp tilt to [-12deg, +12deg]
    const ry = ((px - 0.5) * 24).toFixed(2);
    const rx = ((0.5 - py) * 24).toFixed(2);
    const mx = `${(px * 100).toFixed(1)}%`;
    const my = `${(py * 100).toFixed(1)}%`;

    if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
    rafRef.current = window.requestAnimationFrame(() => {
      el.style.setProperty("--rx", `${rx}deg`);
      el.style.setProperty("--ry", `${ry}deg`);
      el.style.setProperty("--mx", mx);
      el.style.setProperty("--my", my);
    });
  };

  const handlePointerLeave = () => {
    const el = cardRef.current;
    if (!el) return;
    if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
    el.style.setProperty("--rx", "0deg");
    el.style.setProperty("--ry", "0deg");
    el.style.setProperty("--mx", "50%");
    el.style.setProperty("--my", "50%");
  };

  const isNarrowCard =
    (typeof width === "number" && width <= 150) || compact;

  return (
    <div className="tcg-card-stage" style={{ width, maxWidth: "100%" }}>
      <div
        ref={cardRef}
        role={onClick ? "button" : undefined}
        tabIndex={onClick ? 0 : undefined}
        aria-label={onClick ? `Inspect ${deckName || commanderName}` : undefined}
        onClick={onClick}
        onKeyDown={(e) => {
          if (onClick && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            onClick();
          }
        }}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        data-podium={podiumRank ? String(podiumRank) : undefined}
        data-bling={extraBling ? "true" : undefined}
        className="tcg-card"
        style={{ cursor: onClick ? "pointer" : "default" }}
      >
        {/* Inner ornate gold hairline */}
        <div
          style={{
            position: "absolute",
            inset: compact ? 3 : 5,
            borderRadius: 6,
            border: "1px solid rgba(242, 214, 117, 0.42)",
            pointerEvents: "none",
            zIndex: 3,
          }}
        />

        {/* Card Art (Scryfall art_crop) */}
        <img
          src={artCropUrl}
          alt={commanderName}
          loading="lazy"
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            objectPosition: "center 25%",
          }}
        />

        {/* Subtle dark vignette for crisp serif nameplate */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "linear-gradient(180deg, rgba(20,9,11,0.58) 0%, transparent 24%, transparent 56%, rgba(20,9,11,0.92) 100%)",
            zIndex: 1,
          }}
        />

        {/* Top header bar with mana pips */}
        {!compact && (
          <div
            style={{
              position: "absolute",
              top: isNarrowCard ? 6 : 8,
              left: isNarrowCard ? 6 : 8,
              right: isNarrowCard ? 6 : 8,
              zIndex: 2,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 4,
            }}
          >
            <span
              style={{
                fontFamily: "var(--font-display)",
                fontSize: isNarrowCard ? "0.48rem" : "0.56rem",
                letterSpacing: "0.08em",
                color: "var(--gold-pale)",
                textTransform: "uppercase",
                padding: isNarrowCard ? "1px 4px" : "2px 6px",
                borderRadius: 3,
                background: "rgba(20, 9, 11, 0.72)",
                border: "1px solid rgba(201, 162, 39, 0.45)",
                flexShrink: 0,
              }}
            >
              {(setCode || "EDH").toUpperCase()}
            </span>
            <ManaPipBadges colors={colors} size={isNarrowCard ? 12 : 15} />
          </div>
        )}

        {/* Bottom engraved commander nameplate */}
        <div
          style={{
            position: "absolute",
            left: compact ? 4 : 8,
            right: compact ? 4 : 8,
            bottom: compact ? 5 : 8,
            zIndex: 2,
            padding: compact ? "3px 5px" : "6px 8px",
            borderRadius: 4,
            background: "rgba(20, 9, 11, 0.86)",
            border: "1px solid rgba(201, 162, 39, 0.52)",
          }}
        >
          <div
            style={{
              fontFamily: "var(--font-display)",
              fontSize: compact ? "0.56rem" : "0.68rem",
              fontWeight: 700,
              letterSpacing: "0.05em",
              color: "var(--gold-champagne)",
              lineHeight: 1.2,
              overflow: "hidden",
              textOverflow: "ellipsis",
              display: "-webkit-box",
              WebkitLineClamp: compact ? 2 : 2,
              WebkitBoxOrient: "vertical",
            }}
          >
            {commanderName}
          </div>
        </div>

        {/* Holographic Foil Sheen */}
        <div className="tcg-card__foil" />
      </div>
    </div>
  );
}
