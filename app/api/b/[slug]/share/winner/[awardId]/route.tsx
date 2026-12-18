import { NextRequest, NextResponse } from "next/server";
import { extractClientIp } from "@/lib/host-auth";
import {
  RATE_LIMITS,
  buildRateLimitResponse,
  consumeRateLimit,
} from "@/lib/rate-limit";
import { prisma } from "@/lib/prisma";
import {
  renderWinnerShareCard,
  resolveShareFooterHost,
  type WinnerShareCardData,
} from "@/lib/share-card";
import type { SeasonSnapshotDTO } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function formatCrownedDate(isoOrDate: string | Date | null | undefined): string | null {
  if (!isoOrDate) return null;
  const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string; awardId: string }> }
) {
  try {
    const ip = extractClientIp(request);
    const shareLimit = await consumeRateLimit({
      prefix: RATE_LIMITS.shareCardIp.prefix,
      subject: ip,
      limit: RATE_LIMITS.shareCardIp.limit,
      windowMs: RATE_LIMITS.shareCardIp.windowMs,
    });
    if (!shareLimit.allowed) {
      return buildRateLimitResponse(
        shareLimit.retryAfterSeconds,
        RATE_LIMITS.shareCardIp.message
      );
    }

    const { slug, awardId } = await context.params;
    const normalizedSlug = String(slug ?? "").trim().toLowerCase();

    const board = await prisma.board.findUnique({
      where: { slug: normalizedSlug },
      select: { id: true, slug: true, name: true, disabledAt: true },
    });
    if (!board || board.disabledAt !== null) {
      return NextResponse.json({ error: "Board not found." }, { status: 404 });
    }

    const award = await prisma.award.findUnique({
      where: { id: awardId },
      select: {
        id: true,
        boardId: true,
        seasonId: true,
        title: true,
        sortOrder: true,
        artKey: true,
      },
    });
    if (!award || award.boardId !== board.id || !award.seasonId) {
      return NextResponse.json({ error: "Award not found." }, { status: 404 });
    }

    const season = await prisma.season.findUnique({
      where: { id: award.seasonId },
      select: {
        id: true,
        boardId: true,
        number: true,
        title: true,
        status: true,
        closedAt: true,
      },
    });
    if (!season || season.boardId !== board.id) {
      return NextResponse.json({ error: "Season not found." }, { status: 404 });
    }

    const displayHost = resolveShareFooterHost(request.url);
    const baseData: Omit<WinnerShareCardData, "mode"> = {
      boardSlug: board.slug,
      boardName: board.name,
      seasonNumber: season.number,
      seasonTitle: season.title,
      awardNumber: award.sortOrder,
      awardTitle: award.title,
      artKey: award.artKey ?? award.sortOrder,
      displayHost,
    };

    // Never leak live or sealed totals while voting is open or still in draft!
    if (season.status !== "CLOSED") {
      return renderWinnerShareCard(
        {
          ...baseData,
          mode: "in_progress",
        },
        {
          requestUrl: request.url,
          cacheControl: "private, no-store",
        }
      );
    }

    // Closed season: read ONLY from frozen SeasonResult snapshot / AwardWinner record
    const [seasonResult, awardWinner] = await Promise.all([
      typeof prisma?.seasonResult?.findUnique === "function"
        ? prisma.seasonResult.findUnique({
            where: {
              boardId_seasonId: {
                boardId: board.id,
                seasonId: season.id,
              },
            },
            select: { snapshotJson: true },
          })
        : Promise.resolve(null),
      typeof prisma?.awardWinner?.findUnique === "function"
        ? prisma.awardWinner.findUnique({
            where: {
              boardId_seasonId_awardId: {
                boardId: board.id,
                seasonId: season.id,
                awardId: award.id,
              },
            },
            include: {
              ownerMember: { select: { name: true, color: true } },
            },
          })
        : Promise.resolve(null),
    ]);

    const snapshot =
      seasonResult?.snapshotJson && typeof seasonResult.snapshotJson === "object"
        ? (seasonResult.snapshotJson as unknown as SeasonSnapshotDTO)
        : null;

    const snapshotAward = snapshot?.awards?.find((a) => a.award?.id === award.id) ?? null;
    const snapshotWinner = snapshotAward?.winner ?? snapshotAward?.standings?.[0] ?? null;

    if (snapshotWinner?.entry) {
      return renderWinnerShareCard(
        {
          ...baseData,
          awardNumber: snapshotAward?.award?.sortOrder ?? baseData.awardNumber,
          awardTitle: snapshotAward?.award?.title ?? baseData.awardTitle,
          artKey:
            snapshotAward?.award?.artKey ??
            snapshotAward?.award?.sortOrder ??
            baseData.artKey,
          closedDateLabel: formatCrownedDate(snapshot?.closedAt ?? season.closedAt),
          mode: "crowned",
          winner: {
            deckName: snapshotWinner.entry.deckName,
            commanderName: snapshotWinner.entry.commanderName,
            pilotName:
              snapshotWinner.owner?.name ??
              snapshotWinner.entry.owner?.name ??
              "Pilot",
            pilotColor:
              snapshotWinner.owner?.color ??
              snapshotWinner.entry.owner?.color ??
              "#48E3F5",
            totalScore: snapshotWinner.totalScore,
            upvoteCount:
              typeof snapshotWinner.upvoteCount === "number"
                ? snapshotWinner.upvoteCount
                : null,
          },
        },
        {
          requestUrl: request.url,
          cacheControl: "public, max-age=3600, s-maxage=86400",
        }
      );
    }

    if (awardWinner) {
      return renderWinnerShareCard(
        {
          ...baseData,
          awardTitle: awardWinner.awardTitle || baseData.awardTitle,
          closedDateLabel: formatCrownedDate(season.closedAt),
          mode: "crowned",
          winner: {
            deckName: awardWinner.deckName,
            commanderName: awardWinner.entryCommanderName,
            pilotName: awardWinner.ownerMember?.name ?? "Former Player",
            pilotColor: awardWinner.ownerMember?.color ?? "#48E3F5",
            totalScore: awardWinner.totalScore,
            upvoteCount: null,
          },
        },
        {
          requestUrl: request.url,
          cacheControl: "public, max-age=3600, s-maxage=86400",
        }
      );
    }

    return renderWinnerShareCard(
      {
        ...baseData,
        closedDateLabel: formatCrownedDate(season.closedAt),
        mode: "no_winner",
      },
      {
        requestUrl: request.url,
        cacheControl: "public, max-age=3600, s-maxage=86400",
      }
    );
  } catch (err) {
    console.error("GET /api/b/[slug]/share/winner/[awardId] failed:", err);
    return NextResponse.json(
      { error: "Unable to generate winner share card." },
      { status: 500 }
    );
  }
}
