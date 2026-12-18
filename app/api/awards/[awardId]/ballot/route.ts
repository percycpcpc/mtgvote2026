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

const deleteBallotSchema = z.object({
  actorId: z.string().uuid("Select your guest badge before unsealing a ballot."),
  includeUpvotes: z.boolean().optional().default(false),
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

      const awardScope = {
        ...(award.boardId ? { boardId: award.boardId } : {}),
        ...(award.seasonId ? { seasonId: award.seasonId } : {}),
      };

      // Replace voter's Top 3 for this award atomically
      await tx.ballot.deleteMany({
        where: { awardId, memberId: actorId },
      });

      if (plan.toInsert.length > 0) {
        await tx.ballot.createMany({
          data: plan.toInsert.map((item) => ({
            ...awardScope,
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
              ...awardScope,
              awardId: award.id,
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

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ awardId: string }> }
) {
  try {
    const { awardId } = await context.params;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid ballot withdrawal payload." },
        { status: 400 }
      );
    }

    const parsed = deleteBallotSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Invalid ballot withdrawal request.",
        },
        { status: 400 }
      );
    }

    const { actorId, includeUpvotes } = parsed.data;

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

      const [existingBallots, existingUpvotes] = await Promise.all([
        tx.ballot.findMany({ where: { awardId, memberId: actorId } }),
        tx.upvote.findMany({ where: { awardId, memberId: actorId } }),
      ]);

      const upvotesToRemove = includeUpvotes ? existingUpvotes : [];
      const relevantEntryIds = Array.from(
        new Set([
          ...existingBallots.map((b) => b.entryId),
          ...upvotesToRemove.map((u) => u.entryId),
        ])
      );

      const entries =
        relevantEntryIds.length > 0
          ? await tx.entry.findMany({
              where: { id: { in: relevantEntryIds } },
            })
          : [];
      const entryMap = new Map(entries.map((e) => [e.id, e]));

      const deletedBallots = await tx.ballot.deleteMany({
        where: { awardId, memberId: actorId },
      });

      let removedUpvotes = 0;
      if (includeUpvotes) {
        const deletedUpvotes = await tx.upvote.deleteMany({
          where: { awardId, memberId: actorId },
        });
        removedUpvotes = deletedUpvotes.count;
      }

      const awardScope = {
        ...(award.boardId ? { boardId: award.boardId } : {}),
        ...(award.seasonId ? { seasonId: award.seasonId } : {}),
      };

      const eventsToCreate = [
        ...existingBallots.map((b) => {
          const entry = entryMap.get(b.entryId);
          return {
            ...awardScope,
            awardId: award.id,
            memberId: actor.id,
            memberName: actor.name,
            memberColor: actor.color,
            awardTitle: award.title,
            commanderName:
              entry?.deckName || entry?.commanderName || "Unknown Deck",
            action: "unseal",
          };
        }),
        ...upvotesToRemove.map((u) => {
          const entry = entryMap.get(u.entryId);
          return {
            ...awardScope,
            awardId: award.id,
            memberId: actor.id,
            memberName: actor.name,
            memberColor: actor.color,
            awardTitle: award.title,
            commanderName:
              entry?.deckName || entry?.commanderName || "Unknown Deck",
            action: "remove_upvote",
          };
        }),
      ];

      if (eventsToCreate.length > 0) {
        await tx.voteEvent.createMany({ data: eventsToCreate });
      }

      return {
        ok: true as const,
        removedBallots: deletedBallots.count,
        removedUpvotes,
      };
    });

    if ("error" in txResult) {
      return NextResponse.json(
        { error: txResult.error },
        { status: txResult.status }
      );
    }

    const results = await getAwardResultsData(awardId, actorId);
    if (!results) {
      return NextResponse.json(
        { error: "Award category not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      ...results,
      unsealed: true,
      removedBallots: txResult.removedBallots,
      removedUpvotes: txResult.removedUpvotes,
    });
  } catch (err) {
    console.error("DELETE /api/awards/[awardId]/ballot failed:", err);
    return NextResponse.json(
      {
        error:
          "The teleprompter caught fire while unsealing your ballot. Please retry.",
      },
      { status: 500 }
    );
  }
}
