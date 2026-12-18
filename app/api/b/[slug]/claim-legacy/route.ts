import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { BoardContextNotFoundError, getBoardSeason } from "@/lib/board-context";
import { extractClientIp, getHostSession } from "@/lib/host-auth";
import {
  PLAYER_COOKIE_NAME,
  buildPlayerCookieOptions,
  createPlayerSession,
  isMemberClaimed,
} from "@/lib/player-auth";
import { prisma } from "@/lib/prisma";
import {
  RATE_LIMITS,
  buildRateLimitResponse,
  consumeRateLimit,
} from "@/lib/rate-limit";
import { enforceBoardWriteAccess } from "@/lib/request-scope";
import { serializeMember } from "@/lib/serializers";

export const dynamic = "force-dynamic";

const claimLegacySchema = z.object({
  memberId: z.string().uuid("Valid player ID required."),
});

/**
 * Smooth one-time migration from legacy `localStorage.actor` to a real revocable `PlayerSession` cookie.
 * Permitted only on `open_claim` boards (such as the default board and unlisted friend pods)
 * for unclaimed seats, or when authenticated as the board host/admin.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const ctx = await getBoardSeason(slug);
    const now = new Date();

    const writeError = enforceBoardWriteAccess(ctx, now);
    if (writeError) return writeError;

    const ip = extractClientIp(request);
    const joinLimit = await consumeRateLimit({
      prefix: RATE_LIMITS.joinBoard.prefix,
      subject: `${ctx.board.id}:${ip}`,
      limit: RATE_LIMITS.joinBoard.limit,
      windowMs: RATE_LIMITS.joinBoard.windowMs,
      now,
    });
    if (!joinLimit.allowed) {
      return buildRateLimitResponse(
        joinLimit.retryAfterSeconds,
        RATE_LIMITS.joinBoard.message
      );
    }

    if (ctx.board.requireVerifiedPlayers) {
      return NextResponse.json(
        {
          error: "PLAYER_VERIFICATION_REQUIRED",
          message: "Sign in with Discord or email to claim a seat.",
        },
        { status: 401, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    if (ctx.board.joinMode !== "open_claim") {
      return NextResponse.json(
        {
          error: "VERIFIED_BOARD_REQUIRED",
          message: "Legacy seat migration is not enabled on verified boards.",
        },
        { status: 403 }
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
    }

    const parsed = claimLegacySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid migration payload." },
        { status: 400 }
      );
    }

    const { memberId } = parsed.data;
    const [member, isHostOrAdmin, hostSession] = await Promise.all([
      prisma.member.findUnique({ where: { id: memberId } }),
      isAdminAuthenticated(ctx.board.id),
      getHostSession(request, now),
    ]);

    if (!member || member.boardId !== ctx.board.id || member.retiredAt !== null) {
      return NextResponse.json(
        { error: "Player seat not found on this board." },
        { status: 404 }
      );
    }

    const memberClaimedByUserId =
      (member as { claimedByUserId?: string | null }).claimedByUserId ?? null;
    if (memberClaimedByUserId) {
      if (!hostSession || hostSession.user.id !== memberClaimedByUserId) {
        return NextResponse.json(
          {
            error: "MEMBER_ALREADY_CLAIMED",
            message:
              "This player seat is bound to a verified account. Ask your host for a personal recovery invite link.",
          },
          { status: 409 }
        );
      }
      await prisma.playerSession.updateMany({
        where: { boardId: ctx.board.id, memberId: member.id, revokedAt: null },
        data: { revokedAt: now },
      });
    }

    const alreadyClaimed = memberClaimedByUserId
      ? false
      : await isMemberClaimed(ctx.board.id, member.id, undefined, now);
    if (alreadyClaimed) {
      if (ctx.board.joinMode === "open_claim") {
        // Free seat reclaim on open-claim boards: revoke older device sessions for this seat.
        await prisma.playerSession.updateMany({
          where: { boardId: ctx.board.id, memberId: member.id, revokedAt: null },
          data: { revokedAt: now },
        });
      } else if (!isHostOrAdmin) {
        return NextResponse.json(
          {
            error: "MEMBER_ALREADY_CLAIMED",
            message:
              "This player seat has already been claimed on another device. Ask your host for a personal recovery invite link.",
          },
          { status: 409 }
        );
      }
    }

    const session = await createPlayerSession({
      boardId: ctx.board.id,
      memberId: member.id,
      userId: memberClaimedByUserId && hostSession ? hostSession.user.id : null,
      now,
    });

    const res = NextResponse.json(
      {
        ok: true,
        migrated: true,
        member: serializeMember(member),
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );

    res.cookies.set(
      PLAYER_COOKIE_NAME,
      session.rawToken,
      buildPlayerCookieOptions(session.expiresAt)
    );
    return res;
  } catch (err) {
    if (err instanceof BoardContextNotFoundError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 404 });
    }
    console.error("POST /api/b/[slug]/claim-legacy failed:", err);
    return NextResponse.json(
      { error: "Unable to confirm player identity." },
      { status: 500 }
    );
  }
}
