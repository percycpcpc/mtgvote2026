import { describe, expect, it } from "vitest";
import { getAwardHeroImage } from "./award-art";
import { seededShuffle } from "./shuffle";

describe("seededShuffle", () => {
  const items = [
    "deck-01",
    "deck-02",
    "deck-03",
    "deck-04",
    "deck-05",
    "deck-06",
    "deck-07",
    "deck-08",
    "deck-09",
    "deck-10",
    "deck-11",
    "deck-12",
  ];

  it("is deterministic for the same seed", () => {
    const first = seededShuffle(items, "award-1:viewer-alice");
    const second = seededShuffle(items, "award-1:viewer-alice");
    expect(first).toEqual(second);
  });

  it("produces different orderings across different seeds", () => {
    const alice = seededShuffle(items, "award-1:viewer-alice");
    const bob = seededShuffle(items, "award-1:viewer-bob");
    const award2Alice = seededShuffle(items, "award-2:viewer-alice");
    const guest = seededShuffle(items, "award-1:guest");

    expect(alice).not.toEqual(bob);
    expect(alice).not.toEqual(award2Alice);
    expect(bob).not.toEqual(guest);
    expect(alice).not.toEqual(items);
  });

  it("preserves the exact element set without adding, dropping, or duplicating elements", () => {
    const shuffled = seededShuffle(items, "hall:viewer-123");
    expect(shuffled).toHaveLength(items.length);
    expect([...shuffled].sort()).toEqual([...items].sort());
  });

  it("does not mutate the input array", () => {
    const original = [...items];
    const snapshot = [...items];
    const shuffled = seededShuffle(original, "award-5:guest");

    expect(original).toEqual(snapshot);
    expect(shuffled).not.toBe(original);
  });

  it("handles empty and single-element arrays cleanly without mutating", () => {
    const empty: string[] = [];
    const single = ["only-deck"];

    const shuffledEmpty = seededShuffle(empty, "seed");
    const shuffledSingle = seededShuffle(single, "seed");

    expect(shuffledEmpty).toEqual([]);
    expect(shuffledEmpty).not.toBe(empty);
    expect(shuffledSingle).toEqual(["only-deck"]);
    expect(shuffledSingle).not.toBe(single);
  });
});

describe("getAwardHeroImage", () => {
  it("returns webp, png, and alt for sortOrder 1..11 including The Longest Turn Deck", () => {
    for (let i = 1; i <= 11; i++) {
      const img = getAwardHeroImage(i);
      expect(img).not.toBeNull();
      expect(img?.webp).toMatch(/^\/awards\/\d{2}-.+\.webp$/);
      expect(img?.png).toMatch(/^\/awards\/\d{2}-.+\.png$/);
      expect(img?.alt.length).toBeGreaterThan(10);
    }
    const eleventh = getAwardHeroImage(11);
    expect(eleventh?.webp).toBe("/awards/11-longest-turn.webp");
    expect(eleventh?.png).toBe("/awards/11-longest-turn.png");
    expect(eleventh?.alt).toContain("Longest Turn Deck");
  });

  it("returns null for out-of-range or unmapped custom sortOrders", () => {
    expect(getAwardHeroImage(0)).toBeNull();
    expect(getAwardHeroImage(-1)).toBeNull();
    expect(getAwardHeroImage(12)).toBeNull();
    expect(getAwardHeroImage(99)).toBeNull();
    expect(getAwardHeroImage(2.5)).toBeNull();
  });
});
