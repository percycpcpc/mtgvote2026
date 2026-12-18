import { NextRequest, NextResponse } from "next/server";
import { BoardContextNotFoundError, getBoardSeason } from "@/lib/board-context";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export interface HallCrownLeaderDTO {
  rank: number;
  memberId: string;
  name: string;
  color: string;
  crowns: number;
  seasonsPlayed: number;
  wins: Array<{
    seasonNumber: number;
    seasonTitle: string;
    awardTitle: string;
    commanderName: string;
    deckName: string;
    totalScore: number;
    templateKey: string | null;
  }>;
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const ctx = await getBoardSeason(slug);

    const [seasons, members, seasonMembers, winners] = await Promise.all([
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
    ]);

    const memberById = new Map(members.map((m) => [m.id, m]));
    const seasonById = new Map(seasons.map((s) => [s.id, s]));

    // Track distinct seasons played per member
    const seasonsPlayedByMember = new Map<string, Set<string>>();
    for (const sm of seasonMembers) {
      const set = seasonsPlayedByMember.get(sm.memberId) ?? new Set<string>();
      set.add(sm.seasonId);
      seasonsPlayedByMember.set(sm.memberId, set);
    }

    // Aggregate crowns by stable board memberId
    const leaderAcc = new Map<
      string,
      {
        memberId: string;
        name: string;
        color: string;
        crowns: number;
        wins: HallCrownLeaderDTO["wins"];
      }
    >();

    for (const w of winners) {
      if (!w.ownerMemberId) continue;
      const member = memberById.get(w.ownerMemberId);
      const season = seasonById.get(w.seasonId);
      if (!season || season.status !== "CLOSED") continue;

      const existing = leaderAcc.get(w.ownerMemberId) ?? {
        memberId: w.ownerMemberId,
        name: member?.name ?? "Former Player",
        color: member?.color ?? "#39ecff",
        crowns: 0,
        wins: [],
      };
      existing.crowns += 1;
      existing.wins.push({
        seasonNumber: season.number,
        seasonTitle: season.title,
        awardTitle: w.awardTitle,
        commanderName: w.entryCommanderName,
        deckName: w.deckName,
        totalScore: w.totalScore,
        templateKey: w.templateKey,
      });
      leaderAcc.set(w.ownerMemberId, existing);
    }

    const sortedLeaders = Array.from(leaderAcc.values()).sort(
      (a, b) => b.crowns - a.crowns || a.name.localeCompare(b.name)
    );

    // Shared rank on ties (1, 1, 3...)
    const crownLeaderboard: HallCrownLeaderDTO[] = [];
    for (let i = 0; i < sortedLeaders.length; i++) {
      const row = sortedLeaders[i];
      const prev = i > 0 ? crownLeaderboard[i - 1] : null;
      const rank = prev && prev.crowns === row.crowns ? prev.rank : i + 1;
      crownLeaderboard.push({
        rank,
        memberId: row.memberId,
        name: row.name,
        color: row.color,
        crowns: row.crowns,
        seasonsPlayed: Math.max(
          1,
          seasonsPlayedByMember.get(row.memberId)?.size ?? 1
        ),
        wins: row.wins.sort((a, b) => b.seasonNumber - a.seasonNumber),
      });
    }

    const closedSeasons = seasons
      .filter((s) => s.status === "CLOSED")
      .map((s) => ({
        id: s.id,
        number: s.number,
        title: s.title,
        closedAt: s.closedAt ? s.closedAt.toISOString() : null,
        winners: winners
          .filter((w) => w.seasonId === s.id)
          .map((w) => {
            const owner = w.ownerMemberId ? memberById.get(w.ownerMemberId) : null;
            return {
              id: w.id,
              awardId: w.awardId,
              awardTitle: w.awardTitle,
              commanderName: w.entryCommanderName,
              deckName: w.deckName,
              totalScore: w.totalScore,
              templateKey: w.templateKey,
              ownerName: owner?.name ?? "Former Player",
              ownerColor: owner?.color ?? "#39ecff",
            };
          }),
      }));

    return NextResponse.json({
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
      crownLeaderboard,
      closedSeasons,
    });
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
