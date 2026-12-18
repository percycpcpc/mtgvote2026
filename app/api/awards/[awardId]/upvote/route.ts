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
import { canUpvoteEntry } from "@/lib/scoring";

export const dynamic = "force-dynamic";

const upvoteSchema = z.object({
  actorId: z.string().uuid("Invalid voter profile ID.").optional(),
  entryId: z.string().uuid("Valid nominee entry required."),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ awardId: string }> }
) {
  try {
    const { awardId } = await context.params;
    const ctx = await resolveRequestBoardSeason(request, { bypassCache: true });

    const writeError = enforceBoardWriteAccess(ctx);
    if (writeError) return writeError;

    const body = await request.json();
    const parsed = upvoteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid upvote payload." },
        { status: 400 }
      );
    }

    const { actorId: claimedActorId, entryId } = parsed.data;
    const sessionMemberId = await getPlayerSession(ctx?.board.id ?? "default", request);
    if (!sessionMemberId) {
      return NextResponse.json(
        {
          error: "PLAYER_SESSION_REQUIRED",
          message: "Claim your player badge before adding Table Salt.",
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
      const [award, actor, entry] = await Promise.all([
        tx.award.findUnique({ where: { id: awardId } }),
        tx.member.findUnique({ where: { id: actorId } }),
        tx.entry.findUnique({ where: { id: entryId } }),
      ]);

      if (!award || (scope && (award.boardId !== scope.boardId || award.seasonId !== scope.seasonId))) {
        return { error: "Award category not found.", status: 404 as const };
      }
      if (!actor) return { error: "Guest profile not found.", status: 404 as const };
      if (scope && actor.boardId && actor.boardId !== scope.boardId) {
        return { error: "Guest profile does not belong to this board.", status: 403 as const };
      }
      if (
        !entry ||
        entry.hiddenAt != null ||
        (scope && (entry.boardId !== scope.boardId || entry.seasonId !== scope.seasonId))
      ) {
        return { error: "Nominee entry not found.", status: 404 as const };
      }

      const voterBallots = await tx.ballot.findMany({
        where: {
          awardId,
          memberId: actorId,
          ...(scope ? { boardId: scope.boardId, seasonId: scope.seasonId } : {}),
        },
        select: { entryId: true },
      });

      const guard = canUpvoteEntry(
        entryId,
        voterBallots.map((b) => b.entryId)
      );
      if (!guard.allowed) {
        return { error: guard.error, status: guard.status };
      }

      const existing = await tx.upvote.findUnique({
        where: {
          awardId_entryId_memberId: {
            awardId,
            entryId,
            memberId: actorId,
          },
        },
      });

      const awardScope = {
        ...(scope?.boardId ?? award.boardId
          ? { boardId: scope?.boardId ?? award.boardId }
          : {}),
        ...(scope?.seasonId ?? award.seasonId
          ? { seasonId: scope?.seasonId ?? award.seasonId }
          : {}),
      };

      if (!existing) {
        await tx.upvote.create({
          data: { ...awardScope, awardId, entryId, memberId: actorId },
        });
        await tx.voteEvent.create({
          data: {
            ...awardScope,
            awardId: award.id,
            memberId: actor.id,
            memberName: actor.name,
            memberColor: actor.color,
            awardTitle: award.title,
            commanderName: entry.deckName || entry.commanderName,
            action: "upvote",
          },
        });
        if (scope && typeof tx.season?.update === "function") {
          await tx.season.update({
            where: { id: scope.seasonId },
            data: { revision: { increment: 1 } },
          });
        }
      }

      return {
        ok: true as const,
        selfVoted: entry.ownerId === actorId,
        newlyCreated: !existing,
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
        upvoted: true,
        selfVoted: txResult.selfVoted,
        newlyCreated: txResult.newlyCreated,
        ...results,
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    if (err instanceof BoardContextNotFoundError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 404 });
    }
    console.error("POST /api/awards/[awardId]/upvote failed:", err);
    return NextResponse.json(
      { error: "Unable to record your upvote." },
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

    let payload: unknown = {
      actorId: request.nextUrl.searchParams.get("actorId") ?? undefined,
      entryId: request.nextUrl.searchParams.get("entryId"),
    };

    try {
      const text = await request.text();
      if (text) {
        payload = JSON.parse(text);
      }
    } catch {
      // use query params fallback
    }

    const parsed = upvoteSchema.safeParse(payload);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid upvote removal payload." },
        { status: 400 }
      );
    }

    const { actorId: claimedActorId, entryId } = parsed.data;
    const sessionMemberId = await getPlayerSession(ctx?.board.id ?? "default", request);
    if (!sessionMemberId) {
      return NextResponse.json(
        {
          error: "PLAYER_SESSION_REQUIRED",
          message: "Claim your player badge before updating Table Salt.",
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
      const [award, actor, entry] = await Promise.all([
        tx.award.findUnique({ where: { id: awardId } }),
        tx.member.findUnique({ where: { id: actorId } }),
        tx.entry.findUnique({ where: { id: entryId } }),
      ]);

      if (!award || (scope && (award.boardId !== scope.boardId || award.seasonId !== scope.seasonId))) {
        return { error: "Award category not found.", status: 404 as const };
      }
      if (!actor) return { error: "Guest profile not found.", status: 404 as const };
      if (scope && actor.boardId && actor.boardId !== scope.boardId) {
        return { error: "Guest profile does not belong to this board.", status: 403 as const };
      }

      const deleted = await tx.upvote.deleteMany({
        where: {
          awardId,
          entryId,
          memberId: actorId,
          ...(scope ? { boardId: scope.boardId, seasonId: scope.seasonId } : {}),
        },
      });

      if (deleted.count > 0 && entry) {
        const awardScope = {
          ...(scope?.boardId ?? award.boardId
            ? { boardId: scope?.boardId ?? award.boardId }
            : {}),
          ...(scope?.seasonId ?? award.seasonId
            ? { seasonId: scope?.seasonId ?? award.seasonId }
            : {}),
        };
        await tx.voteEvent.create({
          data: {
            ...awardScope,
            awardId: award.id,
            memberId: actor.id,
            memberName: actor.name,
            memberColor: actor.color,
            awardTitle: award.title,
            commanderName: entry.deckName || entry.commanderName,
            action: "remove_upvote",
          },
        });
        if (scope && typeof tx.season?.update === "function") {
          await tx.season.update({
            where: { id: scope.seasonId },
            data: { revision: { increment: 1 } },
          });
        }
      }

      return { ok: true as const };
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
        upvoted: false,
        ...results,
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    if (err instanceof BoardContextNotFoundError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 404 });
    }
    console.error("DELETE /api/awards/[awardId]/upvote failed:", err);
    return NextResponse.json(
      { error: "Unable to withdraw your upvote." },
      { status: 500 }
    );
  }
}
