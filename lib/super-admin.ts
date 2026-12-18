import { NextResponse, type NextRequest } from "next/server";
import type { BoardBilling } from "@prisma/client";
import {
  getBoardWriteAccess,
  type BoardBillingLike,
  type BoardWriteAccess,
  type SeasonLike,
} from "./board-context";
import {
  getHostSession,
  normalizeEmail,
  type HostSessionContext,
} from "./host-auth";

export const SUPER_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
} as const;

export type SuperBillingBucket =
  | "internal"
  | "trialing"
  | "active"
  | "past_due"
  | "readOnly"
  | "disabled";

export interface SuperBillingBuckets {
  internal: number;
  trialing: number;
  active: number;
  past_due: number;
  readOnly: number;
  disabled: number;
}

export interface SuperBillingDTO {
  source: string;
  effectiveStatus: string;
  trialEndsAt: string | null;
  paidThrough: string | null;
  graceEndsAt: string | null;
  cancelAtPeriodEnd: boolean;
}

export interface SuperBoardOwnerDTO {
  id: string;
  email: string;
  name: string | null;
}

export interface SuperBoardActiveSeasonDTO {
  id: string;
  number: number;
  title: string;
  status: string;
  openedAt: string | null;
  closedAt: string | null;
}

export interface SuperBoardCountsDTO {
  seasons: number;
  members: number;
  claimedMembers: number;
  verifiedMembers: number;
  entries: number;
  ballots: number;
  upvotes: number;
  comments: number;
  invites: number;
  playerSessions: number;
  notes: number;
  openReports: number;
}

export interface SuperBoardSummaryDTO {
  id: string;
  slug: string;
  name: string;
  isDefault: boolean;
  visibility: string;
  joinMode: string;
  requireVerifiedPlayers: boolean;
  disabledAt: string | null;
  createdAt: string;
  owner: SuperBoardOwnerDTO;
  billing: SuperBillingDTO | null;
  billingBucket: SuperBillingBucket;
  writeAccess: BoardWriteAccess | null;
  activeSeason: SuperBoardActiveSeasonDTO | null;
  counts: SuperBoardCountsDTO;
  lastActivityAt: string;
}

export interface SuperBoardDetailSeasonDTO {
  id: string;
  number: number;
  title: string;
  status: string;
  openedAt: string | null;
  closedAt: string | null;
  counts: {
    awards: number;
    entries: number;
    ballots: number;
    upvotes: number;
    comments: number;
  };
}

export interface SuperBoardDetailMemberDTO {
  id: string;
  name: string;
  color: string;
  retiredAt: string | null;
  claimedByUserEmail: string | null;
  activePlayerSessionCount: number;
}

export interface SuperBoardDetailEventDTO {
  id: string;
  action: string;
  memberName: string;
  awardTitle: string;
  commanderName: string;
  createdAt: string;
}

export interface SuperBoardDetailReportDTO {
  id: string;
  targetType: string;
  reason: string;
  status: string;
  createdAt: string;
  resolvedAt: string | null;
}

export interface SuperBoardDetailDTO {
  board: SuperBoardSummaryDTO;
  seasons: SuperBoardDetailSeasonDTO[];
  members: SuperBoardDetailMemberDTO[];
  recentEvents: SuperBoardDetailEventDTO[];
  recentReports: SuperBoardDetailReportDTO[];
}

export interface SuperClientOwnedBoardDTO {
  id: string;
  slug: string;
  name: string;
  isDefault: boolean;
  disabledAt: string | null;
  billingStatus: SuperBillingBucket;
  seasonCount: number;
  memberCount: number;
  entryCount: number;
  ballotCount: number;
  commentCount: number;
}

export interface SuperClientDTO {
  id: string;
  email: string;
  name: string | null;
  imageUrl: string | null;
  createdAt: string;
  trialUsedAt: string | null;
  discordLinked: boolean;
  googleLinked: boolean;
  boardCount: number;
  ownedBoards: SuperClientOwnedBoardDTO[];
  totals: {
    boards: number;
    members: number;
    entries: number;
    ballots: number;
    comments: number;
  };
}

export interface SuperOverviewTotalsDTO {
  userCount: number;
  boardCount: number;
  disabledBoardCount: number;
  openSeasonCount: number;
  memberCount: number;
  entryCount: number;
  ballotCount: number;
  upvoteCount: number;
  commentCount: number;
  inviteCount: number;
  openReportCount: number;
}

export interface SuperOverviewDTO {
  actor: {
    id: string;
    email: string;
    name: string | null;
  };
  totals: SuperOverviewTotalsDTO;
  billingBuckets: SuperBillingBuckets;
  clients: SuperClientDTO[];
}

export function superJson<T>(data: T, status: number = 200): NextResponse<T> {
  return NextResponse.json(data, {
    status,
    headers: SUPER_NO_STORE_HEADERS,
  });
}

/**
 * Parses the configured super admin allowlist from environment variables.
 * Uses `SUPER_ADMIN_EMAILS` (comma-separated, trimmed, lowercased);
 * if unset or empty, falls back to `OWNER_EMAIL` (trimmed, lowercased).
 */
export function getSuperAdminEmails(): string[] {
  const rawList = String(process.env.SUPER_ADMIN_EMAILS ?? "");
  const parsed = rawList
    .split(",")
    .map((entry) => normalizeEmail(entry))
    .filter(Boolean);

  if (parsed.length > 0) {
    return Array.from(new Set(parsed));
  }

  const fallbackOwner = normalizeEmail(String(process.env.OWNER_EMAIL ?? ""));
  return fallbackOwner ? [fallbackOwner] : [];
}

/**
 * Returns true if the given email exactly matches an allowlisted super admin email
 * after trim + lowercase normalization.
 */
export function isSuperAdminEmail(email: string | null | undefined): boolean {
  const normalized = normalizeEmail(String(email ?? ""));
  if (!normalized) return false;
  const allowlist = getSuperAdminEmails();
  if (allowlist.length === 0) return false;
  return allowlist.includes(normalized);
}

/**
 * Returns the active Host session ONLY when the signed-in user's email
 * is authorized as a super admin.
 */
export async function getSuperAdminSession(
  request?: NextRequest
): Promise<HostSessionContext | null> {
  const session = await getHostSession(request);
  if (!session) return null;
  if (!isSuperAdminEmail(session.user.email)) return null;
  return session;
}

/**
 * Guards Super Admin API routes:
 * - 401 when there is no valid Host session
 * - 403 when signed in as a non-super-admin Host user
 * - `{ session }` when authorized
 */
export async function requireSuperAdminApi(
  request: NextRequest
): Promise<{ session: HostSessionContext } | NextResponse> {
  const session = await getHostSession(request);
  if (!session) {
    return superJson({ error: "Super admin sign-in required." }, 401);
  }
  if (!isSuperAdminEmail(session.user.email)) {
    return superJson({ error: "Super admin access required." }, 403);
  }
  return { session };
}

/**
 * Classifies a board into one of the six Super Admin billing buckets.
 */
export function classifyBoardBillingBucket(
  board: {
    disabledAt?: Date | null;
    billing?: BoardBillingLike | null;
  },
  now: Date = new Date()
): SuperBillingBucket {
  if (board.disabledAt !== null && board.disabledAt !== undefined) {
    return "disabled";
  }

  const billing = board.billing;
  if (!billing) {
    return "readOnly";
  }

  if (billing.source === "internal") {
    return "internal";
  }

  const nowMs = now.getTime();
  const status = billing.effectiveStatus;

  if (status === "trialing") {
    if (billing.trialEndsAt && nowMs >= billing.trialEndsAt.getTime()) {
      return "readOnly";
    }
    return "trialing";
  }

  if (status === "pending" && billing.source === "trial") {
    return "trialing";
  }

  if (status === "active") {
    if (
      billing.cancelAtPeriodEnd &&
      billing.paidThrough &&
      nowMs >= billing.paidThrough.getTime()
    ) {
      return "readOnly";
    }
    return "active";
  }

  if (status === "past_due") {
    return "past_due";
  }

  return "readOnly";
}

export function createEmptyBillingBuckets(): SuperBillingBuckets {
  return {
    internal: 0,
    trialing: 0,
    active: 0,
    past_due: 0,
    readOnly: 0,
    disabled: 0,
  };
}

export function serializeSuperBilling(
  billing:
    | Pick<
        BoardBilling,
        | "source"
        | "effectiveStatus"
        | "trialEndsAt"
        | "paidThrough"
        | "graceEndsAt"
        | "cancelAtPeriodEnd"
      >
    | null
    | undefined
): SuperBillingDTO | null {
  if (!billing) return null;
  return {
    source: billing.source,
    effectiveStatus: billing.effectiveStatus,
    trialEndsAt: billing.trialEndsAt ? billing.trialEndsAt.toISOString() : null,
    paidThrough: billing.paidThrough ? billing.paidThrough.toISOString() : null,
    graceEndsAt: billing.graceEndsAt ? billing.graceEndsAt.toISOString() : null,
    cancelAtPeriodEnd: Boolean(billing.cancelAtPeriodEnd),
  };
}

export function pickLatestDate(
  ...dates: Array<Date | null | undefined>
): Date {
  let latest: Date | null = null;
  for (const d of dates) {
    if (!d) continue;
    if (!latest || d.getTime() > latest.getTime()) {
      latest = d;
    }
  }
  return latest ?? new Date(0);
}

export function pickActiveSeason<
  T extends SeasonLike & {
    number: number;
    title: string;
    openedAt: Date | null;
    closedAt: Date | null;
  },
>(seasons: T[]): T | null {
  if (seasons.length === 0) return null;
  return seasons.find((s) => s.status === "OPEN") ?? seasons[0] ?? null;
}

export interface SerializeSuperBoardInput {
  id: string;
  slug: string;
  name: string;
  isDefault: boolean;
  visibility: string;
  joinMode: string;
  requireVerifiedPlayers: boolean;
  disabledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  owner: {
    id: string;
    email: string;
    name: string | null;
  };
  billing:
    | (BoardBillingLike & {
        trialEndsAt: Date | null;
        paidThrough: Date | null;
        graceEndsAt: Date | null;
        cancelAtPeriodEnd: boolean;
      })
    | null;
  seasons: Array<{
    id: string;
    number: number;
    title: string;
    status: string;
    openedAt: Date | null;
    closedAt: Date | null;
  }>;
  counts: SuperBoardCountsDTO;
  latestEventAt?: Date | null;
  latestCommentAt?: Date | null;
}

export function serializeSuperBoardSummary(
  board: SerializeSuperBoardInput,
  now: Date = new Date()
): SuperBoardSummaryDTO {
  const activeSeason = pickActiveSeason(board.seasons);
  const writeAccess = activeSeason
    ? getBoardWriteAccess(
        {
          id: board.id,
          slug: board.slug,
          disabledAt: board.disabledAt,
          billing: board.billing,
        },
        activeSeason,
        now
      )
    : null;

  const lastActivity = pickLatestDate(
    board.updatedAt,
    board.latestEventAt,
    board.latestCommentAt
  );

  return {
    id: board.id,
    slug: board.slug,
    name: board.name,
    isDefault: Boolean(board.isDefault),
    visibility: board.visibility,
    joinMode: board.joinMode,
    requireVerifiedPlayers: Boolean(board.requireVerifiedPlayers),
    disabledAt: board.disabledAt ? board.disabledAt.toISOString() : null,
    createdAt: board.createdAt.toISOString(),
    owner: {
      id: board.owner.id,
      email: board.owner.email,
      name: board.owner.name,
    },
    billing: serializeSuperBilling(board.billing),
    billingBucket: classifyBoardBillingBucket(board, now),
    writeAccess,
    activeSeason: activeSeason
      ? {
          id: activeSeason.id,
          number: activeSeason.number,
          title: activeSeason.title,
          status: activeSeason.status,
          openedAt: activeSeason.openedAt
            ? activeSeason.openedAt.toISOString()
            : null,
          closedAt: activeSeason.closedAt
            ? activeSeason.closedAt.toISOString()
            : null,
        }
      : null,
    counts: board.counts,
    lastActivityAt: lastActivity.toISOString(),
  };
}

export interface SerializeSuperClientInput {
  id: string;
  email: string;
  name: string | null;
  imageUrl: string | null;
  createdAt: Date;
  trialUsedAt: Date | null;
  googleSubject: string | null;
  discordSubject: string | null;
  ownedBoards: Array<{
    id: string;
    slug: string;
    name: string;
    isDefault: boolean;
    disabledAt: Date | null;
    billing: BoardBillingLike | null;
    _count: {
      seasons: number;
      members: number;
      entries: number;
      ballots: number;
      deckComments: number;
    };
  }>;
}

/**
 * Serializes a User row into a safe Super Admin client summary.
 * Intentionally omits OAuth subjects, session tokens, and login token metadata.
 */
export function serializeSuperClient(
  user: SerializeSuperClientInput,
  now: Date = new Date()
): SuperClientDTO {
  const ownedBoards: SuperClientOwnedBoardDTO[] = user.ownedBoards.map((b) => ({
    id: b.id,
    slug: b.slug,
    name: b.name,
    isDefault: Boolean(b.isDefault),
    disabledAt: b.disabledAt ? b.disabledAt.toISOString() : null,
    billingStatus: classifyBoardBillingBucket(b, now),
    seasonCount: b._count.seasons,
    memberCount: b._count.members,
    entryCount: b._count.entries,
    ballotCount: b._count.ballots,
    commentCount: b._count.deckComments,
  }));

  let members = 0;
  let entries = 0;
  let ballots = 0;
  let comments = 0;
  for (const b of ownedBoards) {
    members += b.memberCount;
    entries += b.entryCount;
    ballots += b.ballotCount;
    comments += b.commentCount;
  }

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    imageUrl: user.imageUrl,
    createdAt: user.createdAt.toISOString(),
    trialUsedAt: user.trialUsedAt ? user.trialUsedAt.toISOString() : null,
    discordLinked: Boolean(user.discordSubject),
    googleLinked: Boolean(user.googleSubject),
    boardCount: ownedBoards.length,
    ownedBoards,
    totals: {
      boards: ownedBoards.length,
      members,
      entries,
      ballots,
      comments,
    },
  };
}

/**
 * Computes the next `trialEndsAt` date for `extend_trial`:
 * `max(now, existingTrialEndsAt) + days` (days in 1..90).
 */
export function computeExtendedTrialEndsAt(
  existingTrialEndsAt: Date | null | undefined,
  days: number,
  now: Date = new Date()
): Date {
  const nowMs = now.getTime();
  const existingMs = existingTrialEndsAt ? existingTrialEndsAt.getTime() : 0;
  const baseMs = Math.max(nowMs, existingMs);
  return new Date(baseMs + days * 24 * 60 * 60 * 1000);
}
