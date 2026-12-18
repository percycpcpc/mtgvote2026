import { NextRequest, NextResponse } from "next/server";
import {
  BoardContextNotFoundError,
  getBoardSeason,
  getBoardWriteAccess,
  getDefaultBoardSeason,
  type BoardSeasonContext,
} from "./board-context";
import { getPlayerSession } from "./player-auth";

export function parseSeasonQueryParam(raw: string | null): number | undefined {
  if (raw === null || raw.trim() === "") return undefined;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new BoardContextNotFoundError("Invalid season number.", "SEASON_NOT_FOUND");
  }
  return parsed;
}

/**
 * Resolves `(board, season)` from optional `?board=<slug>&season=<n>` query parameters.
 * Falls back to the default board's active/latest season when `board` is omitted.
 * Throws `BoardContextNotFoundError` (HTTP 404) if an explicit board/season does not exist.
 */
export async function resolveRequestBoardSeason(
  request: NextRequest,
  options?: { bypassCache?: boolean }
): Promise<BoardSeasonContext | null> {
  const boardSlug =
    request.nextUrl.searchParams.get("board")?.trim() ||
    request.nextUrl.searchParams.get("boardSlug")?.trim() ||
    "";
  const seasonNumber = parseSeasonQueryParam(
    request.nextUrl.searchParams.get("season")
  );

  if (boardSlug) {
    return getBoardSeason(boardSlug, seasonNumber);
  }

  const defaultCtx = await getDefaultBoardSeason({
    bypassCache: options?.bypassCache,
  });
  if (!defaultCtx) {
    if (seasonNumber !== undefined) {
      throw new BoardContextNotFoundError("Season not found.", "SEASON_NOT_FOUND");
    }
    return null;
  }

  if (seasonNumber !== undefined && seasonNumber !== defaultCtx.season.number) {
    return getBoardSeason(defaultCtx.board.slug, seasonNumber);
  }

  return defaultCtx;
}

/**
 * Enforces `getBoardWriteAccess(board, season)` and returns a ready HTTP response when writes are blocked:
 * - `409 { error: "SEASON_CLOSED" }` when the season is closed
 * - `403 { error: "BOARD_READ_ONLY" }` when the board is lapsed, trial-expired, draft, or disabled
 */
export function enforceBoardWriteAccess(
  ctx: BoardSeasonContext | null,
  now: Date = new Date()
): NextResponse | null {
  if (!ctx) return null;
  const access = getBoardWriteAccess(ctx.board, ctx.season, now);
  if (access.canWrite) return null;

  if (access.reason === "SEASON_CLOSED") {
    return NextResponse.json(
      {
        error: "SEASON_CLOSED",
        message: "This season is closed and crowned. Voting and edits are permanently locked.",
      },
      { status: 409 }
    );
  }

  const message =
    access.reason === "TRIAL_EXPIRED"
      ? "This board's 7-day free trial has ended. Upgrade to resume voting and edits."
      : ctx.season.status === "DRAFT"
        ? "This season is still in draft setup. Voting opens once the host starts the season."
        : "This board is currently in read-only mode.";

  return NextResponse.json(
    {
      error: "BOARD_READ_ONLY",
      reason: access.reason ?? "BOARD_READ_ONLY",
      message,
    },
    { status: 403 }
  );
}

export type VerifiedPlayerActorResult =
  | { ok: true; memberId: string }
  | { ok: false; response: NextResponse };

/**
 * Resolves the acting player from the board-scoped `PlayerSession` cookie and rejects
 * client-supplied `actorId` spoofing attempts.
 */
export async function resolveVerifiedPlayerActor(params: {
  boardId: string | null | undefined;
  request: NextRequest;
  claimedActorId?: string | null;
}): Promise<VerifiedPlayerActorResult> {
  if (!params.boardId) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: "PLAYER_SESSION_REQUIRED",
          message: "Claim your player badge before taking this action.",
        },
        { status: 401 }
      ),
    };
  }

  const sessionMemberId = await getPlayerSession(params.boardId, params.request);
  if (!sessionMemberId) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: "PLAYER_SESSION_REQUIRED",
          message: "Claim your player badge before taking this action.",
        },
        { status: 401 }
      ),
    };
  }

  if (params.claimedActorId && params.claimedActorId !== sessionMemberId) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: "FORBIDDEN_ACTOR_MISMATCH",
          message: "Submitted actor identity does not match your active player session.",
        },
        { status: 403 }
      ),
    };
  }

  return { ok: true, memberId: sessionMemberId };
}
