"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";

type FadeMode = "none" | "left" | "right" | "both";

export interface ScrollableTabStripProps {
  children: React.ReactNode;
  activeKey: string;
  itemCount?: number;
  as?: "div" | "nav";
  role?: React.AriaRole;
  ariaLabel?: string;
  shellClassName?: string;
  trackClassName: string;
  headerLeft?: React.ReactNode;
  hintLabel?: string;
  prevLabel?: string;
  nextLabel?: string;
  compactArrows?: boolean;
  scrollActiveOnMount?: boolean;
}

export function ScrollableTabStrip({
  children,
  activeKey,
  itemCount,
  as = "div",
  role,
  ariaLabel,
  shellClassName,
  trackClassName,
  headerLeft,
  hintLabel,
  prevLabel = "Scroll categories left",
  nextLabel = "Scroll categories right",
  compactArrows = false,
  scrollActiveOnMount = false,
}: ScrollableTabStripProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const prevActiveKeyRef = useRef<string | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const overflows = maxScroll > 2;
    setCanScrollLeft(overflows && el.scrollLeft > 3);
    setCanScrollRight(overflows && el.scrollLeft < maxScroll - 3);
  }, []);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;

    updateScrollState();
    const rafId = window.requestAnimationFrame(updateScrollState);

    const onScroll = () => updateScrollState();
    el.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", updateScrollState);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => updateScrollState());
      ro.observe(el);
    }

    let cancelled = false;
    if (typeof document !== "undefined" && "fonts" in document && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!cancelled) updateScrollState();
      });
    }

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      el.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", updateScrollState);
      ro?.disconnect();
    };
  }, [updateScrollState, itemCount]);

  useEffect(() => {
    const el = trackRef.current;
    const prevKey = prevActiveKeyRef.current;
    prevActiveKeyRef.current = activeKey;

    if (!el) return;
    const isInitialMount = prevKey === null;
    if (isInitialMount && !scrollActiveOnMount) {
      updateScrollState();
      return;
    }

    const activeEl = el.querySelector<HTMLElement>('[data-active="true"]');
    if (!activeEl) return;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (isInitialMount) {
      // Only scroll horizontally on initial mount if the active tab is clipped
      if (el.scrollWidth > el.clientWidth + 2) {
        activeEl.scrollIntoView({
          block: "nearest",
          inline: "nearest",
          behavior: "auto",
        });
      }
    } else if (prevKey !== activeKey) {
      activeEl.scrollIntoView({
        block: "nearest",
        inline: "nearest",
        behavior: prefersReducedMotion ? "auto" : "smooth",
      });
    }

    const rafId = window.requestAnimationFrame(updateScrollState);
    return () => window.cancelAnimationFrame(rafId);
  }, [activeKey, itemCount, scrollActiveOnMount, updateScrollState]);

  const scrollByDirection = (direction: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const step = Math.max(180, Math.round(el.clientWidth * 0.6));
    el.scrollBy({
      left: direction * step,
      behavior: prefersReducedMotion ? "auto" : "smooth",
    });
  };

  const hasOverflow = canScrollLeft || canScrollRight;
  const fadeMode: FadeMode =
    canScrollLeft && canScrollRight
      ? "both"
      : canScrollRight
        ? "right"
        : canScrollLeft
          ? "left"
          : "none";

  const hintText = hintLabel
    ? canScrollLeft && canScrollRight
      ? `← ${hintLabel} →`
      : canScrollRight
        ? `${hintLabel} →`
        : `← ${hintLabel}`
    : null;

  const arrowClass = compactArrows
    ? "tab-strip-arrow tab-strip-arrow--compact"
    : "tab-strip-arrow";

  const TrackTag = as;
  const shellClasses = ["tab-strip-shell", shellClassName ?? ""]
    .filter(Boolean)
    .join(" ");
  const trackClasses = ["tab-strip-track", trackClassName]
    .filter(Boolean)
    .join(" ");

  const stripBody = (
    <div className={shellClasses} data-overflow={hasOverflow ? "true" : "false"}>
      {hasOverflow && (
        <button
          type="button"
          className={arrowClass}
          onClick={() => scrollByDirection(-1)}
          disabled={!canScrollLeft}
          aria-label={prevLabel}
          title={prevLabel}
        >
          ‹
        </button>
      )}

      <TrackTag
        ref={trackRef as React.RefObject<HTMLDivElement & HTMLElement>}
        className={trackClasses}
        role={role}
        aria-label={ariaLabel}
        data-overflow={hasOverflow ? "true" : "false"}
        data-fade={fadeMode}
      >
        {children}
      </TrackTag>

      {hasOverflow && (
        <button
          type="button"
          className={arrowClass}
          onClick={() => scrollByDirection(1)}
          disabled={!canScrollRight}
          aria-label={nextLabel}
          title={nextLabel}
        >
          ›
        </button>
      )}
    </div>
  );

  if (!headerLeft && !(hintText && hasOverflow)) {
    return stripBody;
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 5, minWidth: 0 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: headerLeft ? "space-between" : "flex-end",
          gap: 8,
          minWidth: 0,
        }}
      >
        {headerLeft}
        {hintText && hasOverflow && (
          <span className="tab-strip-hint font-display" aria-hidden="true">
            {hintText}
          </span>
        )}
      </div>
      {stripBody}
    </div>
  );
}
