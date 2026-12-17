export type ScryfallWebpTarget = "art" | "grid" | "display";

const LEGACY_SCRYFALL_PATH_RE =
  /^https:\/\/cards\.scryfall\.io\/(small|normal|large|png|art_crop|border_crop)\/(front|back)\/([^?#]+?)\.(?:jpg|jpeg|png)(\?[^#]*)?$/i;

const LEGACY_SCRYFALL_HOST_RE =
  /^https:\/\/(?:c[1-4]|img)\.scryfall\.com\//i;

/**
 * Returns true if the URL points to a deprecated Scryfall JPEG/PNG card image
 * endpoint (scheduled for deprecation on Jan 1, 2027) or legacy Scryfall CDN.
 */
export function isDeprecatedScryfallUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  return LEGACY_SCRYFALL_PATH_RE.test(trimmed) || LEGACY_SCRYFALL_HOST_RE.test(trimmed);
}

/**
 * Derives the equivalent Scryfall WebP CDN URL from a deprecated cards.scryfall.io
 * JPEG/PNG URL. Returns null if the URL is already WebP or cannot be mapped safely.
 */
export function toScryfallWebpFallback(
  url: string | null | undefined,
  target: ScryfallWebpTarget = "grid"
): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  const match = LEGACY_SCRYFALL_PATH_RE.exec(trimmed);
  if (!match) return null;
  const [, , face, cardPath, query = ""] = match;
  return `https://cards.scryfall.io/${target}/${face}/${cardPath}.webp${query}`;
}

/**
 * Loop-safe `onError` fallback for `<img>` elements rendering Scryfall card art.
 * Tries an optional secondary URL first (e.g. `imageUrl` when `displayImageUrl` fails),
 * then derives a Scryfall WebP fallback if the broken URL was a legacy JPEG/PNG.
 */
export function handleScryfallImageError(
  img: HTMLImageElement,
  target: ScryfallWebpTarget,
  secondaryUrl?: string | null
): void {
  const stage = Number(img.dataset.scryfallFallbackStage || "0");
  const currentSrc = img.currentSrc || img.getAttribute("src") || "";

  if (stage < 1 && secondaryUrl) {
    const trimmedSecondary = secondaryUrl.trim();
    if (trimmedSecondary && trimmedSecondary !== currentSrc) {
      img.dataset.scryfallFallbackStage = "1";
      img.src = trimmedSecondary;
      return;
    }
  }

  if (stage < 2) {
    const webp =
      toScryfallWebpFallback(currentSrc, target) ??
      toScryfallWebpFallback(secondaryUrl, target);
    if (webp && webp !== currentSrc) {
      img.dataset.scryfallFallbackStage = "2";
      img.src = webp;
      return;
    }
  }

  img.dataset.scryfallFallbackStage = "3";
}
