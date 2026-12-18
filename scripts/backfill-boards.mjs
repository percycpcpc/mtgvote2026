import { pathToFileURL } from "node:url";
import { PrismaClient } from "@prisma/client";

export const DEFAULT_OWNER_EMAIL = "owner@jankies.local";
export const DEFAULT_BOARD_SLUG = "2026-jankies";
export const DEFAULT_BOARD_NAME = "The 2026 Jankies";
export const DEFAULT_SEASON_NUMBER = 1;
export const DEFAULT_SEASON_TITLE = "Season 1 · The 2026 Jankies";

export const BUILTIN_TEMPLATE_KEYS_BY_SLOT = Object.freeze({
  1: "saltmine",
  2: "thats-legal",
  3: "all-removal",
  4: "bracket-2",
  5: "21-damage",
  6: "fruitcake",
  7: "mana-screw",
  8: "political",
  9: "one-more-game",
  10: "missed-trigger",
  11: "longest-turn",
});

const TITLE_TEMPLATE_RULES = [
  [/\bsalt\s*mine\b|\bsaltmine\b/i, "saltmine"],
  [/\bthat\s*'?s\s+legal\b|\bthats\s+legal\b/i, "thats-legal"],
  [/\ball\s+removal\b/i, "all-removal"],
  [/\bbracket\s*2\b/i, "bracket-2"],
  [/\b21\s+(?:commander\s+)?damage\b|\bcommander\s+damage\b/i, "21-damage"],
  [/\bfruit\s*cake\b/i, "fruitcake"],
  [/\bmana\s*screw\b/i, "mana-screw"],
  [/\bpolitic(?:al|s)\b/i, "political"],
  [/\bone\s+more\s+game\b/i, "one-more-game"],
  [/\bmissed\s+trigger/i, "missed-trigger"],
  [/\blongest\s+turn\b/i, "longest-turn"],
  // Original seeded award titles
  [/\bgrinch\b|\bstole\s+turn\s*4\b/i, "stole-turn-4"],
  [/\bcardboard\s+overlord\b/i, "cardboard-overlord"],
  [/\bcasual\s*7\b/i, "casual-7"],
  [/\bchristmas\s+tree\b/i, "christmas-tree"],
  [/\bwhose\s+turn\b/i, "whose-turn"],
  [/\bpoverty\s+engine\b/i, "poverty-engine"],
  [/\bthree\s+of\s+those\b/i, "three-of-those"],
  [/\bmost\s+valuable\s+potato\b|\bmvp\b/i, "mvp"],
];

export function slugifyTemplateKey(title) {
  const slug = String(title ?? "")
    .toLowerCase()
    .replace(/['"`]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return slug || null;
}

export function inferAwardTemplateKey(award) {
  const title = String(award?.title ?? "").trim();
  for (const [pattern, key] of TITLE_TEMPLATE_RULES) {
    if (pattern.test(title)) {
      return key;
    }
  }
  const slot = Number(award?.sortOrder);
  if (Number.isInteger(slot) && slot in BUILTIN_TEMPLATE_KEYS_BY_SLOT) {
    return BUILTIN_TEMPLATE_KEYS_BY_SLOT[slot];
  }
  return slugifyTemplateKey(title);
}

class DryRunRollback extends Error {
  constructor(summary) {
    super("DRY_RUN_ROLLBACK");
    this.name = "DryRunRollback";
    this.summary = summary;
  }
}

async function collectScopeCounts(tx) {
  const [
    memberTotal,
    memberNullBoard,
    awardTotal,
    awardNullBoard,
    awardNullSeason,
    entryTotal,
    entryNullBoard,
    entryNullSeason,
    ballotTotal,
    ballotNullBoard,
    ballotNullSeason,
    upvoteTotal,
    upvoteNullBoard,
    upvoteNullSeason,
    commentTotal,
    commentNullBoard,
    commentNullSeason,
    eventTotal,
    eventNullBoard,
    eventNullSeason,
    eventNullAward,
    seasonMemberTotal,
  ] = await Promise.all([
    tx.member.count(),
    tx.member.count({ where: { boardId: null } }),
    tx.award.count(),
    tx.award.count({ where: { boardId: null } }),
    tx.award.count({ where: { seasonId: null } }),
    tx.entry.count(),
    tx.entry.count({ where: { boardId: null } }),
    tx.entry.count({ where: { seasonId: null } }),
    tx.ballot.count(),
    tx.ballot.count({ where: { boardId: null } }),
    tx.ballot.count({ where: { seasonId: null } }),
    tx.upvote.count(),
    tx.upvote.count({ where: { boardId: null } }),
    tx.upvote.count({ where: { seasonId: null } }),
    tx.deckComment.count(),
    tx.deckComment.count({ where: { boardId: null } }),
    tx.deckComment.count({ where: { seasonId: null } }),
    tx.voteEvent.count(),
    tx.voteEvent.count({ where: { boardId: null } }),
    tx.voteEvent.count({ where: { seasonId: null } }),
    tx.voteEvent.count({ where: { awardId: null } }),
    tx.seasonMember.count(),
  ]);

  return {
    member: { total: memberTotal, nullBoardId: memberNullBoard },
    award: { total: awardTotal, nullBoardId: awardNullBoard, nullSeasonId: awardNullSeason },
    entry: { total: entryTotal, nullBoardId: entryNullBoard, nullSeasonId: entryNullSeason },
    ballot: { total: ballotTotal, nullBoardId: ballotNullBoard, nullSeasonId: ballotNullSeason },
    upvote: { total: upvoteTotal, nullBoardId: upvoteNullBoard, nullSeasonId: upvoteNullSeason },
    deckComment: {
      total: commentTotal,
      nullBoardId: commentNullBoard,
      nullSeasonId: commentNullSeason,
    },
    voteEvent: {
      total: eventTotal,
      nullBoardId: eventNullBoard,
      nullSeasonId: eventNullSeason,
      nullAwardId: eventNullAward,
    },
    seasonMember: { total: seasonMemberTotal },
  };
}

function formatCounts(label, counts) {
  return [
    `[backfill] ${label}:`,
    `  Member:       total=${counts.member.total}, nullBoardId=${counts.member.nullBoardId}`,
    `  SeasonMember: total=${counts.seasonMember.total}`,
    `  Award:        total=${counts.award.total}, nullBoardId=${counts.award.nullBoardId}, nullSeasonId=${counts.award.nullSeasonId}`,
    `  Entry:        total=${counts.entry.total}, nullBoardId=${counts.entry.nullBoardId}, nullSeasonId=${counts.entry.nullSeasonId}`,
    `  Ballot:       total=${counts.ballot.total}, nullBoardId=${counts.ballot.nullBoardId}, nullSeasonId=${counts.ballot.nullSeasonId}`,
    `  Upvote:       total=${counts.upvote.total}, nullBoardId=${counts.upvote.nullBoardId}, nullSeasonId=${counts.upvote.nullSeasonId}`,
    `  DeckComment:  total=${counts.deckComment.total}, nullBoardId=${counts.deckComment.nullBoardId}, nullSeasonId=${counts.deckComment.nullSeasonId}`,
    `  VoteEvent:    total=${counts.voteEvent.total}, nullBoardId=${counts.voteEvent.nullBoardId}, nullSeasonId=${counts.voteEvent.nullSeasonId}, nullAwardId=${counts.voteEvent.nullAwardId}`,
  ].join("\n");
}

function assertZeroNullScopes(after) {
  const failures = [];
  if (after.member.nullBoardId > 0) {
    failures.push(`Member has ${after.member.nullBoardId} rows with boardId IS NULL`);
  }
  for (const key of ["award", "entry", "ballot", "upvote", "deckComment", "voteEvent"]) {
    const row = after[key];
    if (row.nullBoardId > 0) {
      failures.push(`${key} has ${row.nullBoardId} rows with boardId IS NULL`);
    }
    if (row.nullSeasonId > 0) {
      failures.push(`${key} has ${row.nullSeasonId} rows with seasonId IS NULL`);
    }
  }
  if (failures.length > 0) {
    throw new Error(`Backfill verification failed: ${failures.join("; ")}`);
  }
}

async function backfillTableScope(modelDelegate, boardId, seasonId) {
  const [boardRes, seasonRes] = await Promise.all([
    modelDelegate.updateMany({
      where: { boardId: null },
      data: { boardId },
    }),
    modelDelegate.updateMany({
      where: { seasonId: null },
      data: { seasonId },
    }),
  ]);
  return { boardUpdated: boardRes.count, seasonUpdated: seasonRes.count };
}

/**
 * @param {{
 *   prisma?: any,
 *   dryRun?: boolean,
 *   ownerEmail?: string,
 *   logger?: Pick<Console, "log" | "warn" | "error">,
 * }} [options]
 */
export async function runBackfill({
  prisma: injectedPrisma,
  dryRun = false,
  ownerEmail = process.env.OWNER_EMAIL || DEFAULT_OWNER_EMAIL,
  logger = console,
} = {}) {
  const ownClient = !injectedPrisma;
  const prisma = injectedPrisma ?? new PrismaClient();
  const normalizedEmail = String(ownerEmail || DEFAULT_OWNER_EMAIL)
    .trim()
    .toLowerCase();
  const isInternalFallbackEmail = normalizedEmail === DEFAULT_OWNER_EMAIL;

  try {
    logger.log(
      `[backfill] Starting multi-tenant backfill (mode=${dryRun ? "DRY-RUN" : "LIVE"}, ownerEmail=${normalizedEmail})...`
    );

    const summary = await prisma.$transaction(
      async (tx) => {
        const before = await collectScopeCounts(tx);
        logger.log(formatCounts("Before", before));

        // 1. Ensure Percy internal owner User exists
        const owner = await tx.user.upsert({
          where: { email: normalizedEmail },
          update: {},
          create: {
            email: normalizedEmail,
            name: isInternalFallbackEmail ? "Percy (Internal Owner)" : "Percy",
          },
        });

        // 2. Upsert Percy's default Board
        const board = await tx.board.upsert({
          where: { slug: DEFAULT_BOARD_SLUG },
          update: {
            isDefault: true,
          },
          create: {
            slug: DEFAULT_BOARD_SLUG,
            name: DEFAULT_BOARD_NAME,
            ownerUserId: owner.id,
            visibility: "unlisted",
            joinMode: "open_claim",
            isDefault: true,
          },
        });

        // 3. Upsert internal active BoardBilling
        const billing = await tx.boardBilling.upsert({
          where: { boardId: board.id },
          update: {},
          create: {
            boardId: board.id,
            source: "internal",
            effectiveStatus: "active",
          },
        });

        // 4. Upsert OPEN Season 1 with openedAt = earliest Entry.createdAt
        const earliestEntry = await tx.entry.findFirst({
          where: {
            OR: [{ boardId: null }, { boardId: board.id }],
          },
          orderBy: { createdAt: "asc" },
          select: { createdAt: true },
        });
        const seasonOpenedAt = earliestEntry?.createdAt ?? new Date();

        const season = await tx.season.upsert({
          where: {
            boardId_number: {
              boardId: board.id,
              number: DEFAULT_SEASON_NUMBER,
            },
          },
          update: {},
          create: {
            boardId: board.id,
            number: DEFAULT_SEASON_NUMBER,
            title: DEFAULT_SEASON_TITLE,
            status: "OPEN",
            openedAt: seasonOpenedAt,
            rulesVersion: 1,
            revision: 1,
          },
        });

        // 5. Backfill Member.boardId (only where null)
        const membersUpdated = await tx.member.updateMany({
          where: { boardId: null },
          data: { boardId: board.id },
        });

        // 6. Populate SeasonMember for every member belonging to the board (idempotent)
        const boardMembers = await tx.member.findMany({
          where: { boardId: board.id },
          select: { id: true, name: true, color: true, createdAt: true },
          orderBy: { createdAt: "asc" },
        });

        let seasonMembersCreated = 0;
        if (boardMembers.length > 0) {
          const smResult = await tx.seasonMember.createMany({
            data: boardMembers.map((m) => ({
              boardId: board.id,
              seasonId: season.id,
              memberId: m.id,
              displayName: m.name,
              color: m.color,
              status: "active",
            })),
            skipDuplicates: true,
          });
          seasonMembersCreated = smResult.count;
        }

        // 7. Backfill Award scope + artKey + templateKey (only where null, scoped to default board/season)
        const awardsRaw = await tx.award.findMany({
          where: {
            OR: [
              { boardId: null },
              { boardId: board.id, seasonId: null },
              { boardId: board.id, seasonId: season.id },
            ],
          },
          select: {
            id: true,
            title: true,
            sortOrder: true,
            boardId: true,
            seasonId: true,
            artKey: true,
            templateKey: true,
          },
          orderBy: { sortOrder: "asc" },
        });

        let awardsUpdated = 0;
        for (const award of awardsRaw) {
          const patch = {};
          if (award.boardId === null) patch.boardId = board.id;
          if (award.seasonId === null) patch.seasonId = season.id;
          if (award.artKey === null) patch.artKey = award.sortOrder;
          if (award.templateKey === null) {
            const inferred = inferAwardTemplateKey(award);
            if (inferred) patch.templateKey = inferred;
          }
          if (Object.keys(patch).length > 0) {
            await tx.award.update({
              where: { id: award.id },
              data: patch,
            });
            awardsUpdated += 1;
          }
        }

        // 8. Backfill seasonal tables (Entry, Ballot, Upvote, DeckComment, VoteEvent) only where null
        const entryUpdates = await backfillTableScope(tx.entry, board.id, season.id);
        const ballotUpdates = await backfillTableScope(tx.ballot, board.id, season.id);
        const upvoteUpdates = await backfillTableScope(tx.upvote, board.id, season.id);
        const commentUpdates = await backfillTableScope(tx.deckComment, board.id, season.id);
        const eventUpdates = await backfillTableScope(tx.voteEvent, board.id, season.id);

        // 9. Backfill VoteEvent.awardId where null and awardTitle unambiguously matches one Season 1 award
        const titleToAwardId = new Map();
        for (const award of awardsRaw) {
          const effectiveBoardId = award.boardId ?? board.id;
          const effectiveSeasonId = award.seasonId ?? season.id;
          if (effectiveBoardId !== board.id || effectiveSeasonId !== season.id) continue;
          const normTitle = award.title.trim().toLowerCase();
          if (!titleToAwardId.has(normTitle)) {
            titleToAwardId.set(normTitle, award.id);
          } else {
            // Mark ambiguous duplicate titles so we never guess
            titleToAwardId.set(normTitle, null);
          }
        }

        const unlinkedEvents = await tx.voteEvent.findMany({
          where: {
            boardId: board.id,
            seasonId: season.id,
            awardId: null,
          },
          select: { awardTitle: true },
        });

        const rawTitlesToResolve = new Set(unlinkedEvents.map((e) => e.awardTitle));
        let eventAwardIdsLinked = 0;
        for (const rawTitle of rawTitlesToResolve) {
          const matchedAwardId = titleToAwardId.get(rawTitle.trim().toLowerCase());
          if (!matchedAwardId) continue;
          const res = await tx.voteEvent.updateMany({
            where: {
              boardId: board.id,
              seasonId: season.id,
              awardId: null,
              awardTitle: rawTitle,
            },
            data: { awardId: matchedAwardId },
          });
          eventAwardIdsLinked += res.count;
        }

        // 10. Verify zero NULL scope columns remain
        const after = await collectScopeCounts(tx);
        logger.log(formatCounts("After", after));
        assertZeroNullScopes(after);

        if (after.seasonMember.total < boardMembers.length) {
          throw new Error(
            `Backfill verification failed: SeasonMember count (${after.seasonMember.total}) < board Member count (${boardMembers.length})`
          );
        }

        const result = {
          dryRun,
          rolledBack: dryRun,
          owner: { id: owner.id, email: owner.email },
          board: { id: board.id, slug: board.slug, name: board.name, isDefault: board.isDefault },
          billing: { source: billing.source, effectiveStatus: billing.effectiveStatus },
          season: {
            id: season.id,
            number: season.number,
            title: season.title,
            status: season.status,
            openedAt: season.openedAt ? season.openedAt.toISOString() : null,
          },
          updated: {
            membersBoardId: membersUpdated.count,
            seasonMembersCreated,
            awardsUpdated,
            entries: entryUpdates,
            ballots: ballotUpdates,
            upvotes: upvoteUpdates,
            deckComments: commentUpdates,
            voteEvents: { ...eventUpdates, awardIdsLinked: eventAwardIdsLinked },
          },
          before,
          after,
        };

        if (dryRun) {
          throw new DryRunRollback(result);
        }

        return result;
      },
      { maxWait: 10_000, timeout: 60_000 }
    );

    logger.log(
      `[backfill] LIVE backfill committed successfully. board=${summary.board.slug} (${summary.board.id}), season=${summary.season.number} (${summary.season.id}).`
    );
    return summary;
  } catch (err) {
    if (err instanceof DryRunRollback) {
      logger.log(
        `[backfill] DRY-RUN complete: transaction rolled back cleanly (0 persisted changes). Verified 0 null boardId/seasonId rows inside transaction.`
      );
      return err.summary;
    }
    throw err;
  } finally {
    if (ownClient) {
      await prisma.$disconnect();
    }
  }
}

const isDirectRun =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const ownerEmailArg = args.find((a) => a.startsWith("--owner-email="));
  const ownerEmail = ownerEmailArg
    ? ownerEmailArg.slice("--owner-email=".length)
    : process.env.OWNER_EMAIL || DEFAULT_OWNER_EMAIL;

  runBackfill({ dryRun, ownerEmail }).catch((err) => {
    console.error("[backfill] Fatal error:", err);
    process.exitCode = 1;
  });
}
