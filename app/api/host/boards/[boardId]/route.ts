import { NextRequest, NextResponse } from "next/server";
import { getBoardWriteAccess } from "@/lib/board-context";
import { serializeDeckComment } from "@/lib/comments";
import { getHostSession, getOwnedBoard } from "@/lib/host-auth";
import { getClaimedMemberIds } from "@/lib/player-auth";
import { prisma } from "@/lib/prisma";
import { computeAwardStandings, partitionAwardStandings } from "@/lib/scoring";
import { hasPaidActiveSubscription } from "@/lib/season-lifecycle";
import {
  getEntryInclude,
  serializeAward,
  serializeEntry,
  serializeMember,
} from "@/lib/serializers";
import type { AdminDeckCommentDTO } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ boardId: string }> }
) {
  try {
    const session = await getHostSession(request);
    if (!session) {
      return NextResponse.json(
        { error: "Host sign-in required." },
        { status: 401, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const { boardId } = await context.params;
    const board = await getOwnedBoard(boardId, session.user.id);
    if (!board) {
      return NextResponse.json({ error: "Board not found." }, { status: 404 });
    }

    const now = new Date();
    const seasons = await prisma.season.findMany({
      where: { boardId: board.id },
      orderBy: { number: "desc" },
    });

    const requestedSeasonId = request.nextUrl.searchParams.get("seasonId")?.trim();
    const selectedSeason =
      (requestedSeasonId ? seasons.find((s) => s.id === requestedSeasonId) : null) ??
      seasons.find((s) => s.status === "OPEN") ??
      seasons.find((s) => s.status === "DRAFT") ??
      seasons[0] ??
      null;

    const scope = selectedSeason
      ? { boardId: board.id, seasonId: selectedSeason.id }
      : undefined;

    const [
      membersRaw,
      claimedIds,
      invitesRaw,
      awardsRaw,
      entriesRaw,
      ballots,
      upvotes,
      commentsRaw,
    ] = await Promise.all([
      prisma.member.findMany({
        where: { boardId: board.id },
        orderBy: { createdAt: "asc" },
      }),
      getClaimedMemberIds(board.id, now),
      prisma.invite.findMany({
        where: { boardId: board.id },
        include: {
          reservedMember: { select: { id: true, name: true, color: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 30,
      }),
      scope
        ? prisma.award.findMany({
            where: scope,
            orderBy: { sortOrder: "asc" },
          })
        : Promise.resolve([]),
      scope
        ? prisma.entry.findMany({
            where: scope,
            include: getEntryInclude(scope),
            orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          })
        : Promise.resolve([]),
      scope ? prisma.ballot.findMany({ where: scope }) : Promise.resolve([]),
      scope ? prisma.upvote.findMany({ where: scope }) : Promise.resolve([]),
      scope
        ? prisma.deckComment.findMany({
            where: scope,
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
          })
        : Promise.resolve([]),
    ]);

    const claimedSet = new Set(claimedIds);
    const entries = entriesRaw.map(serializeEntry);
    const awards = awardsRaw.map(serializeAward);

    const awardPreview = awards.map((award) => {
      const awardBallots = ballots.filter((b) => b.awardId === award.id);
      const awardUpvotes = upvotes.filter((u) => u.awardId === award.id);
      const raw = computeAwardStandings(entries, awardBallots, awardUpvotes, award.id);
      const { revealed, sealedCount } = partitionAwardStandings(raw);
      return {
        awardId: award.id,
        title: award.title,
        distinctVoters: new Set(awardBallots.map((b) => b.memberId)).size,
        revealedCount: revealed.length,
        sealedCount,
        qualifiesWinner: revealed.length > 0,
        leaderName: revealed[0]
          ? revealed[0].entry.deckName || revealed[0].entry.commanderName
          : null,
      };
    });

    const distinctVoters = new Set<string>();
    for (const b of ballots) distinctVoters.add(b.memberId);
    for (const u of upvotes) distinctVoters.add(u.memberId);

    const roster = membersRaw.map((m) => {
      const awardsVoted = new Set(
        ballots.filter((b) => b.memberId === m.id).map((b) => b.awardId)
      );
      return {
        ...serializeMember(m),
        retiredAt: m.retiredAt ? m.retiredAt.toISOString() : null,
        isClaimed: claimedSet.has(m.id),
        categoriesVoted: awardsVoted.size,
        ownedCount: entriesRaw.filter((e) => e.ownerId === m.id).length,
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

    const writeAccess = selectedSeason
      ? getBoardWriteAccess(board, selectedSeason, now)
      : null;

    const trialEndsAt = board.billing?.trialEndsAt ?? null;
    const trialDaysLeft =
      trialEndsAt && board.billing?.effectiveStatus === "trialing"
        ? Math.max(0, Math.ceil((trialEndsAt.getTime() - now.getTime()) / (24 * 60 * 60 * 1000)))
        : null;

    return NextResponse.json(
      {
        board: {
          id: board.id,
          slug: board.slug,
          name: board.name,
          visibility: board.visibility,
          joinMode: board.joinMode,
          isDefault: board.isDefault,
          createdAt: board.createdAt.toISOString(),
        },
        billing: {
          source: board.billing?.source ?? "trial",
          effectiveStatus: board.billing?.effectiveStatus ?? "pending",
          trialEndsAt: trialEndsAt ? trialEndsAt.toISOString() : null,
          trialDaysLeft,
          paidThrough: board.billing?.paidThrough
            ? board.billing.paidThrough.toISOString()
            : null,
          cancelAtPeriodEnd: board.billing?.cancelAtPeriodEnd ?? false,
          graceEndsAt: board.billing?.graceEndsAt
            ? board.billing.graceEndsAt.toISOString()
            : null,
          isPaidActive: hasPaidActiveSubscription(board.billing, now),
          trialEligible: session.user.trialUsedAt === null,
        },
        writeAccess,
        seasons: seasons.map((s) => ({
          id: s.id,
          number: s.number,
          title: s.title,
          status: s.status,
          openedAt: s.openedAt ? s.openedAt.toISOString() : null,
          closedAt: s.closedAt ? s.closedAt.toISOString() : null,
          revision: s.revision,
        })),
        selectedSeason: selectedSeason
          ? {
              id: selectedSeason.id,
              number: selectedSeason.number,
              title: selectedSeason.title,
              status: selectedSeason.status,
              openedAt: selectedSeason.openedAt
                ? selectedSeason.openedAt.toISOString()
                : null,
              closedAt: selectedSeason.closedAt
                ? selectedSeason.closedAt.toISOString()
                : null,
              revision: selectedSeason.revision,
            }
          : null,
        readiness: {
          activeMembers: roster.filter((m) => !m.retiredAt).length,
          claimedMembers: roster.filter((m) => !m.retiredAt && m.isClaimed).length,
          distinctVoters: distinctVoters.size,
          totalEntries: entries.length,
          qualifiedAwards: awardPreview.filter((a) => a.qualifiesWinner).length,
          totalAwards: awards.length,
          awardPreview,
        },
        awards,
        roster,
        entries,
        recentComments,
        invites: invitesRaw.map((inv) => ({
          id: inv.id,
          reservedMember: inv.reservedMember,
          maxUses: inv.maxUses,
          usedCount: inv.usedCount,
          expiresAt: inv.expiresAt ? inv.expiresAt.toISOString() : null,
          revokedAt: inv.revokedAt ? inv.revokedAt.toISOString() : null,
          createdAt: inv.createdAt.toISOString(),
        })),
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    console.error("GET /api/host/boards/[boardId] failed:", err);
    return NextResponse.json(
      { error: "Unable to load board details." },
      { status: 500 }
    );
  }
}
