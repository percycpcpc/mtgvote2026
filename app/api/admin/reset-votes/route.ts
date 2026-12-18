import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { getDefaultScope } from "@/lib/board-context";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const resetSchema = z.object({
  confirmation: z.string(),
});

export async function POST(request: NextRequest) {
  try {
    if (
      process.env.NODE_ENV === "production" &&
      process.env.ALLOW_LEGACY_RESET !== "true"
    ) {
      return NextResponse.json(
        {
          error:
            "Legacy global vote reset is disabled in production. Close the season and start a new season instead.",
        },
        { status: 410 }
      );
    }

    if (!(await isAdminAuthenticated())) {
      return NextResponse.json(
        { error: "Committee Vault authentication required." },
        { status: 401 }
      );
    }

    const body = await request.json();
    const parsed = resetSchema.safeParse(body);
    if (!parsed.success || parsed.data.confirmation.trim().toUpperCase() !== "I PAY THE ONE") {
      return NextResponse.json(
        { error: 'Type "I PAY THE ONE" to confirm resetting all votes.' },
        { status: 400 }
      );
    }

    const scope = await getDefaultScope();
    const seasonalWhere = scope
      ? { boardId: scope.boardId, seasonId: scope.seasonId }
      : undefined;

    const counts = await prisma.$transaction(async (tx) => {
      const ballots = await tx.ballot.deleteMany({ where: seasonalWhere });
      const upvotes = await tx.upvote.deleteMany({ where: seasonalWhere });
      const events = await tx.voteEvent.deleteMany({ where: seasonalWhere });
      return {
        deletedBallots: ballots.count,
        deletedUpvotes: upvotes.count,
        deletedEvents: events.count,
      };
    });

    return NextResponse.json({ ok: true, ...counts });
  } catch (err) {
    console.error("POST /api/admin/reset-votes failed:", err);
    return NextResponse.json({ error: "Unable to reset votes." }, { status: 500 });
  }
}
