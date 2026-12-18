import type { Board, BoardBilling, Season } from "@prisma/client";
import { prisma } from "./prisma";

export const DEFAULT_BOARD_CACHE_TTL_MS = 60_000;
export const PAST_DUE_GRACE_WINDOW_MS = 72 * 60 * 60 * 1000;

const BOARD_SLUG_RE = /^[a-z0-9-]+$/;

export interface BoardSeasonScope {
  boardId: string;
  seasonId: string;
}

export type BoardWithBilling = Board & {
  billing: BoardBilling | null;
};

export interface BoardSeasonContext {
  board: BoardWithBilling;
  season: Season;
}

export type BoardWriteDenialReason =
  | "BOARD_READ_ONLY"
  | "SEASON_CLOSED"
  | "TRIAL_EXPIRED";

export type EffectiveBillingStatus =
  | "active"
  | "trialing"
  | "past_due"
  | "canceled"
  | "expired";

export interface BoardBillingLike {
  source: string;
  effectiveStatus: string;
  trialEndsAt?: Date | null;
  paidThrough?: Date | null;
  cancelAtPeriodEnd?: boolean;
  firstFailedAt?: Date | null;
  graceEndsAt?: Date | null;
}

export interface BoardWithBillingLike {
  id: string;
  slug?: string;
  disabledAt?: Date | null;
  billing?: BoardBillingLike | null;
}

export interface SeasonLike {
  id: string;
  status: string;
}

export interface BoardWriteAccess {
  canWrite: boolean;
  reason?: BoardWriteDenialReason;
  effectiveStatus: EffectiveBillingStatus;
}

export class BoardContextNotFoundError extends Error {
  readonly status = 404 as const;
  readonly code: "BOARD_NOT_FOUND" | "SEASON_NOT_FOUND";

  constructor(
    message: string,
    code: "BOARD_NOT_FOUND" | "SEASON_NOT_FOUND" = "BOARD_NOT_FOUND"
  ) {
    super(message);
    this.name = "BoardContextNotFoundError";
    this.code = code;
  }
}

interface DefaultBoardCacheEntry {
  value: BoardSeasonContext;
  expiresAt: number;
}

let defaultBoardCache: DefaultBoardCacheEntry | null = null;

/**
 * Clears the short-lived default board/season cache.
 * Call after opening, closing, or switching the active season on the default board.
 */
export function invalidateDefaultBoardSeasonCache(): void {
  defaultBoardCache = null;
}

async function resolveBoardActiveOrLatestSeason(
  boardId: string
): Promise<Season | null> {
  const openSeason = await prisma.season.findFirst({
    where: { boardId, status: "OPEN" },
    orderBy: { number: "desc" },
  });
  if (openSeason) return openSeason;

  return prisma.season.findFirst({
    where: { boardId },
    orderBy: { number: "desc" },
  });
}

/**
 * Resolves the default (`isDefault: true`) non-disabled board and its OPEN (or latest) season.
 * Returns null if the database has not been backfilled with a default board/season yet so
 * legacy routes keep working seamlessly across rolling deploys.
 */
export async function getDefaultBoardSeason(options?: {
  bypassCache?: boolean;
  now?: number;
}): Promise<BoardSeasonContext | null> {
  const nowMs = options?.now ?? Date.now();
  if (
    !options?.bypassCache &&
    defaultBoardCache &&
    nowMs < defaultBoardCache.expiresAt
  ) {
    return defaultBoardCache.value;
  }

  // Defensive guard for unit tests that provide partial Prisma mocks without board/season delegates
  if (
    typeof prisma?.board?.findFirst !== "function" ||
    typeof prisma?.season?.findFirst !== "function"
  ) {
    return null;
  }

  const board = await prisma.board.findFirst({
    where: { isDefault: true, disabledAt: null },
    include: { billing: true },
  });
  if (!board) {
    return null;
  }

  const season = await resolveBoardActiveOrLatestSeason(board.id);
  if (!season) {
    return null;
  }

  const context: BoardSeasonContext = { board, season };
  defaultBoardCache = {
    value: context,
    expiresAt: nowMs + DEFAULT_BOARD_CACHE_TTL_MS,
  };
  return context;
}

/**
 * Convenience helper returning `{ boardId, seasonId }` for the default board/season, or null pre-backfill.
 */
export async function getDefaultScope(options?: {
  bypassCache?: boolean;
  now?: number;
}): Promise<BoardSeasonScope | null> {
  const ctx = await getDefaultBoardSeason(options);
  if (!ctx) return null;
  return { boardId: ctx.board.id, seasonId: ctx.season.id };
}

/**
 * Non-throwing variant of `getBoardSeason` returning null when the board or season cannot be found.
 */
export async function findBoardSeason(
  slug: string,
  seasonNumber?: number
): Promise<BoardSeasonContext | null> {
  const normalizedSlug = String(slug ?? "")
    .trim()
    .toLowerCase();
  if (!normalizedSlug || !BOARD_SLUG_RE.test(normalizedSlug)) {
    return null;
  }

  if (
    typeof prisma?.board?.findUnique !== "function" ||
    typeof prisma?.season?.findFirst !== "function"
  ) {
    return null;
  }

  const board = await prisma.board.findUnique({
    where: { slug: normalizedSlug },
    include: { billing: true },
  });
  if (!board || board.disabledAt !== null) {
    return null;
  }

  let season: Season | null = null;
  if (seasonNumber !== undefined) {
    if (!Number.isInteger(seasonNumber) || seasonNumber < 1) {
      return null;
    }
    season = await prisma.season.findUnique({
      where: {
        boardId_number: {
          boardId: board.id,
          number: seasonNumber,
        },
      },
    });
  } else {
    season = await resolveBoardActiveOrLatestSeason(board.id);
  }

  if (!season) {
    return null;
  }

  return { board, season };
}

/**
 * Resolves a board by slug and either a specific season number or its active/latest season.
 * Throws `BoardContextNotFoundError` (HTTP 404) if the board is missing/disabled or the season does not exist.
 */
export async function getBoardSeason(
  slug: string,
  seasonNumber?: number
): Promise<BoardSeasonContext> {
  const normalizedSlug = String(slug ?? "")
    .trim()
    .toLowerCase();
  if (!normalizedSlug || !BOARD_SLUG_RE.test(normalizedSlug)) {
    throw new BoardContextNotFoundError("Board not found.", "BOARD_NOT_FOUND");
  }

  const board = await prisma.board.findUnique({
    where: { slug: normalizedSlug },
    include: { billing: true },
  });
  if (!board || board.disabledAt !== null) {
    throw new BoardContextNotFoundError("Board not found.", "BOARD_NOT_FOUND");
  }

  let season: Season | null = null;
  if (seasonNumber !== undefined) {
    if (!Number.isInteger(seasonNumber) || seasonNumber < 1) {
      throw new BoardContextNotFoundError("Season not found.", "SEASON_NOT_FOUND");
    }
    season = await prisma.season.findUnique({
      where: {
        boardId_number: {
          boardId: board.id,
          number: seasonNumber,
        },
      },
    });
  } else {
    season = await resolveBoardActiveOrLatestSeason(board.id);
  }

  if (!season) {
    throw new BoardContextNotFoundError("Season not found.", "SEASON_NOT_FOUND");
  }

  return { board, season };
}

interface BillingEvaluation {
  billingWritable: boolean;
  effectiveStatus: EffectiveBillingStatus;
  denialReason?: BoardWriteDenialReason;
}

function evaluateBillingAccess(
  billing: BoardBillingLike | null | undefined,
  nowMs: number
): BillingEvaluation {
  if (!billing) {
    return {
      billingWritable: false,
      effectiveStatus: "canceled",
      denialReason: "BOARD_READ_ONLY",
    };
  }

  if (billing.source === "internal") {
    return {
      billingWritable: true,
      effectiveStatus: "active",
    };
  }

  const rawStatus = billing.effectiveStatus;

  if (rawStatus === "trialing") {
    if (billing.trialEndsAt && nowMs >= billing.trialEndsAt.getTime()) {
      return {
        billingWritable: false,
        effectiveStatus: "expired",
        denialReason: "TRIAL_EXPIRED",
      };
    }
    return {
      billingWritable: true,
      effectiveStatus: "trialing",
    };
  }

  if (rawStatus === "active") {
    if (
      billing.cancelAtPeriodEnd &&
      billing.paidThrough &&
      nowMs >= billing.paidThrough.getTime()
    ) {
      return {
        billingWritable: false,
        effectiveStatus: "canceled",
        denialReason: "BOARD_READ_ONLY",
      };
    }
    return {
      billingWritable: true,
      effectiveStatus: "active",
    };
  }

  if (rawStatus === "past_due") {
    const graceDeadlineMs = billing.graceEndsAt
      ? billing.graceEndsAt.getTime()
      : billing.firstFailedAt
        ? billing.firstFailedAt.getTime() + PAST_DUE_GRACE_WINDOW_MS
        : null;

    if (graceDeadlineMs !== null && nowMs < graceDeadlineMs) {
      return {
        billingWritable: true,
        effectiveStatus: "past_due",
      };
    }

    return {
      billingWritable: false,
      effectiveStatus: "past_due",
      denialReason: "BOARD_READ_ONLY",
    };
  }

  if (
    rawStatus === "expired" ||
    (billing.source === "trial" && rawStatus === "canceled")
  ) {
    return {
      billingWritable: false,
      effectiveStatus: "expired",
      denialReason: "TRIAL_EXPIRED",
    };
  }

  return {
    billingWritable: false,
    effectiveStatus: "canceled",
    denialReason: "BOARD_READ_ONLY",
  };
}

/**
 * Pure helper evaluating whether gameplay writes are permitted on a `(board, season)` at `now`.
 * - Internal-source boards are always writable on OPEN seasons (unless disabled).
 * - CLOSED seasons always deny writes with `SEASON_CLOSED`.
 * - Trials expire locally at `trialEndsAt` with `TRIAL_EXPIRED`.
 * - `past_due` boards retain write access during their 72-hour grace window (`graceEndsAt` or `firstFailedAt + 72h`), then freeze with `BOARD_READ_ONLY`.
 * - Canceled/disabled/draft states deny gameplay writes with `BOARD_READ_ONLY`.
 */
export function getBoardWriteAccess(
  board: BoardWithBillingLike,
  season: SeasonLike,
  now: Date = new Date()
): BoardWriteAccess {
  const nowMs = now.getTime();
  const billingEval = evaluateBillingAccess(board.billing, nowMs);

  if (board.disabledAt && nowMs >= board.disabledAt.getTime()) {
    return {
      canWrite: false,
      reason: "BOARD_READ_ONLY",
      effectiveStatus: billingEval.effectiveStatus,
    };
  }

  if (season.status === "CLOSED") {
    return {
      canWrite: false,
      reason: "SEASON_CLOSED",
      effectiveStatus: billingEval.effectiveStatus,
    };
  }

  if (!billingEval.billingWritable) {
    return {
      canWrite: false,
      reason: billingEval.denialReason ?? "BOARD_READ_ONLY",
      effectiveStatus: billingEval.effectiveStatus,
    };
  }

  if (season.status !== "OPEN") {
    return {
      canWrite: false,
      reason: "BOARD_READ_ONLY",
      effectiveStatus: billingEval.effectiveStatus,
    };
  }

  return {
    canWrite: true,
    effectiveStatus: billingEval.effectiveStatus,
  };
}
