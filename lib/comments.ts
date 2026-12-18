import { z } from "zod";
import type { DeckCommentDTO, DeckCommentKind } from "./types";

export const DECK_COMMENT_KINDS = ["comment", "funny", "memorable"] as const;
export const DECK_COMMENT_MAX_LENGTH = 500;
export const DECK_COMMENT_DUPLICATE_WINDOW_MS = 60_000;

export const createDeckCommentSchema = z.object({
  actorId: z.string().uuid("Valid voter profile required.").optional(),
  kind: z.enum(DECK_COMMENT_KINDS, {
    errorMap: () => ({ message: "Choose comment, funny moment, or memorable moment." }),
  }),
  isAnonymous: z.boolean(),
  content: z
    .string()
    .trim()
    .min(1, "Write something before posting.")
    .max(
      DECK_COMMENT_MAX_LENGTH,
      `Keep table talk to ${DECK_COMMENT_MAX_LENGTH} characters or fewer.`
    ),
});

export const deleteDeckCommentSchema = z.object({
  commentId: z.string().uuid("Valid comment ID required."),
  actorId: z.string().uuid("Valid voter profile required.").optional(),
});

export interface DeckCommentRecordLike {
  id: string;
  entryId: string;
  authorId: string | null;
  kind: string;
  isAnonymous: boolean;
  content: string;
  createdAt: Date | string;
  author: {
    id: string;
    name: string;
    color: string;
  } | null;
}

export function normalizeDeckCommentKind(kind: string): DeckCommentKind {
  if (kind === "funny" || kind === "memorable" || kind === "comment") {
    return kind;
  }
  return "comment";
}

/**
 * Serializes a DeckComment DB record into a safe API DTO.
 * Public anonymity rule (server-enforced):
 * - NEVER includes `authorId` in the returned object.
 * - When `isAnonymous === true`, `author` is ALWAYS `null`.
 * - When `isAdmin === true`, attaches `realAuthor: { id, name } | null` for Committee moderation.
 */
export function serializeDeckComment(
  row: DeckCommentRecordLike,
  options?: { isAdmin?: boolean }
): DeckCommentDTO {
  const isAdmin = Boolean(options?.isAdmin);
  const createdAt =
    row.createdAt instanceof Date ? row.createdAt.toISOString() : row.createdAt;

  const dto: DeckCommentDTO = {
    id: row.id,
    entryId: row.entryId,
    kind: normalizeDeckCommentKind(row.kind),
    isAnonymous: Boolean(row.isAnonymous),
    content: row.content,
    createdAt,
    author:
      !row.isAnonymous && row.author
        ? { name: row.author.name, color: row.author.color }
        : null,
  };

  if (isAdmin) {
    dto.realAuthor = row.author
      ? { id: row.author.id, name: row.author.name }
      : null;
  }

  return dto;
}

export function canDeleteDeckComment(params: {
  commentAuthorId: string | null;
  actorId?: string | null;
  isAdmin: boolean;
}): boolean {
  if (params.isAdmin) return true;
  return Boolean(
    params.actorId &&
      params.commentAuthorId &&
      params.actorId === params.commentAuthorId
  );
}

export const DECK_COMMENT_KIND_META: Record<
  DeckCommentKind,
  {
    icon: string;
    label: string;
    shortLabel: string;
    placeholder: string;
    submitLabel: string;
  }
> = {
  comment: {
    icon: "💬",
    label: "Comment",
    shortLabel: "Comment",
    placeholder: "Something you want to say to this deck...",
    submitLabel: "Post comment",
  },
  funny: {
    icon: "😂",
    label: "Funny moment",
    shortLabel: "Funny",
    placeholder: "Turn 5: tapped out for a wheel and died to his own commander...",
    submitLabel: "Log moment",
  },
  memorable: {
    icon: "🏆",
    label: "Memorable moment",
    shortLabel: "Memorable",
    placeholder: "Kept a 1-lander on turn 1 and somehow won...",
    submitLabel: "Log moment",
  },
};

export function formatRelativeCommentTime(isoString: string, nowMs = Date.now()): string {
  const date = new Date(isoString);
  const ts = date.getTime();
  if (Number.isNaN(ts)) return "";

  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 45) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;

  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}
