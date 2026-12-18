import { beforeEach, describe, expect, it, vi } from "vitest";
import { resolveSeasonPresetAwards } from "./award-templates";

interface PresetStore {
  boards: Array<{
    id: string;
    slug: string;
    name: string;
    ownerUserId: string;
    isDefault: boolean;
    disabledAt: Date | null;
  }>;
  billings: Array<{
    boardId: string;
    source: string;
    effectiveStatus: string;
    trialEndsAt: Date | null;
    paidThrough: Date | null;
    cancelAtPeriodEnd: boolean;
    firstFailedAt: Date | null;
    graceEndsAt: Date | null;
  }>;
  seasons: Array<{
    id: string;
    boardId: string;
    number: number;
    title: string;
    status: string;
    openedAt: Date | null;
    closedAt: Date | null;
    rulesVersion: number;
    revision: number;
  }>;
  members: Array<{
    id: string;
    boardId: string;
    name: string;
    color: string;
    retiredAt: Date | null;
    createdAt: Date;
  }>;
  seasonMembers: Array<{
    boardId: string;
    seasonId: string;
    memberId: string;
    displayName: string;
    color: string;
    status: string;
  }>;
  awards: Array<{
    id: string;
    boardId: string;
    seasonId: string;
    title: string;
    citation: string;
    sortOrder: number;
    templateKey: string | null;
    artKey: number | null;
  }>;
  entries: Array<{
    id: string;
    boardId: string;
    seasonId: string;
    scryfallId: string;
    commanderName: string;
    imageUrl: string;
    artCropUrl: string;
    displayImageUrl: string | null;
    artRefreshedAt: Date | null;
    setCode: string;
    colors: string[];
    deckName: string;
    tagline: string;
    ownerId: string;
    submittedById: string;
    isDemo: boolean;
    hiddenAt: Date | null;
    createdAt: Date;
  }>;
  ballots: Array<{ id: string; boardId: string; seasonId: string }>;
  upvotes: Array<{ id: string; boardId: string; seasonId: string }>;
  comments: Array<{ id: string; boardId: string; seasonId: string }>;
}

const db = vi.hoisted<PresetStore>(() => ({
  boards: [],
  billings: [],
  seasons: [],
  members: [],
  seasonMembers: [],
  awards: [],
  entries: [],
  ballots: [],
  upvotes: [],
  comments: [],
}));

let seq = 1;
const nextId = (prefix: string) => `${prefix}-${String(seq++).padStart(4, "0")}`;

const prismaMock = vi.hoisted(() => {
  const client = {
    $queryRaw: vi.fn(async () => [{ ok: 1 }]),
    board: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        const b = db.boards.find((x) => x.id === where.id);
        if (!b) return null;
        return {
          ...b,
          billing: db.billings.find((bl) => bl.boardId === b.id) ?? null,
        };
      }),
    },
    season: {
      findMany: vi.fn(async ({ where }: { where: { boardId: string } }) =>
        db.seasons
          .filter((s) => s.boardId === where.boardId)
          .sort((a, b) => b.number - a.number)
      ),
      create: vi.fn(async ({ data }: { data: Omit<PresetStore["seasons"][number], "id" | "openedAt" | "closedAt"> }) => {
        const row = {
          id: nextId("season"),
          ...data,
          openedAt: null,
          closedAt: null,
        };
        db.seasons.push(row);
        return row;
      }),
    },
    member: {
      findMany: vi.fn(async ({ where }: { where: { boardId: string } }) =>
        db.members.filter((m) => m.boardId === where.boardId)
      ),
    },
    seasonMember: {
      createMany: vi.fn(async ({ data }: { data: PresetStore["seasonMembers"] }) => {
        db.seasonMembers.push(...data);
        return { count: data.length };
      }),
    },
    award: {
      findMany: vi.fn(async ({ where }: { where: { boardId: string; seasonId: string } }) =>
        db.awards
          .filter((a) => a.boardId === where.boardId && a.seasonId === where.seasonId)
          .sort((a, b) => a.sortOrder - b.sortOrder)
      ),
      createMany: vi.fn(
        async ({
          data,
        }: {
          data: Array<Omit<PresetStore["awards"][number], "id">>;
        }) => {
          for (const item of data) {
            db.awards.push({ id: nextId("award"), ...item });
          }
          return { count: data.length };
        }
      ),
    },
    entry: {
      findMany: vi.fn(
        async ({
          where,
        }: {
          where: { boardId: string; seasonId: string; hiddenAt?: null };
        }) =>
          db.entries.filter(
            (e) =>
              e.boardId === where.boardId &&
              e.seasonId === where.seasonId &&
              (where.hiddenAt === null ? e.hiddenAt === null : true)
          )
      ),
      createMany: vi.fn(
        async ({
          data,
        }: {
          data: Array<Omit<PresetStore["entries"][number], "id" | "createdAt">>;
        }) => {
          for (const item of data) {
            db.entries.push({
              id: nextId("entry"),
              ...item,
              createdAt: new Date("2026-04-01T00:00:00Z"),
            });
          }
          return { count: data.length };
        }
      ),
    },
    $transaction: vi.fn(async (cb: (tx: typeof client) => Promise<unknown>) => cb(client)),
  };
  return client;
});

vi.mock("./prisma", () => ({
  prisma: prismaMock,
}));

import { SeasonLifecycleError, startNextSeason } from "./season-lifecycle";

function seedClosedSeasonBoard() {
  db.boards.push({
    id: "b-1",
    slug: "monthly-pod",
    name: "Monthly Salt Pod",
    ownerUserId: "u-host",
    isDefault: false,
    disabledAt: null,
  });
  db.billings.push({
    boardId: "b-1",
    source: "stripe",
    effectiveStatus: "active",
    trialEndsAt: null,
    paidThrough: new Date("2027-01-01T00:00:00Z"),
    cancelAtPeriodEnd: false,
    firstFailedAt: null,
    graceEndsAt: null,
  });
  db.seasons.push({
    id: "s-1",
    boardId: "b-1",
    number: 1,
    title: "Season 1 · March",
    status: "CLOSED",
    openedAt: new Date("2026-03-01T00:00:00Z"),
    closedAt: new Date("2026-03-31T00:00:00Z"),
    rulesVersion: 1,
    revision: 5,
  });
  db.members.push(
    { id: "m-alex", boardId: "b-1", name: "Alex", color: "#39ecff", retiredAt: null, createdAt: new Date() },
    { id: "m-maya", boardId: "b-1", name: "Maya", color: "#c0fc49", retiredAt: null, createdAt: new Date() },
    {
      id: "m-retired",
      boardId: "b-1",
      name: "Former Joe",
      color: "#ff64ac",
      retiredAt: new Date("2026-03-20T00:00:00Z"),
      createdAt: new Date(),
    }
  );
  db.awards.push(
    {
      id: "a-1",
      boardId: "b-1",
      seasonId: "s-1",
      title: "Saltmine Employee of the Month",
      citation: "Peak salt.",
      sortOrder: 1,
      templateKey: "saltmine",
      artKey: 1,
    },
    {
      id: "a-custom",
      boardId: "b-1",
      seasonId: "s-1",
      title: "Best Turn-1 Sol Ring Excuse",
      citation: "Swore it was a land-light keep.",
      sortOrder: 2,
      templateKey: null,
      artKey: 12,
    }
  );
  db.entries.push(
    {
      id: "e-1",
      boardId: "b-1",
      seasonId: "s-1",
      scryfallId: "scry-urza",
      commanderName: "Urza, Lord High Artificer",
      imageUrl: "https://cards.scryfall.io/grid/front/1/4/urza.webp",
      artCropUrl: "https://cards.scryfall.io/art/front/1/4/urza.webp",
      displayImageUrl: "https://cards.scryfall.io/display/front/1/4/urza.webp",
      artRefreshedAt: new Date("2026-03-01T00:00:00Z"),
      setCode: "mh1",
      colors: ["U"],
      deckName: "Totally Bracket 2 Urza",
      tagline: "Just a casual artifact deck.",
      ownerId: "m-alex",
      submittedById: "m-maya",
      isDemo: false,
      hiddenAt: null,
      createdAt: new Date("2026-03-02T00:00:00Z"),
    },
    {
      id: "e-hidden",
      boardId: "b-1",
      seasonId: "s-1",
      scryfallId: "scry-hidden",
      commanderName: "Hidden Deck",
      imageUrl: "https://cards.scryfall.io/grid/front/0/0/hidden.webp",
      artCropUrl: "https://cards.scryfall.io/art/front/0/0/hidden.webp",
      displayImageUrl: null,
      artRefreshedAt: null,
      setCode: "cmm",
      colors: ["B"],
      deckName: "Moderated Away",
      tagline: "",
      ownerId: "m-maya",
      submittedById: "m-maya",
      isDemo: false,
      hiddenAt: new Date("2026-03-10T00:00:00Z"),
      createdAt: new Date("2026-03-03T00:00:00Z"),
    },
    {
      id: "e-retired-pilot",
      boardId: "b-1",
      seasonId: "s-1",
      scryfallId: "scry-retired",
      commanderName: "Atraxa, Praetors' Voice",
      imageUrl: "https://cards.scryfall.io/grid/front/d/0/atraxa.webp",
      artCropUrl: "https://cards.scryfall.io/art/front/d/0/atraxa.webp",
      displayImageUrl: null,
      artRefreshedAt: null,
      setCode: "2xm",
      colors: ["W", "U", "B", "G"],
      deckName: "Retired Pilot Deck",
      tagline: "",
      ownerId: "m-retired",
      submittedById: "m-retired",
      isDemo: false,
      hiddenAt: null,
      createdAt: new Date("2026-03-04T00:00:00Z"),
    }
  );
  db.ballots.push({ id: "bal-1", boardId: "b-1", seasonId: "s-1" });
  db.upvotes.push({ id: "up-1", boardId: "b-1", seasonId: "s-1" });
  db.comments.push({ id: "com-1", boardId: "b-1", seasonId: "s-1" });
}

beforeEach(() => {
  db.boards.length = 0;
  db.billings.length = 0;
  db.seasons.length = 0;
  db.members.length = 0;
  db.seasonMembers.length = 0;
  db.awards.length = 0;
  db.entries.length = 0;
  db.ballots.length = 0;
  db.upvotes.length = 0;
  db.comments.length = 0;
  seq = 1;
});

describe("Season template presets & optional nominee carry-over", () => {
  it("resolves Lightning Roast (saltmine, bracket-2, longest-turn) and Monthly Meme presets with canonical artKey & templateKey", () => {
    const lightning = resolveSeasonPresetAwards({ preset: "lightning_roast" });
    expect(lightning.ok).toBe(true);
    if (!lightning.ok) return;
    expect(lightning.awards).toHaveLength(3);
    expect(
      lightning.awards.map((a) => ({
        sortOrder: a.sortOrder,
        templateKey: a.templateKey,
        artKey: a.artKey,
      }))
    ).toEqual([
      { sortOrder: 1, templateKey: "saltmine", artKey: 1 },
      { sortOrder: 2, templateKey: "bracket-2", artKey: 4 },
      { sortOrder: 3, templateKey: "longest-turn", artKey: 11 },
    ]);

    const monthly = resolveSeasonPresetAwards({
      preset: "monthly_meme",
      monthlyTemplateKey: "bracket-2",
    });
    expect(monthly.ok).toBe(true);
    if (!monthly.ok) return;
    expect(monthly.awards).toHaveLength(1);
    expect(monthly.awards[0]).toMatchObject({
      sortOrder: 1,
      templateKey: "bracket-2",
      artKey: 4,
    });

    const invalid = resolveSeasonPresetAwards({
      preset: "monthly_meme",
      monthlyTemplateKey: "not-a-real-template",
    });
    expect(invalid.ok).toBe(false);
  });

  it("creates a Monthly Meme season with matching artKey/templateKey and carries over only eligible nominees with 0 votes/comments", async () => {
    seedClosedSeasonBoard();

    const res = await startNextSeason({
      boardId: "b-1",
      userId: "u-host",
      title: "April Meme Award",
      preset: "monthly_meme",
      monthlyTemplateKey: "bracket-2",
      copyNominees: true,
    });

    expect(res.awardsCount).toBe(1);
    expect(res.nomineesCount).toBe(1);
    expect(res.rosterCount).toBe(2);

    const s2Awards = db.awards.filter((a) => a.seasonId === res.season.id);
    expect(s2Awards).toHaveLength(1);
    expect(s2Awards[0]).toMatchObject({
      sortOrder: 1,
      templateKey: "bracket-2",
      artKey: 4,
      title: "The \"I Swear It's Bracket 2\" Deck",
    });

    // Only Alex's visible entry is carried over (hidden + retired pilot entries excluded!)
    const s2Entries = db.entries.filter((e) => e.seasonId === res.season.id);
    expect(s2Entries).toHaveLength(1);
    expect(s2Entries[0].id).not.toBe("e-1");
    expect(s2Entries[0]).toMatchObject({
      boardId: "b-1",
      seasonId: res.season.id,
      scryfallId: "scry-urza",
      commanderName: "Urza, Lord High Artificer",
      deckName: "Totally Bracket 2 Urza",
      ownerId: "m-alex",
      submittedById: "m-maya",
      hiddenAt: null,
    });

    // Zero ballots, upvotes, or comments carried into Season 2
    expect(db.ballots.filter((b) => b.seasonId === res.season.id)).toHaveLength(0);
    expect(db.upvotes.filter((u) => u.seasonId === res.season.id)).toHaveLength(0);
    expect(db.comments.filter((c) => c.seasonId === res.season.id)).toHaveLength(0);
  });

  it("creates Full Season preset with all 11 built-ins + previous custom categories and defaults copyNominees to false", async () => {
    seedClosedSeasonBoard();

    const res = await startNextSeason({
      boardId: "b-1",
      userId: "u-host",
      title: "Annual Gala 2027",
      preset: "full_season",
    });

    expect(res.awardsCount).toBe(12); // 11 built-ins + 1 custom category
    expect(res.nomineesCount).toBe(0); // copyNominees defaults to false

    const s2Awards = db.awards.filter((a) => a.seasonId === res.season.id);
    expect(s2Awards).toHaveLength(12);
    expect(s2Awards[0]).toMatchObject({ sortOrder: 1, templateKey: "saltmine", artKey: 1 });
    expect(s2Awards[3]).toMatchObject({ sortOrder: 4, templateKey: "bracket-2", artKey: 4 });
    expect(s2Awards[10]).toMatchObject({ sortOrder: 11, templateKey: "longest-turn", artKey: 11 });
    expect(s2Awards[11]).toMatchObject({
      sortOrder: 12,
      title: "Best Turn-1 Sol Ring Excuse",
      templateKey: null,
    });
    expect(db.entries.filter((e) => e.seasonId === res.season.id)).toHaveLength(0);
  });

  it("rejects unknown monthlyTemplateKey with 400 SeasonLifecycleError", async () => {
    seedClosedSeasonBoard();

    await expect(
      startNextSeason({
        boardId: "b-1",
        userId: "u-host",
        preset: "monthly_meme",
        monthlyTemplateKey: "invalid-key",
      })
    ).rejects.toMatchObject({
      status: 400,
      code: "INVALID_TEMPLATE_KEY",
    } satisfies Partial<SeasonLifecycleError>);
  });
});
