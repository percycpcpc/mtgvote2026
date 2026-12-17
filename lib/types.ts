export interface MemberDTO {
  id: string;
  name: string;
  color: string;
  createdAt: string;
}

export interface AwardDTO {
  id: string;
  title: string;
  citation: string;
  sortOrder: number;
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
}

export interface CeremonyAwardBoard {
  award: AwardDTO;
  standings: AwardStandingDTO[];
  sealedCount: number;
  voterCount: number;
  totalPoints: number;
  viewerVoted?: boolean;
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
