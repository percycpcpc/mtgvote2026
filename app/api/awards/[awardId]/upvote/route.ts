import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAwardResultsData } from "@/lib/queries";
import { canUpvoteEntry } from "@/lib/scoring";

export const dynamic = "force-dynamic";

const upvoteSchema = z.object({
  actorId: z.string().uuid("Select your guest badge before applauding a deck."),
  entryId: z.string().uuid("Valid nominee entry required."),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ awardId: string }> }
) {
  try {
    const { awardId } = await context.params;
    const body = await request.json();
    const parsed = upvoteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid upvote payload." },
        { status: 400 }
      );
    }

    const { actorId, entryId } = parsed.data;

    const txResult = await prisma.$transaction(async (tx) => {
      const [award, actor, entry] = await Promise.all([
        tx.award.findUnique({ where: { id: awardId } }),
        tx.member.findUnique({ where: { id: actorId } }),
        tx.entry.findUnique({ where: { id: entryId } }),
      ]);

      if (!award) return { error: "Award category not found.", status: 404 as const };
      if (!actor) return { error: "Guest profile not found.", status: 404 as const };
      if (!entry) return { error: "Nominee entry not found.", status: 404 as const };

      const voterBallots = await tx.ballot.findMany({
        where: { awardId, memberId: actorId },
        select: { entryId: true },
      });

      const guard = canUpvoteEntry(
        entryId,
        voterBallots.map((b) => b.entryId)
      );
      if (!guard.allowed) {
        return { error: guard.error, status: guard.status };
      }

      const existing = await tx.upvote.findUnique({
        where: {
          awardId_entryId_memberId: {
            awardId,
            entryId,
            memberId: actorId,
          },
        },
      });

      const awardScope = {
        ...(award.boardId ? { boardId: award.boardId } : {}),
        ...(award.seasonId ? { seasonId: award.seasonId } : {}),
      };

      if (!existing) {
        await tx.upvote.create({
          data: { ...awardScope, awardId, entryId, memberId: actorId },
        });
        await tx.voteEvent.create({
          data: {
            ...awardScope,
            awardId: award.id,
            memberId: actor.id,
            memberName: actor.name,
            memberColor: actor.color,
            awardTitle: award.title,
            commanderName: entry.deckName || entry.commanderName,
            action: "upvote",
          },
        });
      }

      return {
        ok: true as const,
        selfVoted: entry.ownerId === actorId,
        newlyCreated: !existing,
      };
    });

    if ("error" in txResult) {
      return NextResponse.json(
        { error: txResult.error },
        { status: txResult.status }
      );
    }

    const results = await getAwardResultsData(awardId, actorId);
    return NextResponse.json({
      upvoted: true,
      selfVoted: txResult.selfVoted,
      newlyCreated: txResult.newlyCreated,
      ...results,
    });
  } catch (err) {
    console.error("POST /api/awards/[awardId]/upvote failed:", err);
    return NextResponse.json(
      { error: "Unable to record your upvote." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ awardId: string }> }
) {
  try {
    const { awardId } = await context.params;
    let payload: unknown = {
      actorId: request.nextUrl.searchParams.get("actorId"),
      entryId: request.nextUrl.searchParams.get("entryId"),
    };

    try {
      const text = await request.text();
      if (text) {
        payload = JSON.parse(text);
      }
    } catch {
      // use query params fallback
    }

    const parsed = upvoteSchema.safeParse(payload);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid upvote removal payload." },
        { status: 400 }
      );
    }

    const { actorId, entryId } = parsed.data;

    const txResult = await prisma.$transaction(async (tx) => {
      const [award, actor, entry] = await Promise.all([
        tx.award.findUnique({ where: { id: awardId } }),
        tx.member.findUnique({ where: { id: actorId } }),
        tx.entry.findUnique({ where: { id: entryId } }),
      ]);

      if (!award) return { error: "Award category not found.", status: 404 as const };
      if (!actor) return { error: "Guest profile not found.", status: 404 as const };

      const deleted = await tx.upvote.deleteMany({
        where: { awardId, entryId, memberId: actorId },
      });

      if (deleted.count > 0 && entry) {
        const awardScope = {
          ...(award.boardId ? { boardId: award.boardId } : {}),
          ...(award.seasonId ? { seasonId: award.seasonId } : {}),
        };
        await tx.voteEvent.create({
          data: {
            ...awardScope,
            awardId: award.id,
            memberId: actor.id,
            memberName: actor.name,
            memberColor: actor.color,
            awardTitle: award.title,
            commanderName: entry.deckName || entry.commanderName,
            action: "remove_upvote",
          },
        });
      }

      return { ok: true as const };
    });

    if ("error" in txResult) {
      return NextResponse.json(
        { error: txResult.error },
        { status: txResult.status }
      );
    }

    const results = await getAwardResultsData(awardId, actorId);
    return NextResponse.json({
      upvoted: false,
      ...results,
    });
  } catch (err) {
    console.error("DELETE /api/awards/[awardId]/upvote failed:", err);
    return NextResponse.json(
      { error: "Unable to withdraw your upvote." },
      { status: 500 }
    );
  }
}
