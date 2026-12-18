import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getBoardWriteAccess } from "@/lib/board-context";
import { getHostSession, getOwnedBoard } from "@/lib/host-auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const rosterActionSchema = z.object({
  action: z.enum(["retire", "restore", "revoke_sessions"]),
  seasonId: z.string().uuid().optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ boardId: string; memberId: string }> }
) {
  try {
    const session = await getHostSession(request);
    if (!session) {
      return NextResponse.json({ error: "Host sign-in required." }, { status: 401 });
    }

    const { boardId, memberId } = await context.params;
    const board = await getOwnedBoard(boardId, session.user.id);
    if (!board) {
      return NextResponse.json({ error: "Board not found." }, { status: 404 });
    }

    if (board.billing && !getBoardWriteAccess(board, { id: "billing-check", status: "OPEN" }).canWrite) {
      return NextResponse.json(
        { error: "BOARD_READ_ONLY", message: "Reactivate this board to manage its roster." },
        { status: 403 }
      );
    }

    const member = await prisma.member.findUnique({ where: { id: memberId } });
    if (!member || member.boardId !== board.id) {
      return NextResponse.json({ error: "Member not found." }, { status: 404 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
    }

    const parsed = rosterActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid roster action." },
        { status: 400 }
      );
    }

    const { action, seasonId } = parsed.data;
    const now = new Date();

    if (action === "revoke_sessions") {
      const revoked = await prisma.playerSession.updateMany({
        where: { boardId: board.id, memberId: member.id, revokedAt: null },
        data: { revokedAt: now },
      });
      return NextResponse.json({ ok: true, revokedSessions: revoked.count });
    }

    const activeSeason = seasonId
      ? await prisma.season.findFirst({
          where: { id: seasonId, boardId: board.id, status: { in: ["DRAFT", "OPEN"] } },
        })
      : await prisma.season.findFirst({
          where: { boardId: board.id, status: { in: ["DRAFT", "OPEN"] } },
          orderBy: { number: "desc" },
        });

    if (action === "retire") {
      await prisma.$transaction(async (tx) => {
        await tx.member.update({
          where: { id: member.id },
          data: { retiredAt: now },
        });
        await tx.playerSession.updateMany({
          where: { boardId: board.id, memberId: member.id, revokedAt: null },
          data: { revokedAt: now },
        });
        if (activeSeason) {
          await tx.seasonMember.updateMany({
            where: {
              boardId: board.id,
              seasonId: activeSeason.id,
              memberId: member.id,
            },
            data: { status: "retired" },
          });
        }
      });
      return NextResponse.json({ ok: true, retired: true });
    }

    // restore
    await prisma.$transaction(async (tx) => {
      await tx.member.update({
        where: { id: member.id },
        data: { retiredAt: null },
      });
      if (activeSeason) {
        await tx.seasonMember.upsert({
          where: {
            boardId_seasonId_memberId: {
              boardId: board.id,
              seasonId: activeSeason.id,
              memberId: member.id,
            },
          },
          update: {
            displayName: member.name,
            color: member.color,
            status: "active",
          },
          create: {
            boardId: board.id,
            seasonId: activeSeason.id,
            memberId: member.id,
            displayName: member.name,
            color: member.color,
            status: "active",
          },
        });
      }
    });

    return NextResponse.json({ ok: true, retired: false });
  } catch (err) {
    console.error("PATCH /api/host/boards/[boardId]/roster/[memberId] failed:", err);
    return NextResponse.json(
      { error: "Unable to update roster member." },
      { status: 500 }
    );
  }
}
