import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { BoardContextNotFoundError } from "@/lib/board-context";
import { getPlayerSession } from "@/lib/player-auth";
import { prisma } from "@/lib/prisma";
import { getAwardResultsData } from "@/lib/queries";
import {
  RATE_LIMITS,
  buildRateLimitResponse,
  consumeRateLimit,
} from "@/lib/rate-limit";
import {
  enforceBoardWriteAccess,
  resolveRequestBoardSeason,
} from "@/lib/request-scope";
import {
  computeBallotTransition,
  detectSelfVote,
  validateBallotRanks,
} from "@/lib/scoring";

export const dynamic = "force-dynamic";

const putBallotSchema = z.object({
  actorId: z.string().uuid("Invalid voter profile ID.").optional(),
  ranks: z.object({
    "1": z.string().uuid().nullable(),
    "2": z.string().uuid().nullable(),
    "3": z.string().uuid().nullable(),
  }),
});

const deleteBallotSchema = z.object({
  actorId: z.string().uuid("Invalid voter profile ID.").optional(),
  includeUpvotes: z.boolean().optional().default(false),
});

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ awardId: string }> }
) {
  try {
    const { awardId } = await context.params;
    const ctx = await resolveRequestBoardSeason(request, { bypassCache: true });

    const writeError = enforceBoardWriteAccess(ctx);
    if (writeError) return writeError;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
    }

    const parsed = putBallotSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid ballot submission." },
        { status: 400 }
      );
    }

    const { actorId: claimedActorId, ranks } = parsed.data;
    const validation = validateBallotRanks(ranks);
    if (!validation.ok) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const sessionMemberId = await getPlayerSession(ctx?.board.id ?? "default", request);
    if (!sessionMemberId) {
      return NextResponse.json(
        {
          error: "PLAYER_SESSION_REQUIRED",
          message: "Claim your player badge before sealing a ballot.",
        },
        { status: 401 }
      );
    }
    if (claimedActorId && claimedActorId !== sessionMemberId) {
      return NextResponse.json(
        {
          error: "FORBIDDEN_ACTOR_MISMATCH",
          message: "Submitted actor identity does not match your active player session.",
        },
        { status: 403 }
      );
    }

    const actorId = sessionMemberId;
    const scope = ctx ? { boardId: ctx.board.id, seasonId: ctx.season.id } : null;

    const voteLimit = await consumeRateLimit({
      prefix: RATE_LIMITS.voteMember.prefix,
      subject: `${scope?.boardId ?? "default"}:${actorId}`,
      limit: RATE_LIMITS.voteMember.limit,
      windowMs: RATE_LIMITS.voteMember.windowMs,
    });
    if (!voteLimit.allowed) {
      return buildRateLimitResponse(
        voteLimit.retryAfterSeconds,
        RATE_LIMITS.voteMember.message
      );
    }

    const txResult = await prisma.$transaction(async (tx) => {
      const [award, actor] = await Promise.all([
        tx.award.findUnique({ where: { id: awardId } }),
        tx.member.findUnique({ where: { id: actorId } }),
      ]);

      if (!award) {
        return { error: "Award category not found.", status: 404 as const };
      }
      if (
        scope &&
        (award.boardId !== scope.boardId || award.seasonId !== scope.seasonId)
      ) {
        return { error: "Award category not found.", status: 404 as const };
      }
      if (!actor) {
        return { error: "Guest profile not found.", status: 404 as const };
      }
      if (scope && actor.boardId && actor.boardId !== scope.boardId) {
        return { error: "Guest profile does not belong to this board.", status: 403 as const };
      }

      const previousBallots = await tx.ballot.findMany({
        where: {
          awardId,
          memberId: actorId,
          ...(scope ? { boardId: scope.boardId, seasonId: scope.seasonId } : {}),
        },
      });

      const relevantEntryIds = Array.from(
        new Set([
          ...validation.rankedEntryIds,
          ...previousBallots.map((b) => b.entryId),
        ])
      );

      const entries =
        relevantEntryIds.length > 0
          ? await tx.entry.findMany({
              where: {
                id: { in: relevantEntryIds },
                ...(scope ? { boardId: scope.boardId, seasonId: scope.seasonId } : {}),
              },
            })
          : [];

      const entryMap = new Map(entries.map((e) => [e.id, e]));
      for (const id of validation.rankedEntryIds) {
        const entry = entryMap.get(id);
        if (
          !entry ||
          entry.hiddenAt != null ||
          (scope &&
            (entry.boardId !== scope.boardId || entry.seasonId !== scope.seasonId))
        ) {
          return {
            error: "One of the selected nominees does not belong to this season or has been hidden.",
            status: 400 as const,
          };
        }
      }

      const plan = computeBallotTransition(previousBallots, validation.normalized);

      const awardScope = {
        ...(scope?.boardId ?? award.boardId
          ? { boardId: scope?.boardId ?? award.boardId }
          : {}),
        ...(scope?.seasonId ?? award.seasonId
          ? { seasonId: scope?.seasonId ?? award.seasonId }
          : {}),
      };

      // Replace voter's Top 3 for this award atomically
      await tx.ballot.deleteMany({
        where: {
          awardId,
          memberId: actorId,
          ...(scope ? { boardId: scope.boardId, seasonId: scope.seasonId } : {}),
        },
      });

      if (plan.toInsert.length > 0) {
        await tx.ballot.createMany({
          data: plan.toInsert.map((item) => ({
            ...awardScope,
            awardId,
            memberId: actorId,
            entryId: item.entryId,
            rank: item.rank,
          })),
        });
      }

      // Ranking an already-upvoted entry automatically removes the upvote
      let removedUpvotesCount = 0;
      if (plan.entryIdsToRemoveUpvotes.length > 0) {
        const deletedUpvotes = await tx.upvote.deleteMany({
          where: {
            awardId,
            memberId: actorId,
            entryId: { in: plan.entryIdsToRemoveUpvotes },
            ...(scope ? { boardId: scope.boardId, seasonId: scope.seasonId } : {}),
          },
        });
        removedUpvotesCount = deletedUpvotes.count;
      }

      // Log VoteEvents for changes
      if (plan.events.length > 0) {
        await tx.voteEvent.createMany({
          data: plan.events.map((ev) => {
            const entry = entryMap.get(ev.entryId);
            return {
              ...awardScope,
              awardId: award.id,
              memberId: actor.id,
              memberName: actor.name,
              memberColor: actor.color,
              awardTitle: award.title,
              commanderName: entry?.deckName || entry?.commanderName || "Unknown Deck",
              action: ev.action,
            };
          }),
        });
      }

      if (scope && typeof tx.season?.update === "function") {
        await tx.season.update({
          where: { id: scope.seasonId },
          data: { revision: { increment: 1 } },
        });
      }

      const newlyRankedEntries = plan.events
        .filter((e) => e.action !== "unrank")
        .map((e) => e.entryId);

      const selfVoted = detectSelfVote(
        entries,
        newlyRankedEntries.length > 0 ? newlyRankedEntries : validation.rankedEntryIds,
        actorId
      );

      return {
        ok: true as const,
        selfVoted,
        removedUpvotesCount,
        isAmendment: plan.isAmendment,
        isClear: plan.isClear,
      };
    });

    if ("error" in txResult) {
      return NextResponse.json(
        { error: txResult.error },
        { status: txResult.status }
      );
    }

    const results = await getAwardResultsData(awardId, actorId, scope ?? undefined, ctx);
    return NextResponse.json(
      {
        ...results,
        selfVoted: txResult.selfVoted,
        removedUpvotesCount: txResult.removedUpvotesCount,
        isAmendment: txResult.isAmendment,
        isClear: txResult.isClear,
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    if (err instanceof BoardContextNotFoundError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 404 });
    }
    console.error("PUT /api/awards/[awardId]/ballot failed:", err);
    return NextResponse.json(
      { error: "The teleprompter caught fire while sealing your ballot. Please retry." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ awardId: string }> }
) {
  try {
    const { awardId } = await context.params;
    const ctx = await resolveRequestBoardSeason(request, { bypassCache: true });

    const writeError = enforceBoardWriteAccess(ctx);
    if (writeError) return writeError;

    let body: unknown = {};
    try {
      const text = await request.text();
      if (text.trim().length > 0) {
        body = JSON.parse(text);
      }
    } catch {
      return NextResponse.json(
        { error: "Invalid ballot withdrawal payload." },
        { status: 400 }
      );
    }

    const parsed = deleteBallotSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Invalid ballot withdrawal request.",
        },
        { status: 400 }
      );
    }

    const { actorId: claimedActorId, includeUpvotes } = parsed.data;

    const sessionMemberId = await getPlayerSession(ctx?.board.id ?? "default", request);
    if (!sessionMemberId) {
      return NextResponse.json(
        {
          error: "PLAYER_SESSION_REQUIRED",
          message: "Claim your player badge before unsealing a ballot.",
        },
        { status: 401 }
      );
    }
    if (claimedActorId && claimedActorId !== sessionMemberId) {
      return NextResponse.json(
        {
          error: "FORBIDDEN_ACTOR_MISMATCH",
          message: "Submitted actor identity does not match your active player session.",
        },
        { status: 403 }
      );
    }

    const actorId = sessionMemberId;
    const scope = ctx ? { boardId: ctx.board.id, seasonId: ctx.season.id } : null;

    const voteLimit = await consumeRateLimit({
      prefix: RATE_LIMITS.voteMember.prefix,
      subject: `${scope?.boardId ?? "default"}:${actorId}`,
      limit: RATE_LIMITS.voteMember.limit,
      windowMs: RATE_LIMITS.voteMember.windowMs,
    });
    if (!voteLimit.allowed) {
      return buildRateLimitResponse(
        voteLimit.retryAfterSeconds,
        RATE_LIMITS.voteMember.message
      );
    }

    const txResult = await prisma.$transaction(async (tx) => {
      const [award, actor] = await Promise.all([
        tx.award.findUnique({ where: { id: awardId } }),
        tx.member.findUnique({ where: { id: actorId } }),
      ]);

      if (!award) {
        return { error: "Award category not found.", status: 404 as const };
      }
      if (
        scope &&
        (award.boardId !== scope.boardId || award.seasonId !== scope.seasonId)
      ) {
        return { error: "Award category not found.", status: 404 as const };
      }
      if (!actor) {
        return { error: "Guest profile not found.", status: 404 as const };
      }
      if (scope && actor.boardId && actor.boardId !== scope.boardId) {
        return { error: "Guest profile does not belong to this board.", status: 403 as const };
      }

      const [existingBallots, existingUpvotes] = await Promise.all([
        tx.ballot.findMany({
          where: {
            awardId,
            memberId: actorId,
            ...(scope ? { boardId: scope.boardId, seasonId: scope.seasonId } : {}),
          },
        }),
        tx.upvote.findMany({
          where: {
            awardId,
            memberId: actorId,
            ...(scope ? { boardId: scope.boardId, seasonId: scope.seasonId } : {}),
          },
        }),
      ]);

      const upvotesToRemove = includeUpvotes ? existingUpvotes : [];
      const relevantEntryIds = Array.from(
        new Set([
          ...existingBallots.map((b) => b.entryId),
          ...upvotesToRemove.map((u) => u.entryId),
        ])
      );

      const entries =
        relevantEntryIds.length > 0
          ? await tx.entry.findMany({
              where: { id: { in: relevantEntryIds } },
            })
          : [];
      const entryMap = new Map(entries.map((e) => [e.id, e]));

      const deletedBallots = await tx.ballot.deleteMany({
        where: {
          awardId,
          memberId: actorId,
          ...(scope ? { boardId: scope.boardId, seasonId: scope.seasonId } : {}),
        },
      });

      let removedUpvotes = 0;
      if (includeUpvotes) {
        const deletedUpvotes = await tx.upvote.deleteMany({
          where: {
            awardId,
            memberId: actorId,
            ...(scope ? { boardId: scope.boardId, seasonId: scope.seasonId } : {}),
          },
        });
        removedUpvotes = deletedUpvotes.count;
      }

      const awardScope = {
        ...(scope?.boardId ?? award.boardId
          ? { boardId: scope?.boardId ?? award.boardId }
          : {}),
        ...(scope?.seasonId ?? award.seasonId
          ? { seasonId: scope?.seasonId ?? award.seasonId }
          : {}),
      };

      const eventsToCreate = [
        ...existingBallots.map((b) => {
          const entry = entryMap.get(b.entryId);
          return {
            ...awardScope,
            awardId: award.id,
            memberId: actor.id,
            memberName: actor.name,
            memberColor: actor.color,
            awardTitle: award.title,
            commanderName:
              entry?.deckName || entry?.commanderName || "Unknown Deck",
            action: "unseal",
          };
        }),
        ...upvotesToRemove.map((u) => {
          const entry = entryMap.get(u.entryId);
          return {
            ...awardScope,
            awardId: award.id,
            memberId: actor.id,
            memberName: actor.name,
            memberColor: actor.color,
            awardTitle: award.title,
            commanderName:
              entry?.deckName || entry?.commanderName || "Unknown Deck",
            action: "remove_upvote",
          };
        }),
      ];

      if (eventsToCreate.length > 0) {
        await tx.voteEvent.createMany({ data: eventsToCreate });
      }

      if (scope && typeof tx.season?.update === "function") {
        await tx.season.update({
          where: { id: scope.seasonId },
          data: { revision: { increment: 1 } },
        });
      }

      return {
        ok: true as const,
        removedBallots: deletedBallots.count,
        removedUpvotes,
      };
    });

    if ("error" in txResult) {
      return NextResponse.json(
        { error: txResult.error },
        { status: txResult.status }
      );
    }

    const results = await getAwardResultsData(awardId, actorId, scope ?? undefined, ctx);
    if (!results) {
      return NextResponse.json(
        { error: "Award category not found." },
        { status: 404 }
      );
    }

    return NextResponse.json(
      {
        ...results,
        unsealed: true,
        removedBallots: txResult.removedBallots,
        removedUpvotes: txResult.removedUpvotes,
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    if (err instanceof BoardContextNotFoundError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 404 });
    }
    console.error("DELETE /api/awards/[awardId]/ballot failed:", err);
    return NextResponse.json(
      {
        error:
          "The teleprompter caught fire while unsealing your ballot. Please retry.",
      },
      { status: 500 }
    );
  }
}
