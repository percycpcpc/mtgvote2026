import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getBoardWriteAccess } from "@/lib/board-context";
import { getHostSession, getOwnedBoard } from "@/lib/host-auth";
import { prisma } from "@/lib/prisma";
import { pickNextPaletteColor } from "@/lib/scoring";
import { MAX_ACTIVE_MEMBERS } from "@/lib/season-lifecycle";
import { serializeMember } from "@/lib/serializers";

export const dynamic = "force-dynamic";

const addRosterSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter a player name.")
    .max(40, "Player name must be 40 characters or fewer."),
  seasonId: z.string().uuid().optional(),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ boardId: string }> }
) {
  try {
    const session = await getHostSession(request);
    if (!session) {
      return NextResponse.json({ error: "Host sign-in required." }, { status: 401 });
    }

    const { boardId } = await context.params;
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

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
    }

    const parsed = addRosterSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid player name." },
        { status: 400 }
      );
    }

    const { name, seasonId } = parsed.data;
    const existing = await prisma.member.findFirst({
      where: {
        boardId: board.id,
        name: { equals: name, mode: "insensitive" },
      },
    });
    if (existing) {
      return NextResponse.json(
        { error: `"${existing.name}" is already on this board's roster.` },
        { status: 409 }
      );
    }

    const boardMembers = await prisma.member.findMany({
      where: { boardId: board.id },
      select: { color: true, retiredAt: true },
    });
    const activeCount = boardMembers.filter((m) => !m.retiredAt).length;
    if (activeCount >= MAX_ACTIVE_MEMBERS) {
      return NextResponse.json(
        {
          error: `Reached the ${MAX_ACTIVE_MEMBERS} active player limit. Retire an inactive player first.`,
        },
        { status: 409 }
      );
    }

    const color = pickNextPaletteColor(boardMembers.map((m) => m.color));

    const targetSeason = seasonId
      ? await prisma.season.findFirst({
          where: { id: seasonId, boardId: board.id, status: { in: ["DRAFT", "OPEN"] } },
        })
      : await prisma.season.findFirst({
          where: { boardId: board.id, status: { in: ["DRAFT", "OPEN"] } },
          orderBy: { number: "desc" },
        });

    const created = await prisma.$transaction(async (tx) => {
      const member = await tx.member.create({
        data: {
          boardId: board.id,
          name,
          color,
        },
      });

      if (targetSeason) {
        await tx.seasonMember.upsert({
          where: {
            boardId_seasonId_memberId: {
              boardId: board.id,
              seasonId: targetSeason.id,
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
            seasonId: targetSeason.id,
            memberId: member.id,
            displayName: member.name,
            color: member.color,
            status: "active",
          },
        });
      }

      return member;
    });

    return NextResponse.json({ member: serializeMember(created) }, { status: 201 });
  } catch (err) {
    console.error("POST /api/host/boards/[boardId]/roster failed:", err);
    return NextResponse.json(
      { error: "Unable to add player to roster." },
      { status: 500 }
    );
  }
}
