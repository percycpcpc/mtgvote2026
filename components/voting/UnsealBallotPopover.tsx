"use client";

import React from "react";

interface UnsealBallotPopoverProps {
  variant: "desktop" | "mobile";
  includeUpvotes: boolean;
  viewerUpvoteCount: number;
  withdrawing: boolean;
  onToggleIncludeUpvotes: (checked: boolean) => void;
  onEditAndReseal: () => void;
  onWithdraw: () => void;
  onClose: () => void;
}

export function UnsealBallotPopover({
  variant,
  includeUpvotes,
  viewerUpvoteCount,
  withdrawing,
  onToggleIncludeUpvotes,
  onEditAndReseal,
  onWithdraw,
  onClose,
}: UnsealBallotPopoverProps) {
  const titleId = `unseal-dialog-title-${variant}`;
  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      className={`unseal-confirm-popover unseal-confirm-popover--${variant}`}
      data-testid="unseal-confirm-popover"
    >
      <div className="unseal-popover-header">
        <span id={titleId} className="font-display unseal-popover-title">
          🔓 UNSEAL BALLOT?
        </span>
        <button
          type="button"
          onClick={onClose}
          disabled={withdrawing}
          aria-label="Close unseal options"
          className="unseal-popover-close"
        >
          ×
        </button>
      </div>

      <p className="unseal-popover-copy">
        Unlock your Top 3 to edit and re-seal, or withdraw your ballot from this
        category completely.
      </p>

      <div className="unseal-popover-actions">
        <button
          type="button"
          onClick={onEditAndReseal}
          disabled={withdrawing}
          className="unseal-popover-edit-btn"
          data-testid="unseal-edit-btn"
        >
          ✎ Edit &amp; re-seal
        </button>

        <label className="unseal-salt-toggle">
          <input
            type="checkbox"
            checked={includeUpvotes}
            disabled={withdrawing}
            onChange={(e) => onToggleIncludeUpvotes(e.target.checked)}
            className="unseal-salt-checkbox"
            data-testid="unseal-include-upvotes-toggle"
          />
          <span className="unseal-salt-label">
            Also remove my Table Salt upvotes in this category
            {viewerUpvoteCount > 0 ? (
              <span className="unseal-salt-count tabular-nums">
                🧂 {viewerUpvoteCount}
              </span>
            ) : null}
          </span>
        </label>

        <button
          type="button"
          onClick={onWithdraw}
          disabled={withdrawing}
          className="unseal-popover-withdraw-btn"
          data-testid="unseal-withdraw-btn"
        >
          {withdrawing ? "WITHDRAWING..." : "🔓 Withdraw ballot"}
        </button>
      </div>
    </div>
  );
}
