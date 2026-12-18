import { NextRequest, NextResponse } from "next/server";
import { BoardContextNotFoundError } from "@/lib/board-context";
import { prisma } from "@/lib/prisma";
import { resolveRequestBoardSeason } from "@/lib/request-scope";
import { serializeVoteEvent } from "@/lib/serializers";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const rawLimit = Number(request.nextUrl.searchParams.get("limit") ?? "20");
    const limit = Number.isFinite(rawLimit)
      ? Math.min(Math.max(Math.trunc(rawLimit), 1), 100)
      : 20;

    const ctx = await resolveRequestBoardSeason(request);
    const events = await prisma.voteEvent.findMany({
      where: ctx ? { boardId: ctx.board.id, seasonId: ctx.season.id } : undefined,
      orderBy: { createdAt: "desc" },
      take: limit,
    });

    return NextResponse.json({ events: events.map(serializeVoteEvent) });
  } catch (err) {
    if (err instanceof BoardContextNotFoundError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 404 });
    }
    console.error("GET /api/events failed:", err);
    return NextResponse.json(
      { error: "Unable to fetch red carpet whispers." },
      { status: 500 }
    );
  }
}
