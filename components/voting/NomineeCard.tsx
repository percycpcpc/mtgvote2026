"use client";

import React from "react";
import {
  formatDeckDisplayName,
  hasDistinctCommander,
  rankLabel,
} from "@/lib/voting-helpers";
import type { AwardStandingDTO, EntryDTO } from "@/lib/types";
import { handleScryfallImageError } from "@/lib/scryfall-urls";

interface NomineeCardProps {
  entry: EntryDTO;
  draftRank: 1 | 2 | 3 | null;
  isSalted: boolean;
  isOwnDeck: boolean;
  revealed: AwardStandingDTO | null;
  commentCount: number;
  locked: boolean;
  saltBusy: boolean;
  onTogglePick: (entry: EntryDTO) => void;
  onToggleSalt: (entry: EntryDTO) => void;
  onInspect: (entry: EntryDTO) => void;
  onOpenComments: (entry: EntryDTO) => void;
}

export function NomineeCard({
  entry,
  draftRank,
  isSalted,
  isOwnDeck,
  revealed,
  commentCount,
  locked,
  saltBusy,
  onTogglePick,
  onToggleSalt,
  onInspect,
  onOpenComments,
}: NomineeCardProps) {
  const displayName = formatDeckDisplayName(entry.deckName, entry.commanderName);
  const showCommander = hasDistinctCommander(entry.deckName, entry.commanderName);
  const isRanked = draftRank !== null;
  const badgeText = isRanked ? rankLabel(draftRank) : isSalted ? "+1" : "+";

  const pickAriaLabel = isRanked
    ? `${displayName} by ${entry.owner.name}, ranked ${rankLabel(draftRank)}. Click to remove from picks.`
    : isSalted
      ? `${displayName} by ${entry.owner.name}, has Table Salt +1. Click to promote to Top 3.`
      : `${displayName} by ${entry.owner.name}. Click to add to picks.`;

  return (
    <article
      className="vote-card"
      data-selected={isRanked ? "true" : "false"}
      data-salted={isSalted && !isRanked ? "true" : "false"}
      data-locked={locked ? "true" : "false"}
      data-entry-id={entry.id}
    >
      <button
        type="button"
        className="vote-card-pick"
        aria-pressed={isRanked}
        aria-label={pickAriaLabel}
        disabled={locked}
        onClick={() => onTogglePick(entry)}
      >
        <span className="vote-card-art-wrap">
          <img
            src={entry.artCropUrl}
            alt={entry.commanderName}
            loading="lazy"
            className="vote-card-art"
            onError={(e) =>
              handleScryfallImageError(e.currentTarget, "art", entry.imageUrl)
            }
          />
        </span>

        <span className="vote-card-copy">
          <span className="vote-card-byline">
            <span
              className="vote-card-dot"
              style={{ backgroundColor: entry.owner.color }}
              aria-hidden="true"
            />
            <span className="vote-card-pilot">
              {entry.owner.name}
              {isOwnDeck ? " (You)" : ""}
            </span>
            {revealed && (
              <span className="vote-card-score tabular-nums">
                {revealed.totalScore} pts
              </span>
            )}
          </span>

          <span className="vote-card-name">{displayName}</span>

          {showCommander && (
            <span className="vote-card-commander">{entry.commanderName}</span>
          )}
          <span className="vote-card-art-credit">Art: Scryfall / WotC</span>
        </span>

        <span
          className="vote-card-rank"
          data-state={isRanked ? "ranked" : isSalted ? "salted" : "idle"}
          aria-hidden="true"
        >
          {badgeText}
        </span>
      </button>

      <div className="vote-card-tools">
        {!isRanked ? (
          <button
            type="button"
            className="vote-card-salt-btn"
            data-active={isSalted ? "true" : "false"}
            aria-pressed={isSalted}
            disabled={locked || saltBusy}
            aria-label={
              isSalted
                ? `Remove Table Salt +1 from ${displayName}`
                : `Give Table Salt +1 to ${displayName}`
            }
            onClick={() => onToggleSalt(entry)}
          >
            <span aria-hidden="true">🧂</span>
            <span>{isSalted ? "Salt +1 ✓" : "Salt +1"}</span>
          </button>
        ) : (
          <span className="vote-card-ranked-tag">
            Podium {rankLabel(draftRank)}
          </span>
        )}

        <div className="vote-card-meta-btns">
          <button
            type="button"
            className="vote-card-meta-btn tabular-nums"
            data-has-comments={commentCount > 0 ? "true" : "false"}
            data-testid="card-comment-badge"
            aria-label={
              commentCount > 0
                ? `View ${commentCount} Table Talk ${commentCount === 1 ? "note" : "notes"} for ${displayName}`
                : `Open Table Talk for ${displayName}`
            }
            onClick={() => onOpenComments(entry)}
          >
            <span aria-hidden="true">💬</span>
            {commentCount > 0 && <span>{commentCount}</span>}
          </button>

          <button
            type="button"
            className="vote-card-meta-btn"
            aria-label={`Inspect full card for ${displayName}`}
            title="View full card, artist credit & Table Talk"
            onClick={() => onInspect(entry)}
          >
            Inspect
          </button>
        </div>
      </div>
    </article>
  );
}
