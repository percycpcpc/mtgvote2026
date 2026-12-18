"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { getAwardHeroImage } from "@/lib/award-art";
import type { AwardDTO } from "@/lib/types";
import { AwardCategoryIcon, BracketTrophyIcon } from "../Ornaments";

interface NextAwardCardProps {
  nextAward: AwardDTO | null;
  nextAwardIndex: number | null;
  nextAwardHref: string | null;
  totalAwards: number;
  votedCount: number;
  isLastAward: boolean;
  lobbyHref: string;
  loading?: boolean;
}

export function NextAwardCard({
  nextAward,
  nextAwardIndex,
  nextAwardHref,
  totalAwards,
  votedCount,
  isLastAward,
  lobbyHref,
  loading = false,
}: NextAwardCardProps) {
  const artSlot = nextAward?.artKey ?? nextAward?.sortOrder ?? nextAwardIndex ?? 1;
  const art = getAwardHeroImage(artSlot);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [artSlot]);

  const formattedTotal = String(totalAwards || 11).padStart(2, "0");
  const allVoted = totalAwards > 0 && votedCount >= totalAwards;

  if (isLastAward) {
    return (
      <section
        className="next-award-card next-award-card--complete"
        aria-label="All awards visited"
        data-testid="next-award-card"
        data-mode="last-award"
      >
        <div className="next-award-complete-banner" aria-hidden="true">
          <BracketTrophyIcon size={46} />
        </div>

        <div className="next-award-body">
          <div className="next-award-eyebrow-row">
            <span className="next-award-eyebrow tabular-nums">
              FINAL AWARD · {formattedTotal} / {formattedTotal}
            </span>
            {totalAwards > 0 && (
              <span
                className={`next-award-progress tabular-nums${
                  allVoted ? " is-complete" : ""
                }`}
              >
                {votedCount} / {totalAwards} voted
              </span>
            )}
          </div>

          <h2 className="next-award-title">All awards visited!</h2>

          <p className="next-award-sub">
            {allVoted
              ? "Every category ballot is sealed. Head back to the lobby to check standings."
              : "You reached the final category. Jump back to the lobby to catch any open ballots."}
          </p>

          <Link
            href={lobbyHref}
            className="next-award-cta"
            data-testid="next-award-lobby-cta"
          >
            Back to Awards Lobby →
          </Link>
        </div>
      </section>
    );
  }

  if (!nextAwardHref) {
    if (!loading) return null;
    return (
      <section
        className="next-award-card next-award-card--skeleton"
        aria-label="Loading next award"
        aria-busy="true"
        data-testid="next-award-card"
        data-mode="loading"
      >
        <div className="next-award-media next-award-skeleton-block" />
        <div className="next-award-body">
          <div className="next-award-skeleton-line next-award-skeleton-line--short" />
          <div className="next-award-skeleton-line" />
          <div className="next-award-skeleton-btn" />
        </div>
      </section>
    );
  }

  const formattedIndex =
    nextAwardIndex && nextAwardIndex > 0
      ? String(nextAwardIndex).padStart(2, "0")
      : "—";

  return (
    <section
      className="next-award-card"
      aria-label="Next award category"
      data-testid="next-award-card"
      data-mode="next-award"
    >
      <div className="next-award-media">
        {art && !imgFailed ? (
          <picture className="next-award-picture">
            <source srcSet={art.webp} type="image/webp" />
            <img
              src={art.png}
              alt={art.alt}
              width={1600}
              height={900}
              loading="lazy"
              decoding="async"
              onError={() => setImgFailed(true)}
              className="next-award-img"
            />
          </picture>
        ) : (
          <div className="next-award-art-fallback" aria-hidden="true">
            <AwardCategoryIcon sortOrder={artSlot} size={74} />
          </div>
        )}
      </div>

      <div className="next-award-body">
        <div className="next-award-eyebrow-row">
          <span className="next-award-eyebrow tabular-nums">
            NEXT AWARD · {formattedIndex} / {formattedTotal}
          </span>
          {totalAwards > 0 && (
            <span
              className={`next-award-progress tabular-nums${
                allVoted ? " is-complete" : ""
              }`}
            >
              {votedCount} / {totalAwards} voted
            </span>
          )}
        </div>

        <h2 className="next-award-title">
          {nextAward?.title ?? `Award ${formattedIndex}`}
        </h2>

        <Link
          href={nextAwardHref}
          className="next-award-cta"
          data-testid="next-award-cta"
        >
          Vote Next →
        </Link>
      </div>
    </section>
  );
}
