import { isAdminAuthenticated } from "./admin-auth";
import { prisma } from "./prisma";
import { computeAwardStandings, computeOverallStandings } from "./scoring";
import {
  serializeAward,
  serializeEntry,
  serializeMember,
  serializeVoteEvent,
} from "./serializers";
import type {
  AwardResultsResponse,
  AwardTotalsDTO,
  BallotRanks,
  BootstrapResponse,
  CeremonyAwardBoard,
  CeremonyResponse,
} from "./types";

export async function getBootstrapData(
  viewerId?: string | null
): Promise<BootstrapResponse> {
  const [membersRaw, awardsRaw, entriesRaw, ballots, upvotes, eventsRaw, isAdmin] =
    await Promise.all([
      prisma.member.findMany({ orderBy: { createdAt: "asc" } }),
      prisma.award.findMany({ orderBy: { sortOrder: "asc" } }),
      prisma.entry.findMany({
        include: { owner: true, submittedBy: true },
        orderBy: { createdAt: "asc" },
      }),
      prisma.ballot.findMany(),
      prisma.upvote.findMany(),
      prisma.voteEvent.findMany({
        orderBy: { createdAt: "desc" },
        take: 25,
      }),
      isAdminAuthenticated(),
    ]);

  const members = membersRaw.map(serializeMember);
  const awards = awardsRaw.map(serializeAward);
  const entries = entriesRaw.map(serializeEntry);
  const recentEvents = eventsRaw.map(serializeVoteEvent);

  const totalsByAward: Record<string, AwardTotalsDTO> = {};
  const viewerVotedAwardIds: string[] = [];
  let totalEnvelopesSealed = 0;

  for (const award of awards) {
    const awardBallots = ballots.filter((b) => b.awardId === award.id);
    const awardUpvotes = upvotes.filter((u) => u.awardId === award.id);
    const distinctBallotVoters = new Set(awardBallots.map((b) => b.memberId));
    totalEnvelopesSealed += distinctBallotVoters.size;

    const viewerVoted = Boolean(viewerId && distinctBallotVoters.has(viewerId));
    if (viewerVoted) viewerVotedAwardIds.push(award.id);

    const standings = computeAwardStandings(
      entries,
      awardBallots,
      awardUpvotes,
      award.id,
      viewerId
    );
    const top = standings[0];
    const totalPoints = standings.reduce((sum, s) => sum + s.totalScore, 0);

    totalsByAward[award.id] = {
      awardId: award.id,
      ballotCount: awardBallots.length,
      voterCount: distinctBallotVoters.size,
      upvoteCount: awardUpvotes.length,
      totalPoints,
      viewerVoted,
      leader:
        top && top.totalScore > 0
          ? {
              entryId: top.entry.id,
              commanderName: top.entry.commanderName,
              deckName: top.entry.deckName,
              artCropUrl: top.entry.artCropUrl,
              ownerName: top.owner.name,
              ownerColor: top.owner.color,
              totalScore: top.totalScore,
              upvoteCount: top.upvoteCount,
            }
          : null,
    };
  }

  const overallStandings = computeOverallStandings(entries, awards, ballots, upvotes);
  const overallLeader =
    overallStandings.length > 0 && overallStandings[0].totalScore > 0
      ? overallStandings[0]
      : overallStandings[0] ?? null;

  return {
    members,
    awards,
    entries,
    recentEvents,
    totalsByAward,
    overallLeader,
    overallStandings,
    viewerVotedAwardIds,
    totalEnvelopesSealed,
    isAdmin,
  };
}

export async function getAwardResultsData(
  awardId: string,
  viewerId?: string | null
): Promise<AwardResultsResponse | null> {
  const awardsRaw = await prisma.award.findMany({ orderBy: { sortOrder: "asc" } });
  const awardIndex = awardsRaw.findIndex((a) => a.id === awardId);
  if (awardIndex === -1) return null;

  const awardRaw = awardsRaw[awardIndex];
  const [entriesRaw, ballots, upvotes, eventsRaw] = await Promise.all([
    prisma.entry.findMany({
      include: { owner: true, submittedBy: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.ballot.findMany({ where: { awardId } }),
    prisma.upvote.findMany({ where: { awardId } }),
    prisma.voteEvent.findMany({
      where: { awardTitle: awardRaw.title },
      orderBy: { createdAt: "desc" },
      take: 15,
    }),
  ]);

  const entries = entriesRaw.map(serializeEntry);
  const standings = computeAwardStandings(entries, ballots, upvotes, awardId, viewerId);

  const viewerBallot: BallotRanks = { "1": null, "2": null, "3": null };
  if (viewerId) {
    for (const b of ballots) {
      if (b.memberId === viewerId && (b.rank === 1 || b.rank === 2 || b.rank === 3)) {
        viewerBallot[String(b.rank) as "1" | "2" | "3"] = b.entryId;
      }
    }
  }

  return {
    award: serializeAward(awardRaw),
    awardIndex: awardIndex + 1,
    totalAwards: awardsRaw.length,
    prevAwardId: awardIndex > 0 ? awardsRaw[awardIndex - 1].id : awardsRaw[awardsRaw.length - 1]?.id ?? null,
    nextAwardId:
      awardIndex < awardsRaw.length - 1 ? awardsRaw[awardIndex + 1].id : awardsRaw[0]?.id ?? null,
    standings,
    recentEvents: eventsRaw.map(serializeVoteEvent),
    viewerBallot,
  };
}

export async function getCeremonyData(
  viewerId?: string | null
): Promise<CeremonyResponse> {
  const [membersCount, awardsRaw, entriesRaw, ballots, upvotes, eventsRaw] =
    await Promise.all([
      prisma.member.count(),
      prisma.award.findMany({ orderBy: { sortOrder: "asc" } }),
      prisma.entry.findMany({
        include: { owner: true, submittedBy: true },
        orderBy: { createdAt: "asc" },
      }),
      prisma.ballot.findMany(),
      prisma.upvote.findMany(),
      prisma.voteEvent.findMany({
        orderBy: { createdAt: "desc" },
        take: 25,
      }),
    ]);

  const awards = awardsRaw.map(serializeAward);
  const entries = entriesRaw.map(serializeEntry);

  const allVoterIds = new Set<string>();
  let totalEnvelopesSealed = 0;

  const awardBoards: CeremonyAwardBoard[] = awards.map((award) => {
    const awardBallots = ballots.filter((b) => b.awardId === award.id);
    const awardUpvotes = upvotes.filter((u) => u.awardId === award.id);
    const voters = new Set(awardBallots.map((b) => b.memberId));
    for (const v of voters) allVoterIds.add(v);
    for (const u of awardUpvotes) allVoterIds.add(u.memberId);
    totalEnvelopesSealed += voters.size;

    const standings = computeAwardStandings(
      entries,
      awardBallots,
      awardUpvotes,
      award.id,
      viewerId
    );
    const totalPoints = standings.reduce((sum, s) => sum + s.totalScore, 0);

    return {
      award,
      standings,
      voterCount: voters.size,
      totalPoints,
    };
  });

  const overallStandings = computeOverallStandings(entries, awards, ballots, upvotes);

  return {
    awards: awardBoards,
    overallStandings,
    recentEvents: eventsRaw.map(serializeVoteEvent),
    totalMembers: membersCount,
    activeVoters: allVoterIds.size,
    totalEnvelopesSealed,
  };
}
