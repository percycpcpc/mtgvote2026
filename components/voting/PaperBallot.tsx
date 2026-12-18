"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import {
  BALLOT_SLOTS,
  filledCount,
  formatDeckDisplayName,
  getRankedIds,
  rankLabel,
  rankPointsLabel,
  type BallotSlotKey,
} from "@/lib/voting-helpers";
import type { BallotRanks, EntryDTO, MemberDTO } from "@/lib/types";
import { handleScryfallImageError } from "@/lib/scryfall-urls";
import { UnsealBallotPopover } from "./UnsealBallotPopover";

interface PaperBallotProps {
  draft: BallotRanks;
  entries: EntryDTO[];
  entryById: Map<string, EntryDTO>;
  actor: MemberDTO | null;
  effectiveSaltedIds: string[];
  queuedSaltIds: string[];
  hadSavedBallot: boolean;
  isLockedSavedView: boolean;
  readOnly?: boolean;
  readOnlyReason?: string | null;
  isEditingSealed: boolean;
  isDirty: boolean;
  savingBallot: boolean;
  withdrawingBallot: boolean;
  saltBusy: boolean;
  ballotFeedback: string | null;
  ballotError: string | null;
  unsealConfirmOpen: boolean;
  includeUpvotesOnWithdraw: boolean;
  mobileExpanded: boolean;
  onSetMobileExpanded: (open: boolean) => void;
  onMoveSlot: (slot: BallotSlotKey, direction: "up" | "down") => void;
  onRemoveSlot: (slot: BallotSlotKey) => void;
  onSwapSlots: (from: BallotSlotKey, to: BallotSlotKey) => void;
  onSelectSaltDropdown: (entryId: string | null) => void;
  onRemoveSaltChip: (entryId: string) => void;
  onPrimaryAction: (event: React.MouseEvent<HTMLButtonElement>) => void;
  onCancelEdit: () => void;
  onToggleUnsealConfirm: () => void;
  onToggleIncludeUpvotes: (checked: boolean) => void;
  onEnterEditSealed: () => void;
  onWithdrawBallot: () => void;
  onCloseUnseal: () => void;
  onOpenProfilePicker: () => void;
  containerRef: React.RefObject<HTMLDivElement | null>;
}

export function PaperBallot({
  draft,
  entries,
  entryById,
  actor,
  effectiveSaltedIds,
  queuedSaltIds,
  hadSavedBallot,
  isLockedSavedView,
  readOnly = false,
  readOnlyReason = null,
  isEditingSealed,
  isDirty,
  savingBallot,
  withdrawingBallot,
  saltBusy,
  ballotFeedback,
  ballotError,
  unsealConfirmOpen,
  includeUpvotesOnWithdraw,
  mobileExpanded,
  onSetMobileExpanded,
  onMoveSlot,
  onRemoveSlot,
  onSwapSlots,
  onSelectSaltDropdown,
  onRemoveSaltChip,
  onPrimaryAction,
  onCancelEdit,
  onToggleUnsealConfirm,
  onToggleIncludeUpvotes,
  onEnterEditSealed,
  onWithdrawBallot,
  onCloseUnseal,
  onOpenProfilePicker,
  containerRef,
}: PaperBallotProps) {
  const saltSelectId = useId();
  const toggleBtnRef = useRef<HTMLButtonElement | null>(null);
  const [dragSlot, setDragSlot] = useState<BallotSlotKey | null>(null);

  const pickCount = filledCount(draft);
  const rankedSet = new Set(getRankedIds(draft));
  const eligibleSaltEntries = entries.filter((e) => !rankedSet.has(e.id));
  const queuedSet = new Set(queuedSaltIds);

  // Escape closes expanded mobile sheet and returns focus to toggle button
  useEffect(() => {
    if (!mobileExpanded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onSetMobileExpanded(false);
        toggleBtnRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [mobileExpanded, onSetMobileExpanded]);

  const primaryLabel = readOnly
    ? readOnlyReason === "SEASON_CLOSED"
      ? "Season Closed"
      : "Voting Disabled (Read-Only)"
    : savingBallot
      ? "Saving..."
      : withdrawingBallot
        ? "Unsealing..."
        : isLockedSavedView
          ? "Edit vote"
          : hadSavedBallot
            ? "Save changes"
            : "Save vote →";

  const primaryDisabled =
    readOnly ||
    savingBallot ||
    withdrawingBallot ||
    (!isLockedSavedView && pickCount === 0);

  const mobileCountLabel =
    pickCount === 0
      ? "Pick 1–3 decks"
      : pickCount === 1
        ? "1 PICK"
        : `${pickCount} PICKS`;

  const dropdownValue =
    effectiveSaltedIds.length === 1 && !rankedSet.has(effectiveSaltedIds[0])
      ? effectiveSaltedIds[0]
      : "";

  const defaultGuidance = readOnly
    ? readOnlyReason === "SEASON_CLOSED"
      ? "This season is closed and crowned. Ballots are permanently locked."
      : "This board is currently read-only. Voting is disabled."
    : isLockedSavedView
      ? "Vote saved. Click Edit vote anytime to update."
      : pickCount === 0
        ? hadSavedBallot
          ? "Choose at least one deck, or Unseal to withdraw."
          : "Choose at least one deck."
        : pickCount === 3
          ? "Use ↑ ↓ to reorder your picks."
          : "";

  const statusMessage = ballotFeedback || defaultGuidance;

  return (
    <>
      {mobileExpanded && (
        <div
          className="paper-sheet-backdrop"
          aria-hidden="true"
          onClick={() => onSetMobileExpanded(false)}
        />
      )}

      <aside
        className={`paper-ballot-aside${mobileExpanded ? " is-expanded" : ""}`}
        aria-label="Your Ballot"
      >
        <div
          ref={containerRef}
          className={`paper-ballot${mobileExpanded ? " is-expanded" : ""}`}
          data-saved={isLockedSavedView ? "true" : "false"}
        >
          {/* Mobile collapsible drawer toggle bar */}
          <button
            ref={toggleBtnRef}
            type="button"
            className="paper-mobile-toggle"
            aria-expanded={mobileExpanded}
            aria-controls="paper-ballot-details"
            onClick={() => onSetMobileExpanded(!mobileExpanded)}
          >
            <span className="paper-mobile-toggle-left">
              <strong className="paper-mobile-count">{mobileCountLabel}</strong>
              {isLockedSavedView && (
                <span className="paper-status-pill paper-status-pill--saved">
                  Saved ✓
                </span>
              )}
              {effectiveSaltedIds.length > 0 && (
                <span className="paper-status-pill paper-status-pill--salt tabular-nums">
                  🧂 +{effectiveSaltedIds.length}
                </span>
              )}
            </span>
            <span className="paper-mobile-toggle-action">
              {mobileExpanded ? "Close ↓" : "Review & Salt ↑"}
            </span>
          </button>

          {/* Desktop Paper Header */}
          <div className="paper-header">
            <h2 className="paper-title">YOUR PICKS</h2>
            <span
              className={`paper-count-badge tabular-nums${
                isLockedSavedView ? " is-saved" : ""
              }`}
              aria-live="polite"
            >
              {isLockedSavedView ? "Saved ✓" : `${pickCount} of 3`}
            </span>
          </div>

          {/* Expandable details on mobile; always visible on desktop */}
          <div id="paper-ballot-details" className="paper-details">
            <div className="paper-sub-row">
              <p className="paper-sub">Pick 1–3 decks. You can edit later.</p>
              <div className="paper-voter-row">
                {actor ? (
                  <button
                    type="button"
                    onClick={onOpenProfilePicker}
                    className="paper-voter-chip"
                    title="Switch player"
                  >
                    <span
                      className="pilot-dot"
                      style={{ backgroundColor: actor.color }}
                      aria-hidden="true"
                    />
                    <span>{actor.name}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onOpenProfilePicker}
                    className="paper-voter-guest-link"
                  >
                    Guest · Sign in
                  </button>
                )}

                {!readOnly && hadSavedBallot && !isEditingSealed && (
                  <button
                    type="button"
                    onClick={onToggleUnsealConfirm}
                    aria-expanded={unsealConfirmOpen}
                    aria-haspopup="dialog"
                    className="paper-unseal-link"
                    data-testid="summary-unseal-btn"
                  >
                    🔓 Unseal
                  </button>
                )}

                {hadSavedBallot && (isEditingSealed || isDirty) && (
                  <button
                    type="button"
                    onClick={onCancelEdit}
                    className="paper-cancel-link"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </div>

            {/* Ranked 1st / 2nd / 3rd Slots */}
            <div className="paper-slots" aria-label="Ranked podium picks">
              {BALLOT_SLOTS.map((slotKey, index) => {
                const rankNum = (index + 1) as 1 | 2 | 3;
                const entryId = draft[slotKey];
                const item = entryId ? entryById.get(entryId) ?? null : null;
                const canDrag = Boolean(item && !isLockedSavedView);

                return (
                  <div
                    key={slotKey}
                    className={`paper-slot${item ? " is-picked" : ""}`}
                    data-rank={rankNum}
                    draggable={canDrag}
                    onDragStart={() => {
                      if (canDrag) setDragSlot(slotKey);
                    }}
                    onDragOver={(e) => {
                      if (!isLockedSavedView) e.preventDefault();
                    }}
                    onDrop={() => {
                      if (dragSlot && !isLockedSavedView) {
                        onSwapSlots(dragSlot, slotKey);
                        setDragSlot(null);
                      }
                    }}
                    onDragEnd={() => setDragSlot(null)}
                  >
                    <div className="paper-slot-pos">
                      <span className="paper-slot-rank">{rankLabel(rankNum)}</span>
                      <span className="paper-slot-pts">{rankPointsLabel(rankNum)}</span>
                    </div>

                    {item ? (
                      <>
                        <img
                          src={item.artCropUrl}
                          alt=""
                          className="paper-slot-thumb"
                          onError={(e) =>
                            handleScryfallImageError(
                              e.currentTarget,
                              "art",
                              item.imageUrl
                            )
                          }
                        />
                        <div className="paper-slot-identity">
                          <span className="paper-slot-name">
                            {formatDeckDisplayName(item.deckName, item.commanderName)}
                          </span>
                          <span className="paper-slot-pilot">{item.owner.name}</span>
                        </div>

                        {!isLockedSavedView && (
                          <div className="paper-slot-controls">
                            {index > 0 && (
                              <button
                                type="button"
                                className="paper-slot-btn"
                                aria-label={`Move ${formatDeckDisplayName(
                                  item.deckName,
                                  item.commanderName
                                )} up`}
                                onClick={() => onMoveSlot(slotKey, "up")}
                              >
                                ↑
                              </button>
                            )}
                            {index < pickCount - 1 && (
                              <button
                                type="button"
                                className="paper-slot-btn"
                                aria-label={`Move ${formatDeckDisplayName(
                                  item.deckName,
                                  item.commanderName
                                )} down`}
                                onClick={() => onMoveSlot(slotKey, "down")}
                              >
                                ↓
                              </button>
                            )}
                            <button
                              type="button"
                              className="paper-slot-btn paper-slot-btn--remove"
                              aria-label={`Remove ${formatDeckDisplayName(
                                item.deckName,
                                item.commanderName
                              )}`}
                              onClick={() => onRemoveSlot(slotKey)}
                            >
                              ×
                            </button>
                          </div>
                        )}
                      </>
                    ) : (
                      <span className="paper-slot-empty">
                        {isLockedSavedView
                          ? "No pick"
                          : rankNum === 1
                            ? "Choose a deck"
                            : "Optional"}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Table Salt (+1) Section */}
            <div className="paper-salt-section">
              <div className="paper-salt-row">
                <label htmlFor={saltSelectId} className="paper-salt-label">
                  <span>Table Salt</span>
                  <span className="paper-salt-pill">+1</span>
                </label>
                <select
                  id={saltSelectId}
                  className="paper-salt-select"
                  aria-label="Give one bonus Table Salt point to another deck"
                  value={dropdownValue}
                  disabled={readOnly || isLockedSavedView || saltBusy}
                  onChange={(e) => {
                    const val = e.target.value;
                    onSelectSaltDropdown(val ? val : null);
                  }}
                >
                  <option value="">
                    {effectiveSaltedIds.length > 1
                      ? "Add another (+1)..."
                      : "None"}
                  </option>
                  {eligibleSaltEntries.map((entry) => {
                    const label = formatDeckDisplayName(
                      entry.deckName,
                      entry.commanderName
                    );
                    const already =
                      effectiveSaltedIds.length > 1 &&
                      effectiveSaltedIds.includes(entry.id);
                    return (
                      <option key={entry.id} value={entry.id}>
                        {already ? `✓ ${label}` : label} ({entry.owner.name})
                      </option>
                    );
                  })}
                </select>
              </div>

              {(effectiveSaltedIds.length > 1 || queuedSaltIds.length > 0) && (
                <div className="paper-salt-chips" aria-label="Active Table Salt picks">
                  {effectiveSaltedIds.map((id) => {
                    const entry = entryById.get(id);
                    if (!entry) return null;
                    const label = formatDeckDisplayName(
                      entry.deckName,
                      entry.commanderName
                    );
                    const isQueued = queuedSet.has(id);
                    return (
                      <span key={id} className="paper-salt-chip">
                        <span>
                          🧂 {label}
                          {isQueued ? " (pending save)" : ""}
                        </span>
                        {!isLockedSavedView && (
                          <button
                            type="button"
                            className="paper-salt-chip-remove"
                            aria-label={`Remove Table Salt from ${label}`}
                            disabled={saltBusy}
                            onClick={() => onRemoveSaltChip(id)}
                          >
                            ×
                          </button>
                        )}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>

            {unsealConfirmOpen && hadSavedBallot && (
              <UnsealBallotPopover
                variant={mobileExpanded ? "mobile" : "desktop"}
                includeUpvotes={includeUpvotesOnWithdraw}
                viewerUpvoteCount={effectiveSaltedIds.length}
                withdrawing={withdrawingBallot}
                onToggleIncludeUpvotes={onToggleIncludeUpvotes}
                onEditAndReseal={onEnterEditSealed}
                onWithdraw={onWithdrawBallot}
                onClose={onCloseUnseal}
              />
            )}
          </div>

          {/* Primary CTA (always visible on desktop AND mobile bottom bar) */}
          <button
            type="button"
            className={`paper-submit-btn${isLockedSavedView ? " is-edit-mode" : ""}`}
            disabled={primaryDisabled}
            data-testid="ballot-primary-cta"
            onClick={(e) => {
              if (!isLockedSavedView) {
                onSetMobileExpanded(false);
              }
              onPrimaryAction(e);
            }}
          >
            {primaryLabel}
          </button>

          {ballotError ? (
            <div className="paper-error" role="alert" data-testid="ballot-error">
              {ballotError}
            </div>
          ) : statusMessage ? (
            <div
              className="paper-feedback"
              aria-live="polite"
              data-testid="ballot-feedback"
            >
              {statusMessage}
            </div>
          ) : null}
        </div>
      </aside>
    </>
  );
}
