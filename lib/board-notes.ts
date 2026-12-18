import { getBoardWriteAccess, type BoardWithBillingLike } from "./board-context";

export const BOARD_NOTE_MAX_LENGTH = 1000;

export interface BoardNoteActor {
  isHost: boolean;
  hostUserId: string | null;
  playerMemberId: string | null;
}

export interface BoardNoteDTO {
  id: string;
  boardId: string;
  seasonId: string | null;
  entryId: string | null;
  text: string;
  isPinned: boolean;
  createdAt: string;
  updatedAt: string;
  author: {
    kind: "host" | "player" | "unknown";
    name: string;
    color: string;
  };
  entry: {
    id: string;
    commanderName: string;
    deckName: string;
    ownerName: string;
  } | null;
  season: {
    id: string;
    number: number;
    title: string;
  } | null;
  canDelete: boolean;
  canPin: boolean;
}

export interface RawBoardNoteRow {
  id: string;
  boardId: string;
  seasonId: string | null;
  entryId: string | null;
  authorUserId: string | null;
  authorMemberId: string | null;
  text: string;
  isPinned: boolean;
  createdAt: Date;
  updatedAt: Date;
  authorUser?: { id: string; name: string | null } | null;
  authorMember?: { id: string; name: string; color: string } | null;
  entry?: {
    id: string;
    commanderName: string;
    deckName: string;
    hiddenAt?: Date | null;
    owner?: { name: string } | null;
  } | null;
  season?: {
    id: string;
    number: number;
    title: string;
  } | null;
}

export function validateBoardNoteText(
  raw: unknown
): { ok: true; text: string } | { ok: false; error: string } {
  if (typeof raw !== "string") {
    return { ok: false, error: "Roast note text is required." };
  }
  const text = raw.trim();
  if (!text) {
    return { ok: false, error: "Write a table-lore note before posting." };
  }
  if (text.length > BOARD_NOTE_MAX_LENGTH) {
    return {
      ok: false,
      error: `Roast notebook notes must be ${BOARD_NOTE_MAX_LENGTH} characters or fewer.`,
    };
  }
  return { ok: true, text };
}

/**
 * Board-level write gate for the year-round Roast Notebook.
 * Unlike ballots, notes remain writable between seasons (even when the latest season is CLOSED
 * or a new board is still in DRAFT with `pending` billing), as long as the board is not
 * disabled or lapsed (`canceled` / `expired` / past_due grace expired).
 */
export function canWriteBoardNotebook(
  board: BoardWithBillingLike,
  now: Date = new Date()
): { allowed: boolean; reason?: string } {
  if (board.disabledAt && now.getTime() >= board.disabledAt.getTime()) {
    return { allowed: false, reason: "BOARD_READ_ONLY" };
  }
  if (board.billing?.effectiveStatus === "pending") {
    return { allowed: true };
  }
  const access = getBoardWriteAccess(board, { id: "notebook", status: "OPEN" }, now);
  if (!access.canWrite) {
    return { allowed: false, reason: access.reason ?? "BOARD_READ_ONLY" };
  }
  return { allowed: true };
}

export function canCreateBoardNote(actor: BoardNoteActor): boolean {
  return actor.isHost || Boolean(actor.playerMemberId);
}

export function canPinBoardNote(actor: BoardNoteActor): boolean {
  return actor.isHost;
}

export function canDeleteBoardNote(
  note: { authorMemberId: string | null; authorUserId: string | null },
  actor: BoardNoteActor
): boolean {
  if (actor.isHost) return true;
  if (actor.playerMemberId && note.authorMemberId === actor.playerMemberId) {
    return true;
  }
  return false;
}

/**
 * Serializes a BoardNote row without leaking emails, hidden entries, or vote tallies.
 */
export function serializeBoardNote(
  row: RawBoardNoteRow,
  actor: BoardNoteActor
): BoardNoteDTO {
  let author: BoardNoteDTO["author"];
  if (row.authorMember) {
    author = {
      kind: "player",
      name: row.authorMember.name,
      color: row.authorMember.color,
    };
  } else if (row.authorUserId) {
    const hostDisplay = row.authorUser?.name?.trim() || "Board Host";
    author = {
      kind: "host",
      name: hostDisplay,
      color: "#c3fb56",
    };
  } else {
    author = {
      kind: "unknown",
      name: "Former Player",
      color: "#93a8c7",
    };
  }

  const visibleEntry =
    row.entry && row.entry.hiddenAt == null
      ? {
          id: row.entry.id,
          commanderName: row.entry.commanderName,
          deckName: row.entry.deckName,
          ownerName: row.entry.owner?.name ?? "Pilot",
        }
      : null;

  return {
    id: row.id,
    boardId: row.boardId,
    seasonId: row.seasonId,
    entryId: visibleEntry ? row.entryId : null,
    text: row.text,
    isPinned: row.isPinned,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    author,
    entry: visibleEntry,
    season: row.season
      ? {
          id: row.season.id,
          number: row.season.number,
          title: row.season.title,
        }
      : null,
    canDelete: canDeleteBoardNote(row, actor),
    canPin: canPinBoardNote(actor),
  };
}
