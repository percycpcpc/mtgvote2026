import { isAdminAuthenticated } from "./admin-auth";
import { getDefaultScope, type BoardSeasonScope } from "./board-context";
import { AWARD_REVEAL_THRESHOLD } from "./constants";
import { prisma } from "./prisma";
import {
  computeAwardStandings,
  computeOverallStandings,
  partitionAwardStandings,
} from "./scoring";
import { createScopedSerializers } from "./serializers";
import type {
  AwardResultsResponse,
  AwardStandingDTO,
  AwardTotalsDTO,
  BallotRanks,
  BootstrapResponse,
  CeremonyAwardBoard,
  CeremonyResponse,
} from "./types";

async function resolveActiveScope(
  scope?: BoardSeasonScope
): Promise<BoardSeasonScope | null> {
  if (scope) return scope;
  return getDefaultScope();
}

function countSealedOverallEntries(
  rawStandingsByAward: AwardStandingDTO[][],
  revealedOverallEntryIds: ReadonlySet<string>
): number {
  const sealedIds = new Set<string>();
  for (const board of rawStandingsByAward) {
    for (const item of board) {
      if (
        item.voteCount > 0 &&
        !item.isRevealed &&
        !revealedOverallEntryIds.has(item.entry.id)
      ) {
        sealedIds.add(item.entry.id);
      }
    }
  }
  return sealedIds.size;
}

export async function getBootstrapData(
  viewerId?: string | null,
  scope?: BoardSeasonScope
): Promise<BootstrapResponse> {
  const activeScope = await resolveActiveScope(scope);
  const memberWhere = activeScope ? { boardId: activeScope.boardId } : undefined;
  const seasonalWhere = activeScope
    ? { boardId: activeScope.boardId, seasonId: activeScope.seasonId }
    : undefined;
  const serializers = createScopedSerializers(activeScope ?? undefined);

  const [membersRaw, awardsRaw, entriesRaw, ballots, upvotes, eventsRaw, isAdmin] =
    await Promise.all([
      prisma.member.findMany({
        where: memberWhere,
        orderBy: { createdAt: "asc" },
      }),
      prisma.award.findMany({
        where: seasonalWhere,
        orderBy: { sortOrder: "asc" },
      }),
      prisma.entry.findMany({
        where: seasonalWhere,
        include: serializers.entryInclude,
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      }),
      prisma.ballot.findMany({ where: seasonalWhere }),
      prisma.upvote.findMany({ where: seasonalWhere }),
      prisma.voteEvent.findMany({
        where: seasonalWhere,
        orderBy: { createdAt: "desc" },
        take: 25,
      }),
      isAdminAuthenticated(),
    ]);

  const members = membersRaw.map(serializers.serializeMember);
  const awards = awardsRaw.map(serializers.serializeAward);
  const entries = entriesRaw.map(serializers.serializeEntry);
  const recentEvents = eventsRaw.map(serializers.serializeVoteEvent);

  const totalsByAward: Record<string, AwardTotalsDTO> = {};
  const viewerVotedAwardIds: string[] = [];
  const rawStandingsByAward: AwardStandingDTO[][] = [];
  let totalEnvelopesSealed = 0;

  for (const award of awards) {
    const awardBallots = ballots.filter((b) => b.awardId === award.id);
    const awardUpvotes = upvotes.filter((u) => u.awardId === award.id);
    const distinctBallotVoters = new Set(awardBallots.map((b) => b.memberId));
    totalEnvelopesSealed += distinctBallotVoters.size;

    const viewerVoted = Boolean(viewerId && distinctBallotVoters.has(viewerId));
    if (viewerVoted) viewerVotedAwardIds.push(award.id);

    const allStandings = computeAwardStandings(
      entries,
      awardBallots,
      awardUpvotes,
      award.id,
      viewerId
    );
    rawStandingsByAward.push(allStandings);

    const { revealed, sealedCount } = partitionAwardStandings(allStandings);
    const top = revealed[0] ?? null;
    const totalPoints = revealed.reduce((sum, s) => sum + s.totalScore, 0);

    totalsByAward[award.id] = {
      awardId: award.id,
      ballotCount: awardBallots.length,
      voterCount: distinctBallotVoters.size,
      upvoteCount: awardUpvotes.length,
      totalPoints,
      revealedCount: revealed.length,
      sealedCount,
      viewerVoted,
      leader: top
        ? {
            entryId: top.entry.id,
            commanderName: top.entry.commanderName,
            deckName: top.entry.deckName,
            artCropUrl: top.entry.artCropUrl,
            displayImageUrl: top.entry.displayImageUrl ?? top.entry.imageUrl,
            ownerName: top.owner.name,
            ownerColor: top.owner.color,
            totalScore: top.totalScore,
            upvoteCount: top.upvoteCount,
          }
        : null,
    };
  }

  const overallStandings = computeOverallStandings(entries, awards, ballots, upvotes);
  const overallLeader = overallStandings[0] ?? null;
  const revealedOverallIds = new Set(overallStandings.map((s) => s.entry.id));
  const overallSealedCount = countSealedOverallEntries(
    rawStandingsByAward,
    revealedOverallIds
  );

  return {
    members,
    awards,
    entries,
    recentEvents,
    totalsByAward,
    overallLeader,
    overallStandings,
    overallSealedCount,
    revealThreshold: AWARD_REVEAL_THRESHOLD,
    viewerVotedAwardIds,
    totalEnvelopesSealed,
    isAdmin,
  };
}

export async function getAwardResultsData(
  awardId: string,
  viewerId?: string | null,
  scope?: BoardSeasonScope
): Promise<AwardResultsResponse | null> {
  const activeScope = await resolveActiveScope(scope);
  const seasonalWhere = activeScope
    ? { boardId: activeScope.boardId, seasonId: activeScope.seasonId }
    : undefined;
  const serializers = createScopedSerializers(activeScope ?? undefined);

  const awardsRaw = await prisma.award.findMany({
    where: seasonalWhere,
    orderBy: { sortOrder: "asc" },
  });
  const awardIndex = awardsRaw.findIndex((a) => a.id === awardId);
  if (awardIndex === -1) return null;

  const awardRaw = awardsRaw[awardIndex];
  const [entriesRaw, ballots, upvotes, eventsRaw] = await Promise.all([
    prisma.entry.findMany({
      where: seasonalWhere,
      include: serializers.entryInclude,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
    prisma.ballot.findMany({
      where: {
        awardId,
        ...(seasonalWhere ?? {}),
      },
    }),
    prisma.upvote.findMany({
      where: {
        awardId,
        ...(seasonalWhere ?? {}),
      },
    }),
    prisma.voteEvent.findMany({
      where: {
        ...(seasonalWhere ?? {}),
        OR: [
          { awardId: awardRaw.id },
          { awardId: null, awardTitle: awardRaw.title },
        ],
      },
      orderBy: { createdAt: "desc" },
      take: 15,
    }),
  ]);

  const entries = entriesRaw.map(serializers.serializeEntry);
  const allStandings = computeAwardStandings(
    entries,
    ballots,
    upvotes,
    awardId,
    viewerId
  );
  const { revealed, sealedCount } = partitionAwardStandings(allStandings);

  const viewerBallot: BallotRanks = { "1": null, "2": null, "3": null };
  const viewerUpvotedEntryIds: string[] = [];

  if (viewerId) {
    for (const b of ballots) {
      if (b.memberId === viewerId && (b.rank === 1 || b.rank === 2 || b.rank === 3)) {
        viewerBallot[String(b.rank) as "1" | "2" | "3"] = b.entryId;
      }
    }
    for (const u of upvotes) {
      if (u.memberId === viewerId) {
        viewerUpvotedEntryIds.push(u.entryId);
      }
    }
  }

  return {
    award: serializers.serializeAward(awardRaw),
    awardIndex: awardIndex + 1,
    totalAwards: awardsRaw.length,
    prevAwardId:
      awardIndex > 0
        ? awardsRaw[awardIndex - 1].id
        : awardsRaw[awardsRaw.length - 1]?.id ?? null,
    nextAwardId:
      awardIndex < awardsRaw.length - 1
        ? awardsRaw[awardIndex + 1].id
        : awardsRaw[0]?.id ?? null,
    entries,
    standings: revealed,
    sealedCount,
    revealThreshold: AWARD_REVEAL_THRESHOLD,
    recentEvents: eventsRaw.map(serializers.serializeVoteEvent),
    viewerBallot,
    viewerUpvotedEntryIds,
  };
}

export async function getCeremonyData(
  viewerId?: string | null,
  scope?: BoardSeasonScope
): Promise<CeremonyResponse> {
  const activeScope = await resolveActiveScope(scope);
  const memberWhere = activeScope ? { boardId: activeScope.boardId } : undefined;
  const seasonalWhere = activeScope
    ? { boardId: activeScope.boardId, seasonId: activeScope.seasonId }
    : undefined;
  const serializers = createScopedSerializers(activeScope ?? undefined);

  const [membersCount, awardsRaw, entriesRaw, ballots, upvotes, eventsRaw] =
    await Promise.all([
      prisma.member.count({ where: memberWhere }),
      prisma.award.findMany({
        where: seasonalWhere,
        orderBy: { sortOrder: "asc" },
      }),
      prisma.entry.findMany({
        where: seasonalWhere,
        include: serializers.entryInclude,
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      }),
      prisma.ballot.findMany({ where: seasonalWhere }),
      prisma.upvote.findMany({ where: seasonalWhere }),
      prisma.voteEvent.findMany({
        where: seasonalWhere,
        orderBy: { createdAt: "desc" },
        take: 25,
      }),
    ]);

  const awards = awardsRaw.map(serializers.serializeAward);
  const entries = entriesRaw.map(serializers.serializeEntry);

  const allVoterIds = new Set<string>();
  const rawStandingsByAward: AwardStandingDTO[][] = [];
  let totalEnvelopesSealed = 0;

  const awardBoards: CeremonyAwardBoard[] = awards.map((award) => {
    const awardBallots = ballots.filter((b) => b.awardId === award.id);
    const awardUpvotes = upvotes.filter((u) => u.awardId === award.id);
    const voters = new Set(awardBallots.map((b) => b.memberId));
    for (const v of voters) allVoterIds.add(v);
    for (const u of awardUpvotes) allVoterIds.add(u.memberId);
    totalEnvelopesSealed += voters.size;

    const allStandings = computeAwardStandings(
      entries,
      awardBallots,
      awardUpvotes,
      award.id,
      viewerId
    );
    rawStandingsByAward.push(allStandings);

    const { revealed, sealedCount } = partitionAwardStandings(allStandings);
    const totalPoints = revealed.reduce((sum, s) => sum + s.totalScore, 0);

    return {
      award,
      standings: revealed,
      sealedCount,
      voterCount: voters.size,
      totalPoints,
      viewerVoted: Boolean(viewerId && voters.has(viewerId)),
    };
  });

  const overallStandings = computeOverallStandings(entries, awards, ballots, upvotes);
  const revealedOverallIds = new Set(overallStandings.map((s) => s.entry.id));
  const overallSealedCount = countSealedOverallEntries(
    rawStandingsByAward,
    revealedOverallIds
  );

  return {
    awards: awardBoards,
    overallStandings,
    overallSealedCount,
    totalEntries: entries.length,
    revealThreshold: AWARD_REVEAL_THRESHOLD,
    recentEvents: eventsRaw.map(serializers.serializeVoteEvent),
    totalMembers: membersCount,
    activeVoters: allVoterIds.size,
    totalEnvelopesSealed,
  };
}
