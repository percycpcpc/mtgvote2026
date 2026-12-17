"use client";

import React from "react";
import { handleScryfallImageError } from "@/lib/scryfall-urls";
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
  portrait?: boolean;
  onClick?: () => void;
  width?: number | string;
}

/**
 * Flat arcade commander card (replaces legacy 3D-tilting gold-foil frame).
 * Retains the CommanderCard3D export name for drop-in compatibility.
 */
export function CommanderCard3D({
  commanderName,
  deckName,
  artCropUrl,
  colors = [],
  setCode,
  podiumRank,
  compact = false,
  portrait = false,
  onClick,
  width = "100%",
}: CommanderCard3DProps) {
  const isNarrowCard =
    (typeof width === "number" && width <= 150) || compact;

  return (
    <div style={{ width, maxWidth: "100%" }}>
      <div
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
        data-podium={podiumRank ? String(podiumRank) : undefined}
        className={portrait ? "bb-cmd-card bb-cmd-card--portrait" : "bb-cmd-card"}
        style={{ cursor: onClick ? "pointer" : "default" }}
      >
        <img
          src={artCropUrl}
          alt={commanderName}
          loading="lazy"
          onError={(e) => handleScryfallImageError(e.currentTarget, "art")}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            objectPosition: "center 22%",
          }}
        />

        {/* Top bar: Set code + flat mana pips */}
        {!compact && (
          <div
            style={{
              position: "absolute",
              top: isNarrowCard ? 5 : 7,
              left: isNarrowCard ? 5 : 7,
              right: isNarrowCard ? 5 : 7,
              zIndex: 2,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 4,
            }}
          >
            <span
              className="font-display"
              style={{
                fontSize: isNarrowCard ? "0.52rem" : "0.6rem",
                color: "var(--bb-cyan)",
                padding: isNarrowCard ? "2px 5px" : "2px 6px",
                borderRadius: 2,
                backgroundColor: "var(--bb-bg)",
                border: "1px solid var(--bb-border)",
                flexShrink: 0,
              }}
            >
              {(setCode || "EDH").toUpperCase()}
            </span>
            <ManaPipBadges colors={colors} size={isNarrowCard ? 13 : 16} />
          </div>
        )}

        {/* Solid dark bottom nameplate */}
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            zIndex: 2,
            padding: compact ? "3px 5px" : "5px 8px",
            backgroundColor: "var(--bb-bg)",
            borderTop: "2px solid var(--bb-border)",
          }}
        >
          <div
            className="font-display"
            style={{
              fontSize: compact ? "0.54rem" : "0.66rem",
              color:
                podiumRank === 1
                  ? "var(--bb-lime)"
                  : podiumRank === 3
                    ? "var(--bb-pink)"
                    : "var(--bb-ink)",
              lineHeight: 1.18,
              overflow: "hidden",
              textOverflow: "ellipsis",
              display: "-webkit-box",
              WebkitLineClamp: compact ? 1 : 2,
              WebkitBoxOrient: "vertical",
            }}
          >
            {commanderName}
          </div>
          {!compact && (
            <div
              style={{
                marginTop: 2,
                fontSize: "0.56rem",
                lineHeight: 1.15,
                color: "var(--bb-ink-muted)",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              Art: Scryfall / WotC
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
