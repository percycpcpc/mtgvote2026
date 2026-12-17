import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const resetSchema = z.object({
  confirmation: z.string(),
});

export async function POST(request: NextRequest) {
  try {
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

    const counts = await prisma.$transaction(async (tx) => {
      const ballots = await tx.ballot.deleteMany();
      const upvotes = await tx.upvote.deleteMany();
      const events = await tx.voteEvent.deleteMany();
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
