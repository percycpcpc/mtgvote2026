import { NextRequest, NextResponse } from "next/server";
import { getHostSession, getOwnedBoard } from "@/lib/host-auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ boardId: string; inviteId: string }> }
) {
  try {
    const session = await getHostSession(request);
    if (!session) {
      return NextResponse.json({ error: "Host sign-in required." }, { status: 401 });
    }

    const { boardId, inviteId } = await context.params;
    const board = await getOwnedBoard(boardId, session.user.id);
    if (!board) {
      return NextResponse.json({ error: "Board not found." }, { status: 404 });
    }

    // Revocation is permitted in every billing/season state
    const updated = await prisma.invite.updateMany({
      where: {
        id: inviteId,
        boardId: board.id,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });

    if (updated.count === 0) {
      const exists = await prisma.invite.findUnique({
        where: { id: inviteId },
        select: { boardId: true },
      });
      if (!exists || exists.boardId !== board.id) {
        return NextResponse.json({ error: "Invite not found." }, { status: 404 });
      }
    }

    return NextResponse.json({ ok: true, revoked: true, id: inviteId });
  } catch (err) {
    console.error("DELETE /api/host/boards/[boardId]/invites/[inviteId] failed:", err);
    return NextResponse.json(
      { error: "Unable to revoke invite." },
      { status: 500 }
    );
  }
}
