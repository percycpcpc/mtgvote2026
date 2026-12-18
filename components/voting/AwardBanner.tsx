"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { getAwardHeroImage } from "@/lib/award-art";
import { formatShortAwardIdentifier } from "@/lib/voting-helpers";
import type { AwardDTO, MemberDTO } from "@/lib/types";
import { AwardCategoryIcon } from "../Ornaments";

interface AwardBannerProps {
  award: AwardDTO | null;
  awardIndex: number;
  totalAwards: number;
  prevAwardHref: string | null;
  nextAwardHref: string | null;
  revealedCount: number;
  standingsOpen: boolean;
  canWrite?: boolean;
  onToggleStandings: () => void;
  onNominate: () => void;
}

export function AwardBanner({
  award,
  awardIndex,
  totalAwards,
  prevAwardHref,
  nextAwardHref,
  revealedCount,
  standingsOpen,
  canWrite = true,
  onToggleStandings,
  onNominate,
}: AwardBannerProps) {
  const artSlot = award?.artKey ?? award?.sortOrder ?? awardIndex ?? 1;
  const art = getAwardHeroImage(artSlot);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [artSlot]);

  const formattedIndex = awardIndex > 0 ? String(awardIndex).padStart(2, "0") : "—";
  const formattedTotal = String(totalAwards || 11).padStart(2, "0");

  return (
    <section className="vote-banner" aria-label="Award category header">
      <div className="bb-container vote-banner-inner">
        <div className="vote-banner-art" aria-hidden="true">
          {art && !imgFailed ? (
            <picture className="vote-banner-picture">
              <source srcSet={art.webp} type="image/webp" />
              <img
                src={art.png}
                alt=""
                width={1600}
                height={900}
                loading="eager"
                fetchPriority="high"
                decoding="async"
                onError={() => setImgFailed(true)}
                className="vote-banner-img"
              />
            </picture>
          ) : (
            <div className="vote-banner-art-fallback">
              <AwardCategoryIcon sortOrder={artSlot} size={108} />
            </div>
          )}
        </div>

        <div className="vote-banner-content">
          <div className="vote-banner-eyebrow-row">
            <span className="vote-banner-round tabular-nums">
              AWARD {formattedIndex} / {formattedTotal}
            </span>

            <nav className="vote-banner-pager" aria-label="Switch award category">
              {prevAwardHref && (
                <Link
                  href={prevAwardHref}
                  className="vote-pager-link"
                  aria-label="Previous award"
                >
                  ← Prev
                </Link>
              )}
              {nextAwardHref && (
                <Link
                  href={nextAwardHref}
                  className="vote-pager-link"
                  aria-label="Next award"
                >
                  Next →
                </Link>
              )}
            </nav>
          </div>

          <h1 className="vote-banner-title">
            {award?.title ?? "Loading award..."}
          </h1>

          <div className="vote-banner-meta-row">
            {award?.citation && (
              <p className="vote-banner-citation">{award.citation}</p>
            )}
            <div className="vote-banner-actions">
              {canWrite && (
                <button
                  type="button"
                  onClick={onNominate}
                  className="vote-banner-sub-btn"
                >
                  + Nominate
                </button>
              )}
              {revealedCount > 0 && (
                <button
                  type="button"
                  onClick={onToggleStandings}
                  aria-expanded={standingsOpen}
                  className="vote-banner-sub-btn vote-banner-sub-btn--standings"
                  data-active={standingsOpen ? "true" : "false"}
                >
                  Standings ({revealedCount}) {standingsOpen ? "▴" : "▾"}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

interface MobileAwardStickyBarProps {
  awardIndex: number;
  awardTitle: string;
  votedCount: number;
  totalAwards: number;
  actor: MemberDTO | null;
  onOpenProfilePicker: () => void;
}

export function MobileAwardStickyBar({
  awardIndex,
  awardTitle,
  votedCount,
  totalAwards,
  actor,
  onOpenProfilePicker,
}: MobileAwardStickyBarProps) {
  const shortId = formatShortAwardIdentifier(awardIndex, awardTitle);

  return (
    <div className="vote-mobile-sticky-bar" role="region" aria-label="Current award progress">
      <div className="vote-mobile-sticky-id" title={awardTitle}>
        {shortId}
      </div>
      <button
        type="button"
        onClick={onOpenProfilePicker}
        className="vote-mobile-sticky-progress tabular-nums"
        aria-label={
          actor
            ? `${votedCount} of ${totalAwards} awards voted as ${actor.name}. Switch player`
            : `${votedCount} of ${totalAwards} awards voted. Sign in to track progress`
        }
      >
        {actor && (
          <span
            className="pilot-dot"
            style={{ backgroundColor: actor.color }}
            aria-hidden="true"
          />
        )}
        <span>
          {votedCount} / {totalAwards} voted
        </span>
      </button>
    </div>
  );
}
