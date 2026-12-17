import type { Award, Entry, Member, VoteEvent } from "@prisma/client";
import type { AwardDTO, EntryDTO, MemberDTO, VoteEventDTO } from "./types";

export function serializeMember(m: Member): MemberDTO {
  return {
    id: m.id,
    name: m.name,
    color: m.color,
    createdAt: m.createdAt.toISOString(),
  };
}

export function serializeAward(a: Award): AwardDTO {
  return {
    id: a.id,
    title: a.title,
    citation: a.citation,
    sortOrder: a.sortOrder,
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

export function serializeEntry(
  e: Entry & {
    owner: Member;
    submittedBy: Member;
    _count?: { comments: number };
  }
): EntryDTO {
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
    createdAt: e.createdAt.toISOString(),
    owner: serializeMember(e.owner),
    submittedBy: serializeMember(e.submittedBy),
    commentCount: e._count?.comments ?? 0,
  };
}

export function serializeVoteEvent(ev: VoteEvent): VoteEventDTO {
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
