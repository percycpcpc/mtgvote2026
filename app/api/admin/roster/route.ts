import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { computeAwardStandings, partitionAwardStandings } from "@/lib/scoring";
import { serializeEntry, serializeMember } from "@/lib/serializers";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    if (!(await isAdminAuthenticated())) {
      return NextResponse.json(
        { error: "Committee Vault authentication required." },
        { status: 401 }
      );
    }

    const [members, awards, entriesRaw, ballots, upvotes] = await Promise.all([
      prisma.member.findMany({ orderBy: { createdAt: "asc" } }),
      prisma.award.findMany({ orderBy: { sortOrder: "asc" } }),
      prisma.entry.findMany({
        include: { owner: true, submittedBy: true },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      }),
      prisma.ballot.findMany(),
      prisma.upvote.findMany(),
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

    return NextResponse.json({ roster, awardOversight });
  } catch (err) {
    console.error("GET /api/admin/roster failed:", err);
    return NextResponse.json(
      { error: "Unable to load voter attendance roll." },
      { status: 500 }
    );
  }
}
