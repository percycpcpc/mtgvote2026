import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  __resetScryfallStateForTests,
  extractImages,
  fetchCardById,
  isDeprecatedScryfallUrl,
  MIN_REQUEST_INTERVAL_MS,
  MISS_CACHE_TTL_MS,
  parseRetryAfterMs,
  POSITIVE_CACHE_TTL_MS,
  resolveCommanderByName,
  searchCommanders,
  toScryfallWebpFallback,
  type ScryfallCardRaw,
} from "./scryfall";
import { serializeEntry } from "./serializers";

const ATRAXA_RAW: ScryfallCardRaw = {
  id: "d0d33d52-3d28-4635-b985-51e126289259",
  name: "Atraxa, Praetors' Voice",
  set: "2xm",
  color_identity: ["W", "U", "B", "G"],
  type_line: "Legendary Creature — Phyrexian Angel Horror",
  image_uris: {
    small: "https://cards.scryfall.io/small/front/d/0/d0d33d52-3d28-4635-b985-51e126289259.jpg?1783930136",
    normal: "https://cards.scryfall.io/normal/front/d/0/d0d33d52-3d28-4635-b985-51e126289259.jpg?1783930136",
    large: "https://cards.scryfall.io/large/front/d/0/d0d33d52-3d28-4635-b985-51e126289259.jpg?1783930136",
    png: "https://cards.scryfall.io/png/front/d/0/d0d33d52-3d28-4635-b985-51e126289259.png?1783930136",
    art_crop: "https://cards.scryfall.io/art_crop/front/d/0/d0d33d52-3d28-4635-b985-51e126289259.jpg?1783930136",
    thumb: "https://cards.scryfall.io/thumb/front/d/0/d0d33d52-3d28-4635-b985-51e126289259.webp?1783930136",
    grid: "https://cards.scryfall.io/grid/front/d/0/d0d33d52-3d28-4635-b985-51e126289259.webp?1783930136",
    display: "https://cards.scryfall.io/display/front/d/0/d0d33d52-3d28-4635-b985-51e126289259.webp?1783930136",
    art: "https://cards.scryfall.io/art/front/d/0/d0d33d52-3d28-4635-b985-51e126289259.webp?1783930136",
    crop: "https://cards.scryfall.io/crop/front/d/0/d0d33d52-3d28-4635-b985-51e126289259.webp?1783930136",
  },
};

const TERGRID_DFC_RAW: ScryfallCardRaw = {
  id: "14dc88ee-bba9-4625-af0d-89f3762a0ead",
  name: "Tergrid, God of Fright // Tergrid's Lantern",
  set: "khm",
  color_identity: ["B"],
  card_faces: [
    {
      name: "Tergrid, God of Fright",
      type_line: "Legendary Creature — God",
      image_uris: {
        normal: "https://cards.scryfall.io/normal/front/1/4/14dc88ee-bba9-4625-af0d-89f3762a0ead.jpg?1783928244",
        art_crop: "https://cards.scryfall.io/art_crop/front/1/4/14dc88ee-bba9-4625-af0d-89f3762a0ead.jpg?1783928244",
        grid: "https://cards.scryfall.io/grid/front/1/4/14dc88ee-bba9-4625-af0d-89f3762a0ead.webp?1783928244",
        display: "https://cards.scryfall.io/display/front/1/4/14dc88ee-bba9-4625-af0d-89f3762a0ead.webp?1783928244",
        art: "https://cards.scryfall.io/art/front/1/4/14dc88ee-bba9-4625-af0d-89f3762a0ead.webp?1783928244",
      },
    },
    {
      name: "Tergrid's Lantern",
      type_line: "Legendary Artifact",
    },
  ],
};

function makeJsonResponse(body: unknown, status = 200, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
  });
}

describe("extractImages", () => {
  it("prefers Scryfall WebP URIs (art, grid, display) over legacy JPEG/PNG URIs", () => {
    const imgs = extractImages(ATRAXA_RAW);
    expect(imgs).toEqual({
      artCropUrl:
        "https://cards.scryfall.io/art/front/d/0/d0d33d52-3d28-4635-b985-51e126289259.webp?1783930136",
      imageUrl:
        "https://cards.scryfall.io/grid/front/d/0/d0d33d52-3d28-4635-b985-51e126289259.webp?1783930136",
      displayImageUrl:
        "https://cards.scryfall.io/display/front/d/0/d0d33d52-3d28-4635-b985-51e126289259.webp?1783930136",
    });
  });

  it("falls back imageUrl from grid -> display -> legacy normal", () => {
    const displayOnly: ScryfallCardRaw = {
      ...ATRAXA_RAW,
      image_uris: {
        art: "https://cards.scryfall.io/art/front/a/a/card.webp",
        display: "https://cards.scryfall.io/display/front/a/a/card.webp",
        normal: "https://cards.scryfall.io/normal/front/a/a/card.jpg",
      },
    };
    expect(extractImages(displayOnly)).toEqual({
      artCropUrl: "https://cards.scryfall.io/art/front/a/a/card.webp",
      imageUrl: "https://cards.scryfall.io/display/front/a/a/card.webp",
      displayImageUrl: "https://cards.scryfall.io/display/front/a/a/card.webp",
    });
  });

  it("falls back to legacy JPEG URIs (art_crop, normal, large) when WebP keys are absent", () => {
    const legacyCard: ScryfallCardRaw = {
      id: "legacy-1",
      name: "Legacy Commander",
      set: "cmm",
      image_uris: {
        normal: "https://cards.scryfall.io/normal/front/a/a/legacy-1.jpg?111",
        large: "https://cards.scryfall.io/large/front/a/a/legacy-1.jpg?111",
        art_crop: "https://cards.scryfall.io/art_crop/front/a/a/legacy-1.jpg?111",
      },
    };

    expect(extractImages(legacyCard)).toEqual({
      artCropUrl: "https://cards.scryfall.io/art_crop/front/a/a/legacy-1.jpg?111",
      imageUrl: "https://cards.scryfall.io/normal/front/a/a/legacy-1.jpg?111",
      displayImageUrl: "https://cards.scryfall.io/large/front/a/a/legacy-1.jpg?111",
    });
  });

  it("omits displayImageUrl when neither display nor large is available", () => {
    const minimalLegacy: ScryfallCardRaw = {
      id: "legacy-min",
      name: "Minimal Legacy",
      set: "cmm",
      image_uris: {
        normal: "https://cards.scryfall.io/normal/front/a/a/min.jpg",
        art_crop: "https://cards.scryfall.io/art_crop/front/a/a/min.jpg",
      },
    };

    const imgs = extractImages(minimalLegacy);
    expect(imgs).toEqual({
      artCropUrl: "https://cards.scryfall.io/art_crop/front/a/a/min.jpg",
      imageUrl: "https://cards.scryfall.io/normal/front/a/a/min.jpg",
    });
    expect(imgs?.displayImageUrl).toBeUndefined();
  });

  it("extracts front-face WebP URIs from double-faced cards", () => {
    expect(extractImages(TERGRID_DFC_RAW)).toEqual({
      artCropUrl:
        "https://cards.scryfall.io/art/front/1/4/14dc88ee-bba9-4625-af0d-89f3762a0ead.webp?1783928244",
      imageUrl:
        "https://cards.scryfall.io/grid/front/1/4/14dc88ee-bba9-4625-af0d-89f3762a0ead.webp?1783928244",
      displayImageUrl:
        "https://cards.scryfall.io/display/front/1/4/14dc88ee-bba9-4625-af0d-89f3762a0ead.webp?1783928244",
    });
  });

  it("returns null when neither image_uris nor card_faces have image URLs", () => {
    expect(
      extractImages({ id: "none", name: "No Art", set: "mtg", image_uris: {} })
    ).toBeNull();
  });
});

describe("Scryfall legacy URL detection & WebP fallback derivation", () => {
  it("flags deprecated Scryfall JPEG/PNG URLs and accepts WebP URLs", () => {
    expect(
      isDeprecatedScryfallUrl(
        "https://cards.scryfall.io/art_crop/front/1/4/14dc88ee.jpg?123"
      )
    ).toBe(true);
    expect(
      isDeprecatedScryfallUrl(
        "https://cards.scryfall.io/normal/front/1/4/14dc88ee.jpg?123"
      )
    ).toBe(true);
    expect(
      isDeprecatedScryfallUrl(
        "https://cards.scryfall.io/png/front/1/4/14dc88ee.png?123"
      )
    ).toBe(true);
    expect(
      isDeprecatedScryfallUrl(
        "https://cards.scryfall.io/art/front/1/4/14dc88ee.webp?123"
      )
    ).toBe(false);
    expect(
      isDeprecatedScryfallUrl(
        "https://cards.scryfall.io/grid/front/1/4/14dc88ee.webp?123"
      )
    ).toBe(false);
  });

  it("maps legacy Scryfall URLs to their exact WebP equivalents", () => {
    expect(
      toScryfallWebpFallback(
        "https://cards.scryfall.io/art_crop/front/1/4/14dc88ee.jpg?1783928244",
        "art"
      )
    ).toBe("https://cards.scryfall.io/art/front/1/4/14dc88ee.webp?1783928244");
    expect(
      toScryfallWebpFallback(
        "https://cards.scryfall.io/normal/back/1/4/14dc88ee.jpg?1783928244",
        "display"
      )
    ).toBe("https://cards.scryfall.io/display/back/1/4/14dc88ee.webp?1783928244");
    expect(
      toScryfallWebpFallback(
        "https://cards.scryfall.io/art/front/1/4/14dc88ee.webp?1783928244",
        "art"
      )
    ).toBeNull();
  });
});

describe("serializeEntry dual-read behavior", () => {
  const member = {
    id: "m-1",
    name: "Alice",
    color: "#48e3f5",
    createdAt: new Date("2026-12-01T00:00:00.000Z"),
  };

  it("returns WebP displayImageUrl and ISO artRefreshedAt for refreshed entries", () => {
    const refreshedAt = new Date("2026-12-18T06:00:00.000Z");
    const dto = serializeEntry({
      id: "e-webp",
      scryfallId: ATRAXA_RAW.id,
      commanderName: ATRAXA_RAW.name,
      imageUrl: "https://cards.scryfall.io/grid/front/d/0/atraxa.webp?1",
      artCropUrl: "https://cards.scryfall.io/art/front/d/0/atraxa.webp?1",
      displayImageUrl: "https://cards.scryfall.io/display/front/d/0/atraxa.webp?1",
      artRefreshedAt: refreshedAt,
      setCode: "2xm",
      colors: ["W", "U", "B", "G"],
      deckName: "Proliferate Party",
      tagline: "Totally fair.",
      ownerId: member.id,
      submittedById: member.id,
      isDemo: false,
      createdAt: new Date("2026-12-02T00:00:00.000Z"),
      owner: member,
      submittedBy: member,
      _count: { comments: 4 },
    });

    expect(dto.imageUrl).toBe("https://cards.scryfall.io/grid/front/d/0/atraxa.webp?1");
    expect(dto.artCropUrl).toBe("https://cards.scryfall.io/art/front/d/0/atraxa.webp?1");
    expect(dto.displayImageUrl).toBe(
      "https://cards.scryfall.io/display/front/d/0/atraxa.webp?1"
    );
    expect(dto.artRefreshedAt).toBe(refreshedAt.toISOString());
    expect(dto.commentCount).toBe(4);
  });

  it("falls back displayImageUrl to legacy imageUrl when displayImageUrl is null", () => {
    const dto = serializeEntry({
      id: "e-legacy",
      scryfallId: TERGRID_DFC_RAW.id,
      commanderName: TERGRID_DFC_RAW.name,
      imageUrl: "https://cards.scryfall.io/normal/front/1/4/tergrid.jpg?1",
      artCropUrl: "https://cards.scryfall.io/art_crop/front/1/4/tergrid.jpg?1",
      displayImageUrl: null,
      artRefreshedAt: null,
      setCode: "khm",
      colors: ["B"],
      deckName: "Our Deck",
      tagline: "Zero friends survived.",
      ownerId: member.id,
      submittedById: member.id,
      isDemo: false,
      createdAt: new Date("2026-12-02T00:00:00.000Z"),
      owner: member,
      submittedBy: member,
    });

    expect(dto.imageUrl).toBe("https://cards.scryfall.io/normal/front/1/4/tergrid.jpg?1");
    expect(dto.artCropUrl).toBe(
      "https://cards.scryfall.io/art_crop/front/1/4/tergrid.jpg?1"
    );
    expect(dto.displayImageUrl).toBe(
      "https://cards.scryfall.io/normal/front/1/4/tergrid.jpg?1"
    );
    expect(dto.artRefreshedAt).toBeNull();
    expect(dto.commentCount).toBe(0);
  });
});

describe("Scryfall shared throttle, 429 retry, caches & in-flight coalescing", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-18T12:00:00.000Z"));
    __resetScryfallStateForTests();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("enforces MIN_REQUEST_INTERVAL_MS = 550ms between uncached Scryfall calls", async () => {
    expect(MIN_REQUEST_INTERVAL_MS).toBe(550);
    const timestamps: number[] = [];
    const fetchMock = vi.fn(async (url: string) => {
      timestamps.push(Date.now());
      if (url.includes(ATRAXA_RAW.id)) {
        return makeJsonResponse(ATRAXA_RAW);
      }
      return makeJsonResponse(TERGRID_DFC_RAW);
    });
    vi.stubGlobal("fetch", fetchMock);

    const p1 = fetchCardById(ATRAXA_RAW.id);
    const p2 = fetchCardById(TERGRID_DFC_RAW.id);

    await vi.advanceTimersByTimeAsync(MIN_REQUEST_INTERVAL_MS);
    const [r1, r2] = await Promise.all([p1, p2]);

    expect(r1?.commanderName).toBe(ATRAXA_RAW.name);
    expect(r2?.commanderName).toBe(TERGRID_DFC_RAW.name);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(timestamps[1] - timestamps[0]).toBeGreaterThanOrEqual(MIN_REQUEST_INTERVAL_MS);
  });

  it("coalesces concurrent in-flight search requests for the same normalized query", async () => {
    const fetchMock = vi.fn(async () =>
      makeJsonResponse({ data: [ATRAXA_RAW] })
    );
    vi.stubGlobal("fetch", fetchMock);

    const [a, b, c] = await Promise.all([
      searchCommanders("Atraxa"),
      searchCommanders("  atraxa  "),
      searchCommanders("ATRAXA"),
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(a).toHaveLength(1);
    expect(b[0].imageUrl).toContain("/grid/");
    expect(c[0].displayImageUrl).toContain("/display/");
  });

  it("caches positive results for 24 hours and misses for 5 minutes", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes(ATRAXA_RAW.id)) return makeJsonResponse(ATRAXA_RAW);
      return makeJsonResponse({ object: "error", status: 404 }, 404);
    });
    vi.stubGlobal("fetch", fetchMock);

    // Positive hit cached for 24h
    const hit1 = await fetchCardById(ATRAXA_RAW.id);
    expect(hit1?.scryfallId).toBe(ATRAXA_RAW.id);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(POSITIVE_CACHE_TTL_MS - 1000);
    const hit2 = await fetchCardById(ATRAXA_RAW.id);
    expect(hit2?.scryfallId).toBe(ATRAXA_RAW.id);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(2000);
    const hit3 = await fetchCardById(ATRAXA_RAW.id);
    expect(hit3?.scryfallId).toBe(ATRAXA_RAW.id);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // 404 miss cached for 5m
    const missPromise = fetchCardById("00000000-0000-4000-8000-000000000000");
    await vi.advanceTimersByTimeAsync(MIN_REQUEST_INTERVAL_MS);
    expect(await missPromise).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(3);

    await vi.advanceTimersByTimeAsync(MISS_CACHE_TTL_MS - 1000);
    expect(await fetchCardById("00000000-0000-4000-8000-000000000000")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(3);

    await vi.advanceTimersByTimeAsync(2000);
    const missRetry = fetchCardById("00000000-0000-4000-8000-000000000000");
    await vi.advanceTimersByTimeAsync(MIN_REQUEST_INTERVAL_MS);
    expect(await missRetry).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("handles HTTP 429 with Retry-After pause, retries at most once, and never caches errors", async () => {
    expect(parseRetryAfterMs("2")).toBe(2000);

    let call = 0;
    const timestamps: number[] = [];
    const fetchMock = vi.fn(async () => {
      call += 1;
      timestamps.push(Date.now());
      if (call === 1) {
        return makeJsonResponse(
          { object: "error", status: 429 },
          429,
          { "Retry-After": "2" }
        );
      }
      if (call === 2) {
        return makeJsonResponse(ATRAXA_RAW, 200);
      }
      if (call === 3 || call === 4) {
        return makeJsonResponse(
          { object: "error", status: 429 },
          429,
          { "Retry-After": "1" }
        );
      }
      return makeJsonResponse(TERGRID_DFC_RAW, 200);
    });
    vi.stubGlobal("fetch", fetchMock);

    // First call gets 429 (Retry-After: 2) -> waits 2000ms -> retries once -> succeeds
    const p1 = resolveCommanderByName("Atraxa, Praetors' Voice");
    await vi.advanceTimersByTimeAsync(2500);
    const resolved = await p1;
    expect(resolved?.commanderName).toBe(ATRAXA_RAW.name);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(timestamps[1] - timestamps[0]).toBeGreaterThanOrEqual(2000);

    // Second lookup gets 429 twice -> throws after single retry and does NOT cache error
    const p2 = resolveCommanderByName("Tergrid, God of Fright");
    const caught = p2.catch((err: unknown) => err);
    await vi.advanceTimersByTimeAsync(3000);
    const err = await caught;
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toContain("429");
    expect(fetchMock).toHaveBeenCalledTimes(4);

    // Subsequent call for the same name must retry (proving error was not cached)
    const p3 = resolveCommanderByName("Tergrid, God of Fright");
    await vi.advanceTimersByTimeAsync(2000);
    const recovered = await p3;
    expect(recovered?.commanderName).toBe(TERGRID_DFC_RAW.name);
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });
});
