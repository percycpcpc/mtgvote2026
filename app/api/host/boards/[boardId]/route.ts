import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getBoardWriteAccess,
  invalidateDefaultBoardSeasonCache,
} from "@/lib/board-context";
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
import { isStripeCheckoutConfigured } from "@/lib/stripe";
import type {
  AdminDeckCommentDTO,
  ContentReportDTO,
  ContentReportStatus,
  ContentReportTargetType,
} from "@/lib/types";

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
      reportsRaw,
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
      typeof prisma?.contentReport?.findMany === "function"
        ? prisma.contentReport.findMany({
            where: { boardId: board.id },
            include: {
              reporterMember: { select: { id: true, name: true } },
            },
            orderBy: [{ createdAt: "desc" }],
            take: 50,
          })
        : Promise.resolve([]),
    ]);

    const claimedSet = new Set(claimedIds);
    const entries = entriesRaw.map(serializeEntry);
    const visibleEntries = entries.filter((e) => !e.hiddenAt);
    const visibleEntryIds = new Set(visibleEntries.map((e) => e.id));
    const visibleBallots = ballots.filter((b) => visibleEntryIds.has(b.entryId));
    const visibleUpvotes = upvotes.filter((u) => visibleEntryIds.has(u.entryId));
    const awards = awardsRaw.map(serializeAward);

    const awardPreview = awards.map((award) => {
      const awardBallots = visibleBallots.filter((b) => b.awardId === award.id);
      const awardUpvotes = visibleUpvotes.filter((u) => u.awardId === award.id);
      const raw = computeAwardStandings(
        visibleEntries,
        awardBallots,
        awardUpvotes,
        award.id
      );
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

    const entryById = new Map(entries.map((e) => [e.id, e]));
    const commentById = new Map(commentsRaw.map((c) => [c.id, c]));
    const memberById = new Map(membersRaw.map((m) => [m.id, m]));

    const reports: ContentReportDTO[] = reportsRaw.map((r) => {
      let targetLabel = r.targetId;
      let targetHidden: boolean | undefined;
      if (r.targetType === "entry") {
        const entry = entryById.get(r.targetId);
        targetLabel = entry
          ? `${entry.deckName || entry.commanderName} (${entry.owner.name})`
          : "Removed or past-season deck";
        targetHidden = Boolean(entry?.hiddenAt);
      } else if (r.targetType === "comment") {
        const comment = commentById.get(r.targetId);
        targetLabel = comment
          ? `"${comment.content.slice(0, 72)}${comment.content.length > 72 ? "…" : ""}"`
          : "Removed Table Talk note";
      } else if (r.targetType === "member") {
        const member = memberById.get(r.targetId);
        targetLabel = member ? member.name : "Unknown player";
      }

      return {
        id: r.id,
        boardId: r.boardId,
        reporterMemberId: r.reporterMemberId,
        reporterName: r.reporterMember?.name ?? "Unknown player",
        targetType: r.targetType as ContentReportTargetType,
        targetId: r.targetId,
        targetLabel,
        ...(targetHidden !== undefined ? { targetHidden } : {}),
        reason: r.reason,
        status: r.status as ContentReportStatus,
        createdAt: r.createdAt.toISOString(),
        resolvedAt: r.resolvedAt ? r.resolvedAt.toISOString() : null,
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
        isClaimed: claimedSet.has(m.id) || Boolean(m.claimedByUserId),
        isVerifiedClaim: Boolean(m.claimedByUserId),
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
          requireVerifiedPlayers: Boolean(board.requireVerifiedPlayers),
          isDefault: board.isDefault,
          createdAt: board.createdAt.toISOString(),
        },
        billing: {
          source: board.billing?.source ?? "trial",
          effectiveStatus:
            board.billing?.effectiveStatus === "pending"
              ? "pending"
              : (writeAccess?.effectiveStatus ?? board.billing?.effectiveStatus ?? "pending"),
          trialEndsAt: trialEndsAt ? trialEndsAt.toISOString() : null,
          trialDaysLeft,
          paidThrough: board.billing?.paidThrough
            ? board.billing.paidThrough.toISOString()
            : null,
          cancelAtPeriodEnd: board.billing?.cancelAtPeriodEnd ?? false,
          firstFailedAt: board.billing?.firstFailedAt
            ? board.billing.firstFailedAt.toISOString()
            : null,
          graceEndsAt: board.billing?.graceEndsAt
            ? board.billing.graceEndsAt.toISOString()
            : null,
          hasStripeCustomer: Boolean(board.billing?.stripeCustomerId),
          stripeConfigured: isStripeCheckoutConfigured(),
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
          totalEntries: visibleEntries.length,
          hiddenEntriesCount: entries.length - visibleEntries.length,
          openReportsCount: reports.filter((r) => r.status === "open").length,
          qualifiedAwards: awardPreview.filter((a) => a.qualifiesWinner).length,
          totalAwards: awards.length,
          awardPreview,
        },
        awards,
        roster,
        entries,
        recentComments,
        reports,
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

const updateBoardSettingsSchema = z
  .object({
    requireVerifiedPlayers: z.boolean().optional(),
    joinMode: z.enum(["open_claim", "verified"]).optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.requireVerifiedPlayers !== undefined || data.joinMode !== undefined,
    { message: "Provide at least one board setting to update." }
  );

export async function PATCH(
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
      return NextResponse.json(
        { error: "Board not found." },
        { status: 404, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON payload." },
        { status: 400, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const parsed = updateBoardSettingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid board settings payload." },
        { status: 400, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const updateData: {
      requireVerifiedPlayers?: boolean;
      joinMode?: "open_claim" | "verified";
    } = {};
    if (parsed.data.requireVerifiedPlayers !== undefined) {
      updateData.requireVerifiedPlayers = parsed.data.requireVerifiedPlayers;
    }
    if (parsed.data.joinMode !== undefined) {
      updateData.joinMode = parsed.data.joinMode;
    }

    const updated = await prisma.board.update({
      where: { id: board.id },
      data: updateData,
    });

    if (board.isDefault) {
      invalidateDefaultBoardSeasonCache();
    }

    return NextResponse.json(
      {
        ok: true,
        board: {
          id: updated.id,
          slug: updated.slug,
          name: updated.name,
          visibility: updated.visibility,
          joinMode: updated.joinMode,
          requireVerifiedPlayers: Boolean(updated.requireVerifiedPlayers),
          isDefault: updated.isDefault,
          createdAt: updated.createdAt.toISOString(),
        },
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    console.error("PATCH /api/host/boards/[boardId] failed:", err);
    return NextResponse.json(
      { error: "Unable to update board settings." },
      { status: 500 }
    );
  }
}
