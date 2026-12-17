import { pathToFileURL } from "node:url";
import { PrismaClient } from "@prisma/client";

const SCRYFALL_BASE = "https://api.scryfall.com";
const USER_AGENT = "MTGVote2026/1.0";
const MIN_REQUEST_INTERVAL_MS = 550;
const DEFAULT_RETRY_AFTER_MS = 1100;
const MAX_RETRY_AFTER_MS = 30_000;

const LEGACY_SCRYFALL_PATH_RE =
  /^https:\/\/cards\.scryfall\.io\/(small|normal|large|png|art_crop|border_crop)\/(front|back)\/([^?#]+?)\.(?:jpg|jpeg|png)(\?[^#]*)?$/i;

const LEGACY_SCRYFALL_HOST_RE = /^https:\/\/(?:c[1-4]|img)\.scryfall\.com\//i;

function isDeprecatedScryfallUrl(url) {
  if (!url) return false;
  const trimmed = String(url).trim();
  return LEGACY_SCRYFALL_PATH_RE.test(trimmed) || LEGACY_SCRYFALL_HOST_RE.test(trimmed);
}

function pickFirstUrl(...candidates) {
  for (const c of candidates) {
    if (typeof c === "string" && c.trim().length > 0) {
      return c.trim();
    }
  }
  return undefined;
}

function hasUsableUris(uris) {
  if (!uris || typeof uris !== "object") return false;
  return Object.values(uris).some((v) => typeof v === "string" && v.trim().length > 0);
}

export function extractWebpImages(card) {
  const uris = hasUsableUris(card?.image_uris)
    ? card.image_uris
    : hasUsableUris(card?.card_faces?.[0]?.image_uris)
      ? card.card_faces[0].image_uris
      : null;
  if (!uris) return null;

  const imageUrl = pickFirstUrl(
    uris.grid,
    uris.display,
    uris.normal,
    uris.large,
    uris.small,
    uris.art,
    uris.art_crop
  );
  const artCropUrl = pickFirstUrl(uris.art, uris.art_crop, uris.crop, imageUrl);
  const displayImageUrl = pickFirstUrl(uris.display, uris.large) ?? null;

  if (!imageUrl || !artCropUrl) return null;
  return { imageUrl, artCropUrl, displayImageUrl };
}

function parseRetryAfterMs(headerValue) {
  if (!headerValue) return DEFAULT_RETRY_AFTER_MS;
  const trimmed = String(headerValue).trim();
  if (!trimmed) return DEFAULT_RETRY_AFTER_MS;

  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(MAX_RETRY_AFTER_MS, Math.max(MIN_REQUEST_INTERVAL_MS, Math.ceil(seconds * 1000)));
  }

  const parsedDate = Date.parse(trimmed);
  if (!Number.isNaN(parsedDate)) {
    return Math.min(MAX_RETRY_AFTER_MS, Math.max(MIN_REQUEST_INTERVAL_MS, parsedDate - Date.now()));
  }

  return DEFAULT_RETRY_AFTER_MS;
}

function sleep(ms) {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function createThrottledFetcher() {
  let lastRequestAt = null;
  let retryBlockedUntil = 0;

  return async function fetchCardById(scryfallId) {
    const url = `${SCRYFALL_BASE}/cards/${encodeURIComponent(scryfallId)}`;

    const doOnce = async () => {
      const now = Date.now();
      const minNext = lastRequestAt !== null ? lastRequestAt + MIN_REQUEST_INTERVAL_MS : 0;
      const waitMs = Math.max(0, Math.max(minNext, retryBlockedUntil) - now);
      if (waitMs > 0) await sleep(waitMs);
      lastRequestAt = Date.now();

      return fetch(url, {
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "application/json",
        },
      });
    };

    let res = await doOnce();
    if (res.status === 429) {
      const waitMs = parseRetryAfterMs(res.headers.get("retry-after"));
      console.warn(`[refresh-art] HTTP 429 from Scryfall; pausing ${waitMs}ms before retry...`);
      retryBlockedUntil = Math.max(retryBlockedUntil, Date.now() + waitMs);
      await sleep(waitMs);
      res = await doOnce();
    }

    if (res.status === 404) return null;
    if (!res.ok) {
      throw new Error(`Scryfall HTTP ${res.status} for card ${scryfallId}`);
    }

    const raw = await res.json();
    return extractWebpImages(raw);
  };
}

function entryNeedsRefresh(entry) {
  return (
    !entry.artRefreshedAt ||
    !entry.displayImageUrl ||
    isDeprecatedScryfallUrl(entry.imageUrl) ||
    isDeprecatedScryfallUrl(entry.artCropUrl) ||
    isDeprecatedScryfallUrl(entry.displayImageUrl)
  );
}

export async function refreshCardArt({ dryRun = false, onlyStale = false } = {}) {
  const prisma = new PrismaClient();
  const fetchById = createThrottledFetcher();
  const cardCache = new Map();

  try {
    const entries = await prisma.entry.findMany({
      select: {
        id: true,
        scryfallId: true,
        commanderName: true,
        imageUrl: true,
        artCropUrl: true,
        displayImageUrl: true,
        artRefreshedAt: true,
      },
      orderBy: { createdAt: "asc" },
    });

    console.log(
      `[refresh-art] Found ${entries.length} entries (dryRun=${dryRun}, onlyStale=${onlyStale}).`
    );

    let updated = 0;
    let skipped = 0;
    let failed = 0;

    for (const entry of entries) {
      if (onlyStale && !entryNeedsRefresh(entry)) {
        skipped += 1;
        continue;
      }

      const key = entry.scryfallId.trim().toLowerCase();
      if (!key) {
        console.warn(`[refresh-art] Skipping entry ${entry.id}: empty scryfallId.`);
        skipped += 1;
        continue;
      }

      try {
        let images;
        if (cardCache.has(key)) {
          images = cardCache.get(key);
        } else {
          images = await fetchById(entry.scryfallId.trim());
          cardCache.set(key, images);
        }

        if (!images) {
          console.warn(
            `[refresh-art] Card not found or missing images for ${entry.commanderName} (${entry.scryfallId}).`
          );
          failed += 1;
          continue;
        }

        if (dryRun) {
          console.log(
            `[refresh-art][dry-run] ${entry.commanderName} (${entry.id}) -> art=${images.artCropUrl} grid=${images.imageUrl} display=${images.displayImageUrl ?? "null"}`
          );
          updated += 1;
          continue;
        }

        // Only update Scryfall art columns; never touch votes, comments, or user metadata.
        await prisma.entry.update({
          where: { id: entry.id },
          data: {
            imageUrl: images.imageUrl,
            artCropUrl: images.artCropUrl,
            displayImageUrl: images.displayImageUrl,
            artRefreshedAt: new Date(),
          },
        });
        updated += 1;
      } catch (err) {
        console.error(
          `[refresh-art] Failed to refresh ${entry.commanderName} (${entry.scryfallId}):`,
          err instanceof Error ? err.message : err
        );
        failed += 1;
      }
    }

    console.log(
      `[refresh-art] Done. scanned=${entries.length} uniqueCards=${cardCache.size} updated=${updated} skipped=${skipped} failed=${failed}`
    );
    return { scanned: entries.length, uniqueCards: cardCache.size, updated, skipped, failed };
  } finally {
    await prisma.$disconnect();
  }
}

const isDirectRun =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  const args = new Set(process.argv.slice(2));
  refreshCardArt({
    dryRun: args.has("--dry-run"),
    onlyStale: args.has("--only-stale"),
  }).catch((err) => {
    console.error("[refresh-art] Fatal error:", err);
    process.exitCode = 1;
  });
}
