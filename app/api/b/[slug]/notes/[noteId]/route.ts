import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { BoardContextNotFoundError, getBoardSeason } from "@/lib/board-context";
import {
  canDeleteBoardNote,
  canPinBoardNote,
  canWriteBoardNotebook,
  serializeBoardNote,
  type BoardNoteActor,
} from "@/lib/board-notes";
import { getHostSession } from "@/lib/host-auth";
import { getPlayerSession } from "@/lib/player-auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const patchNoteSchema = z.object({
  isPinned: z.boolean(),
});

const noteInclude = {
  authorUser: { select: { id: true, name: true } },
  authorMember: { select: { id: true, name: true, color: true } },
  entry: {
    select: {
      id: true,
      commanderName: true,
      deckName: true,
      hiddenAt: true,
      owner: { select: { name: true } },
    },
  },
  season: { select: { id: true, number: true, title: true } },
} as const;

async function resolveBoardNoteActor(
  board: { id: string; ownerUserId: string },
  request: NextRequest
): Promise<BoardNoteActor> {
  const [hostSession, playerMemberId] = await Promise.all([
    getHostSession(request),
    getPlayerSession(board.id, request),
  ]);

  const isHost = Boolean(hostSession && hostSession.user.id === board.ownerUserId);
  return {
    isHost,
    hostUserId: isHost ? hostSession!.user.id : null,
    playerMemberId,
  };
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ slug: string; noteId: string }> }
) {
  try {
    const { slug, noteId } = await context.params;
    const ctx = await getBoardSeason(slug);
    const actor = await resolveBoardNoteActor(ctx.board, request);

    if (!actor.isHost && !actor.playerMemberId) {
      return NextResponse.json(
        { error: "AUTH_REQUIRED", message: "Sign in required." },
        { status: 401, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    if (!canPinBoardNote(actor)) {
      return NextResponse.json(
        {
          error: "FORBIDDEN",
          message: "Only the board host can pin or unpin Roast Notebook notes.",
        },
        { status: 403, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const writeCheck = canWriteBoardNotebook(ctx.board);
    if (!writeCheck.allowed) {
      return NextResponse.json(
        {
          error: writeCheck.reason ?? "BOARD_READ_ONLY",
          message: "This board is currently a read-only archive.",
        },
        { status: 403, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
    }

    const parsed = patchNoteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid pin payload." },
        { status: 400 }
      );
    }

    const existing = await prisma.boardNote.findUnique({
      where: { id: noteId },
      select: { id: true, boardId: true },
    });
    if (!existing || existing.boardId !== ctx.board.id) {
      return NextResponse.json({ error: "Note not found." }, { status: 404 });
    }

    const updated = await prisma.boardNote.update({
      where: { id: existing.id },
      data: { isPinned: parsed.data.isPinned },
      include: noteInclude,
    });

    return NextResponse.json(
      { note: serializeBoardNote(updated, actor) },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    if (err instanceof BoardContextNotFoundError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 404 });
    }
    console.error("PATCH /api/b/[slug]/notes/[noteId] failed:", err);
    return NextResponse.json(
      { error: "Unable to update Roast Notebook note." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ slug: string; noteId: string }> }
) {
  try {
    const { slug, noteId } = await context.params;
    const ctx = await getBoardSeason(slug);
    const actor = await resolveBoardNoteActor(ctx.board, request);

    if (!actor.isHost && !actor.playerMemberId) {
      return NextResponse.json(
        { error: "AUTH_REQUIRED", message: "Sign in required." },
        { status: 401, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const existing = await prisma.boardNote.findUnique({
      where: { id: noteId },
      select: {
        id: true,
        boardId: true,
        authorMemberId: true,
        authorUserId: true,
      },
    });
    if (!existing || existing.boardId !== ctx.board.id) {
      return NextResponse.json({ error: "Note not found." }, { status: 404 });
    }

    if (!canDeleteBoardNote(existing, actor)) {
      return NextResponse.json(
        {
          error: "FORBIDDEN",
          message: "You can only delete your own Roast Notebook notes.",
        },
        { status: 403, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    // Host moderation deletes remain allowed even on archived boards; player deletes require board write access
    if (!actor.isHost) {
      const writeCheck = canWriteBoardNotebook(ctx.board);
      if (!writeCheck.allowed) {
        return NextResponse.json(
          {
            error: writeCheck.reason ?? "BOARD_READ_ONLY",
            message: "This board is currently a read-only archive.",
          },
          { status: 403, headers: { "Cache-Control": "private, no-store" } }
        );
      }
    }

    await prisma.boardNote.delete({ where: { id: existing.id } });

    return NextResponse.json(
      { ok: true, deletedId: existing.id },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    if (err instanceof BoardContextNotFoundError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 404 });
    }
    console.error("DELETE /api/b/[slug]/notes/[noteId] failed:", err);
    return NextResponse.json(
      { error: "Unable to delete Roast Notebook note." },
      { status: 500 }
    );
  }
}
