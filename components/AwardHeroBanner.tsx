"use client";

import React, { useEffect, useRef, useState } from "react";
import { getAwardHeroImage } from "@/lib/award-art";
import { AwardCategoryIcon, LaurelCrest } from "./Ornaments";

export type AwardHeroBannerVariant = "stage" | "plaque" | "ceremony" | "compact";

export interface AwardHeroBannerProps {
  sortOrder: number;
  title?: string;
  priority?: boolean;
  variant?: AwardHeroBannerVariant;
  className?: string;
  style?: React.CSSProperties;
}

export function AwardHeroBanner({
  sortOrder,
  title,
  priority = false,
  variant = "stage",
  className,
  style,
}: AwardHeroBannerProps) {
  const art = getAwardHeroImage(sortOrder);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);

  useEffect(() => {
    setImgFailed(false);
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setImgLoaded(true);
    } else {
      setImgLoaded(false);
    }
  }, [sortOrder]);

  const showFallback = !art || imgFailed;
  const altText = art
    ? title
      ? `${title} — ${art.alt}`
      : art.alt
    : title
      ? `${title} category emblem`
      : `Award category ${sortOrder} emblem`;

  const crestSize =
    variant === "compact" ? 28 : variant === "plaque" ? 50 : 68;
  const iconSize =
    variant === "compact" ? 13 : variant === "plaque" ? 24 : 32;

  const frameClass = [
    "award-hero-frame",
    `award-hero-frame--${variant}`,
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={frameClass} style={style}>
      {/* Corner Art-Deco Diamonds */}
      {variant !== "compact" && (
        <>
          <span className="award-hero-diamond award-hero-diamond--tl" aria-hidden="true" />
          <span className="award-hero-diamond award-hero-diamond--tr" aria-hidden="true" />
          <span className="award-hero-diamond award-hero-diamond--bl" aria-hidden="true" />
          <span className="award-hero-diamond award-hero-diamond--br" aria-hidden="true" />
        </>
      )}

      <div
        className="award-hero-media"
        data-loaded={imgLoaded || showFallback ? "true" : "false"}
      >
        {showFallback ? (
          <div className="award-hero-fallback" role="img" aria-label={altText}>
            <LaurelCrest size={crestSize}>
              <AwardCategoryIcon sortOrder={sortOrder} size={iconSize} />
            </LaurelCrest>
          </div>
        ) : (
          <picture className="award-hero-picture">
            <source srcSet={art.webp} type="image/webp" />
            <img
              ref={imgRef}
              src={art.png}
              alt={altText}
              width={1600}
              height={900}
              loading={priority ? "eager" : "lazy"}
              fetchPriority={priority ? "high" : undefined}
              decoding="async"
              onLoad={() => setImgLoaded(true)}
              onError={() => setImgFailed(true)}
              className="award-hero-img"
            />
          </picture>
        )}
      </div>
    </div>
  );
}
