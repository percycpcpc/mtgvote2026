import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getHostSession } from "@/lib/host-auth";
import {
  SeasonLifecycleError,
  closeSeasonAndCrownWinners,
} from "@/lib/season-lifecycle";

export const dynamic = "force-dynamic";

const closeSchema = z.object({
  confirmTitle: z.string().trim().min(1, "Type the season title to confirm closing."),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ boardId: string; seasonId: string }> }
) {
  try {
    const session = await getHostSession(request);
    if (!session) {
      return NextResponse.json(
        { error: "Host sign-in required." },
        { status: 401, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
    }

    const parsed = closeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Season title confirmation is required." },
        { status: 400 }
      );
    }

    const { boardId, seasonId } = await context.params;
    const result = await closeSeasonAndCrownWinners({
      boardId,
      seasonId,
      userId: session.user.id,
      confirmTitle: parsed.data.confirmTitle,
    });

    return NextResponse.json(
      {
        ok: true,
        alreadyClosed: result.alreadyClosed,
        winnersCount: result.winnersCount,
        season: {
          id: result.season.id,
          number: result.season.number,
          title: result.season.title,
          status: result.season.status,
          closedAt: result.season.closedAt
            ? result.season.closedAt.toISOString()
            : null,
          revision: result.season.revision,
        },
        snapshot: result.snapshot,
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    if (err instanceof SeasonLifecycleError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.status }
      );
    }
    console.error("POST /api/host/boards/[boardId]/seasons/[seasonId]/close failed:", err);
    return NextResponse.json(
      { error: "Unable to close season and crown winners." },
      { status: 500 }
    );
  }
}
