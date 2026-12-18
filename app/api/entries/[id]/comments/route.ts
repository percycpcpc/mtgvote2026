import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { BoardContextNotFoundError } from "@/lib/board-context";
import {
  canDeleteDeckComment,
  createDeckCommentSchema,
  DECK_COMMENT_DUPLICATE_WINDOW_MS,
  deleteDeckCommentSchema,
  serializeDeckComment,
} from "@/lib/comments";
import { getPlayerSession } from "@/lib/player-auth";
import { prisma } from "@/lib/prisma";
import {
  RATE_LIMITS,
  buildRateLimitResponse,
  consumeRateLimit,
} from "@/lib/rate-limit";
import {
  enforceBoardWriteAccess,
  resolveRequestBoardSeason,
} from "@/lib/request-scope";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: entryId } = await context.params;
    const ctx = await resolveRequestBoardSeason(request);
    const scope = ctx ? { boardId: ctx.board.id, seasonId: ctx.season.id } : null;

    const entry = await prisma.entry.findUnique({
      where: { id: entryId },
      select: { id: true, boardId: true, seasonId: true, hiddenAt: true },
    });

    if (
      !entry ||
      (scope &&
        (entry.boardId !== scope.boardId || entry.seasonId !== scope.seasonId))
    ) {
      return NextResponse.json({ error: "Deck entry not found." }, { status: 404 });
    }

    const targetBoardId = scope?.boardId ?? entry.boardId ?? undefined;
    const isAdmin = await isAdminAuthenticated(targetBoardId);
    if (entry.hiddenAt != null && !isAdmin) {
      return NextResponse.json({ error: "Deck entry not found." }, { status: 404 });
    }

    const rows = await prisma.deckComment.findMany({
      where: {
        entryId,
        ...(scope ? { boardId: scope.boardId, seasonId: scope.seasonId } : {}),
      },
      include: {
        author: {
          select: {
            id: true,
            name: true,
            color: true,
          },
        },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });

    return NextResponse.json(
      {
        comments: rows.map((row) => serializeDeckComment(row, { isAdmin })),
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    if (err instanceof BoardContextNotFoundError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 404 });
    }
    console.error("GET /api/entries/[id]/comments failed:", err);
    return NextResponse.json(
      { error: "Could not load table talk for this deck." },
      { status: 500 }
    );
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: entryId } = await context.params;
    const ctx = await resolveRequestBoardSeason(request, { bypassCache: true });

    const writeError = enforceBoardWriteAccess(ctx);
    if (writeError) return writeError;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
    }

    const parsed = createDeckCommentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid comment submission." },
        { status: 400 }
      );
    }

    const { actorId: claimedActorId, kind, isAnonymous, content } = parsed.data;
    const sessionMemberId = await getPlayerSession(ctx?.board.id ?? "default", request);
    if (!sessionMemberId) {
      return NextResponse.json(
        {
          error: "PLAYER_SESSION_REQUIRED",
          message: "Claim your player badge before posting Table Talk.",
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

    const commentLimit = await consumeRateLimit({
      prefix: RATE_LIMITS.commentMember.prefix,
      subject: `${scope?.boardId ?? "default"}:${actorId}`,
      limit: RATE_LIMITS.commentMember.limit,
      windowMs: RATE_LIMITS.commentMember.windowMs,
    });
    if (!commentLimit.allowed) {
      return buildRateLimitResponse(
        commentLimit.retryAfterSeconds,
        RATE_LIMITS.commentMember.message
      );
    }

    const [entry, actor] = await Promise.all([
      prisma.entry.findUnique({
        where: { id: entryId },
        select: { id: true, boardId: true, seasonId: true, hiddenAt: true },
      }),
      prisma.member.findUnique({
        where: { id: actorId },
        select: { id: true, boardId: true, name: true, color: true },
      }),
    ]);

    if (
      !entry ||
      entry.hiddenAt != null ||
      (scope &&
        (entry.boardId !== scope.boardId || entry.seasonId !== scope.seasonId))
    ) {
      return NextResponse.json({ error: "Deck entry not found." }, { status: 404 });
    }

    if (!actor || (scope && actor.boardId && actor.boardId !== scope.boardId)) {
      return NextResponse.json(
        { error: "Your player badge could not be found on this board." },
        { status: 403 }
      );
    }

    const duplicateCutoff = new Date(Date.now() - DECK_COMMENT_DUPLICATE_WINDOW_MS);
    const duplicate = await prisma.deckComment.findFirst({
      where: {
        entryId,
        authorId: actor.id,
        content,
        ...(scope ? { boardId: scope.boardId, seasonId: scope.seasonId } : {}),
        createdAt: { gte: duplicateCutoff },
      },
      select: { id: true },
    });

    if (duplicate) {
      return NextResponse.json(
        { error: "You already posted that exact note a moment ago." },
        { status: 409 }
      );
    }

    // Intentionally do NOT write a VoteEvent so anonymous (or casual) comments never leak activity
    const created = await prisma.deckComment.create({
      data: {
        ...(scope?.boardId ?? entry.boardId
          ? { boardId: scope?.boardId ?? entry.boardId }
          : {}),
        ...(scope?.seasonId ?? entry.seasonId
          ? { seasonId: scope?.seasonId ?? entry.seasonId }
          : {}),
        entryId,
        authorId: actor.id,
        kind,
        isAnonymous,
        content,
      },
      include: {
        author: {
          select: {
            id: true,
            name: true,
            color: true,
          },
        },
      },
    });

    return NextResponse.json(
      { comment: serializeDeckComment(created, { isAdmin: false }) },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof BoardContextNotFoundError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 404 });
    }
    console.error("POST /api/entries/[id]/comments failed:", err);
    return NextResponse.json(
      { error: "Could not save your table talk note. Please retry." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: entryId } = await context.params;
    const ctx = await resolveRequestBoardSeason(request, { bypassCache: true });

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
    }

    const parsed = deleteDeckCommentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid delete payload." },
        { status: 400 }
      );
    }

    const { commentId, actorId: claimedActorId } = parsed.data;
    const scope = ctx ? { boardId: ctx.board.id, seasonId: ctx.season.id } : null;

    const existing = await prisma.deckComment.findUnique({ where: { id: commentId } });
    if (
      !existing ||
      existing.entryId !== entryId ||
      (scope &&
        (existing.boardId !== scope.boardId || existing.seasonId !== scope.seasonId))
    ) {
      return NextResponse.json({ error: "Comment not found." }, { status: 404 });
    }

    const targetBoardId = scope?.boardId ?? existing.boardId ?? undefined;
    const [isAdmin, sessionMemberId] = await Promise.all([
      isAdminAuthenticated(targetBoardId),
      targetBoardId ? getPlayerSession(targetBoardId, request) : Promise.resolve(null),
    ]);

    // Safety moderation by host/admin is permitted in every state; player deletes obey write access
    if (!isAdmin) {
      const writeError = enforceBoardWriteAccess(ctx);
      if (writeError) return writeError;
      if (claimedActorId && claimedActorId !== sessionMemberId) {
        return NextResponse.json(
          { error: "FORBIDDEN_ACTOR_MISMATCH" },
          { status: 403 }
        );
      }
    }

    if (
      !canDeleteDeckComment({
        commentAuthorId: existing.authorId,
        actorId: sessionMemberId,
        isAdmin,
      })
    ) {
      return NextResponse.json(
        { error: "Only the author or the board host may delete this note." },
        { status: 403 }
      );
    }

    await prisma.deckComment.delete({ where: { id: commentId } });
    return NextResponse.json({ deleted: true, id: commentId });
  } catch (err) {
    if (err instanceof BoardContextNotFoundError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 404 });
    }
    console.error("DELETE /api/entries/[id]/comments failed:", err);
    return NextResponse.json(
      { error: "Unable to delete comment." },
      { status: 500 }
    );
  }
}
