import { NextRequest, NextResponse } from "next/server";
import { getHostSession, getOwnedBoard } from "@/lib/host-auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ boardId: string; commentId: string }> }
) {
  try {
    const session = await getHostSession(request);
    if (!session) {
      return NextResponse.json({ error: "Host sign-in required." }, { status: 401 });
    }

    const { boardId, commentId } = await context.params;
    const board = await getOwnedBoard(boardId, session.user.id);
    if (!board) {
      return NextResponse.json({ error: "Board not found." }, { status: 404 });
    }

    const existing = await prisma.deckComment.findUnique({
      where: { id: commentId },
      select: { id: true, boardId: true },
    });
    if (!existing || existing.boardId !== board.id) {
      return NextResponse.json({ error: "Comment not found." }, { status: 404 });
    }

    // Safety moderation is permitted in every billing/season state
    await prisma.deckComment.delete({ where: { id: commentId } });
    return NextResponse.json({ ok: true, deleted: true, id: commentId });
  } catch (err) {
    console.error("DELETE /api/host/boards/[boardId]/comments/[commentId] failed:", err);
    return NextResponse.json(
      { error: "Unable to remove comment." },
      { status: 500 }
    );
  }
}
