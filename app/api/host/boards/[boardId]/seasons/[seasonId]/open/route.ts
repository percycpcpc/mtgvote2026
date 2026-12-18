import { NextRequest, NextResponse } from "next/server";
import { getHostSession } from "@/lib/host-auth";
import { SeasonLifecycleError, openSeason } from "@/lib/season-lifecycle";

export const dynamic = "force-dynamic";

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

    const { boardId, seasonId } = await context.params;
    const result = await openSeason({
      boardId,
      seasonId,
      userId: session.user.id,
    });

    return NextResponse.json(
      {
        ok: true,
        alreadyOpen: result.alreadyOpen,
        trialStarted: result.trialStarted,
        rosterSnapshotCount: result.rosterSnapshotCount,
        season: {
          id: result.season.id,
          number: result.season.number,
          title: result.season.title,
          status: result.season.status,
          openedAt: result.season.openedAt
            ? result.season.openedAt.toISOString()
            : null,
          revision: result.season.revision,
        },
        billing: {
          source: result.billing.source,
          effectiveStatus: result.billing.effectiveStatus,
          trialEndsAt: result.billing.trialEndsAt
            ? result.billing.trialEndsAt.toISOString()
            : null,
          paidThrough: result.billing.paidThrough
            ? result.billing.paidThrough.toISOString()
            : null,
        },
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
    console.error("POST /api/host/boards/[boardId]/seasons/[seasonId]/open failed:", err);
    return NextResponse.json(
      { error: "Unable to open season." },
      { status: 500 }
    );
  }
}
