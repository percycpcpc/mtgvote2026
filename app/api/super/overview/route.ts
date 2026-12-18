import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  classifyBoardBillingBucket,
  createEmptyBillingBuckets,
  requireSuperAdminApi,
  serializeSuperClient,
  superJson,
  type SuperOverviewDTO,
} from "@/lib/super-admin";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireSuperAdminApi(request);
    if (auth instanceof NextResponse) {
      return auth;
    }

    const now = new Date();

    const [
      boardsForBuckets,
      openSeasonCount,
      memberCount,
      entryCount,
      ballotCount,
      upvoteCount,
      commentCount,
      inviteCount,
      openReportCount,
      usersRaw,
    ] = await Promise.all([
      prisma.board.findMany({
        select: {
          disabledAt: true,
          billing: {
            select: {
              source: true,
              effectiveStatus: true,
              trialEndsAt: true,
              paidThrough: true,
              cancelAtPeriodEnd: true,
              firstFailedAt: true,
              graceEndsAt: true,
            },
          },
        },
      }),
      prisma.season.count({ where: { status: "OPEN" } }),
      prisma.member.count(),
      prisma.entry.count(),
      prisma.ballot.count(),
      prisma.upvote.count(),
      prisma.deckComment.count(),
      prisma.invite.count(),
      prisma.contentReport.count({ where: { status: "open" } }),
      prisma.user.findMany({
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          email: true,
          name: true,
          imageUrl: true,
          createdAt: true,
          trialUsedAt: true,
          googleSubject: true,
          discordSubject: true,
          ownedBoards: {
            orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
            select: {
              id: true,
              slug: true,
              name: true,
              isDefault: true,
              disabledAt: true,
              billing: {
                select: {
                  source: true,
                  effectiveStatus: true,
                  trialEndsAt: true,
                  paidThrough: true,
                  cancelAtPeriodEnd: true,
                  firstFailedAt: true,
                  graceEndsAt: true,
                },
              },
              _count: {
                select: {
                  seasons: true,
                  members: true,
                  entries: true,
                  ballots: true,
                  deckComments: true,
                },
              },
            },
          },
        },
      }),
    ]);

    const billingBuckets = createEmptyBillingBuckets();
    let disabledBoardCount = 0;

    for (const board of boardsForBuckets) {
      if (board.disabledAt !== null) {
        disabledBoardCount += 1;
      }
      const bucket = classifyBoardBillingBucket(board, now);
      billingBuckets[bucket] += 1;
    }

    const clients = usersRaw.map((u) => serializeSuperClient(u, now));

    const payload: SuperOverviewDTO = {
      actor: {
        id: auth.session.user.id,
        email: auth.session.user.email,
        name: auth.session.user.name,
      },
      totals: {
        userCount: clients.length,
        boardCount: boardsForBuckets.length,
        disabledBoardCount,
        openSeasonCount,
        memberCount,
        entryCount,
        ballotCount,
        upvoteCount,
        commentCount,
        inviteCount,
        openReportCount,
      },
      billingBuckets,
      clients,
    };

    return superJson(payload);
  } catch (err) {
    console.error("GET /api/super/overview failed:", err);
    return superJson({ error: "Unable to load super admin overview." }, 500);
  }
}
