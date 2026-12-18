import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  requireSuperAdminApi,
  serializeSuperBoardSummary,
  superJson,
} from "@/lib/super-admin";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireSuperAdminApi(request);
    if (auth instanceof NextResponse) {
      return auth;
    }

    const now = new Date();

    const [boardsRaw, activeSessions, verifiedMembers, eventLatest, commentLatest] =
      await Promise.all([
        prisma.board.findMany({
          orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
          include: {
            owner: {
              select: {
                id: true,
                email: true,
                name: true,
              },
            },
            billing: true,
            seasons: {
              orderBy: { number: "desc" },
              select: {
                id: true,
                number: true,
                title: true,
                status: true,
                openedAt: true,
                closedAt: true,
              },
            },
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
        }),
        prisma.playerSession.findMany({
          where: {
            revokedAt: null,
            expiresAt: { gt: now },
          },
          select: {
            boardId: true,
            memberId: true,
          },
        }),
        prisma.member.findMany({
          where: {
            boardId: { not: null },
            claimedByUserId: { not: null },
          },
          select: {
            id: true,
            boardId: true,
          },
        }),
        prisma.voteEvent.groupBy({
          by: ["boardId"],
          where: { boardId: { not: null } },
          _max: { createdAt: true },
        }),
        prisma.deckComment.groupBy({
          by: ["boardId"],
          where: { boardId: { not: null } },
          _max: { createdAt: true },
        }),
      ]);

    const verifiedByBoard = new Map<string, Set<string>>();
    const claimedByBoard = new Map<string, Set<string>>();

    for (const m of verifiedMembers) {
      if (!m.boardId) continue;
      let vSet = verifiedByBoard.get(m.boardId);
      if (!vSet) {
        vSet = new Set<string>();
        verifiedByBoard.set(m.boardId, vSet);
      }
      vSet.add(m.id);

      let cSet = claimedByBoard.get(m.boardId);
      if (!cSet) {
        cSet = new Set<string>();
        claimedByBoard.set(m.boardId, cSet);
      }
      cSet.add(m.id);
    }

    for (const s of activeSessions) {
      let cSet = claimedByBoard.get(s.boardId);
      if (!cSet) {
        cSet = new Set<string>();
        claimedByBoard.set(s.boardId, cSet);
      }
      cSet.add(s.memberId);
    }

    const latestEventMap = new Map<string, Date | null>();
    for (const row of eventLatest) {
      if (row.boardId) {
        latestEventMap.set(row.boardId, row._max.createdAt);
      }
    }

    const latestCommentMap = new Map<string, Date | null>();
    for (const row of commentLatest) {
      if (row.boardId) {
        latestCommentMap.set(row.boardId, row._max.createdAt);
      }
    }

    const boards = boardsRaw.map((b) =>
      serializeSuperBoardSummary(
        {
          id: b.id,
          slug: b.slug,
          name: b.name,
          isDefault: b.isDefault,
          visibility: b.visibility,
          joinMode: b.joinMode,
          requireVerifiedPlayers: Boolean(b.requireVerifiedPlayers),
          disabledAt: b.disabledAt,
          createdAt: b.createdAt,
          updatedAt: b.updatedAt,
          owner: b.owner,
          billing: b.billing,
          seasons: b.seasons,
          counts: {
            seasons: b._count.seasons,
            members: b._count.members,
            claimedMembers: claimedByBoard.get(b.id)?.size ?? 0,
            verifiedMembers: verifiedByBoard.get(b.id)?.size ?? 0,
            entries: b._count.entries,
            ballots: b._count.ballots,
            upvotes: b._count.upvotes,
            comments: b._count.deckComments,
            invites: b._count.invites,
            playerSessions: b._count.playerSessions,
            notes: b._count.boardNotes,
            openReports: b._count.contentReports,
          },
          latestEventAt: latestEventMap.get(b.id) ?? null,
          latestCommentAt: latestCommentMap.get(b.id) ?? null,
        },
        now
      )
    );

    return superJson({ boards });
  } catch (err) {
    console.error("GET /api/super/boards failed:", err);
    return superJson({ error: "Unable to load platform boards." }, 500);
  }
}
