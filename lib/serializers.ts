import type {
  Award,
  Entry,
  Member,
  SeasonMember,
  VoteEvent,
} from "@prisma/client";
import type { BoardSeasonScope } from "./board-context";
import type { AwardDTO, EntryDTO, MemberDTO, VoteEventDTO } from "./types";

export type { BoardSeasonScope };

export type SerializableMember = Pick<Member, "id" | "name" | "color" | "createdAt"> & {
  boardId?: string | null;
};

export type SerializableSeasonMember = Pick<
  SeasonMember,
  "memberId" | "displayName" | "color" | "createdAt"
>;

export type SerializableAward = Pick<
  Award,
  "id" | "title" | "citation" | "sortOrder" | "createdAt"
> & {
  boardId?: string | null;
  seasonId?: string | null;
  templateKey?: string | null;
  artKey?: number | null;
};

export type SerializableEntry = Omit<Entry, "boardId" | "seasonId" | "hiddenAt"> & {
  boardId?: string | null;
  seasonId?: string | null;
  hiddenAt?: Date | null;
  owner: SerializableMember;
  submittedBy: SerializableMember;
  _count?: { comments: number };
};

export type SerializableVoteEvent = Omit<
  VoteEvent,
  "boardId" | "seasonId" | "awardId"
> & {
  boardId?: string | null;
  seasonId?: string | null;
  awardId?: string | null;
};

export function serializeMember(m: SerializableMember): MemberDTO {
  return {
    id: m.id,
    name: m.name,
    color: m.color,
    createdAt: m.createdAt.toISOString(),
  };
}

export function serializeSeasonMember(sm: SerializableSeasonMember): MemberDTO {
  return {
    id: sm.memberId,
    name: sm.displayName,
    color: sm.color,
    createdAt: sm.createdAt.toISOString(),
  };
}

export function serializeAward(a: SerializableAward): AwardDTO {
  return {
    id: a.id,
    title: a.title,
    citation: a.citation,
    sortOrder: a.sortOrder,
    ...(a.templateKey !== undefined ? { templateKey: a.templateKey } : {}),
    ...(a.artKey !== undefined ? { artKey: a.artKey } : {}),
    createdAt: a.createdAt.toISOString(),
  };
}

export const ENTRY_INCLUDE = {
  owner: true,
  submittedBy: true,
  _count: {
    select: {
      comments: true,
    },
  },
} as const;

export function getEntryInclude(scope?: BoardSeasonScope) {
  if (!scope) {
    return ENTRY_INCLUDE;
  }
  return {
    owner: true,
    submittedBy: true,
    _count: {
      select: {
        comments: {
          where: {
            boardId: scope.boardId,
            seasonId: scope.seasonId,
          },
        },
      },
    },
  } as const;
}

export function serializeEntry(e: SerializableEntry): EntryDTO {
  const imageUrl = (e.imageUrl || e.displayImageUrl || e.artCropUrl || "").trim();
  const artCropUrl = (e.artCropUrl || imageUrl).trim();
  // Dual-read: prefer WebP/high-res `displayImageUrl`; gracefully fall back to `imageUrl` on legacy rows
  const displayImageUrl = (e.displayImageUrl || imageUrl).trim();

  return {
    id: e.id,
    scryfallId: e.scryfallId,
    commanderName: e.commanderName,
    imageUrl,
    artCropUrl,
    displayImageUrl,
    artRefreshedAt: e.artRefreshedAt ? e.artRefreshedAt.toISOString() : null,
    setCode: e.setCode,
    colors: e.colors,
    deckName: e.deckName,
    tagline: e.tagline,
    ownerId: e.ownerId,
    submittedById: e.submittedById,
    isDemo: e.isDemo,
    ...(e.hiddenAt !== undefined
      ? { hiddenAt: e.hiddenAt ? e.hiddenAt.toISOString() : null }
      : {}),
    createdAt: e.createdAt.toISOString(),
    owner: serializeMember(e.owner),
    submittedBy: serializeMember(e.submittedBy),
    commentCount: e._count?.comments ?? 0,
  };
}

export function serializeVoteEvent(ev: SerializableVoteEvent): VoteEventDTO {
  return {
    id: ev.id,
    memberId: ev.memberId,
    memberName: ev.memberName,
    memberColor: ev.memberColor,
    awardTitle: ev.awardTitle,
    // Redacted in public API responses so unrevealed deck choices never leak before 3 votes
    commanderName: "",
    action: ev.action,
    createdAt: ev.createdAt.toISOString(),
  };
}

/**
 * Returns scope-aware include definitions and DTO serializers.
 * Preserves exact existing API response shapes while keeping board/season scoping centralized.
 */
export function createScopedSerializers(scope?: BoardSeasonScope) {
  return {
    scope: scope ?? null,
    entryInclude: getEntryInclude(scope),
    serializeMember: (m: SerializableMember): MemberDTO => serializeMember(m),
    serializeSeasonMember: (sm: SerializableSeasonMember): MemberDTO =>
      serializeSeasonMember(sm),
    serializeAward: (a: SerializableAward): AwardDTO => serializeAward(a),
    serializeEntry: (e: SerializableEntry): EntryDTO => serializeEntry(e),
    serializeVoteEvent: (ev: SerializableVoteEvent): VoteEventDTO =>
      serializeVoteEvent(ev),
  };
}
