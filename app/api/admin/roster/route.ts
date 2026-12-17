import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { serializeMember } from "@/lib/serializers";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    if (!(await isAdminAuthenticated())) {
      return NextResponse.json(
        { error: "Committee Vault authentication required." },
        { status: 401 }
      );
    }

    const [members, ballots, upvotes, entries] = await Promise.all([
      prisma.member.findMany({ orderBy: { createdAt: "asc" } }),
      prisma.ballot.findMany({ select: { memberId: true, awardId: true } }),
      prisma.upvote.findMany({ select: { memberId: true } }),
      prisma.entry.findMany({ select: { ownerId: true, submittedById: true } }),
    ]);

    const roster = members.map((m) => {
      const awardsVoted = new Set(
        ballots.filter((b) => b.memberId === m.id).map((b) => b.awardId)
      );
      const upvoteCount = upvotes.filter((u) => u.memberId === m.id).length;
      const ownedCount = entries.filter((e) => e.ownerId === m.id).length;
      const submittedCount = entries.filter((e) => e.submittedById === m.id).length;

      return {
        member: serializeMember(m),
        categoriesVoted: awardsVoted.size,
        upvoteCount,
        ownedCount,
        submittedCount,
      };
    });

    return NextResponse.json({ roster });
  } catch (err) {
    console.error("GET /api/admin/roster failed:", err);
    return NextResponse.json({ error: "Unable to load voter attendance roll." }, { status: 500 });
  }
}
