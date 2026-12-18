import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getBoardWriteAccess } from "@/lib/board-context";
import {
  generateOpaqueToken,
  getHostSession,
  getOwnedBoard,
  hashToken,
  resolveBaseUrl,
} from "@/lib/host-auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const createInviteSchema = z.object({
  maxUses: z.number().int().min(1).max(200).optional(),
  expiresInDays: z.number().int().min(1).max(90).optional().default(14),
  reservedMemberId: z.string().uuid().nullable().optional(),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ boardId: string }> }
) {
  try {
    const session = await getHostSession(request);
    if (!session) {
      return NextResponse.json({ error: "Host sign-in required." }, { status: 401 });
    }

    const { boardId } = await context.params;
    const board = await getOwnedBoard(boardId, session.user.id);
    if (!board) {
      return NextResponse.json({ error: "Board not found." }, { status: 404 });
    }

    const activeSeason = await prisma.season.findFirst({
      where: { boardId: board.id },
      orderBy: { number: "desc" },
    });
    const now = new Date();
    // Allow invite creation during initial DRAFT setup (pending trial) or writable OPEN seasons; block on lapsed/expired boards
    const isInitialDraftPending =
      activeSeason?.status === "DRAFT" &&
      board.billing?.source === "trial" &&
      board.billing?.effectiveStatus === "pending";

    if (activeSeason && !isInitialDraftPending) {
      const access = getBoardWriteAccess(board, activeSeason, now);
      if (!access.canWrite) {
        return NextResponse.json(
          {
            error: access.reason ?? "BOARD_READ_ONLY",
            message: "Cannot create invite links while this board is read-only or closed.",
          },
          { status: access.reason === "SEASON_CLOSED" ? 409 : 403 }
        );
      }
    }

    let body: unknown = {};
    try {
      const text = await request.text();
      if (text.trim()) body = JSON.parse(text);
    } catch {
      return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
    }

    const parsed = createInviteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid invite options." },
        { status: 400 }
      );
    }

    const { reservedMemberId, expiresInDays } = parsed.data;
    const maxUses = reservedMemberId ? 1 : (parsed.data.maxUses ?? 30);

    if (reservedMemberId) {
      const member = await prisma.member.findUnique({
        where: { id: reservedMemberId },
        select: { id: true, boardId: true, retiredAt: true },
      });
      if (!member || member.boardId !== board.id || member.retiredAt !== null) {
        return NextResponse.json(
          { error: "Reserved member not found on this board." },
          { status: 404 }
        );
      }
    }

    const rawToken = generateOpaqueToken();
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(now.getTime() + expiresInDays * 24 * 60 * 60 * 1000);

    const invite = await prisma.invite.create({
      data: {
        boardId: board.id,
        reservedMemberId: reservedMemberId ?? null,
        tokenHash,
        expiresAt,
        maxUses,
        usedCount: 0,
        createdByUserId: session.user.id,
      },
      include: {
        reservedMember: { select: { id: true, name: true, color: true } },
      },
    });

    const baseUrl = resolveBaseUrl(request);
    const joinPath = `/b/${encodeURIComponent(board.slug)}/join/${encodeURIComponent(rawToken)}`;
    const joinUrl = `${baseUrl}${joinPath}`;

    return NextResponse.json(
      {
        invite: {
          id: invite.id,
          reservedMember: invite.reservedMember,
          maxUses: invite.maxUses,
          usedCount: invite.usedCount,
          expiresAt: invite.expiresAt ? invite.expiresAt.toISOString() : null,
          revokedAt: null,
          createdAt: invite.createdAt.toISOString(),
        },
        rawToken,
        joinPath,
        joinUrl,
      },
      { status: 201, headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    console.error("POST /api/host/boards/[boardId]/invites failed:", err);
    return NextResponse.json(
      { error: "Unable to create invite link." },
      { status: 500 }
    );
  }
}
