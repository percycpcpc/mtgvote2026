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
  action: "rank_1" | "rank_2" | "rank_3" | "unrank" | "upvote" | "remove_upvote" | string;
  createdAt: string;
}

export interface AwardTotalsDTO {
  awardId: string;
  ballotCount: number;
  voterCount: number;
  upvoteCount: number;
  totalPoints: number;
  viewerVoted: boolean;
  leader: {
    entryId: string;
    commanderName: string;
    deckName: string;
    artCropUrl: string;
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
  standings: AwardStandingDTO[];
  recentEvents: VoteEventDTO[];
  viewerBallot: BallotRanks;
}

export interface CeremonyAwardBoard {
  award: AwardDTO;
  standings: AwardStandingDTO[];
  voterCount: number;
  totalPoints: number;
}

export interface CeremonyResponse {
  awards: CeremonyAwardBoard[];
  overallStandings: OverallStandingDTO[];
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
  setCode: string;
  colors: string[];
  typeLine: string;
}
