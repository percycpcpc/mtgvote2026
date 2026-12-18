import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  requireSuperAdminApi,
  serializeSuperBoardSummary,
  superJson,
  type SuperBoardDetailDTO,
} from "@/lib/super-admin";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ boardId: string }> }
) {
  try {
    const auth = await requireSuperAdminApi(request);
    if (auth instanceof NextResponse) {
      return auth;
    }

    const { boardId } = await context.params;
    const now = new Date();

    const board = await prisma.board.findUnique({
      where: { id: boardId },
      include: {
        owner: {
          select: {
            id: true,
            email: true,
            name: true,
          },
        },
        billing: true,
        _count: {
          select: {
            seasons: true,
            members: true,
            entries: true,
            ballots: true,
            upvotes: true,
            deckComments: true,
            invites: true,
            playerSessions: {
              where: {
                revokedAt: null,
                expiresAt: { gt: now },
              },
            },
            boardNotes: true,
            contentReports: {
              where: { status: "open" },
            },
          },
        },
      },
    });

    if (!board) {
      return superJson({ error: "Board not found." }, 404);
    }

    const [seasonsRaw, membersRaw, recentEventsRaw, latestComment, recentReportsRaw] =
      await Promise.all([
        prisma.season.findMany({
          where: { boardId: board.id },
          orderBy: { number: "desc" },
          include: {
            _count: {
              select: {
                awards: true,
                entries: true,
                ballots: true,
                upvotes: true,
                deckComments: true,
              },
            },
          },
        }),
        prisma.member.findMany({
          where: { boardId: board.id },
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            name: true,
            color: true,
            retiredAt: true,
            claimedByUserId: true,
            claimedByUser: {
              select: { email: true },
            },
            _count: {
              select: {
                playerSessions: {
                  where: {
                    revokedAt: null,
                    expiresAt: { gt: now },
                  },
                },
              },
            },
          },
        }),
        prisma.voteEvent.findMany({
          where: { boardId: board.id },
          orderBy: { createdAt: "desc" },
          take: 20,
          select: {
            id: true,
            action: true,
            memberName: true,
            awardTitle: true,
            commanderName: true,
            createdAt: true,
          },
        }),
        // Privacy boundary: never read DeckComment.authorId or comment content here
        prisma.deckComment.findFirst({
          where: { boardId: board.id },
          orderBy: { createdAt: "desc" },
          select: { createdAt: true },
        }),
        prisma.contentReport.findMany({
          where: { boardId: board.id },
          orderBy: { createdAt: "desc" },
          take: 10,
          select: {
            id: true,
            targetType: true,
            reason: true,
            status: true,
            createdAt: true,
            resolvedAt: true,
          },
        }),
      ]);

    let claimedMembers = 0;
    let verifiedMembers = 0;
    for (const m of membersRaw) {
      const isVerified = Boolean(m.claimedByUserId);
      if (isVerified) verifiedMembers += 1;
      if (isVerified || m._count.playerSessions > 0) {
        claimedMembers += 1;
      }
    }

    const summary = serializeSuperBoardSummary(
      {
        id: board.id,
        slug: board.slug,
        name: board.name,
        isDefault: board.isDefault,
        visibility: board.visibility,
        joinMode: board.joinMode,
        requireVerifiedPlayers: Boolean(board.requireVerifiedPlayers),
        disabledAt: board.disabledAt,
        createdAt: board.createdAt,
        updatedAt: board.updatedAt,
        owner: board.owner,
        billing: board.billing,
        seasons: seasonsRaw.map((s) => ({
          id: s.id,
          number: s.number,
          title: s.title,
          status: s.status,
          openedAt: s.openedAt,
          closedAt: s.closedAt,
        })),
        counts: {
          seasons: board._count.seasons,
          members: board._count.members,
          claimedMembers,
          verifiedMembers,
          entries: board._count.entries,
          ballots: board._count.ballots,
          upvotes: board._count.upvotes,
          comments: board._count.deckComments,
          invites: board._count.invites,
          playerSessions: board._count.playerSessions,
          notes: board._count.boardNotes,
          openReports: board._count.contentReports,
        },
        latestEventAt: recentEventsRaw[0]?.createdAt ?? null,
        latestCommentAt: latestComment?.createdAt ?? null,
      },
      now
    );

    const payload: SuperBoardDetailDTO = {
      board: summary,
      seasons: seasonsRaw.map((s) => ({
        id: s.id,
        number: s.number,
        title: s.title,
        status: s.status,
        openedAt: s.openedAt ? s.openedAt.toISOString() : null,
        closedAt: s.closedAt ? s.closedAt.toISOString() : null,
        counts: {
          awards: s._count.awards,
          entries: s._count.entries,
          ballots: s._count.ballots,
          upvotes: s._count.upvotes,
          comments: s._count.deckComments,
        },
      })),
      members: membersRaw.map((m) => ({
        id: m.id,
        name: m.name,
        color: m.color,
        retiredAt: m.retiredAt ? m.retiredAt.toISOString() : null,
        claimedByUserEmail: m.claimedByUser?.email ?? null,
        activePlayerSessionCount: m._count.playerSessions,
      })),
      recentEvents: recentEventsRaw.map((ev) => ({
        id: ev.id,
        action: ev.action,
        memberName: ev.memberName,
        awardTitle: ev.awardTitle,
        commanderName: ev.commanderName,
        createdAt: ev.createdAt.toISOString(),
      })),
      recentReports: recentReportsRaw.map((r) => ({
        id: r.id,
        targetType: r.targetType,
        reason: r.reason,
        status: r.status,
        createdAt: r.createdAt.toISOString(),
        resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : null,
      })),
    };

    return superJson(payload);
  } catch (err) {
    console.error("GET /api/super/boards/[boardId] failed:", err);
    return superJson({ error: "Unable to load board inspection details." }, 500);
  }
}
