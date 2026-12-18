import { NextRequest, NextResponse } from "next/server";
import { BoardContextNotFoundError, getBoardSeason } from "@/lib/board-context";
import {
  aggregateBoardHallOfFame,
  type HallCrownLeaderDTO,
  type HallRepeatOffenderDTO,
  type HallSeasonTimelineItemDTO,
} from "@/lib/hall-of-fame";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export type { HallCrownLeaderDTO, HallRepeatOffenderDTO, HallSeasonTimelineItemDTO };

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const ctx = await getBoardSeason(slug);

    const [seasons, members, seasonMembers, awardWinners, seasonResults] = await Promise.all([
      prisma.season.findMany({
        where: { boardId: ctx.board.id },
        orderBy: { number: "desc" },
      }),
      prisma.member.findMany({
        where: { boardId: ctx.board.id },
        select: { id: true, name: true, color: true, retiredAt: true },
      }),
      prisma.seasonMember.findMany({
        where: { boardId: ctx.board.id },
        select: { seasonId: true, memberId: true, displayName: true, color: true },
      }),
      prisma.awardWinner.findMany({
        where: { boardId: ctx.board.id },
        orderBy: [{ createdAt: "desc" }],
      }),
      typeof prisma?.seasonResult?.findMany === "function"
        ? prisma.seasonResult.findMany({
            where: { boardId: ctx.board.id },
            select: { seasonId: true, snapshotJson: true },
          })
        : Promise.resolve([]),
    ]);

    const aggregated = aggregateBoardHallOfFame({
      seasons,
      members,
      seasonMembers,
      awardWinners,
      seasonResults,
    });

    return NextResponse.json(
      {
        board: {
          id: ctx.board.id,
          slug: ctx.board.slug,
          name: ctx.board.name,
        },
        seasons: seasons.map((s) => ({
          id: s.id,
          number: s.number,
          title: s.title,
          status: s.status,
          openedAt: s.openedAt ? s.openedAt.toISOString() : null,
          closedAt: s.closedAt ? s.closedAt.toISOString() : null,
        })),
        crownLeaderboard: aggregated.crownLeaderboard,
        seasonTimeline: aggregated.seasonTimeline,
        closedSeasons: aggregated.closedSeasons,
        repeatOffenders: aggregated.repeatOffenders,
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    if (err instanceof BoardContextNotFoundError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 404 });
    }
    console.error("GET /api/b/[slug]/hall failed:", err);
    return NextResponse.json(
      { error: "Unable to load Board Hall of Fame." },
      { status: 500 }
    );
  }
}
