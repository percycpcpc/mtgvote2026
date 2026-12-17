"use client";

import React, { useEffect, useRef, useState } from "react";
import { getAwardHeroImage } from "@/lib/award-art";
import { AwardCategoryIcon } from "./Ornaments";

export type AwardHeroBannerVariant = "stage" | "plaque" | "ceremony" | "compact";

export interface AwardHeroBannerProps {
  sortOrder: number;
  title?: string;
  priority?: boolean;
  variant?: AwardHeroBannerVariant;
  accentHex?: string;
  className?: string;
  style?: React.CSSProperties;
}

export function AwardHeroBanner({
  sortOrder,
  title,
  priority = false,
  variant = "stage",
  accentHex,
  className,
  style,
}: AwardHeroBannerProps) {
  const art = getAwardHeroImage(sortOrder);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [shouldLoad, setShouldLoad] = useState(priority);
  const [imgFailed, setImgFailed] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);

  useEffect(() => {
    if (priority) {
      setShouldLoad(true);
      return;
    }
    if (shouldLoad) return;

    const target = frameRef.current;
    if (!target || typeof IntersectionObserver === "undefined") {
      setShouldLoad(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShouldLoad(true);
          observer.disconnect();
        }
      },
      { rootMargin: "120px 0px" }
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [priority, shouldLoad]);

  useEffect(() => {
    setImgFailed(false);
    if (!shouldLoad) {
      setImgLoaded(false);
      return;
    }
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setImgLoaded(true);
    } else {
      setImgLoaded(false);
    }
  }, [sortOrder, shouldLoad]);

  const showFallback = !art || imgFailed;
  const altText = art
    ? title
      ? `${title} — ${art.alt}`
      : art.alt
    : title
      ? `${title} category badge`
      : `Award category ${sortOrder} badge`;

  const iconSize =
    variant === "compact" ? 42 : variant === "plaque" ? 72 : 112;

  const frameClass = [
    "award-hero-frame",
    `award-hero-frame--${variant}`,
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div ref={frameRef} className={frameClass} style={style}>
      <div
        className="award-hero-media"
        data-lazy={priority ? "false" : "true"}
        data-loaded={imgLoaded || showFallback ? "true" : "false"}
      >
        {showFallback ? (
          <div className="award-hero-fallback" role="img" aria-label={altText}>
            <AwardCategoryIcon
              sortOrder={sortOrder}
              size={iconSize}
              accentHex={accentHex}
            />
          </div>
        ) : shouldLoad ? (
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
        ) : null}
      </div>
    </div>
  );
}
