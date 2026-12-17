import type { ScryfallSuggestion } from "./types";

export { isDeprecatedScryfallUrl, toScryfallWebpFallback } from "./scryfall-urls";

const SCRYFALL_BASE = "https://api.scryfall.com";
const USER_AGENT = "MTGVote2026/1.0";

export const MIN_REQUEST_INTERVAL_MS = 550; // <= 2 req/s shared across search, named, card-by-id
export const POSITIVE_CACHE_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours
export const MISS_CACHE_TTL_MS = 1000 * 60 * 5; // 5 minutes
const DEFAULT_RETRY_AFTER_MS = 1100;
const MAX_RETRY_AFTER_MS = 30_000;
const MAX_CACHE_ENTRIES = 500;

interface CacheItem<T> {
  value: T;
  expiresAt: number;
}

type CacheLookup<T> = { hit: true; value: T } | { hit: false };

export interface ScryfallImageUris {
  thumb?: string;
  grid?: string;
  display?: string;
  crop?: string;
  art?: string;
  normal?: string;
  art_crop?: string;
  large?: string;
  small?: string;
  border_crop?: string;
  png?: string;
  jpeg?: string;
}

export interface ScryfallCardFace {
  name?: string;
  type_line?: string;
  image_uris?: ScryfallImageUris;
}

export interface ScryfallCardRaw {
  id: string;
  name: string;
  set: string;
  color_identity?: string[];
  type_line?: string;
  image_uris?: ScryfallImageUris;
  card_faces?: ScryfallCardFace[];
}

export interface ExtractedCardImages {
  imageUrl: string;
  artCropUrl: string;
  displayImageUrl?: string;
}

export interface ResolvedCommander {
  scryfallId: string;
  commanderName: string;
  imageUrl: string;
  artCropUrl: string;
  displayImageUrl?: string;
  setCode: string;
  colors: string[];
  typeLine: string;
}

const searchCache = new Map<string, CacheItem<ScryfallSuggestion[]>>();
const exactCache = new Map<string, CacheItem<ResolvedCommander | null>>();
const cardByIdCache = new Map<string, CacheItem<ResolvedCommander | null>>();

const inFlightSearches = new Map<string, Promise<ScryfallSuggestion[]>>();
const inFlightExact = new Map<string, Promise<ResolvedCommander | null>>();
const inFlightById = new Map<string, Promise<ResolvedCommander | null>>();

let lastRequestAt: number | null = null;
let retryBlockedUntil = 0;
let requestQueue: Promise<void> = Promise.resolve();

function normalizeKey(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function getCached<T>(map: Map<string, CacheItem<T>>, key: string): CacheLookup<T> {
  const hit = map.get(key);
  if (!hit) return { hit: false };
  if (Date.now() > hit.expiresAt) {
    map.delete(key);
    return { hit: false };
  }
  // LRU bump
  map.delete(key);
  map.set(key, hit);
  return { hit: true, value: hit.value };
}

function setCached<T>(
  map: Map<string, CacheItem<T>>,
  key: string,
  value: T,
  ttlMs: number
): void {
  if (map.has(key)) {
    map.delete(key);
  } else if (map.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) {
      map.delete(oldestKey);
    }
  }
  map.set(key, { value, expiresAt: Date.now() + ttlMs });
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function parseRetryAfterMs(headerValue: string | null): number {
  if (!headerValue) return DEFAULT_RETRY_AFTER_MS;
  const trimmed = headerValue.trim();
  if (!trimmed) return DEFAULT_RETRY_AFTER_MS;

  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds >= 0) {
    const ms = Math.ceil(seconds * 1000);
    return Math.min(MAX_RETRY_AFTER_MS, Math.max(MIN_REQUEST_INTERVAL_MS, ms));
  }

  const dateMs = Date.parse(trimmed);
  if (!Number.isNaN(dateMs)) {
    const delta = dateMs - Date.now();
    return Math.min(MAX_RETRY_AFTER_MS, Math.max(MIN_REQUEST_INTERVAL_MS, delta));
  }

  return DEFAULT_RETRY_AFTER_MS;
}

async function throttledFetch(url: string): Promise<Response> {
  const executeQueued = async (): Promise<Response> => {
    const doOnce = async (): Promise<Response> => {
      const now = Date.now();
      const minNext =
        lastRequestAt !== null ? lastRequestAt + MIN_REQUEST_INTERVAL_MS : 0;
      const nextAllowedAt = Math.max(minNext, retryBlockedUntil);
      const waitMs = Math.max(0, nextAllowedAt - now);
      if (waitMs > 0) {
        await sleep(waitMs);
      }
      lastRequestAt = Date.now();

      return fetch(url, {
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "application/json",
        },
        cache: "no-store",
      });
    };

    const firstRes = await doOnce();
    if (firstRes.status !== 429) {
      return firstRes;
    }

    // Pause shared queue for Retry-After duration and retry at most once
    const retryWaitMs = parseRetryAfterMs(firstRes.headers.get("retry-after"));
    retryBlockedUntil = Math.max(retryBlockedUntil, Date.now() + retryWaitMs);
    await sleep(retryWaitMs);

    const retryRes = await doOnce();
    if (retryRes.status === 429) {
      const followUpWaitMs = parseRetryAfterMs(retryRes.headers.get("retry-after"));
      retryBlockedUntil = Math.max(retryBlockedUntil, Date.now() + followUpWaitMs);
    }
    return retryRes;
  };

  let response!: Response;
  const next = requestQueue.then(async () => {
    response = await executeQueued();
  });
  requestQueue = next.catch(() => {});
  await next;
  return response;
}

function pickFirstUrl(
  ...candidates: Array<string | undefined | null>
): string | undefined {
  for (const candidate of candidates) {
    if (typeof candidate === "string") {
      const trimmed = candidate.trim();
      if (trimmed.length > 0) return trimmed;
    }
  }
  return undefined;
}

function hasUsableImageUris(
  uris: ScryfallImageUris | undefined
): uris is ScryfallImageUris {
  if (!uris) return false;
  return Object.values(uris).some(
    (value) => typeof value === "string" && value.trim().length > 0
  );
}

export function extractImages(card: ScryfallCardRaw): ExtractedCardImages | null {
  const uris = hasUsableImageUris(card.image_uris)
    ? card.image_uris
    : hasUsableImageUris(card.card_faces?.[0]?.image_uris)
      ? card.card_faces![0].image_uris
      : undefined;

  if (!uris) return null;

  // Prefer Scryfall WebP URIs (`art`, `grid`, `display`) with legacy JPEG fallbacks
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
  const displayImageUrl = pickFirstUrl(uris.display, uris.large);

  if (!imageUrl || !artCropUrl) return null;

  return displayImageUrl
    ? { imageUrl, artCropUrl, displayImageUrl }
    : { imageUrl, artCropUrl };
}

function mapRawCard(card: ScryfallCardRaw): ResolvedCommander | null {
  const imgs = extractImages(card);
  if (!imgs) return null;
  return {
    scryfallId: card.id,
    commanderName: card.name,
    imageUrl: imgs.imageUrl,
    artCropUrl: imgs.artCropUrl,
    ...(imgs.displayImageUrl ? { displayImageUrl: imgs.displayImageUrl } : {}),
    setCode: card.set || "mtg",
    colors: Array.isArray(card.color_identity) ? card.color_identity : [],
    typeLine:
      card.type_line ?? card.card_faces?.[0]?.type_line ?? "Legendary Creature",
  };
}

function primeCardCaches(mapped: ResolvedCommander): void {
  setCached(
    exactCache,
    normalizeKey(mapped.commanderName),
    mapped,
    POSITIVE_CACHE_TTL_MS
  );
  setCached(
    cardByIdCache,
    mapped.scryfallId.trim().toLowerCase(),
    mapped,
    POSITIVE_CACHE_TTL_MS
  );
}

export async function searchCommanders(
  rawQuery: string
): Promise<ScryfallSuggestion[]> {
  const query = rawQuery.trim();
  if (query.length < 2) return [];

  const cacheKey = normalizeKey(query);
  const cached = getCached(searchCache, cacheKey);
  if (cached.hit) return cached.value;

  const existing = inFlightSearches.get(cacheKey);
  if (existing) return existing;

  const task = (async (): Promise<ScryfallSuggestion[]> => {
    // Prefer legal commanders sorted by EDHREC popularity
    const commanderUrl = `${SCRYFALL_BASE}/cards/search?q=${encodeURIComponent(
      `${query} is:commander`
    )}&unique=cards&order=edhrec`;

    const res = await throttledFetch(commanderUrl);

    let cards: ScryfallCardRaw[] = [];
    if (res.ok) {
      const json = (await res.json()) as { data?: ScryfallCardRaw[] };
      cards = json.data ?? [];
    } else if (res.status === 404) {
      // Fallback: search legendary cards in case user typed a nickname/un-commander
      const fallbackUrl = `${SCRYFALL_BASE}/cards/search?q=${encodeURIComponent(
        `${query} t:legendary`
      )}&unique=cards&order=edhrec`;
      const fallbackRes = await throttledFetch(fallbackUrl);
      if (fallbackRes.ok) {
        const json = (await fallbackRes.json()) as { data?: ScryfallCardRaw[] };
        cards = json.data ?? [];
      } else if (fallbackRes.status === 404) {
        cards = [];
      } else {
        throw new Error(`Scryfall search failed (${fallbackRes.status})`);
      }
    } else {
      throw new Error(`Scryfall search failed (${res.status})`);
    }

    const suggestions: ScryfallSuggestion[] = [];
    for (const raw of cards.slice(0, 12)) {
      const mapped = mapRawCard(raw);
      if (!mapped) continue;
      // Prime exact + id caches for instant submission
      primeCardCaches(mapped);
      suggestions.push({
        scryfallId: mapped.scryfallId,
        name: mapped.commanderName,
        artCropUrl: mapped.artCropUrl,
        imageUrl: mapped.imageUrl,
        ...(mapped.displayImageUrl
          ? { displayImageUrl: mapped.displayImageUrl }
          : {}),
        setCode: mapped.setCode,
        colors: mapped.colors,
        typeLine: mapped.typeLine,
      });
    }

    setCached(
      searchCache,
      cacheKey,
      suggestions,
      suggestions.length > 0 ? POSITIVE_CACHE_TTL_MS : MISS_CACHE_TTL_MS
    );
    return suggestions;
  })();

  inFlightSearches.set(cacheKey, task);
  try {
    return await task;
  } finally {
    if (inFlightSearches.get(cacheKey) === task) {
      inFlightSearches.delete(cacheKey);
    }
  }
}

export async function resolveCommanderByName(
  exactName: string
): Promise<ResolvedCommander | null> {
  const cleaned = exactName.trim();
  if (!cleaned) return null;

  const cacheKey = normalizeKey(cleaned);
  const cached = getCached(exactCache, cacheKey);
  if (cached.hit) return cached.value;

  const existing = inFlightExact.get(cacheKey);
  if (existing) return existing;

  const task = (async (): Promise<ResolvedCommander | null> => {
    const exactUrl = `${SCRYFALL_BASE}/cards/named?exact=${encodeURIComponent(cleaned)}`;
    let res = await throttledFetch(exactUrl);

    if (res.status === 404) {
      // Try fuzzy lookup as graceful fallback if user typed slight punctuation difference
      const fuzzyUrl = `${SCRYFALL_BASE}/cards/named?fuzzy=${encodeURIComponent(cleaned)}`;
      res = await throttledFetch(fuzzyUrl);
    }

    if (res.status === 404) {
      setCached(exactCache, cacheKey, null, MISS_CACHE_TTL_MS);
      return null;
    }

    if (!res.ok) {
      throw new Error(`Scryfall card lookup failed (${res.status})`);
    }

    const raw = (await res.json()) as ScryfallCardRaw;
    const mapped = mapRawCard(raw);
    if (!mapped) {
      setCached(exactCache, cacheKey, null, MISS_CACHE_TTL_MS);
      return null;
    }

    setCached(exactCache, cacheKey, mapped, POSITIVE_CACHE_TTL_MS);
    primeCardCaches(mapped);
    return mapped;
  })();

  inFlightExact.set(cacheKey, task);
  try {
    return await task;
  } finally {
    if (inFlightExact.get(cacheKey) === task) {
      inFlightExact.delete(cacheKey);
    }
  }
}

export async function fetchCardById(
  scryfallId: string
): Promise<ResolvedCommander | null> {
  const cleaned = scryfallId.trim();
  if (!cleaned) return null;

  const cacheKey = cleaned.toLowerCase();
  const cached = getCached(cardByIdCache, cacheKey);
  if (cached.hit) return cached.value;

  const existing = inFlightById.get(cacheKey);
  if (existing) return existing;

  const task = (async (): Promise<ResolvedCommander | null> => {
    const url = `${SCRYFALL_BASE}/cards/${encodeURIComponent(cleaned)}`;
    const res = await throttledFetch(url);

    if (res.status === 404) {
      setCached(cardByIdCache, cacheKey, null, MISS_CACHE_TTL_MS);
      return null;
    }

    if (!res.ok) {
      throw new Error(`Scryfall card-by-id lookup failed (${res.status})`);
    }

    const raw = (await res.json()) as ScryfallCardRaw;
    const mapped = mapRawCard(raw);
    if (!mapped) {
      setCached(cardByIdCache, cacheKey, null, MISS_CACHE_TTL_MS);
      return null;
    }

    setCached(cardByIdCache, cacheKey, mapped, POSITIVE_CACHE_TTL_MS);
    primeCardCaches(mapped);
    return mapped;
  })();

  inFlightById.set(cacheKey, task);
  try {
    return await task;
  } finally {
    if (inFlightById.get(cacheKey) === task) {
      inFlightById.delete(cacheKey);
    }
  }
}

/**
 * Resets internal caches, in-flight maps, and throttle timestamps.
 * Intended exclusively for unit tests.
 */
export function __resetScryfallStateForTests(): void {
  searchCache.clear();
  exactCache.clear();
  cardByIdCache.clear();
  inFlightSearches.clear();
  inFlightExact.clear();
  inFlightById.clear();
  lastRequestAt = null;
  retryBlockedUntil = 0;
  requestQueue = Promise.resolve();
}
