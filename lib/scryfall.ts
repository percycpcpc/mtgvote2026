import type { ScryfallSuggestion } from "./types";

const SCRYFALL_BASE = "https://api.scryfall.com";
const USER_AGENT = "MTGVote2026/1.0";
const MIN_REQUEST_INTERVAL_MS = 115;
const CACHE_TTL_MS = 1000 * 60 * 60 * 6; // 6 hours
const MAX_CACHE_ENTRIES = 500;

interface CacheItem<T> {
  value: T;
  expiresAt: number;
}

interface ScryfallImageUris {
  normal?: string;
  art_crop?: string;
  large?: string;
  small?: string;
}

interface ScryfallCardFace {
  name?: string;
  type_line?: string;
  image_uris?: ScryfallImageUris;
}

interface ScryfallCardRaw {
  id: string;
  name: string;
  set: string;
  color_identity?: string[];
  type_line?: string;
  image_uris?: ScryfallImageUris;
  card_faces?: ScryfallCardFace[];
}

const searchCache = new Map<string, CacheItem<ScryfallSuggestion[]>>();
const exactCache = new Map<string, CacheItem<ResolvedCommander>>();

let lastRequestAt = 0;
let requestQueue: Promise<void> = Promise.resolve();

export interface ResolvedCommander {
  scryfallId: string;
  commanderName: string;
  imageUrl: string;
  artCropUrl: string;
  setCode: string;
  colors: string[];
  typeLine: string;
}

function getCached<T>(map: Map<string, CacheItem<T>>, key: string): T | null {
  const hit = map.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    map.delete(key);
    return null;
  }
  // LRU bump
  map.delete(key);
  map.set(key, hit);
  return hit.value;
}

function setCached<T>(map: Map<string, CacheItem<T>>, key: string, value: T): void {
  if (map.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) {
      map.delete(oldestKey);
    }
  }
  map.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

async function throttledFetch(url: string): Promise<Response> {
  const run = async (): Promise<Response> => {
    const now = Date.now();
    const waitMs = Math.max(0, lastRequestAt + MIN_REQUEST_INTERVAL_MS - now);
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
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

  let response!: Response;
  const next = requestQueue.then(async () => {
    response = await run();
  });
  requestQueue = next.catch(() => {});
  await next;
  return response;
}

function extractImages(card: ScryfallCardRaw): { imageUrl: string; artCropUrl: string } | null {
  const uris = card.image_uris ?? card.card_faces?.[0]?.image_uris;
  if (!uris) return null;
  const imageUrl = uris.normal ?? uris.large ?? uris.small ?? uris.art_crop;
  const artCropUrl = uris.art_crop ?? uris.normal ?? uris.large ?? uris.small;
  if (!imageUrl || !artCropUrl) return null;
  return { imageUrl, artCropUrl };
}

function mapRawCard(card: ScryfallCardRaw): ResolvedCommander | null {
  const imgs = extractImages(card);
  if (!imgs) return null;
  return {
    scryfallId: card.id,
    commanderName: card.name,
    imageUrl: imgs.imageUrl,
    artCropUrl: imgs.artCropUrl,
    setCode: card.set || "mtg",
    colors: Array.isArray(card.color_identity) ? card.color_identity : [],
    typeLine: card.type_line ?? card.card_faces?.[0]?.type_line ?? "Legendary Creature",
  };
}

export async function searchCommanders(rawQuery: string): Promise<ScryfallSuggestion[]> {
  const query = rawQuery.trim();
  if (query.length < 2) return [];

  const cacheKey = query.toLowerCase();
  const cached = getCached(searchCache, cacheKey);
  if (cached) return cached;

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
    // Fallback: search legendary cards or general name search in case user typed a nickname/un-commander
    const fallbackUrl = `${SCRYFALL_BASE}/cards/search?q=${encodeURIComponent(
      `${query} t:legendary`
    )}&unique=cards&order=edhrec`;
    const fallbackRes = await throttledFetch(fallbackUrl);
    if (fallbackRes.ok) {
      const json = (await fallbackRes.json()) as { data?: ScryfallCardRaw[] };
      cards = json.data ?? [];
    }
  } else {
    throw new Error(`Scryfall search failed (${res.status})`);
  }

  const suggestions: ScryfallSuggestion[] = [];
  for (const raw of cards.slice(0, 12)) {
    const mapped = mapRawCard(raw);
    if (!mapped) continue;
    // Also prime exact cache for instant submission!
    setCached(exactCache, mapped.commanderName.toLowerCase(), mapped);
    suggestions.push({
      scryfallId: mapped.scryfallId,
      name: mapped.commanderName,
      artCropUrl: mapped.artCropUrl,
      imageUrl: mapped.imageUrl,
      setCode: mapped.setCode,
      colors: mapped.colors,
      typeLine: mapped.typeLine,
    });
  }

  setCached(searchCache, cacheKey, suggestions);
  return suggestions;
}

export async function resolveCommanderByName(
  exactName: string
): Promise<ResolvedCommander | null> {
  const cleaned = exactName.trim();
  if (!cleaned) return null;

  const cacheKey = cleaned.toLowerCase();
  const cached = getCached(exactCache, cacheKey);
  if (cached) return cached;

  const exactUrl = `${SCRYFALL_BASE}/cards/named?exact=${encodeURIComponent(cleaned)}`;
  let res = await throttledFetch(exactUrl);

  if (res.status === 404) {
    // Try fuzzy lookup as graceful fallback if user typed slight punctuation difference
    const fuzzyUrl = `${SCRYFALL_BASE}/cards/named?fuzzy=${encodeURIComponent(cleaned)}`;
    res = await throttledFetch(fuzzyUrl);
  }

  if (res.status === 404) {
    return null;
  }

  if (!res.ok) {
    throw new Error(`Scryfall card lookup failed (${res.status})`);
  }

  const raw = (await res.json()) as ScryfallCardRaw;
  const mapped = mapRawCard(raw);
  if (!mapped) return null;

  setCached(exactCache, cacheKey, mapped);
  setCached(exactCache, mapped.commanderName.toLowerCase(), mapped);
  return mapped;
}
