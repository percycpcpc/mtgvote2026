import { isAdminAuthenticated } from "./admin-auth";
import {
  getBoardWriteAccess,
  getDefaultBoardSeason,
  type BoardSeasonContext,
  type BoardSeasonScope,
} from "./board-context";
import { AWARD_REVEAL_THRESHOLD } from "./constants";
import { getClaimedMemberIds } from "./player-auth";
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
  BoardSummaryDTO,
  BootstrapResponse,
  CeremonyAwardBoard,
  CeremonyResponse,
  SeasonSnapshotDTO,
  SeasonSummaryDTO,
  WriteAccessDTO,
} from "./types";

async function resolveScopeAndContext(
  scope?: BoardSeasonScope,
  ctx?: BoardSeasonContext | null
): Promise<{ activeScope: BoardSeasonScope | null; resolvedCtx: BoardSeasonContext | null }> {
  if (ctx) {
    return {
      activeScope: { boardId: ctx.board.id, seasonId: ctx.season.id },
      resolvedCtx: ctx,
    };
  }
  if (scope) {
    return { activeScope: scope, resolvedCtx: null };
  }
  const defaultCtx = await getDefaultBoardSeason();
  if (!defaultCtx) {
    return { activeScope: null, resolvedCtx: null };
  }
  return {
    activeScope: { boardId: defaultCtx.board.id, seasonId: defaultCtx.season.id },
    resolvedCtx: defaultCtx,
  };
}

function buildWriteAccessDTO(ctx: BoardSeasonContext | null): WriteAccessDTO | undefined {
  if (!ctx) return undefined;
  const access = getBoardWriteAccess(ctx.board, ctx.season);
  return {
    canWrite: access.canWrite,
    ...(access.reason ? { reason: access.reason } : {}),
    effectiveStatus: access.effectiveStatus,
    source: ctx.board.billing?.source,
    trialEndsAt: ctx.board.billing?.trialEndsAt
      ? ctx.board.billing.trialEndsAt.toISOString()
      : null,
    paidThrough: ctx.board.billing?.paidThrough
      ? ctx.board.billing.paidThrough.toISOString()
      : null,
    graceEndsAt: ctx.board.billing?.graceEndsAt
      ? ctx.board.billing.graceEndsAt.toISOString()
      : null,
    firstFailedAt: ctx.board.billing?.firstFailedAt
      ? ctx.board.billing.firstFailedAt.toISOString()
      : null,
    cancelAtPeriodEnd: ctx.board.billing?.cancelAtPeriodEnd ?? false,
  };
}

function serializeBoardSummary(ctx: BoardSeasonContext): BoardSummaryDTO {
  return {
    id: ctx.board.id,
    slug: ctx.board.slug,
    name: ctx.board.name,
    visibility: ctx.board.visibility,
    joinMode: ctx.board.joinMode,
    requireVerifiedPlayers: Boolean(ctx.board.requireVerifiedPlayers),
    isDefault: ctx.board.isDefault,
  };
}

function serializeSeasonSummary(season: {
  id: string;
  number: number;
  title: string;
  status: string;
  openedAt: Date | null;
  closedAt: Date | null;
  revision: number;
}): SeasonSummaryDTO {
  return {
    id: season.id,
    number: season.number,
    title: season.title,
    status: season.status,
    openedAt: season.openedAt ? season.openedAt.toISOString() : null,
    closedAt: season.closedAt ? season.closedAt.toISOString() : null,
    revision: season.revision,
  };
}

async function fetchClosedSeasonSnapshot(
  scope: BoardSeasonScope | null,
  seasonStatus?: string | null
): Promise<SeasonSnapshotDTO | null> {
  if (!scope || seasonStatus !== "CLOSED") return null;
  if (typeof prisma?.seasonResult?.findUnique !== "function") return null;

  const result = await prisma.seasonResult.findUnique({
    where: {
      boardId_seasonId: {
        boardId: scope.boardId,
        seasonId: scope.seasonId,
      },
    },
    select: { snapshotJson: true },
  });
  if (!result?.snapshotJson || typeof result.snapshotJson !== "object") {
    return null;
  }
  return result.snapshotJson as unknown as SeasonSnapshotDTO;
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
  scope?: BoardSeasonScope,
  ctx?: BoardSeasonContext | null,
  viewerUserId?: string | null
): Promise<BootstrapResponse> {
  const { activeScope, resolvedCtx } = await resolveScopeAndContext(scope, ctx);
  const memberWhere = activeScope ? { boardId: activeScope.boardId } : undefined;
  const seasonalWhere = activeScope
    ? { boardId: activeScope.boardId, seasonId: activeScope.seasonId }
    : undefined;
  const serializers = createScopedSerializers(activeScope ?? undefined);

  const [
    membersRaw,
    seasonMembersRaw,
    awardsRaw,
    entriesRaw,
    ballots,
    upvotes,
    eventsRaw,
    isAdmin,
    seasonsRaw,
    claimedMemberIds,
    closedSnapshot,
  ] = await Promise.all([
    prisma.member.findMany({
      where: memberWhere,
      orderBy: { createdAt: "asc" },
    }),
    activeScope && typeof prisma?.seasonMember?.findMany === "function"
      ? prisma.seasonMember.findMany({
          where: { boardId: activeScope.boardId, seasonId: activeScope.seasonId },
          orderBy: { createdAt: "asc" },
        })
      : Promise.resolve([]),
    prisma.award.findMany({
      where: seasonalWhere,
      orderBy: { sortOrder: "asc" },
    }),
    prisma.entry.findMany({
      where: { ...(seasonalWhere ?? {}), hiddenAt: null },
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
    isAdminAuthenticated(activeScope?.boardId),
    resolvedCtx && typeof prisma?.season?.findMany === "function"
      ? prisma.season.findMany({
          where: { boardId: resolvedCtx.board.id },
          orderBy: { number: "desc" },
        })
      : Promise.resolve([]),
    activeScope ? getClaimedMemberIds(activeScope.boardId) : Promise.resolve([]),
    fetchClosedSeasonSnapshot(activeScope, resolvedCtx?.season.status),
  ]);

  const activeMembersRaw = membersRaw.filter(
    (m) => !("retiredAt" in m) || !m.retiredAt
  );
  const viewerOwnedMemberIdSet = new Set<string>();
  if (viewerUserId) {
    for (const m of activeMembersRaw) {
      if ("claimedByUserId" in m && m.claimedByUserId === viewerUserId) {
        viewerOwnedMemberIdSet.add(m.id);
      }
    }
  }

  const baseMembers =
    seasonMembersRaw.length > 0
      ? seasonMembersRaw
          .filter((sm) => sm.status === "active")
          .map(serializers.serializeSeasonMember)
      : activeMembersRaw.map(serializers.serializeMember);

  const members = baseMembers.map((m) => ({
    ...m,
    isVerifiedOwnedByViewer: viewerOwnedMemberIdSet.has(m.id),
  }));

  const boundMemberId = viewerUserId
    ? (members.find((m) => viewerOwnedMemberIdSet.has(m.id))?.id ??
      activeMembersRaw.find((m) => viewerOwnedMemberIdSet.has(m.id))?.id ??
      null)
    : null;

  const awards = awardsRaw.map(serializers.serializeAward);
  const entries = entriesRaw
    .filter((e) => !("hiddenAt" in e) || e.hiddenAt == null)
    .map(serializers.serializeEntry);
  const visibleEntryIds = new Set(entries.map((e) => e.id));
  const visibleBallots = ballots.filter((b) => visibleEntryIds.has(b.entryId));
  const visibleUpvotes = upvotes.filter((u) => visibleEntryIds.has(u.entryId));
  const recentEvents = eventsRaw.map(serializers.serializeVoteEvent);

  const totalsByAward: Record<string, AwardTotalsDTO> = {};
  const viewerVotedAwardIds: string[] = [];
  const rawStandingsByAward: AwardStandingDTO[][] = [];
  let totalEnvelopesSealed = 0;

  const snapshotAwardMap = new Map(
    (closedSnapshot?.awards ?? []).map((a) => [a.award.id, a])
  );

  for (const award of awards) {
    const awardBallots = visibleBallots.filter((b) => b.awardId === award.id);
    const awardUpvotes = visibleUpvotes.filter((u) => u.awardId === award.id);
    const distinctBallotVoters = new Set(awardBallots.map((b) => b.memberId));
    totalEnvelopesSealed += distinctBallotVoters.size;

    const viewerVoted = Boolean(viewerId && distinctBallotVoters.has(viewerId));
    if (viewerVoted) viewerVotedAwardIds.push(award.id);

    const snapAward = snapshotAwardMap.get(award.id);
    if (snapAward) {
      const top = snapAward.winner ?? snapAward.standings[0] ?? null;
      totalsByAward[award.id] = {
        awardId: award.id,
        ballotCount: awardBallots.length,
        voterCount: snapAward.voterCount,
        upvoteCount: awardUpvotes.length,
        totalPoints: snapAward.totalPoints,
        revealedCount: snapAward.standings.length,
        sealedCount: snapAward.sealedCount,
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
      continue;
    }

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

  const overallStandings = closedSnapshot
    ? closedSnapshot.overallStandings
    : computeOverallStandings(entries, awards, visibleBallots, visibleUpvotes);
  const overallLeader = overallStandings[0] ?? null;
  const revealedOverallIds = new Set(overallStandings.map((s) => s.entry.id));
  const overallSealedCount = closedSnapshot
    ? closedSnapshot.overallSealedCount
    : countSealedOverallEntries(rawStandingsByAward, revealedOverallIds);

  const claimedMemberIdSet = new Set(claimedMemberIds);
  for (const m of membersRaw) {
    if ("claimedByUserId" in m && m.claimedByUserId) {
      claimedMemberIdSet.add(m.id);
    }
  }
  const mergedClaimedMemberIds = Array.from(claimedMemberIdSet);

  const writeAccess = buildWriteAccessDTO(resolvedCtx);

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
    totalEnvelopesSealed: closedSnapshot
      ? closedSnapshot.totalEnvelopesSealed
      : totalEnvelopesSealed,
    isAdmin,
    viewerMemberId: viewerId ?? null,
    boundMemberId,
    claimedMemberIds: mergedClaimedMemberIds,
    ...(resolvedCtx
      ? {
          board: serializeBoardSummary(resolvedCtx),
          season: serializeSeasonSummary(resolvedCtx.season),
          seasons:
            seasonsRaw.length > 0
              ? seasonsRaw.map(serializeSeasonSummary)
              : [serializeSeasonSummary(resolvedCtx.season)],
          writeAccess,
        }
      : {}),
  };
}

export async function getAwardResultsData(
  awardId: string,
  viewerId?: string | null,
  scope?: BoardSeasonScope,
  ctx?: BoardSeasonContext | null
): Promise<AwardResultsResponse | null> {
  const { activeScope, resolvedCtx } = await resolveScopeAndContext(scope, ctx);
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
  const [entriesRaw, ballots, upvotes, eventsRaw, closedSnapshot] = await Promise.all([
    prisma.entry.findMany({
      where: { ...(seasonalWhere ?? {}), hiddenAt: null },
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
    fetchClosedSeasonSnapshot(activeScope, resolvedCtx?.season.status),
  ]);

  const entries = entriesRaw
    .filter((e) => !("hiddenAt" in e) || e.hiddenAt == null)
    .map(serializers.serializeEntry);
  const visibleEntryIds = new Set(entries.map((e) => e.id));
  const visibleBallots = ballots.filter((b) => visibleEntryIds.has(b.entryId));
  const visibleUpvotes = upvotes.filter((u) => visibleEntryIds.has(u.entryId));
  const snapAward = closedSnapshot?.awards.find((a) => a.award.id === awardId) ?? null;

  let revealed: AwardStandingDTO[];
  let sealedCount: number;
  if (snapAward) {
    revealed = snapAward.standings.map((s) => ({
      ...s,
      viewerRank: null,
      viewerUpvoted: false,
    }));
    sealedCount = snapAward.sealedCount;
  } else {
    const allStandings = computeAwardStandings(
      entries,
      visibleBallots,
      visibleUpvotes,
      awardId,
      viewerId
    );
    const partitioned = partitionAwardStandings(allStandings);
    revealed = partitioned.revealed;
    sealedCount = partitioned.sealedCount;
  }

  const viewerBallot: BallotRanks = { "1": null, "2": null, "3": null };
  const viewerUpvotedEntryIds: string[] = [];

  if (viewerId) {
    for (const b of visibleBallots) {
      if (b.memberId === viewerId && (b.rank === 1 || b.rank === 2 || b.rank === 3)) {
        viewerBallot[String(b.rank) as "1" | "2" | "3"] = b.entryId;
      }
    }
    for (const u of visibleUpvotes) {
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
    ...(resolvedCtx
      ? {
          seasonStatus: resolvedCtx.season.status,
          closedAt: resolvedCtx.season.closedAt
            ? resolvedCtx.season.closedAt.toISOString()
            : null,
          writeAccess: buildWriteAccessDTO(resolvedCtx),
        }
      : {}),
  };
}

export async function getCeremonyData(
  viewerId?: string | null,
  scope?: BoardSeasonScope,
  ctx?: BoardSeasonContext | null
): Promise<CeremonyResponse> {
  const { activeScope, resolvedCtx } = await resolveScopeAndContext(scope, ctx);
  const memberWhere = activeScope ? { boardId: activeScope.boardId } : undefined;
  const seasonalWhere = activeScope
    ? { boardId: activeScope.boardId, seasonId: activeScope.seasonId }
    : undefined;
  const serializers = createScopedSerializers(activeScope ?? undefined);
  const writeAccess = buildWriteAccessDTO(resolvedCtx);

  // If season is CLOSED, serve directly from the immutable SeasonResult.snapshotJson
  const closedSnapshot = await fetchClosedSeasonSnapshot(
    activeScope,
    resolvedCtx?.season.status
  );
  if (closedSnapshot) {
    const awardBoards: CeremonyAwardBoard[] = closedSnapshot.awards.map((item) => ({
      award: item.award,
      standings: item.standings.map((s) => ({
        ...s,
        viewerRank: null,
        viewerUpvoted: false,
      })),
      sealedCount: item.sealedCount,
      voterCount: item.voterCount,
      totalPoints: item.totalPoints,
      winner: item.winner,
      viewerVoted: false,
    }));

    return {
      awards: awardBoards,
      overallStandings: closedSnapshot.overallStandings,
      overallSealedCount: closedSnapshot.overallSealedCount,
      totalEntries: closedSnapshot.totalEntries,
      revealThreshold: closedSnapshot.revealThreshold ?? AWARD_REVEAL_THRESHOLD,
      recentEvents: [],
      totalMembers: closedSnapshot.totalMembers,
      activeVoters: closedSnapshot.activeVoters,
      totalEnvelopesSealed: closedSnapshot.totalEnvelopesSealed,
      seasonStatus: "CLOSED",
      closedAt: closedSnapshot.closedAt,
      isSnapshot: true,
      seasonNumber: closedSnapshot.seasonNumber,
      seasonTitle: closedSnapshot.seasonTitle,
      boardName: closedSnapshot.boardName,
      boardSlug: closedSnapshot.boardSlug,
      writeAccess,
    };
  }

  const [membersCount, awardsRaw, entriesRaw, ballots, upvotes, eventsRaw] =
    await Promise.all([
      prisma.member.count({ where: memberWhere }),
      prisma.award.findMany({
        where: seasonalWhere,
        orderBy: { sortOrder: "asc" },
      }),
      prisma.entry.findMany({
        where: { ...(seasonalWhere ?? {}), hiddenAt: null },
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
  const entries = entriesRaw
    .filter((e) => !("hiddenAt" in e) || e.hiddenAt == null)
    .map(serializers.serializeEntry);
  const visibleEntryIds = new Set(entries.map((e) => e.id));
  const visibleBallots = ballots.filter((b) => visibleEntryIds.has(b.entryId));
  const visibleUpvotes = upvotes.filter((u) => visibleEntryIds.has(u.entryId));

  const allVoterIds = new Set<string>();
  const rawStandingsByAward: AwardStandingDTO[][] = [];
  let totalEnvelopesSealed = 0;

  const awardBoards: CeremonyAwardBoard[] = awards.map((award) => {
    const awardBallots = visibleBallots.filter((b) => b.awardId === award.id);
    const awardUpvotes = visibleUpvotes.filter((u) => u.awardId === award.id);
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
      winner: revealed[0] ?? null,
    };
  });

  const overallStandings = computeOverallStandings(
    entries,
    awards,
    visibleBallots,
    visibleUpvotes
  );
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
    ...(resolvedCtx
      ? {
          seasonStatus: resolvedCtx.season.status,
          closedAt: resolvedCtx.season.closedAt
            ? resolvedCtx.season.closedAt.toISOString()
            : null,
          isSnapshot: false,
          seasonNumber: resolvedCtx.season.number,
          seasonTitle: resolvedCtx.season.title,
          boardName: resolvedCtx.board.name,
          boardSlug: resolvedCtx.board.slug,
          writeAccess,
        }
      : {}),
  };
}
