import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAwardResultsData } from "@/lib/queries";
import {
  computeBallotTransition,
  detectSelfVote,
  validateBallotRanks,
} from "@/lib/scoring";

export const dynamic = "force-dynamic";

const putBallotSchema = z.object({
  actorId: z.string().uuid("Select your guest badge before sealing a ballot."),
  ranks: z.object({
    "1": z.string().uuid().nullable(),
    "2": z.string().uuid().nullable(),
    "3": z.string().uuid().nullable(),
  }),
});

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ awardId: string }> }
) {
  try {
    const { awardId } = await context.params;
    const body = await request.json();
    const parsed = putBallotSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid ballot submission." },
        { status: 400 }
      );
    }

    const { actorId, ranks } = parsed.data;
    const validation = validateBallotRanks(ranks);
    if (!validation.ok) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const txResult = await prisma.$transaction(async (tx) => {
      const [award, actor] = await Promise.all([
        tx.award.findUnique({ where: { id: awardId } }),
        tx.member.findUnique({ where: { id: actorId } }),
      ]);

      if (!award) {
        return { error: "Award category not found.", status: 404 as const };
      }
      if (!actor) {
        return { error: "Guest profile not found.", status: 404 as const };
      }

      const previousBallots = await tx.ballot.findMany({
        where: { awardId, memberId: actorId },
      });

      const relevantEntryIds = Array.from(
        new Set([
          ...validation.rankedEntryIds,
          ...previousBallots.map((b) => b.entryId),
        ])
      );

      const entries =
        relevantEntryIds.length > 0
          ? await tx.entry.findMany({
              where: { id: { in: relevantEntryIds } },
            })
          : [];

      const entryMap = new Map(entries.map((e) => [e.id, e]));
      for (const id of validation.rankedEntryIds) {
        if (!entryMap.has(id)) {
          return {
            error: "One of the selected nominees no longer exists.",
            status: 400 as const,
          };
        }
      }

      const plan = computeBallotTransition(previousBallots, validation.normalized);

      // Replace voter's Top 3 for this award atomically
      await tx.ballot.deleteMany({
        where: { awardId, memberId: actorId },
      });

      if (plan.toInsert.length > 0) {
        await tx.ballot.createMany({
          data: plan.toInsert.map((item) => ({
            awardId,
            memberId: actorId,
            entryId: item.entryId,
            rank: item.rank,
          })),
        });
      }

      // Ranking an already-upvoted entry automatically removes the upvote
      let removedUpvotesCount = 0;
      if (plan.entryIdsToRemoveUpvotes.length > 0) {
        const deletedUpvotes = await tx.upvote.deleteMany({
          where: {
            awardId,
            memberId: actorId,
            entryId: { in: plan.entryIdsToRemoveUpvotes },
          },
        });
        removedUpvotesCount = deletedUpvotes.count;
      }

      // Log VoteEvents for changes
      if (plan.events.length > 0) {
        await tx.voteEvent.createMany({
          data: plan.events.map((ev) => {
            const entry = entryMap.get(ev.entryId);
            return {
              memberId: actor.id,
              memberName: actor.name,
              memberColor: actor.color,
              awardTitle: award.title,
              commanderName: entry?.deckName || entry?.commanderName || "Unknown Deck",
              action: ev.action,
            };
          }),
        });
      }

      const newlyRankedEntries = plan.events
        .filter((e) => e.action !== "unrank")
        .map((e) => e.entryId);

      const selfVoted = detectSelfVote(
        entries,
        newlyRankedEntries.length > 0 ? newlyRankedEntries : validation.rankedEntryIds,
        actorId
      );

      return {
        ok: true as const,
        selfVoted,
        removedUpvotesCount,
        isAmendment: plan.isAmendment,
        isClear: plan.isClear,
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
      ...results,
      selfVoted: txResult.selfVoted,
      removedUpvotesCount: txResult.removedUpvotesCount,
      isAmendment: txResult.isAmendment,
      isClear: txResult.isClear,
    });
  } catch (err) {
    console.error("PUT /api/awards/[awardId]/ballot failed:", err);
    return NextResponse.json(
      { error: "The teleprompter caught fire while sealing your ballot. Please retry." },
      { status: 500 }
    );
  }
}
