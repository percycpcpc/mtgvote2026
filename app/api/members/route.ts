import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { BoardContextNotFoundError } from "@/lib/board-context";
import { getHostSession } from "@/lib/host-auth";
import {
  PLAYER_COOKIE_NAME,
  buildPlayerCookieOptions,
  createPlayerSession,
} from "@/lib/player-auth";
import { prisma } from "@/lib/prisma";
import {
  enforceBoardWriteAccess,
  resolveRequestBoardSeason,
} from "@/lib/request-scope";
import { pickNextPaletteColor } from "@/lib/scoring";
import { serializeMember } from "@/lib/serializers";

export const dynamic = "force-dynamic";

const MAX_ACTIVE_MEMBERS = 100;

const createMemberSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Please enter your name for the roster.")
    .max(40, "Player names must be 40 characters or fewer."),
});

export async function GET(request: NextRequest) {
  try {
    const ctx = await resolveRequestBoardSeason(request);
    const members = await prisma.member.findMany({
      where: ctx ? { boardId: ctx.board.id, retiredAt: null } : { retiredAt: null },
      orderBy: { createdAt: "asc" },
    });
    return NextResponse.json({ members: members.map(serializeMember) });
  } catch (err) {
    if (err instanceof BoardContextNotFoundError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 404 });
    }
    console.error("GET /api/members failed:", err);
    return NextResponse.json({ error: "Could not load guest list." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await resolveRequestBoardSeason(request, { bypassCache: true });

    const writeError = enforceBoardWriteAccess(ctx);
    if (writeError) return writeError;

    if (ctx && ctx.board.joinMode === "verified") {
      return NextResponse.json(
        { error: "INVITE_REQUIRED", message: "This board requires an invite link to join." },
        { status: 403 }
      );
    }

    let verifiedUserId: string | null = null;
    if (ctx && ctx.board.requireVerifiedPlayers) {
      const hostSession = await getHostSession(request);
      if (!hostSession) {
        return NextResponse.json(
          {
            error: "PLAYER_VERIFICATION_REQUIRED",
            message: "Sign in with Discord or email to claim a seat.",
          },
          { status: 401, headers: { "Cache-Control": "private, no-store" } }
        );
      }
      verifiedUserId = hostSession.user.id;
    }

    const body = await request.json();
    const parsed = createMemberSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid member name." },
        { status: 400 }
      );
    }

    const { name } = parsed.data;
    const scope = ctx ? { boardId: ctx.board.id, seasonId: ctx.season.id } : null;

    const existing = await prisma.member.findFirst({
      where: {
        ...(scope ? { boardId: scope.boardId } : {}),
        name: { equals: name, mode: "insensitive" },
      },
    });
    if (existing) {
      return NextResponse.json(
        {
          error: `"${existing.name}" is already on the roster. Claim their badge instead!`,
          existingMember: serializeMember(existing),
        },
        { status: 409 }
      );
    }

    const allMembers = await prisma.member.findMany({
      where: scope ? { boardId: scope.boardId } : undefined,
      select: { color: true, retiredAt: true },
    });
    const activeCount = allMembers.filter((m) => !m.retiredAt).length;
    if (activeCount >= MAX_ACTIVE_MEMBERS) {
      return NextResponse.json(
        {
          error: `This board has reached the ${MAX_ACTIVE_MEMBERS} active player cap. Ask your host to retire inactive players.`,
        },
        { status: 409 }
      );
    }

    const color = pickNextPaletteColor(allMembers.map((m) => m.color));

    const txResult = await prisma.$transaction(async (tx) => {
      if (scope && verifiedUserId) {
        const boundSeat = await tx.member.findFirst({
          where: {
            boardId: scope.boardId,
            claimedByUserId: verifiedUserId,
            retiredAt: null,
          },
          orderBy: { createdAt: "asc" },
        });
        if (boundSeat) {
          return {
            error: "ACCOUNT_ALREADY_BOUND" as const,
            message: `Your verified account is already bound to ${boundSeat.name} on this board. Choose ${boundSeat.name} to return to your seat, or sign out to use a different account.`,
            boundMember: serializeMember(boundSeat),
            status: 409 as const,
          };
        }
      }

      const createdMember = await tx.member.create({
        data: {
          ...(scope ? { boardId: scope.boardId } : {}),
          name,
          color,
          ...(verifiedUserId ? { claimedByUserId: verifiedUserId } : {}),
        },
      });

      if (scope && typeof tx.seasonMember?.upsert === "function") {
        await tx.seasonMember.upsert({
          where: {
            boardId_seasonId_memberId: {
              boardId: scope.boardId,
              seasonId: scope.seasonId,
              memberId: createdMember.id,
            },
          },
          update: {
            displayName: createdMember.name,
            color: createdMember.color,
            status: "active",
          },
          create: {
            boardId: scope.boardId,
            seasonId: scope.seasonId,
            memberId: createdMember.id,
            displayName: createdMember.name,
            color: createdMember.color,
            status: "active",
          },
        });
      }

      const sess = scope
        ? await createPlayerSession({
            boardId: scope.boardId,
            memberId: createdMember.id,
            userId: verifiedUserId,
            tx,
          })
        : null;

      return { ok: true as const, member: createdMember, playerSession: sess };
    });

    if ("error" in txResult) {
      return NextResponse.json(
        {
          error: txResult.error,
          message: txResult.message,
          boundMember: txResult.boundMember,
        },
        { status: txResult.status }
      );
    }

    const { member, playerSession } = txResult;

    const res = NextResponse.json({ member: serializeMember(member) }, { status: 201 });
    if (playerSession) {
      res.cookies.set(
        PLAYER_COOKIE_NAME,
        playerSession.rawToken,
        buildPlayerCookieOptions(playerSession.expiresAt)
      );
    }
    return res;
  } catch (err) {
    if (err instanceof BoardContextNotFoundError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 404 });
    }
    console.error("POST /api/members failed:", err);
    return NextResponse.json(
      { error: "Unable to add player to the roster." },
      { status: 500 }
    );
  }
}
