import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function DELETE() {
  try {
    if (!(await isAdminAuthenticated())) {
      return NextResponse.json(
        { error: "Committee Vault authentication required." },
        { status: 401 }
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      // Explicitly remove comments attached to demo entries before deleting entries
      await tx.deckComment.deleteMany({
        where: { entry: { isDemo: true } },
      });

      const deletedEntries = await tx.entry.deleteMany({
        where: { isDemo: true },
      });

      // Remove Demo Guest if they have no remaining entries, votes, or comments
      const demoGuest = await tx.member.findFirst({
        where: { name: "Demo Guest" },
        include: {
          _count: {
            select: {
              ownedEntries: true,
              submittedEntries: true,
              ballots: true,
              upvotes: true,
              deckComments: true,
            },
          },
        },
      });

      let deletedDemoMember = false;
      if (
        demoGuest &&
        demoGuest._count.ownedEntries === 0 &&
        demoGuest._count.submittedEntries === 0 &&
        demoGuest._count.ballots === 0 &&
        demoGuest._count.upvotes === 0 &&
        demoGuest._count.deckComments === 0
      ) {
        await tx.member.delete({ where: { id: demoGuest.id } });
        deletedDemoMember = true;
      }

      return { deletedEntriesCount: deletedEntries.count, deletedDemoMember };
    });

    return NextResponse.json(result);
  } catch (err) {
    console.error("DELETE /api/admin/demo failed:", err);
    return NextResponse.json({ error: "Unable to purge demo entries." }, { status: 500 });
  }
}
