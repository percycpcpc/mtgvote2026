import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const prismaMocks = vi.hoisted(() => ({
  board: {
    findFirst: vi.fn(),
    findUnique: vi.fn(),
  },
  season: {
    findFirst: vi.fn(),
    findUnique: vi.fn(),
  },
  member: {
    findMany: vi.fn(),
    count: vi.fn(),
  },
  award: {
    findMany: vi.fn(),
  },
  entry: {
    findMany: vi.fn(),
  },
  ballot: {
    findMany: vi.fn(),
  },
  upvote: {
    findMany: vi.fn(),
  },
  voteEvent: {
    findMany: vi.fn(),
  },
}));

vi.mock("./prisma", () => ({
  prisma: prismaMocks,
}));

vi.mock("./admin-auth", () => ({
  isAdminAuthenticated: vi.fn(async () => false),
}));

import {
  BoardContextNotFoundError,
  DEFAULT_BOARD_CACHE_TTL_MS,
  PAST_DUE_GRACE_WINDOW_MS,
  getBoardSeason,
  getBoardWriteAccess,
  getDefaultBoardSeason,
  invalidateDefaultBoardSeasonCache,
} from "./board-context";
import { getAwardResultsData, getBootstrapData, getCeremonyData } from "./queries";

const NOW = new Date("2026-12-18T12:00:00.000Z");

describe("getBoardWriteAccess", () => {
  const openSeason = { id: "season-1", status: "OPEN" };
  const closedSeason = { id: "season-1", status: "CLOSED" };
  const draftSeason = { id: "season-2", status: "DRAFT" };

  it("allows writes for internal active boards on OPEN seasons", () => {
    const res = getBoardWriteAccess(
      {
        id: "board-1",
        disabledAt: null,
        billing: { source: "internal", effectiveStatus: "active" },
      },
      openSeason,
      NOW
    );
    expect(res).toEqual({ canWrite: true, effectiveStatus: "active" });
  });

  it("allows writes for trialing boards before trialEndsAt", () => {
    const res = getBoardWriteAccess(
      {
        id: "board-trial",
        disabledAt: null,
        billing: {
          source: "trial",
          effectiveStatus: "trialing",
          trialEndsAt: new Date(NOW.getTime() + 24 * 60 * 60 * 1000),
        },
      },
      openSeason,
      NOW
    );
    expect(res).toEqual({ canWrite: true, effectiveStatus: "trialing" });
  });

  it("denies writes with TRIAL_EXPIRED when trialEndsAt has elapsed", () => {
    const res = getBoardWriteAccess(
      {
        id: "board-trial",
        disabledAt: null,
        billing: {
          source: "trial",
          effectiveStatus: "trialing",
          trialEndsAt: new Date(NOW.getTime() - 1000),
        },
      },
      openSeason,
      NOW
    );
    expect(res).toEqual({
      canWrite: false,
      reason: "TRIAL_EXPIRED",
      effectiveStatus: "expired",
    });
  });

  it("allows writes for past_due boards within graceEndsAt", () => {
    const res = getBoardWriteAccess(
      {
        id: "board-stripe",
        disabledAt: null,
        billing: {
          source: "stripe",
          effectiveStatus: "past_due",
          firstFailedAt: new Date(NOW.getTime() - 24 * 60 * 60 * 1000),
          graceEndsAt: new Date(NOW.getTime() + 48 * 60 * 60 * 1000),
        },
      },
      openSeason,
      NOW
    );
    expect(res).toEqual({ canWrite: true, effectiveStatus: "past_due" });
  });

  it("allows writes for past_due within 72h of firstFailedAt when graceEndsAt is null", () => {
    const res = getBoardWriteAccess(
      {
        id: "board-stripe",
        disabledAt: null,
        billing: {
          source: "stripe",
          effectiveStatus: "past_due",
          firstFailedAt: new Date(NOW.getTime() - PAST_DUE_GRACE_WINDOW_MS + 60_000),
          graceEndsAt: null,
        },
      },
      openSeason,
      NOW
    );
    expect(res).toEqual({ canWrite: true, effectiveStatus: "past_due" });
  });

  it("denies writes with BOARD_READ_ONLY when past_due grace has expired", () => {
    const res = getBoardWriteAccess(
      {
        id: "board-stripe",
        disabledAt: null,
        billing: {
          source: "stripe",
          effectiveStatus: "past_due",
          firstFailedAt: new Date(NOW.getTime() - 80 * 60 * 60 * 1000),
          graceEndsAt: new Date(NOW.getTime() - 8 * 60 * 60 * 1000),
        },
      },
      openSeason,
      NOW
    );
    expect(res).toEqual({
      canWrite: false,
      reason: "BOARD_READ_ONLY",
      effectiveStatus: "past_due",
    });
  });

  it("denies writes with BOARD_READ_ONLY for past_due with no grace window (initial nonpayment)", () => {
    const res = getBoardWriteAccess(
      {
        id: "board-stripe",
        disabledAt: null,
        billing: {
          source: "stripe",
          effectiveStatus: "past_due",
          firstFailedAt: null,
          graceEndsAt: null,
        },
      },
      openSeason,
      NOW
    );
    expect(res).toEqual({
      canWrite: false,
      reason: "BOARD_READ_ONLY",
      effectiveStatus: "past_due",
    });
  });

  it("denies writes with BOARD_READ_ONLY for canceled boards", () => {
    const res = getBoardWriteAccess(
      {
        id: "board-canceled",
        disabledAt: null,
        billing: {
          source: "stripe",
          effectiveStatus: "canceled",
        },
      },
      openSeason,
      NOW
    );
    expect(res).toEqual({
      canWrite: false,
      reason: "BOARD_READ_ONLY",
      effectiveStatus: "canceled",
    });
  });

  it("keeps scheduled cancellation active through paidThrough and locks afterward", () => {
    const beforeEnd = getBoardWriteAccess(
      {
        id: "board-cancel-scheduled",
        disabledAt: null,
        billing: {
          source: "stripe",
          effectiveStatus: "active",
          cancelAtPeriodEnd: true,
          paidThrough: new Date(NOW.getTime() + 10_000),
        },
      },
      openSeason,
      NOW
    );
    expect(beforeEnd).toEqual({ canWrite: true, effectiveStatus: "active" });

    const afterEnd = getBoardWriteAccess(
      {
        id: "board-cancel-scheduled",
        disabledAt: null,
        billing: {
          source: "stripe",
          effectiveStatus: "active",
          cancelAtPeriodEnd: true,
          paidThrough: new Date(NOW.getTime() - 10_000),
        },
      },
      openSeason,
      NOW
    );
    expect(afterEnd).toEqual({
      canWrite: false,
      reason: "BOARD_READ_ONLY",
      effectiveStatus: "canceled",
    });
  });

  it("locks CLOSED seasons with SEASON_CLOSED even for internal active boards", () => {
    const res = getBoardWriteAccess(
      {
        id: "board-1",
        disabledAt: null,
        billing: { source: "internal", effectiveStatus: "active" },
      },
      closedSeason,
      NOW
    );
    expect(res).toEqual({
      canWrite: false,
      reason: "SEASON_CLOSED",
      effectiveStatus: "active",
    });
  });

  it("denies gameplay writes on DRAFT seasons and disabled boards", () => {
    const draftRes = getBoardWriteAccess(
      {
        id: "board-1",
        disabledAt: null,
        billing: { source: "internal", effectiveStatus: "active" },
      },
      draftSeason,
      NOW
    );
    expect(draftRes).toEqual({
      canWrite: false,
      reason: "BOARD_READ_ONLY",
      effectiveStatus: "active",
    });

    const disabledRes = getBoardWriteAccess(
      {
        id: "board-1",
        disabledAt: new Date(NOW.getTime() - 1000),
        billing: { source: "internal", effectiveStatus: "active" },
      },
      openSeason,
      NOW
    );
    expect(disabledRes).toEqual({
      canWrite: false,
      reason: "BOARD_READ_ONLY",
      effectiveStatus: "active",
    });
  });

  it("denies writes when billing record is missing", () => {
    const res = getBoardWriteAccess(
      { id: "board-no-billing", disabledAt: null, billing: null },
      openSeason,
      NOW
    );
    expect(res).toEqual({
      canWrite: false,
      reason: "BOARD_READ_ONLY",
      effectiveStatus: "canceled",
    });
  });
});

describe("getDefaultBoardSeason & getBoardSeason", () => {
  const defaultBoard = {
    id: "board-default",
    slug: "2026-jankies",
    name: "The 2026 Jankies",
    ownerUserId: "user-percy",
    visibility: "unlisted",
    joinMode: "open_claim",
    isDefault: true,
    disabledAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    billing: {
      boardId: "board-default",
      source: "internal",
      effectiveStatus: "active",
    },
  };

  const openSeason = {
    id: "season-1",
    boardId: "board-default",
    number: 1,
    title: "Season 1 · The 2026 Jankies",
    status: "OPEN",
    openedAt: NOW,
    closedAt: null,
    rulesVersion: 1,
    revision: 1,
    createdAt: NOW,
    updatedAt: NOW,
  };

  beforeEach(() => {
    invalidateDefaultBoardSeasonCache();
    vi.clearAllMocks();
  });

  afterEach(() => {
    invalidateDefaultBoardSeasonCache();
  });

  it("caches the default board/season for 60s and refetches after invalidation or expiry", async () => {
    prismaMocks.board.findFirst.mockResolvedValue(defaultBoard);
    prismaMocks.season.findFirst.mockResolvedValueOnce(openSeason);

    const t0 = 1_000_000;
    const first = await getDefaultBoardSeason({ now: t0 });
    const second = await getDefaultBoardSeason({ now: t0 + DEFAULT_BOARD_CACHE_TTL_MS - 1 });

    expect(first?.board.id).toBe("board-default");
    expect(first?.season.id).toBe("season-1");
    expect(second).toEqual(first);
    expect(prismaMocks.board.findFirst).toHaveBeenCalledTimes(1);

    // Invalidating clears cache immediately
    invalidateDefaultBoardSeasonCache();
    prismaMocks.season.findFirst.mockResolvedValueOnce(openSeason);
    await getDefaultBoardSeason({ now: t0 + 100 });
    expect(prismaMocks.board.findFirst).toHaveBeenCalledTimes(2);

    // TTL expiration triggers refresh
    prismaMocks.season.findFirst.mockResolvedValueOnce(openSeason);
    await getDefaultBoardSeason({ now: t0 + 100 + DEFAULT_BOARD_CACHE_TTL_MS });
    expect(prismaMocks.board.findFirst).toHaveBeenCalledTimes(3);
  });

  it("returns null without caching when no default board exists yet (pre-backfill)", async () => {
    prismaMocks.board.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce(defaultBoard);
    prismaMocks.season.findFirst.mockResolvedValueOnce(openSeason);

    const beforeBackfill = await getDefaultBoardSeason({ now: 1000 });
    expect(beforeBackfill).toBeNull();

    const afterBackfill = await getDefaultBoardSeason({ now: 1001 });
    expect(afterBackfill?.board.slug).toBe("2026-jankies");
  });

  it("resolves board by slug + optional season number and throws 404 when missing or disabled", async () => {
    prismaMocks.board.findUnique.mockResolvedValueOnce(defaultBoard);
    prismaMocks.season.findUnique.mockResolvedValueOnce(openSeason);

    const found = await getBoardSeason("2026-JANKIES", 1);
    expect(found.board.id).toBe("board-default");
    expect(found.season.number).toBe(1);

    // Missing board -> 404
    prismaMocks.board.findUnique.mockResolvedValueOnce(null);
    await expect(getBoardSeason("missing-pod")).rejects.toMatchObject({
      name: "BoardContextNotFoundError",
      status: 404,
      code: "BOARD_NOT_FOUND",
    });

    // Disabled board -> 404
    prismaMocks.board.findUnique.mockResolvedValueOnce({
      ...defaultBoard,
      disabledAt: NOW,
    });
    await expect(getBoardSeason("2026-jankies")).rejects.toBeInstanceOf(
      BoardContextNotFoundError
    );

    // Missing season number -> 404
    prismaMocks.board.findUnique.mockResolvedValueOnce(defaultBoard);
    prismaMocks.season.findUnique.mockResolvedValueOnce(null);
    await expect(getBoardSeason("2026-jankies", 99)).rejects.toMatchObject({
      status: 404,
      code: "SEASON_NOT_FOUND",
    });
  });

  it("scopes lib/queries.ts calls using explicit scope or default board resolver", async () => {
    prismaMocks.member.findMany.mockResolvedValue([]);
    prismaMocks.member.count.mockResolvedValue(0);
    prismaMocks.award.findMany.mockResolvedValue([]);
    prismaMocks.entry.findMany.mockResolvedValue([]);
    prismaMocks.ballot.findMany.mockResolvedValue([]);
    prismaMocks.upvote.findMany.mockResolvedValue([]);
    prismaMocks.voteEvent.findMany.mockResolvedValue([]);

    // Explicit scope bypasses default board lookup
    await getBootstrapData(null, { boardId: "b-custom", seasonId: "s-custom" });
    expect(prismaMocks.board.findFirst).not.toHaveBeenCalled();
    expect(prismaMocks.member.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { boardId: "b-custom" } })
    );
    expect(prismaMocks.award.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { boardId: "b-custom", seasonId: "s-custom" },
      })
    );
    expect(prismaMocks.entry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { boardId: "b-custom", seasonId: "s-custom", hiddenAt: null },
      })
    );

    // Default scope lookup when scope omitted
    vi.clearAllMocks();
    prismaMocks.board.findFirst.mockResolvedValue(defaultBoard);
    prismaMocks.season.findFirst.mockResolvedValue(openSeason);
    prismaMocks.member.count.mockResolvedValue(13);
    prismaMocks.award.findMany.mockResolvedValue([]);
    prismaMocks.entry.findMany.mockResolvedValue([]);
    prismaMocks.ballot.findMany.mockResolvedValue([]);
    prismaMocks.upvote.findMany.mockResolvedValue([]);
    prismaMocks.voteEvent.findMany.mockResolvedValue([]);

    const ceremony = await getCeremonyData(null);
    expect(ceremony.totalMembers).toBe(13);
    expect(prismaMocks.award.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { boardId: "board-default", seasonId: "season-1" },
      })
    );

    // Foreign awardId returns null when not in scoped awards
    const missingAward = await getAwardResultsData("foreign-award", null, {
      boardId: "b-custom",
      seasonId: "s-custom",
    });
    expect(missingAward).toBeNull();
  });
});
