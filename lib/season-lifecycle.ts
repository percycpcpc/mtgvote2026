import type { Prisma } from "@prisma/client";
import {
  resolveSeasonPresetAwards,
  type NextSeasonPresetId,
} from "./award-templates";
import {
  PAST_DUE_GRACE_WINDOW_MS,
  invalidateDefaultBoardSeasonCache,
  type BoardBillingLike,
} from "./board-context";
import { AWARD_REVEAL_THRESHOLD } from "./constants";
import { prisma } from "./prisma";
import {
  computeAwardStandings,
  computeOverallStandings,
  partitionAwardStandings,
  pickNextPaletteColor,
} from "./scoring";
import { createScopedSerializers } from "./serializers";
import type {
  AwardStandingDTO,
  EntryDTO,
  SeasonSnapshotAwardDTO,
  SeasonSnapshotDTO,
} from "./types";

export const TRIAL_DURATION_DAYS = 7;
export const TRIAL_DURATION_MS = TRIAL_DURATION_DAYS * 24 * 60 * 60 * 1000;
export const MAX_ACTIVE_MEMBERS = 100;
export const MAX_SEASON_ENTRIES = 250;

export class SeasonLifecycleError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "SeasonLifecycleError";
    this.status = status;
    this.code = code;
  }
}

/**
 * Returns true ONLY when the board has an active paid or internally sponsored subscription.
 * Trial users (`source === "trial"` / `effectiveStatus === "trialing"`) return FALSE so
 * closing/crowning and starting subsequent seasons require upgrading to paid.
 */
export function hasPaidActiveSubscription(
  billing: BoardBillingLike | null | undefined,
  now: Date = new Date()
): boolean {
  if (!billing) return false;
  if (billing.source === "internal") return true;
  if (billing.source !== "stripe") return false;

  const nowMs = now.getTime();
  if (billing.effectiveStatus === "active") {
    if (
      billing.cancelAtPeriodEnd &&
      billing.paidThrough &&
      nowMs >= billing.paidThrough.getTime()
    ) {
      return false;
    }
    return true;
  }

  if (billing.effectiveStatus === "past_due") {
    const graceDeadlineMs = billing.graceEndsAt
      ? billing.graceEndsAt.getTime()
      : billing.firstFailedAt
        ? billing.firstFailedAt.getTime() + PAST_DUE_GRACE_WINDOW_MS
        : null;
    return graceDeadlineMs !== null && nowMs < graceDeadlineMs;
  }

  return false;
}

/**
 * Returns true when the board already has an unexpired Stripe Checkout trial subscription.
 * In that case opening Season 1 must not try to claim the one-time local no-card trial again.
 */
function hasActiveStripeTrial(
  billing: BoardBillingLike | null | undefined,
  now: Date = new Date()
): boolean {
  return Boolean(
    billing &&
      billing.source === "stripe" &&
      billing.effectiveStatus === "trialing" &&
      billing.trialEndsAt &&
      now.getTime() < billing.trialEndsAt.getTime()
  );
}

async function lockRowForUpdate(
  tx: Prisma.TransactionClient,
  table: "BoardBilling" | "Season",
  id: string,
  boardId?: string
): Promise<void> {
  if (typeof tx.$queryRaw !== "function") {
    return;
  }
  if (table === "BoardBilling") {
    await tx.$queryRaw`SELECT "boardId" FROM "BoardBilling" WHERE "boardId" = ${id} FOR UPDATE`;
  } else if (boardId) {
    await tx.$queryRaw`SELECT "id" FROM "Season" WHERE "id" = ${id} AND "boardId" = ${boardId} FOR UPDATE`;
  }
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

export interface OpenSeasonResult {
  season: {
    id: string;
    boardId: string;
    number: number;
    title: string;
    status: string;
    openedAt: Date | null;
    revision: number;
  };
  billing: {
    source: string;
    effectiveStatus: string;
    trialEndsAt: Date | null;
    paidThrough: Date | null;
  };
  alreadyOpen: boolean;
  trialStarted: boolean;
  rosterSnapshotCount: number;
}

/**
 * Opens a DRAFT season atomically.
 * - Starts the one-time 7-day no-card trial if the user has never used a trial and is opening Season 1.
 * - Subsequent boards or seasons without an active paid subscription fail with HTTP 402 `PAYMENT_REQUIRED`.
 * - Snapshots active board members into `SeasonMember`, sets `Season.status = "OPEN"`, bumps `revision`.
 */
export async function openSeason(params: {
  boardId: string;
  seasonId: string;
  userId: string;
  now?: Date;
}): Promise<OpenSeasonResult> {
  const now = params.now ?? new Date();

  const result = await prisma.$transaction(async (tx) => {
    await lockRowForUpdate(tx, "BoardBilling", params.boardId);
    await lockRowForUpdate(tx, "Season", params.seasonId, params.boardId);

    const board = await tx.board.findUnique({
      where: { id: params.boardId },
      include: { billing: true },
    });
    if (!board || board.disabledAt !== null) {
      throw new SeasonLifecycleError(404, "BOARD_NOT_FOUND", "Board not found.");
    }
    if (board.ownerUserId !== params.userId) {
      throw new SeasonLifecycleError(
        403,
        "FORBIDDEN",
        "Only the board owner may open a season."
      );
    }

    const season = await tx.season.findUnique({
      where: { id: params.seasonId },
    });
    if (!season || season.boardId !== board.id) {
      throw new SeasonLifecycleError(404, "SEASON_NOT_FOUND", "Season not found.");
    }

    if (season.status === "OPEN") {
      return {
        season,
        billing: board.billing ?? {
          source: "trial",
          effectiveStatus: "trialing",
          trialEndsAt: null,
          paidThrough: null,
        },
        alreadyOpen: true,
        trialStarted: false,
        rosterSnapshotCount: 0,
        isDefault: board.isDefault,
      };
    }

    if (season.status !== "DRAFT") {
      throw new SeasonLifecycleError(
        409,
        "SEASON_ALREADY_CLOSED",
        "Closed seasons cannot be reopened. Start a new season instead."
      );
    }

    let updatedBilling = board.billing;
    let trialStarted = false;

    if (!hasPaidActiveSubscription(board.billing, now) && !hasActiveStripeTrial(board.billing, now)) {
      if (season.number !== 1) {
        throw new SeasonLifecycleError(
          402,
          "PAYMENT_REQUIRED",
          "Upgrade to a paid subscription ($5/month per board) to open additional seasons."
        );
      }

      // Atomically claim the user's single 7-day no-card trial (protects against concurrent dual-board opens)
      const claimedTrial = await tx.user.updateMany({
        where: {
          id: params.userId,
          trialUsedAt: null,
        },
        data: {
          trialUsedAt: now,
        },
      });

      if (claimedTrial.count !== 1) {
        throw new SeasonLifecycleError(
          402,
          "PAYMENT_REQUIRED",
          "Your 7-day free trial has already been used on another board. Upgrade ($5/month per board) to open this season."
        );
      }

      const trialEndsAt = new Date(now.getTime() + TRIAL_DURATION_MS);
      updatedBilling = await tx.boardBilling.upsert({
        where: { boardId: board.id },
        update: {
          source: "trial",
          effectiveStatus: "trialing",
          trialEndsAt,
          lastSyncedAt: now,
        },
        create: {
          boardId: board.id,
          source: "trial",
          effectiveStatus: "trialing",
          trialEndsAt,
          lastSyncedAt: now,
        },
      });
      trialStarted = true;
    }

    // Lock active board roster snapshot into SeasonMember
    const activeMembers = await tx.member.findMany({
      where: { boardId: board.id, retiredAt: null },
      orderBy: { createdAt: "asc" },
    });

    let rosterSnapshotCount = activeMembers.length;
    if (activeMembers.length > 0 && typeof tx.seasonMember?.createMany === "function") {
      await tx.seasonMember.createMany({
        data: activeMembers.map((m) => ({
          boardId: board.id,
          seasonId: season.id,
          memberId: m.id,
          displayName: m.name,
          color: m.color,
          status: "active",
        })),
        skipDuplicates: true,
      });
    } else if (typeof tx.seasonMember?.count === "function") {
      rosterSnapshotCount = await tx.seasonMember.count({
        where: { boardId: board.id, seasonId: season.id, status: "active" },
      });
    }

    const openedSeason = await tx.season.update({
      where: { id: season.id },
      data: {
        status: "OPEN",
        openedAt: season.openedAt ?? now,
        revision: { increment: 1 },
      },
    });

    return {
      season: openedSeason,
      billing: updatedBilling ?? {
        source: "trial",
        effectiveStatus: "trialing",
        trialEndsAt: null,
        paidThrough: null,
      },
      alreadyOpen: false,
      trialStarted,
      rosterSnapshotCount,
      isDefault: board.isDefault,
    };
  });

  if (result.isDefault) {
    invalidateDefaultBoardSeasonCache();
  }

  return {
    season: result.season,
    billing: result.billing,
    alreadyOpen: result.alreadyOpen,
    trialStarted: result.trialStarted,
    rosterSnapshotCount: result.rosterSnapshotCount,
  };
}

export interface CloseSeasonResult {
  alreadyClosed: boolean;
  season: {
    id: string;
    boardId: string;
    number: number;
    title: string;
    status: string;
    closedAt: Date | null;
    revision: number;
  };
  snapshot: SeasonSnapshotDTO;
  winnersCount: number;
}

/**
 * Irreversibly and idempotently closes an OPEN season, recomputes official standings from
 * committed votes via `lib/scoring.ts` (keeping the 3-distinct-supporters rule even after close),
 * and writes `SeasonResult.snapshotJson` + `AwardWinner` rows in a single transaction.
 * Trial users receive HTTP 402 `PAYMENT_REQUIRED`.
 */
export async function closeSeasonAndCrownWinners(params: {
  boardId: string;
  seasonId: string;
  userId: string;
  confirmTitle: string;
  now?: Date;
}): Promise<CloseSeasonResult> {
  const now = params.now ?? new Date();

  const result = await prisma.$transaction(async (tx) => {
    await lockRowForUpdate(tx, "BoardBilling", params.boardId);
    await lockRowForUpdate(tx, "Season", params.seasonId, params.boardId);

    const board = await tx.board.findUnique({
      where: { id: params.boardId },
      include: { billing: true },
    });
    if (!board || board.disabledAt !== null) {
      throw new SeasonLifecycleError(404, "BOARD_NOT_FOUND", "Board not found.");
    }
    if (board.ownerUserId !== params.userId) {
      throw new SeasonLifecycleError(
        403,
        "FORBIDDEN",
        "Only the board owner may close a season."
      );
    }

    const season = await tx.season.findUnique({
      where: { id: params.seasonId },
    });
    if (!season || season.boardId !== board.id) {
      throw new SeasonLifecycleError(404, "SEASON_NOT_FOUND", "Season not found.");
    }

    // Idempotency: if already CLOSED, return existing immutable SeasonResult.snapshotJson
    if (season.status === "CLOSED") {
      const existingResult = await tx.seasonResult.findUnique({
        where: {
          boardId_seasonId: {
            boardId: board.id,
            seasonId: season.id,
          },
        },
      });
      if (!existingResult) {
        throw new SeasonLifecycleError(
          409,
          "SEASON_CLOSED",
          "This season is already closed."
        );
      }
      const existingSnapshot = existingResult.snapshotJson as unknown as SeasonSnapshotDTO;
      const winnersCount = (existingSnapshot.awards ?? []).filter(
        (a) => a.winner !== null
      ).length;
      return {
        alreadyClosed: true,
        season,
        snapshot: existingSnapshot,
        winnersCount,
        isDefault: board.isDefault,
      };
    }

    if (season.status !== "OPEN") {
      throw new SeasonLifecycleError(
        409,
        "SEASON_NOT_OPEN",
        "Only an open season can be closed and crowned."
      );
    }

    // Paid entitlement gate: trial users cannot crown winners
    if (!hasPaidActiveSubscription(board.billing, now)) {
      throw new SeasonLifecycleError(
        402,
        "PAYMENT_REQUIRED",
        "Upgrade to Crown Winners and lock your Hall of Fame."
      );
    }

    const cleanedConfirm = String(params.confirmTitle ?? "").trim();
    if (cleanedConfirm.toLowerCase() !== season.title.trim().toLowerCase()) {
      throw new SeasonLifecycleError(
        400,
        "CONFIRM_TITLE_MISMATCH",
        `Type "${season.title}" to confirm closing this season permanently.`
      );
    }

    const scope = { boardId: board.id, seasonId: season.id };
    const serializers = createScopedSerializers(scope);

    const [membersCount, seasonMembers, awardsRaw, entriesRaw, ballots, upvotes] =
      await Promise.all([
        tx.member.count({ where: { boardId: board.id, retiredAt: null } }),
        typeof tx.seasonMember?.findMany === "function"
          ? tx.seasonMember.findMany({ where: scope })
          : Promise.resolve([]),
        tx.award.findMany({
          where: scope,
          orderBy: { sortOrder: "asc" },
        }),
        tx.entry.findMany({
          where: { ...scope, hiddenAt: null },
          include: serializers.entryInclude,
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        }),
        tx.ballot.findMany({ where: scope }),
        tx.upvote.findMany({ where: scope }),
      ]);

    // Freeze member display labels from SeasonMember snapshot when present
    const smByMemberId = new Map(seasonMembers.map((sm) => [sm.memberId, sm]));

    const awards = awardsRaw.map(serializers.serializeAward);
    const entries: EntryDTO[] = entriesRaw
      .filter((raw) => !("hiddenAt" in raw) || raw.hiddenAt == null)
      .map((raw) => {
        const dto = serializers.serializeEntry(raw);
        const ownerSm = smByMemberId.get(dto.ownerId);
        const subSm = smByMemberId.get(dto.submittedById);
        return {
          ...dto,
          owner: ownerSm
            ? { ...dto.owner, name: ownerSm.displayName, color: ownerSm.color }
            : dto.owner,
          submittedBy: subSm
            ? { ...dto.submittedBy, name: subSm.displayName, color: subSm.color }
            : dto.submittedBy,
        };
      });
    const visibleEntryIds = new Set(entries.map((e) => e.id));
    const visibleBallots = ballots.filter((b) => visibleEntryIds.has(b.entryId));
    const visibleUpvotes = upvotes.filter((u) => visibleEntryIds.has(u.entryId));

    const allVoterIds = new Set<string>();
    const rawStandingsByAward: AwardStandingDTO[][] = [];
    let totalEnvelopesSealed = 0;

    const snapshotAwards: SeasonSnapshotAwardDTO[] = [];
    const winnerRowsToInsert: Array<{
      boardId: string;
      seasonId: string;
      awardId: string;
      entryId: string;
      ownerMemberId: string;
      awardTitle: string;
      entryCommanderName: string;
      deckName: string;
      totalScore: number;
      templateKey: string | null;
    }> = [];

    for (const award of awards) {
      const awardBallots = visibleBallots.filter((b) => b.awardId === award.id);
      const awardUpvotes = visibleUpvotes.filter((u) => u.awardId === award.id);
      const voters = new Set(awardBallots.map((b) => b.memberId));
      for (const v of voters) allVoterIds.add(v);
      for (const u of awardUpvotes) allVoterIds.add(u.memberId);
      totalEnvelopesSealed += voters.size;

      // Compute without viewerId so snapshot never contains private viewer flags
      const allStandings = computeAwardStandings(
        entries,
        awardBallots,
        awardUpvotes,
        award.id,
        null
      );
      rawStandingsByAward.push(allStandings);

      // Preserve the 3-distinct-supporters rule even after close ("No winner" if none qualify)
      const { revealed, sealedCount } = partitionAwardStandings(
        allStandings,
        AWARD_REVEAL_THRESHOLD
      );
      const totalPoints = revealed.reduce((sum, s) => sum + s.totalScore, 0);
      const winner = revealed[0] ?? null;

      snapshotAwards.push({
        award,
        standings: revealed,
        podium: revealed.slice(0, 3),
        winner,
        sealedCount,
        voterCount: voters.size,
        totalPoints,
      });

      if (winner) {
        winnerRowsToInsert.push({
          boardId: board.id,
          seasonId: season.id,
          awardId: award.id,
          entryId: winner.entry.id,
          ownerMemberId: winner.entry.ownerId,
          awardTitle: award.title,
          entryCommanderName: winner.entry.commanderName,
          deckName: winner.entry.deckName,
          totalScore: winner.totalScore,
          templateKey: award.templateKey ?? null,
        });
      }
    }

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

    const snapshot: SeasonSnapshotDTO = {
      version: 1,
      rulesVersion: season.rulesVersion,
      boardId: board.id,
      boardSlug: board.slug,
      boardName: board.name,
      seasonId: season.id,
      seasonNumber: season.number,
      seasonTitle: season.title,
      closedAt: now.toISOString(),
      revealThreshold: AWARD_REVEAL_THRESHOLD,
      totalMembers: seasonMembers.length > 0 ? seasonMembers.length : membersCount,
      activeVoters: allVoterIds.size,
      totalEntries: entries.length,
      totalEnvelopesSealed,
      overallStandings,
      overallSealedCount,
      awards: snapshotAwards,
    };

    await tx.seasonResult.create({
      data: {
        boardId: board.id,
        seasonId: season.id,
        version: 1,
        snapshotJson: snapshot as unknown as Prisma.InputJsonValue,
        closedByUserId: params.userId,
      },
    });

    if (winnerRowsToInsert.length > 0) {
      await tx.awardWinner.createMany({
        data: winnerRowsToInsert,
        skipDuplicates: true,
      });
    }

    const closedSeason = await tx.season.update({
      where: { id: season.id },
      data: {
        status: "CLOSED",
        closedAt: now,
        revision: { increment: 1 },
      },
    });

    return {
      alreadyClosed: false,
      season: closedSeason,
      snapshot,
      winnersCount: winnerRowsToInsert.length,
      isDefault: board.isDefault,
    };
  });

  if (result.isDefault) {
    invalidateDefaultBoardSeasonCache();
  }

  return {
    alreadyClosed: result.alreadyClosed,
    season: result.season,
    snapshot: result.snapshot,
    winnersCount: result.winnersCount,
  };
}

export interface StartNextSeasonResult {
  season: {
    id: string;
    boardId: string;
    number: number;
    title: string;
    status: string;
    revision: number;
  };
  rosterCount: number;
  awardsCount: number;
  nomineesCount: number;
  preset: NextSeasonPresetId;
}

/**
 * Starts the next sequential season in DRAFT status:
 * - Requires an active paid (or internal) subscription.
 * - Requires no existing DRAFT or OPEN season on this board.
 * - Carries over active board roster into `SeasonMember` (+ creates new board `Member`s if provided).
 * - Supports 3 season templates (`full_season`, `monthly_meme`, `lightning_roast`) or exact `clone`
 *   of the previous season's awards (default when `preset` is omitted and `copyAwards !== false`),
 *   preserving `templateKey` and `artKey`.
 * - When `copyNominees` is true (default false), clones eligible (non-hidden, active-pilot)
 *   `Entry` rows referencing the same Scryfall card/commander + pilot with 0 votes/comments.
 * - NEVER copies ballots, upvotes, comments, or events.
 */
export async function startNextSeason(params: {
  boardId: string;
  userId: string;
  title?: string;
  copyAwards?: boolean;
  preset?: NextSeasonPresetId;
  monthlyTemplateKey?: string;
  copyNominees?: boolean;
  newMemberNames?: string[];
  now?: Date;
}): Promise<StartNextSeasonResult> {
  const now = params.now ?? new Date();
  const copyAwards = params.copyAwards !== false;
  const effectivePreset: NextSeasonPresetId = params.preset ?? "clone";
  const copyNominees = Boolean(params.copyNominees);

  // Pre-validate preset arguments before opening transaction when using monthly_meme
  if (effectivePreset === "monthly_meme") {
    const check = resolveSeasonPresetAwards({
      preset: "monthly_meme",
      monthlyTemplateKey: params.monthlyTemplateKey,
    });
    if (!check.ok) {
      throw new SeasonLifecycleError(400, "INVALID_TEMPLATE_KEY", check.error);
    }
  }

  const result = await prisma.$transaction(async (tx) => {
    await lockRowForUpdate(tx, "BoardBilling", params.boardId);

    const board = await tx.board.findUnique({
      where: { id: params.boardId },
      include: { billing: true },
    });
    if (!board || board.disabledAt !== null) {
      throw new SeasonLifecycleError(404, "BOARD_NOT_FOUND", "Board not found.");
    }
    if (board.ownerUserId !== params.userId) {
      throw new SeasonLifecycleError(
        403,
        "FORBIDDEN",
        "Only the board owner may start a new season."
      );
    }

    if (!hasPaidActiveSubscription(board.billing, now)) {
      throw new SeasonLifecycleError(
        402,
        "PAYMENT_REQUIRED",
        "An active paid subscription ($5/month per board) is required to start the next season."
      );
    }

    const existingSeasons = await tx.season.findMany({
      where: { boardId: board.id },
      orderBy: { number: "desc" },
    });

    const activeSeason = existingSeasons.find(
      (s) => s.status === "DRAFT" || s.status === "OPEN"
    );
    if (activeSeason) {
      throw new SeasonLifecycleError(
        409,
        "ACTIVE_SEASON_EXISTS",
        `Season ${activeSeason.number} (${activeSeason.status}) is still active. Close it before starting the next season.`
      );
    }

    const latestSeason = existingSeasons[0] ?? null;
    const nextNumber = (latestSeason?.number ?? 0) + 1;
    const cleanTitle = (params.title ?? "").trim() || `Season ${nextNumber}`;

    const newSeason = await tx.season.create({
      data: {
        boardId: board.id,
        number: nextNumber,
        title: cleanTitle,
        status: "DRAFT",
        rulesVersion: 1,
        revision: 1,
      },
    });

    // Fetch existing board members and carry over active ones
    const allBoardMembers = await tx.member.findMany({
      where: { boardId: board.id },
      orderBy: { createdAt: "asc" },
    });

    const existingNamesLower = new Set(
      allBoardMembers.map((m) => m.name.trim().toLowerCase())
    );
    const activeBoardMembers = allBoardMembers.filter((m) => m.retiredAt === null);

    // Optionally add brand-new board-level members for the upcoming season
    const addedMembers: typeof activeBoardMembers = [];
    const existingColors = allBoardMembers.map((m) => m.color);
    for (const rawName of params.newMemberNames ?? []) {
      const cleaned = rawName.trim();
      if (!cleaned || cleaned.length > 40) continue;
      const lower = cleaned.toLowerCase();
      if (existingNamesLower.has(lower)) continue;
      if (activeBoardMembers.length + addedMembers.length >= MAX_ACTIVE_MEMBERS) {
        break;
      }
      const color = pickNextPaletteColor(existingColors);
      existingColors.push(color);
      existingNamesLower.add(lower);

      const createdMember = await tx.member.create({
        data: {
          boardId: board.id,
          name: cleaned,
          color,
        },
      });
      addedMembers.push(createdMember);
    }

    const rosterMembers = [...activeBoardMembers, ...addedMembers];
    const activeMemberIdSet = new Set(rosterMembers.map((m) => m.id));
    if (rosterMembers.length > 0 && typeof tx.seasonMember?.createMany === "function") {
      await tx.seasonMember.createMany({
        data: rosterMembers.map((m) => ({
          boardId: board.id,
          seasonId: newSeason.id,
          memberId: m.id,
          displayName: m.name,
          color: m.color,
          status: "active",
        })),
        skipDuplicates: true,
      });
    }

    // Populate awards using either a Season Template Preset or exact clone of latest season
    let awardsCount = 0;
    const previousAwards = latestSeason
      ? await tx.award.findMany({
          where: { boardId: board.id, seasonId: latestSeason.id },
          orderBy: { sortOrder: "asc" },
        })
      : [];

    if (effectivePreset !== "clone") {
      const resolved = resolveSeasonPresetAwards({
        preset: effectivePreset,
        monthlyTemplateKey: params.monthlyTemplateKey,
        customAwards:
          effectivePreset === "full_season"
            ? previousAwards.map((a) => ({
                title: a.title,
                citation: a.citation,
                templateKey: a.templateKey,
                artKey: a.artKey,
              }))
            : undefined,
      });
      if (!resolved.ok) {
        throw new SeasonLifecycleError(400, "INVALID_PRESET", resolved.error);
      }
      if (resolved.awards.length > 0) {
        await tx.award.createMany({
          data: resolved.awards.map((a, idx) => ({
            boardId: board.id,
            seasonId: newSeason.id,
            title: a.title,
            citation: a.citation,
            sortOrder: idx + 1,
            templateKey: a.templateKey || null,
            artKey: a.artKey,
          })),
        });
        awardsCount = resolved.awards.length;
      }
    } else if (copyAwards && previousAwards.length > 0) {
      await tx.award.createMany({
        data: previousAwards.map((a, idx) => ({
          boardId: board.id,
          seasonId: newSeason.id,
          title: a.title,
          citation: a.citation,
          sortOrder: a.sortOrder || idx + 1,
          templateKey: a.templateKey,
          artKey: a.artKey ?? a.sortOrder,
        })),
      });
      awardsCount = previousAwards.length;
    }

    // Optionally clone eligible nominees from previous season (fresh entries with 0 votes/comments)
    let nomineesCount = 0;
    if (copyNominees && latestSeason) {
      const prevEntries = await tx.entry.findMany({
        where: {
          boardId: board.id,
          seasonId: latestSeason.id,
          hiddenAt: null,
        },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      });

      const eligibleEntries = prevEntries
        .filter(
          (e) =>
            (!("hiddenAt" in e) || e.hiddenAt == null) &&
            activeMemberIdSet.has(e.ownerId)
        )
        .slice(0, MAX_SEASON_ENTRIES);

      if (eligibleEntries.length > 0) {
        const entryPayloads = eligibleEntries.map((e) => ({
          boardId: board.id,
          seasonId: newSeason.id,
          scryfallId: e.scryfallId,
          commanderName: e.commanderName,
          imageUrl: e.imageUrl,
          artCropUrl: e.artCropUrl,
          displayImageUrl: e.displayImageUrl ?? null,
          artRefreshedAt: e.artRefreshedAt ?? null,
          setCode: e.setCode,
          colors: Array.isArray(e.colors) ? [...e.colors] : [],
          deckName: e.deckName,
          tagline: e.tagline,
          ownerId: e.ownerId,
          submittedById: activeMemberIdSet.has(e.submittedById)
            ? e.submittedById
            : e.ownerId,
          isDemo: false,
          hiddenAt: null,
        }));

        if (typeof tx.entry?.createMany === "function") {
          await tx.entry.createMany({ data: entryPayloads });
        } else {
          for (const item of entryPayloads) {
            await tx.entry.create({ data: item });
          }
        }
        nomineesCount = entryPayloads.length;
      }
    }

    return {
      season: newSeason,
      rosterCount: rosterMembers.length,
      awardsCount,
      nomineesCount,
      preset: effectivePreset,
      isDefault: board.isDefault,
    };
  });

  if (result.isDefault) {
    invalidateDefaultBoardSeasonCache();
  }

  return {
    season: result.season,
    rosterCount: result.rosterCount,
    awardsCount: result.awardsCount,
    nomineesCount: result.nomineesCount,
    preset: result.preset,
  };
}
