import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

interface MockEntryRow {
  id: string;
  scryfallId: string;
  commanderName: string;
  imageUrl: string;
  artCropUrl: string;
  displayImageUrl: string | null;
  artRefreshedAt: Date | null;
}

const state = {
  isAdmin: true,
  entries: [] as MockEntryRow[],
  updatedIds: [] as string[],
};

vi.mock("@/lib/admin-auth", () => ({
  isAdminAuthenticated: vi.fn(async () => state.isAdmin),
}));

vi.mock("@/lib/scryfall", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/scryfall")>();
  return {
    ...actual,
    fetchCardById: vi.fn(async (scryfallId: string) => ({
      scryfallId,
      commanderName: "Refreshed Commander",
      imageUrl: `https://cards.scryfall.io/grid/front/a/a/${scryfallId}.webp?999`,
      artCropUrl: `https://cards.scryfall.io/art/front/a/a/${scryfallId}.webp?999`,
      displayImageUrl: `https://cards.scryfall.io/display/front/a/a/${scryfallId}.webp?999`,
      setCode: "cmm",
      colors: ["B"],
      typeLine: "Legendary Creature",
    })),
  };
});

vi.mock("@/lib/prisma", () => ({
  prisma: {
    entry: {
      findMany: vi.fn(async () => state.entries),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Partial<MockEntryRow>;
        }) => {
          state.updatedIds.push(where.id);
          const target = state.entries.find((e) => e.id === where.id);
          if (target) Object.assign(target, data);
          return target;
        }
      ),
    },
  },
}));

import { POST } from "./route";

describe("POST /api/admin/refresh-art", () => {
  beforeEach(() => {
    state.isAdmin = true;
    state.updatedIds = [];
    state.entries = [
      {
        id: "11111111-1111-4111-8111-111111111111",
        scryfallId: "legacy-id",
        commanderName: "Atraxa, Praetors' Voice",
        imageUrl: "https://cards.scryfall.io/normal/front/d/0/legacy-id.jpg?1",
        artCropUrl: "https://cards.scryfall.io/art_crop/front/d/0/legacy-id.jpg?1",
        displayImageUrl: null,
        artRefreshedAt: null,
      },
      {
        id: "22222222-2222-4222-8222-222222222222",
        scryfallId: "fresh-id",
        commanderName: "The Ur-Dragon",
        imageUrl: "https://cards.scryfall.io/grid/front/1/0/fresh-id.webp?2",
        artCropUrl: "https://cards.scryfall.io/art/front/1/0/fresh-id.webp?2",
        displayImageUrl: "https://cards.scryfall.io/display/front/1/0/fresh-id.webp?2",
        artRefreshedAt: new Date("2026-12-18T00:00:00.000Z"),
      },
    ];
    vi.clearAllMocks();
  });

  it("rejects unauthenticated requests with 401", async () => {
    state.isAdmin = false;
    const req = new NextRequest("http://localhost/api/admin/refresh-art", {
      method: "POST",
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("refreshes legacy entries and skips already-current WebP entries by default", async () => {
    const req = new NextRequest("http://localhost/api/admin/refresh-art", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.scanned).toBe(2);
    expect(json.refreshed).toBe(1);
    expect(json.skipped).toBe(1);
    expect(json.failed).toBe(0);
    expect(state.updatedIds).toEqual(["11111111-1111-4111-8111-111111111111"]);
    expect(state.entries[0].imageUrl).toContain("/grid/");
    expect(state.entries[0].artCropUrl).toContain("/art/");
    expect(state.entries[0].displayImageUrl).toContain("/display/");
    expect(state.entries[0].artRefreshedAt).toBeInstanceOf(Date);
  });

  it("refreshes all entries when force=true", async () => {
    const req = new NextRequest("http://localhost/api/admin/refresh-art", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ force: true }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.refreshed).toBe(2);
    expect(json.skipped).toBe(0);
  });
});
