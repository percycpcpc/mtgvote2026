import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getHostSession } from "@/lib/host-auth";
import { SeasonLifecycleError, startNextSeason } from "@/lib/season-lifecycle";

export const dynamic = "force-dynamic";

const nextSeasonSchema = z.object({
  title: z.string().trim().max(80).optional(),
  copyAwards: z.boolean().optional().default(true),
  newMemberNames: z.array(z.string().trim().min(1).max(40)).max(50).optional(),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ boardId: string }> }
) {
  try {
    const session = await getHostSession(request);
    if (!session) {
      return NextResponse.json(
        { error: "Host sign-in required." },
        { status: 401, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    let body: unknown = {};
    try {
      const text = await request.text();
      if (text.trim()) body = JSON.parse(text);
    } catch {
      return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
    }

    const parsed = nextSeasonSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid next season payload." },
        { status: 400 }
      );
    }

    const { boardId } = await context.params;
    const result = await startNextSeason({
      boardId,
      userId: session.user.id,
      title: parsed.data.title,
      copyAwards: parsed.data.copyAwards,
      newMemberNames: parsed.data.newMemberNames,
    });

    return NextResponse.json(
      {
        ok: true,
        season: {
          id: result.season.id,
          number: result.season.number,
          title: result.season.title,
          status: result.season.status,
          revision: result.season.revision,
        },
        rosterCount: result.rosterCount,
        awardsCount: result.awardsCount,
      },
      { status: 201, headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    if (err instanceof SeasonLifecycleError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.status }
      );
    }
    console.error("POST /api/host/boards/[boardId]/seasons/next failed:", err);
    return NextResponse.json(
      { error: "Unable to create next season." },
      { status: 500 }
    );
  }
}
