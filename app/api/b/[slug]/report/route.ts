import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { BoardContextNotFoundError, getBoardSeason } from "@/lib/board-context";
import { getPlayerSession } from "@/lib/player-auth";
import { prisma } from "@/lib/prisma";
import {
  RATE_LIMITS,
  buildRateLimitResponse,
  consumeRateLimit,
} from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const reportSchema = z.object({
  targetType: z.enum(["entry", "comment", "member"]),
  targetId: z.string().uuid("Valid target ID required."),
  reason: z
    .string()
    .trim()
    .min(3, "Please provide a brief reason (at least 3 characters).")
    .max(400, "Report reason must be 400 characters or fewer."),
});

function isUniqueConstraintError(err: unknown): boolean {
  return Boolean(err && typeof err === "object" && (err as { code?: unknown }).code === "P2002");
}

/**
 * Player-authenticated idempotent content report endpoint.
 * Permitted in all board/season states (including archived/closed) so safety reports always work.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const ctx = await getBoardSeason(slug);

    const reporterMemberId = await getPlayerSession(ctx.board.id, request);
    if (!reporterMemberId) {
      return NextResponse.json(
        {
          error: "PLAYER_SESSION_REQUIRED",
          message: "Claim your player badge before submitting a report.",
        },
        { status: 401, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const reportLimit = await consumeRateLimit({
      prefix: RATE_LIMITS.reportMember.prefix,
      subject: `${ctx.board.id}:${reporterMemberId}`,
      limit: RATE_LIMITS.reportMember.limit,
      windowMs: RATE_LIMITS.reportMember.windowMs,
    });
    if (!reportLimit.allowed) {
      return buildRateLimitResponse(
        reportLimit.retryAfterSeconds,
        RATE_LIMITS.reportMember.message
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
    }

    const parsed = reportSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid report payload." },
        { status: 400 }
      );
    }

    const { targetType, targetId, reason } = parsed.data;

    // Verify target belongs strictly to this board
    if (targetType === "entry") {
      const entry = await prisma.entry.findUnique({
        where: { id: targetId },
        select: { id: true, boardId: true },
      });
      if (!entry || entry.boardId !== ctx.board.id) {
        return NextResponse.json({ error: "Deck entry not found." }, { status: 404 });
      }
    } else if (targetType === "comment") {
      const comment = await prisma.deckComment.findUnique({
        where: { id: targetId },
        select: { id: true, boardId: true },
      });
      if (!comment || comment.boardId !== ctx.board.id) {
        return NextResponse.json({ error: "Comment not found." }, { status: 404 });
      }
    } else if (targetType === "member") {
      const member = await prisma.member.findUnique({
        where: { id: targetId },
        select: { id: true, boardId: true },
      });
      if (!member || member.boardId !== ctx.board.id) {
        return NextResponse.json({ error: "Player not found." }, { status: 404 });
      }
    }

    const existing = await prisma.contentReport.findUnique({
      where: {
        reporterMemberId_targetType_targetId: {
          reporterMemberId,
          targetType,
          targetId,
        },
      },
    });

    if (existing) {
      return NextResponse.json(
        {
          ok: true,
          alreadyReported: true,
          report: {
            id: existing.id,
            boardId: existing.boardId,
            targetType: existing.targetType,
            targetId: existing.targetId,
            reason: existing.reason,
            status: existing.status,
            createdAt: existing.createdAt.toISOString(),
          },
        },
        { status: 200, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    try {
      const created = await prisma.contentReport.create({
        data: {
          boardId: ctx.board.id,
          reporterMemberId,
          targetType,
          targetId,
          reason,
          status: "open",
        },
      });

      return NextResponse.json(
        {
          ok: true,
          alreadyReported: false,
          report: {
            id: created.id,
            boardId: created.boardId,
            targetType: created.targetType,
            targetId: created.targetId,
            reason: created.reason,
            status: created.status,
            createdAt: created.createdAt.toISOString(),
          },
        },
        { status: 201, headers: { "Cache-Control": "private, no-store" } }
      );
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        const raced = await prisma.contentReport.findUnique({
          where: {
            reporterMemberId_targetType_targetId: {
              reporterMemberId,
              targetType,
              targetId,
            },
          },
        });
        if (raced) {
          return NextResponse.json(
            {
              ok: true,
              alreadyReported: true,
              report: {
                id: raced.id,
                boardId: raced.boardId,
                targetType: raced.targetType,
                targetId: raced.targetId,
                reason: raced.reason,
                status: raced.status,
                createdAt: raced.createdAt.toISOString(),
              },
            },
            { status: 200, headers: { "Cache-Control": "private, no-store" } }
          );
        }
      }
      throw err;
    }
  } catch (err) {
    if (err instanceof BoardContextNotFoundError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 404 });
    }
    console.error("POST /api/b/[slug]/report failed:", err);
    return NextResponse.json(
      { error: "Unable to submit report right now." },
      { status: 500 }
    );
  }
}
