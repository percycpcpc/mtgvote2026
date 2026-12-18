import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getBoardWriteAccess } from "@/lib/board-context";
import { getHostSession, getOwnedBoard } from "@/lib/host-auth";
import { prisma } from "@/lib/prisma";
import { serializeAward } from "@/lib/serializers";

export const dynamic = "force-dynamic";

const MAX_SEASON_AWARDS = 20;

const createAwardSchema = z.object({
  seasonId: z.string().uuid().optional(),
  title: z.string().trim().min(1, "Category title is required.").max(120),
  citation: z.string().trim().min(1, "One-line citation is required.").max(240),
});

const updateAwardsSchema = z.object({
  seasonId: z.string().uuid().optional(),
  awards: z
    .array(
      z.object({
        id: z.string().uuid(),
        title: z.string().trim().min(1).max(120),
        citation: z.string().trim().min(1).max(240),
        sortOrder: z.number().int().min(1).max(100),
      })
    )
    .min(1),
});

async function resolveEditableSeason(
  board: NonNullable<Awaited<ReturnType<typeof getOwnedBoard>>>,
  seasonId?: string
) {
  const season = seasonId
    ? await prisma.season.findFirst({
        where: { id: seasonId, boardId: board.id },
      })
    : await prisma.season.findFirst({
        where: { boardId: board.id, status: { in: ["DRAFT", "OPEN"] } },
        orderBy: { number: "desc" },
      });

  if (!season) {
    return {
      error: "No editable DRAFT or OPEN season found for this board.",
      status: 404 as const,
    };
  }
  if (season.status === "CLOSED") {
    return {
      error: "SEASON_CLOSED",
      message: "Closed seasons cannot be edited.",
      status: 409 as const,
    };
  }
  if (season.status === "OPEN") {
    const access = getBoardWriteAccess(board, season);
    if (!access.canWrite) {
      return {
        error: "BOARD_READ_ONLY",
        message: "This board is currently read-only.",
        status: 403 as const,
      };
    }
  }
  return { season };
}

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

    const body = await request.json();
    const parsed = createAwardSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid award payload." },
        { status: 400 }
      );
    }

    const resolved = await resolveEditableSeason(board, parsed.data.seasonId);
    if ("error" in resolved) {
      return NextResponse.json(
        { error: resolved.error, message: resolved.message },
        { status: resolved.status }
      );
    }
    const { season } = resolved;

    const existingCount = await prisma.award.count({
      where: { boardId: board.id, seasonId: season.id },
    });
    if (existingCount >= MAX_SEASON_AWARDS) {
      return NextResponse.json(
        { error: `Each season supports up to ${MAX_SEASON_AWARDS} award categories.` },
        { status: 409 }
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const agg = await tx.award.aggregate({
        where: { boardId: board.id, seasonId: season.id },
        _max: { sortOrder: true },
      });
      const nextSortOrder = (agg._max.sortOrder ?? 0) + 1;

      const created = await tx.award.create({
        data: {
          boardId: board.id,
          seasonId: season.id,
          title: parsed.data.title,
          citation: parsed.data.citation,
          sortOrder: nextSortOrder,
          artKey: nextSortOrder,
        },
      });

      await tx.season.update({
        where: { id: season.id },
        data: { revision: { increment: 1 } },
      });

      const allAwards = await tx.award.findMany({
        where: { boardId: board.id, seasonId: season.id },
        orderBy: { sortOrder: "asc" },
      });

      return { created, allAwards };
    });

    return NextResponse.json(
      {
        award: serializeAward(result.created),
        awards: result.allAwards.map(serializeAward),
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/host/boards/[boardId]/awards failed:", err);
    return NextResponse.json(
      { error: "Unable to create award category." },
      { status: 500 }
    );
  }
}

export async function PUT(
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

    const body = await request.json();
    const parsed = updateAwardsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid awards payload." },
        { status: 400 }
      );
    }

    const { awards, seasonId } = parsed.data;
    const orderSet = new Set(awards.map((a) => a.sortOrder));
    if (orderSet.size !== awards.length) {
      return NextResponse.json(
        { error: "Each award must have a unique sort order." },
        { status: 400 }
      );
    }

    const resolved = await resolveEditableSeason(board, seasonId);
    if ("error" in resolved) {
      return NextResponse.json(
        { error: resolved.error, message: resolved.message },
        { status: resolved.status }
      );
    }
    const { season } = resolved;

    // Verify all award IDs belong to this (boardId, seasonId)
    const scopedAwards = await prisma.award.findMany({
      where: { boardId: board.id, seasonId: season.id },
      select: { id: true },
    });
    const allowedIds = new Set(scopedAwards.map((a) => a.id));
    for (const item of awards) {
      if (!allowedIds.has(item.id)) {
        return NextResponse.json(
          { error: "One or more awards do not belong to this season." },
          { status: 404 }
        );
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      for (let i = 0; i < awards.length; i++) {
        await tx.award.update({
          where: { id: awards[i].id },
          data: { sortOrder: -(i + 1000) },
        });
      }
      for (const item of awards) {
        await tx.award.update({
          where: { id: item.id },
          data: {
            title: item.title,
            citation: item.citation,
            sortOrder: item.sortOrder,
          },
        });
      }
      await tx.season.update({
        where: { id: season.id },
        data: { revision: { increment: 1 } },
      });
      return tx.award.findMany({
        where: { boardId: board.id, seasonId: season.id },
        orderBy: { sortOrder: "asc" },
      });
    });

    return NextResponse.json({ awards: updated.map(serializeAward) });
  } catch (err) {
    console.error("PUT /api/host/boards/[boardId]/awards failed:", err);
    return NextResponse.json(
      { error: "Unable to save award changes." },
      { status: 500 }
    );
  }
}
