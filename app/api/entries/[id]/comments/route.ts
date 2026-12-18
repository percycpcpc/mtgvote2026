import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import {
  canDeleteDeckComment,
  createDeckCommentSchema,
  DECK_COMMENT_DUPLICATE_WINDOW_MS,
  deleteDeckCommentSchema,
  serializeDeckComment,
} from "@/lib/comments";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: entryId } = await context.params;
    const entry = await prisma.entry.findUnique({
      where: { id: entryId },
      select: { id: true },
    });

    if (!entry) {
      return NextResponse.json({ error: "Deck entry not found." }, { status: 404 });
    }

    const [rows, isAdmin] = await Promise.all([
      prisma.deckComment.findMany({
        where: { entryId },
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
      }),
      isAdminAuthenticated(),
    ]);

    return NextResponse.json({
      comments: rows.map((row) => serializeDeckComment(row, { isAdmin })),
    });
  } catch (err) {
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

    const { actorId, kind, isAnonymous, content } = parsed.data;

    const [entry, actor] = await Promise.all([
      prisma.entry.findUnique({
        where: { id: entryId },
        select: { id: true, boardId: true, seasonId: true },
      }),
      prisma.member.findUnique({
        where: { id: actorId },
        select: { id: true, name: true, color: true },
      }),
    ]);

    if (!entry) {
      return NextResponse.json({ error: "Deck entry not found." }, { status: 404 });
    }

    if (!actor) {
      return NextResponse.json(
        { error: "Your guest badge could not be found. Pick your name again." },
        { status: 400 }
      );
    }

    const duplicateCutoff = new Date(Date.now() - DECK_COMMENT_DUPLICATE_WINDOW_MS);
    const duplicate = await prisma.deckComment.findFirst({
      where: {
        entryId,
        authorId: actor.id,
        content,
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
        ...(entry.boardId ? { boardId: entry.boardId } : {}),
        ...(entry.seasonId ? { seasonId: entry.seasonId } : {}),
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

    const { commentId, actorId } = parsed.data;

    const [existing, isAdmin] = await Promise.all([
      prisma.deckComment.findUnique({ where: { id: commentId } }),
      isAdminAuthenticated(),
    ]);

    if (!existing || existing.entryId !== entryId) {
      return NextResponse.json({ error: "Comment not found." }, { status: 404 });
    }

    if (
      !canDeleteDeckComment({
        commentAuthorId: existing.authorId,
        actorId,
        isAdmin,
      })
    ) {
      return NextResponse.json(
        { error: "Only the author or the Committee may delete this note." },
        { status: 403 }
      );
    }

    await prisma.deckComment.delete({ where: { id: commentId } });
    return NextResponse.json({ deleted: true, id: commentId });
  } catch (err) {
    console.error("DELETE /api/entries/[id]/comments failed:", err);
    return NextResponse.json(
      { error: "Unable to delete comment." },
      { status: 500 }
    );
  }
}
