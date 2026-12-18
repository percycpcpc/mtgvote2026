export interface MemberDTO {
  id: string;
  name: string;
  color: string;
  createdAt: string;
  isVerifiedOwnedByViewer?: boolean;
}

export interface AwardDTO {
  id: string;
  title: string;
  citation: string;
  sortOrder: number;
  templateKey?: string | null;
  artKey?: number | null;
  createdAt: string;
}

export interface EntryDTO {
  id: string;
  scryfallId: string;
  commanderName: string;
  imageUrl: string;
  artCropUrl: string;
  displayImageUrl?: string | null;
  artRefreshedAt?: string | null;
  setCode: string;
  colors: string[];
  deckName: string;
  tagline: string;
  ownerId: string;
  submittedById: string;
  isDemo: boolean;
  hiddenAt?: string | null;
  createdAt: string;
  owner: MemberDTO;
  submittedBy: MemberDTO;
  commentCount: number;
}

export type DeckCommentKind = "comment" | "funny" | "memorable";

export interface DeckCommentDTO {
  id: string;
  entryId: string;
  kind: DeckCommentKind;
  isAnonymous: boolean;
  content: string;
  createdAt: string;
  author: {
    name: string;
    color: string;
  } | null;
  realAuthor?: {
    id: string;
    name: string;
  } | null;
}

export interface AdminDeckCommentDTO extends DeckCommentDTO {
  realAuthor: {
    id: string;
    name: string;
  } | null;
  entry: {
    id: string;
    commanderName: string;
    deckName: string;
    ownerName: string;
  };
}

export interface BallotRanks {
  "1": string | null;
  "2": string | null;
  "3": string | null;
}

export interface AwardStandingDTO {
  entry: EntryDTO;
  owner: MemberDTO;
  rank1Count: number;
  rank2Count: number;
  rank3Count: number;
  podiumPoints: number;
  upvoteCount: number;
  voteCount: number;
  isRevealed: boolean;
  totalScore: number;
  viewerRank: 1 | 2 | 3 | null;
  viewerUpvoted: boolean;
}

export interface EntryAwardScoreDTO {
  awardId: string;
  awardTitle: string;
  sortOrder: number;
  podiumPoints: number;
  upvoteCount: number;
  totalScore: number;
  position: number;
}

export interface OverallStandingDTO {
  entry: EntryDTO;
  owner: MemberDTO;
  rank1Count: number;
  rank2Count: number;
  rank3Count: number;
  podiumPoints: number;
  upvoteCount: number;
  totalScore: number;
  leadingAwardsCount: number;
  awardBreakdown: EntryAwardScoreDTO[];
}

export interface VoteEventDTO {
  id: string;
  memberId: string | null;
  memberName: string;
  memberColor: string;
  awardTitle: string;
  commanderName: string;
  action:
    | "rank_1"
    | "rank_2"
    | "rank_3"
    | "unrank"
    | "unseal"
    | "withdraw"
    | "upvote"
    | "remove_upvote"
    | string;
  createdAt: string;
}

export interface AwardTotalsDTO {
  awardId: string;
  ballotCount: number;
  voterCount: number;
  upvoteCount: number;
  totalPoints: number;
  revealedCount: number;
  sealedCount: number;
  viewerVoted: boolean;
  leader: {
    entryId: string;
    commanderName: string;
    deckName: string;
    artCropUrl: string;
    displayImageUrl?: string | null;
    ownerName: string;
    ownerColor: string;
    totalScore: number;
    upvoteCount: number;
  } | null;
}

export interface BoardSummaryDTO {
  id: string;
  slug: string;
  name: string;
  visibility: string;
  joinMode: string;
  requireVerifiedPlayers: boolean;
  isDefault: boolean;
}

export interface SeasonSummaryDTO {
  id: string;
  number: number;
  title: string;
  status: "DRAFT" | "OPEN" | "CLOSED" | string;
  openedAt: string | null;
  closedAt: string | null;
  revision: number;
}

export interface WriteAccessDTO {
  canWrite: boolean;
  reason?: "BOARD_READ_ONLY" | "SEASON_CLOSED" | "TRIAL_EXPIRED";
  effectiveStatus: "active" | "trialing" | "past_due" | "canceled" | "expired";
  source?: string;
  trialEndsAt?: string | null;
  paidThrough?: string | null;
  graceEndsAt?: string | null;
  firstFailedAt?: string | null;
  cancelAtPeriodEnd?: boolean;
}

export type ContentReportTargetType = "entry" | "comment" | "member";
export type ContentReportStatus = "open" | "dismissed" | "actioned";

export interface ContentReportDTO {
  id: string;
  boardId: string;
  reporterMemberId: string;
  reporterName: string;
  targetType: ContentReportTargetType;
  targetId: string;
  targetLabel: string;
  targetHidden?: boolean;
  reason: string;
  status: ContentReportStatus;
  createdAt: string;
  resolvedAt: string | null;
}

export interface BootstrapResponse {
  members: MemberDTO[];
  awards: AwardDTO[];
  entries: EntryDTO[];
  recentEvents: VoteEventDTO[];
  totalsByAward: Record<string, AwardTotalsDTO>;
  overallLeader: OverallStandingDTO | null;
  overallStandings: OverallStandingDTO[];
  overallSealedCount: number;
  revealThreshold: number;
  viewerVotedAwardIds: string[];
  totalEnvelopesSealed: number;
  isAdmin: boolean;
  viewerMemberId?: string | null;
  boundMemberId?: string | null;
  claimedMemberIds?: string[];
  board?: BoardSummaryDTO | null;
  season?: SeasonSummaryDTO | null;
  seasons?: SeasonSummaryDTO[];
  writeAccess?: WriteAccessDTO;
}

export interface AwardResultsResponse {
  award: AwardDTO;
  awardIndex: number;
  totalAwards: number;
  prevAwardId: string | null;
  nextAwardId: string | null;
  entries: EntryDTO[];
  standings: AwardStandingDTO[];
  sealedCount: number;
  revealThreshold: number;
  recentEvents: VoteEventDTO[];
  viewerBallot: BallotRanks;
  viewerUpvotedEntryIds: string[];
  seasonStatus?: string;
  closedAt?: string | null;
  writeAccess?: WriteAccessDTO;
}

export interface CeremonyAwardBoard {
  award: AwardDTO;
  standings: AwardStandingDTO[];
  sealedCount: number;
  voterCount: number;
  totalPoints: number;
  viewerVoted?: boolean;
  winner?: AwardStandingDTO | null;
}

export interface CeremonyResponse {
  awards: CeremonyAwardBoard[];
  overallStandings: OverallStandingDTO[];
  overallSealedCount: number;
  totalEntries: number;
  revealThreshold: number;
  recentEvents: VoteEventDTO[];
  totalMembers: number;
  activeVoters: number;
  totalEnvelopesSealed: number;
  seasonStatus?: string;
  closedAt?: string | null;
  isSnapshot?: boolean;
  seasonNumber?: number;
  seasonTitle?: string;
  boardName?: string;
  boardSlug?: string;
  writeAccess?: WriteAccessDTO;
}

export interface SeasonSnapshotAwardDTO {
  award: AwardDTO;
  standings: AwardStandingDTO[];
  podium: AwardStandingDTO[];
  winner: AwardStandingDTO | null;
  sealedCount: number;
  voterCount: number;
  totalPoints: number;
}

export interface SeasonSnapshotDTO {
  version: number;
  rulesVersion: number;
  boardId: string;
  boardSlug: string;
  boardName: string;
  seasonId: string;
  seasonNumber: number;
  seasonTitle: string;
  closedAt: string;
  revealThreshold: number;
  totalMembers: number;
  activeVoters: number;
  totalEntries: number;
  totalEnvelopesSealed: number;
  overallStandings: OverallStandingDTO[];
  overallSealedCount: number;
  awards: SeasonSnapshotAwardDTO[];
}

export interface ScryfallSuggestion {
  scryfallId: string;
  name: string;
  artCropUrl: string;
  imageUrl: string;
  displayImageUrl?: string;
  setCode: string;
  colors: string[];
  typeLine: string;
}
