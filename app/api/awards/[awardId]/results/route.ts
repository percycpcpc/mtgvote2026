import { NextRequest, NextResponse } from "next/server";
import { BoardContextNotFoundError } from "@/lib/board-context";
import { getPlayerSession } from "@/lib/player-auth";
import { getAwardResultsData } from "@/lib/queries";
import { resolveRequestBoardSeason } from "@/lib/request-scope";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ awardId: string }> }
) {
  try {
    const { awardId } = await context.params;
    const ctx = await resolveRequestBoardSeason(request);
    // Never trust client-supplied ?viewerId=; resolve strictly from PlayerSession cookie
    const viewerId = ctx ? await getPlayerSession(ctx.board.id, request) : null;
    const scope = ctx ? { boardId: ctx.board.id, seasonId: ctx.season.id } : undefined;
    const data = await getAwardResultsData(awardId, viewerId, scope, ctx);
    if (!data) {
      return NextResponse.json({ error: "Award category not found." }, { status: 404 });
    }
    return NextResponse.json(data, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (err) {
    if (err instanceof BoardContextNotFoundError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 404 });
    }
    console.error("GET /api/awards/[awardId]/results failed:", err);
    return NextResponse.json(
      { error: "Unable to fetch live standings for this category." },
      { status: 500 }
    );
  }
}
