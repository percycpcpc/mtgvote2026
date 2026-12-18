import { NextRequest, NextResponse } from "next/server";
import { BoardContextNotFoundError, getBoardSeason } from "@/lib/board-context";
import { getHostSession } from "@/lib/host-auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/**
 * Owner-only soft-hide moderation endpoint.
 * Sets `Entry.hiddenAt` so the entry is excluded from voting grids, ballots,
 * live results, and ceremony for all players while remaining visible in Host Studio.
 * Permitted in all board states as a safety moderation action.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string; entryId: string }> }
) {
  try {
    const session = await getHostSession(request);
    if (!session) {
      return NextResponse.json(
        { error: "Host sign-in required." },
        { status: 401, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const { slug, entryId } = await context.params;
    const ctx = await getBoardSeason(slug);

    if (ctx.board.ownerUserId !== session.user.id) {
      return NextResponse.json(
        { error: "FORBIDDEN", message: "Only the board owner may hide entries." },
        { status: 403, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const entry = await prisma.entry.findUnique({
      where: { id: entryId },
      select: { id: true, boardId: true, seasonId: true, hiddenAt: true },
    });

    if (!entry || entry.boardId !== ctx.board.id) {
      return NextResponse.json({ error: "Entry not found." }, { status: 404 });
    }

    const now = new Date();
    const hiddenAt = entry.hiddenAt ?? now;

    await prisma.$transaction(async (tx) => {
      if (!entry.hiddenAt) {
        await tx.entry.update({
          where: { id: entry.id },
          data: { hiddenAt },
        });
      }

      if (typeof tx.contentReport?.updateMany === "function") {
        await tx.contentReport.updateMany({
          where: {
            boardId: ctx.board.id,
            targetType: "entry",
            targetId: entry.id,
            status: "open",
          },
          data: {
            status: "actioned",
            resolvedAt: now,
          },
        });
      }

      if (entry.seasonId && typeof tx.season?.update === "function") {
        await tx.season.update({
          where: { id: entry.seasonId },
          data: { revision: { increment: 1 } },
        });
      }
    });

    return NextResponse.json(
      {
        ok: true,
        entryId: entry.id,
        hidden: true,
        hiddenAt: hiddenAt.toISOString(),
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    if (err instanceof BoardContextNotFoundError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 404 });
    }
    console.error("POST /api/b/[slug]/entries/[entryId]/hide failed:", err);
    return NextResponse.json(
      { error: "Unable to hide entry right now." },
      { status: 500 }
    );
  }
}
