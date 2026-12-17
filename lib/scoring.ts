import { AWARD_REVEAL_THRESHOLD, MEMBER_PALETTE, RANK_POINTS } from "./constants";
import type {
  AwardDTO,
  AwardStandingDTO,
  BallotRanks,
  EntryAwardScoreDTO,
  EntryDTO,
  OverallStandingDTO,
} from "./types";

export interface RawBallotRecord {
  awardId: string;
  entryId: string;
  memberId: string;
  rank: number;
}

export interface RawUpvoteRecord {
  awardId: string;
  entryId: string;
  memberId: string;
}

export function pointsForRank(rank: number): number {
  if (rank === 1) return RANK_POINTS[1];
  if (rank === 2) return RANK_POINTS[2];
  if (rank === 3) return RANK_POINTS[3];
  return 0;
}

export function pickNextPaletteColor(existingColors: string[]): string {
  const counts = new Map<string, number>();
  for (const hex of MEMBER_PALETTE) counts.set(hex, 0);
  for (const c of existingColors) {
    const normalized = c.toLowerCase();
    for (const hex of MEMBER_PALETTE) {
      if (hex.toLowerCase() === normalized) {
        counts.set(hex, (counts.get(hex) ?? 0) + 1);
      }
    }
  }
  let best: string = MEMBER_PALETTE[0];
  let bestCount = Number.POSITIVE_INFINITY;
  for (const hex of MEMBER_PALETTE) {
    const cnt = counts.get(hex) ?? 0;
    if (cnt < bestCount) {
      bestCount = cnt;
      best = hex;
    }
  }
  return best;
}

export type BallotValidationResult =
  | {
      ok: true;
      normalized: BallotRanks;
      rankedPairs: Array<{ rank: 1 | 2 | 3; entryId: string }>;
      rankedEntryIds: string[];
    }
  | {
      ok: false;
      error: string;
    };

export function validateBallotRanks(ranks: BallotRanks): BallotValidationResult {
  const normalized: BallotRanks = {
    "1": ranks["1"] ? ranks["1"].trim() : null,
    "2": ranks["2"] ? ranks["2"].trim() : null,
    "3": ranks["3"] ? ranks["3"].trim() : null,
  };

  const seen = new Set<string>();
  const rankedPairs: Array<{ rank: 1 | 2 | 3; entryId: string }> = [];

  for (const rank of [1, 2, 3] as const) {
    const entryId = normalized[String(rank) as "1" | "2" | "3"];
    if (!entryId) continue;
    if (seen.has(entryId)) {
      return {
        ok: false,
        error: "A single deck cannot occupy multiple podium slots on the same ballot.",
      };
    }
    seen.add(entryId);
    rankedPairs.push({ rank, entryId });
  }

  return {
    ok: true,
    normalized,
    rankedPairs,
    rankedEntryIds: rankedPairs.map((p) => p.entryId),
  };
}

export interface BallotTransitionEvent {
  entryId: string;
  action: "rank_1" | "rank_2" | "rank_3" | "unrank";
}

export interface BallotTransitionPlan {
  toInsert: Array<{ rank: 1 | 2 | 3; entryId: string }>;
  entryIdsToRemoveUpvotes: string[];
  events: BallotTransitionEvent[];
  isAmendment: boolean;
  isClear: boolean;
}

export function computeBallotTransition(
  previousBallots: Array<{ rank: number; entryId: string }>,
  nextRanks: BallotRanks
): BallotTransitionPlan {
  const prevByEntry = new Map<string, number>();
  for (const b of previousBallots) {
    prevByEntry.set(b.entryId, b.rank);
  }

  const nextByEntry = new Map<string, 1 | 2 | 3>();
  const toInsert: Array<{ rank: 1 | 2 | 3; entryId: string }> = [];
  for (const rank of [1, 2, 3] as const) {
    const entryId = nextRanks[String(rank) as "1" | "2" | "3"];
    if (entryId) {
      nextByEntry.set(entryId, rank);
      toInsert.push({ rank, entryId });
    }
  }

  const events: BallotTransitionEvent[] = [];

  // Newly ranked or rank changed
  for (const { rank, entryId } of toInsert) {
    if (prevByEntry.get(entryId) !== rank) {
      events.push({
        entryId,
        action: `rank_${rank}` as "rank_1" | "rank_2" | "rank_3",
      });
    }
  }

  // Previously ranked entries now completely removed from Top 3
  for (const [prevEntryId] of prevByEntry) {
    if (!nextByEntry.has(prevEntryId)) {
      events.push({
        entryId: prevEntryId,
        action: "unrank",
      });
    }
  }

  return {
    toInsert,
    entryIdsToRemoveUpvotes: toInsert.map((p) => p.entryId),
    events,
    isAmendment: previousBallots.length > 0 && toInsert.length > 0,
    isClear: previousBallots.length > 0 && toInsert.length === 0,
  };
}

export type UpvoteGuardResult =
  | { allowed: true }
  | { allowed: false; status: 409; error: string };

export function canUpvoteEntry(
  entryId: string,
  voterRankedEntryIds: Iterable<string>
): UpvoteGuardResult {
  const rankedSet = new Set(voterRankedEntryIds);
  if (rankedSet.has(entryId)) {
    return {
      allowed: false,
      status: 409,
      error:
        "This deck is already on your Top 3 podium. Remove it from your podium before giving a separate upvote.",
    };
  }
  return { allowed: true };
}

export function compareStandings(
  a: {
    totalScore: number;
    podiumPoints: number;
    upvoteCount: number;
    entry: { createdAt: string; id: string };
  },
  b: {
    totalScore: number;
    podiumPoints: number;
    upvoteCount: number;
    entry: { createdAt: string; id: string };
  }
): number {
  if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
  if (b.podiumPoints !== a.podiumPoints) return b.podiumPoints - a.podiumPoints;
  if (b.upvoteCount !== a.upvoteCount) return b.upvoteCount - a.upvoteCount;

  const aTime = Date.parse(a.entry.createdAt);
  const bTime = Date.parse(b.entry.createdAt);
  if (!Number.isNaN(aTime) && !Number.isNaN(bTime) && aTime !== bTime) {
    return aTime - bTime;
  }

  return a.entry.id.localeCompare(b.entry.id);
}

export function computeAwardStandings(
  entries: EntryDTO[],
  ballots: RawBallotRecord[],
  upvotes: RawUpvoteRecord[],
  awardId: string,
  viewerId?: string | null
): AwardStandingDTO[] {
  const acc = new Map<
    string,
    {
      rank1Count: number;
      rank2Count: number;
      rank3Count: number;
      podiumPoints: number;
      upvoteCount: number;
      viewerRank: 1 | 2 | 3 | null;
      viewerUpvoted: boolean;
    }
  >();

  for (const entry of entries) {
    acc.set(entry.id, {
      rank1Count: 0,
      rank2Count: 0,
      rank3Count: 0,
      podiumPoints: 0,
      upvoteCount: 0,
      viewerRank: null,
      viewerUpvoted: false,
    });
  }

  for (const b of ballots) {
    if (b.awardId !== awardId) continue;
    const row = acc.get(b.entryId);
    if (!row) continue;
    if (b.rank === 1) row.rank1Count += 1;
    else if (b.rank === 2) row.rank2Count += 1;
    else if (b.rank === 3) row.rank3Count += 1;
    row.podiumPoints += pointsForRank(b.rank);
    if (viewerId && b.memberId === viewerId && (b.rank === 1 || b.rank === 2 || b.rank === 3)) {
      row.viewerRank = b.rank;
    }
  }

  for (const u of upvotes) {
    if (u.awardId !== awardId) continue;
    const row = acc.get(u.entryId);
    if (!row) continue;
    row.upvoteCount += 1;
    if (viewerId && u.memberId === viewerId) {
      row.viewerUpvoted = true;
    }
  }

  const standings: AwardStandingDTO[] = entries.map((entry) => {
    const row = acc.get(entry.id)!;
    const voteCount =
      row.rank1Count + row.rank2Count + row.rank3Count + row.upvoteCount;
    const totalScore = row.podiumPoints + row.upvoteCount;
    const isRevealed = voteCount >= AWARD_REVEAL_THRESHOLD && totalScore > 0;
    return {
      entry,
      owner: entry.owner,
      rank1Count: row.rank1Count,
      rank2Count: row.rank2Count,
      rank3Count: row.rank3Count,
      podiumPoints: row.podiumPoints,
      upvoteCount: row.upvoteCount,
      voteCount,
      isRevealed,
      totalScore,
      viewerRank: row.viewerRank,
      viewerUpvoted: row.viewerUpvoted,
    };
  });

  standings.sort(compareStandings);
  return standings;
}

export interface PartitionedAwardStandings {
  revealed: AwardStandingDTO[];
  sealedCount: number;
}

export function partitionAwardStandings(
  standings: readonly AwardStandingDTO[],
  threshold: number = AWARD_REVEAL_THRESHOLD
): PartitionedAwardStandings {
  const revealed: AwardStandingDTO[] = [];
  let sealedCount = 0;

  for (const item of standings) {
    const itemRevealed = item.voteCount >= threshold && item.totalScore > 0;
    if (itemRevealed) {
      revealed.push(item.isRevealed ? item : { ...item, isRevealed: true });
    } else if (item.voteCount > 0 && item.voteCount < threshold) {
      sealedCount += 1;
    }
  }

  return { revealed, sealedCount };
}

export function computeOverallStandings(
  entries: EntryDTO[],
  awards: AwardDTO[],
  ballots: RawBallotRecord[],
  upvotes: RawUpvoteRecord[]
): OverallStandingDTO[] {
  const perAwardRevealed = new Map<string, AwardStandingDTO[]>();
  for (const award of awards) {
    const rawBoard = computeAwardStandings(entries, ballots, upvotes, award.id);
    const { revealed } = partitionAwardStandings(rawBoard);
    perAwardRevealed.set(award.id, revealed);
  }

  const results: OverallStandingDTO[] = [];

  for (const entry of entries) {
    let rank1Count = 0;
    let rank2Count = 0;
    let rank3Count = 0;
    let podiumPoints = 0;
    let upvoteCount = 0;
    let leadingAwardsCount = 0;
    const awardBreakdown: EntryAwardScoreDTO[] = [];

    for (const award of awards) {
      const board = perAwardRevealed.get(award.id) ?? [];
      const idx = board.findIndex((s) => s.entry.id === entry.id);
      if (idx === -1) continue;
      const item = board[idx];
      rank1Count += item.rank1Count;
      rank2Count += item.rank2Count;
      rank3Count += item.rank3Count;
      podiumPoints += item.podiumPoints;
      upvoteCount += item.upvoteCount;

      if (idx === 0) {
        leadingAwardsCount += 1;
      }

      awardBreakdown.push({
        awardId: award.id,
        awardTitle: award.title,
        sortOrder: award.sortOrder,
        podiumPoints: item.podiumPoints,
        upvoteCount: item.upvoteCount,
        totalScore: item.totalScore,
        position: idx + 1,
      });
    }

    const totalScore = podiumPoints + upvoteCount;
    if (totalScore <= 0 || awardBreakdown.length === 0) {
      continue;
    }

    awardBreakdown.sort(
      (a, b) => b.totalScore - a.totalScore || a.sortOrder - b.sortOrder
    );

    results.push({
      entry,
      owner: entry.owner,
      rank1Count,
      rank2Count,
      rank3Count,
      podiumPoints,
      upvoteCount,
      totalScore,
      leadingAwardsCount,
      awardBreakdown,
    });
  }

  results.sort(compareStandings);
  return results;
}

export function detectSelfVote(
  entries: Array<{ id: string; ownerId: string }>,
  votedEntryIds: Iterable<string>,
  voterId: string
): boolean {
  const votedSet = new Set(votedEntryIds);
  for (const entry of entries) {
    if (votedSet.has(entry.id) && entry.ownerId === voterId) {
      return true;
    }
  }
  return false;
}

export interface BallotWithdrawalResult {
  ballots: RawBallotRecord[];
  upvotes: RawUpvoteRecord[];
  removedBallots: RawBallotRecord[];
  removedUpvotes: RawUpvoteRecord[];
}

export function applyBallotWithdrawal(
  ballots: readonly RawBallotRecord[],
  upvotes: readonly RawUpvoteRecord[],
  params: {
    awardId: string;
    memberId: string;
    includeUpvotes?: boolean;
  }
): BallotWithdrawalResult {
  const { awardId, memberId, includeUpvotes = false } = params;
  const remainingBallots: RawBallotRecord[] = [];
  const removedBallots: RawBallotRecord[] = [];

  for (const b of ballots) {
    if (b.awardId === awardId && b.memberId === memberId) {
      removedBallots.push(b);
    } else {
      remainingBallots.push(b);
    }
  }

  const remainingUpvotes: RawUpvoteRecord[] = [];
  const removedUpvotes: RawUpvoteRecord[] = [];

  for (const u of upvotes) {
    if (includeUpvotes && u.awardId === awardId && u.memberId === memberId) {
      removedUpvotes.push(u);
    } else {
      remainingUpvotes.push(u);
    }
  }

  return {
    ballots: remainingBallots,
    upvotes: remainingUpvotes,
    removedBallots,
    removedUpvotes,
  };
}
