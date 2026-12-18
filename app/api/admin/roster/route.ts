import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { getDefaultScope } from "@/lib/board-context";
import { serializeDeckComment } from "@/lib/comments";
import { prisma } from "@/lib/prisma";
import { computeAwardStandings, partitionAwardStandings } from "@/lib/scoring";
import { getEntryInclude, serializeEntry, serializeMember } from "@/lib/serializers";
import type { AdminDeckCommentDTO } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    if (!(await isAdminAuthenticated())) {
      return NextResponse.json(
        { error: "Committee Vault authentication required." },
        { status: 401 }
      );
    }

    const scope = await getDefaultScope();
    const memberWhere = scope ? { boardId: scope.boardId } : undefined;
    const seasonalWhere = scope
      ? { boardId: scope.boardId, seasonId: scope.seasonId }
      : undefined;

    const [members, awards, entriesRaw, ballots, upvotes, commentsRaw] = await Promise.all([
      prisma.member.findMany({ where: memberWhere, orderBy: { createdAt: "asc" } }),
      prisma.award.findMany({ where: seasonalWhere, orderBy: { sortOrder: "asc" } }),
      prisma.entry.findMany({
        where: seasonalWhere,
        include: getEntryInclude(scope ?? undefined),
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      }),
      prisma.ballot.findMany({ where: seasonalWhere }),
      prisma.upvote.findMany({ where: seasonalWhere }),
      prisma.deckComment.findMany({
        where: seasonalWhere,
        include: {
          author: { select: { id: true, name: true, color: true } },
          entry: {
            select: {
              id: true,
              commanderName: true,
              deckName: true,
              owner: { select: { name: true } },
            },
          },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 50,
      }),
    ]);

    const entries = entriesRaw.map(serializeEntry);

    const roster = members.map((m) => {
      const awardsVoted = new Set(
        ballots.filter((b) => b.memberId === m.id).map((b) => b.awardId)
      );
      const upvoteCount = upvotes.filter((u) => u.memberId === m.id).length;
      const ownedCount = entriesRaw.filter((e) => e.ownerId === m.id).length;
      const submittedCount = entriesRaw.filter((e) => e.submittedById === m.id).length;

      return {
        member: serializeMember(m),
        categoriesVoted: awardsVoted.size,
        upvoteCount,
        ownedCount,
        submittedCount,
      };
    });

    // Admin-only raw oversight across all awards (including entries below the 3-vote unseal threshold)
    const awardOversight = awards.map((award) => {
      const awardBallots = ballots.filter((b) => b.awardId === award.id);
      const awardUpvotes = upvotes.filter((u) => u.awardId === award.id);
      const rawStandings = computeAwardStandings(
        entries,
        awardBallots,
        awardUpvotes,
        award.id
      );
      const { revealed, sealedCount } = partitionAwardStandings(rawStandings);
      const rawLeader = rawStandings.find((s) => s.voteCount > 0) ?? null;

      return {
        awardId: award.id,
        distinctVoters: new Set(awardBallots.map((b) => b.memberId)).size,
        ballotRows: awardBallots.length,
        upvoteCount: awardUpvotes.length,
        revealedCount: revealed.length,
        sealedCount,
        rawLeader: rawLeader
          ? {
              name: rawLeader.entry.deckName || rawLeader.entry.commanderName,
              ownerName: rawLeader.owner.name,
              totalScore: rawLeader.totalScore,
              voteCount: rawLeader.voteCount,
              isRevealed: rawLeader.isRevealed,
            }
          : null,
      };
    });

    const recentComments: AdminDeckCommentDTO[] = commentsRaw.map((row) => {
      const base = serializeDeckComment(row, { isAdmin: true });
      return {
        ...base,
        realAuthor: base.realAuthor ?? null,
        entry: {
          id: row.entry.id,
          commanderName: row.entry.commanderName,
          deckName: row.entry.deckName,
          ownerName: row.entry.owner.name,
        },
      };
    });

    return NextResponse.json({ roster, awardOversight, recentComments });
  } catch (err) {
    console.error("GET /api/admin/roster failed:", err);
    return NextResponse.json(
      { error: "Unable to load voter attendance roll." },
      { status: 500 }
    );
  }
}
