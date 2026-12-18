import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { BoardContextNotFoundError, getBoardSeason } from "@/lib/board-context";
import {
  BOARD_NOTE_MAX_LENGTH,
  canCreateBoardNote,
  canPinBoardNote,
  canWriteBoardNotebook,
  serializeBoardNote,
  validateBoardNoteText,
  type BoardNoteActor,
} from "@/lib/board-notes";
import { getHostSession } from "@/lib/host-auth";
import { getPlayerSession } from "@/lib/player-auth";
import { prisma } from "@/lib/prisma";
import {
  RATE_LIMITS,
  buildRateLimitResponse,
  consumeRateLimit,
} from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const createNoteSchema = z.object({
  text: z.string(),
  entryId: z.string().uuid().nullable().optional(),
  seasonId: z.string().uuid().nullable().optional(),
  isPinned: z.boolean().optional(),
});

const noteInclude = {
  authorUser: { select: { id: true, name: true } },
  authorMember: { select: { id: true, name: true, color: true } },
  entry: {
    select: {
      id: true,
      commanderName: true,
      deckName: true,
      hiddenAt: true,
      owner: { select: { name: true } },
    },
  },
  season: { select: { id: true, number: true, title: true } },
} as const;

async function resolveBoardNoteActor(
  board: { id: string; ownerUserId: string },
  request: NextRequest
): Promise<BoardNoteActor> {
  const [hostSession, playerMemberId] = await Promise.all([
    getHostSession(request),
    getPlayerSession(board.id, request),
  ]);

  const isHost = Boolean(hostSession && hostSession.user.id === board.ownerUserId);
  return {
    isHost,
    hostUserId: isHost ? hostSession!.user.id : null,
    playerMemberId,
  };
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const ctx = await getBoardSeason(slug);
    const actor = await resolveBoardNoteActor(ctx.board, request);

    const entryIdParam = request.nextUrl.searchParams.get("entryId")?.trim() || null;
    const seasonIdParam = request.nextUrl.searchParams.get("seasonId")?.trim() || null;

    const where: {
      boardId: string;
      entryId?: string;
      seasonId?: string;
    } = { boardId: ctx.board.id };

    if (entryIdParam) {
      where.entryId = entryIdParam;
    }
    if (seasonIdParam) {
      where.seasonId = seasonIdParam;
    }

    const rows = await prisma.boardNote.findMany({
      where,
      include: noteInclude,
      orderBy: [{ isPinned: "desc" }, { createdAt: "desc" }],
      take: 100,
    });

    const writeCheck = canWriteBoardNotebook(ctx.board);

    return NextResponse.json(
      {
        notes: rows.map((row) => serializeBoardNote(row, actor)),
        maxLength: BOARD_NOTE_MAX_LENGTH,
        notebookWritable: writeCheck.allowed,
        viewerCanCreate: writeCheck.allowed && canCreateBoardNote(actor),
        viewerIsHost: actor.isHost,
        viewerMemberId: actor.playerMemberId,
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    if (err instanceof BoardContextNotFoundError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 404 });
    }
    console.error("GET /api/b/[slug]/notes failed:", err);
    return NextResponse.json(
      { error: "Unable to load Roast Notebook notes." },
      { status: 500 }
    );
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const ctx = await getBoardSeason(slug);
    const actor = await resolveBoardNoteActor(ctx.board, request);

    if (!canCreateBoardNote(actor)) {
      return NextResponse.json(
        {
          error: "AUTH_REQUIRED",
          message: "Sign in as the board host or a pod player to post a roast note.",
        },
        { status: 401, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const writeCheck = canWriteBoardNotebook(ctx.board);
    if (!writeCheck.allowed) {
      return NextResponse.json(
        {
          error: writeCheck.reason ?? "BOARD_READ_ONLY",
          message: "This board is currently a read-only archive.",
        },
        { status: 403, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const rateSubject = actor.playerMemberId
      ? `${ctx.board.id}:member:${actor.playerMemberId}`
      : `${ctx.board.id}:host:${actor.hostUserId}`;
    const rate = await consumeRateLimit({
      prefix: RATE_LIMITS.noteMember.prefix,
      subject: rateSubject,
      limit: RATE_LIMITS.noteMember.limit,
      windowMs: RATE_LIMITS.noteMember.windowMs,
    });
    if (!rate.allowed) {
      return buildRateLimitResponse(rate.retryAfterSeconds, RATE_LIMITS.noteMember.message);
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
    }

    const parsed = createNoteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid note payload." },
        { status: 400 }
      );
    }

    const textCheck = validateBoardNoteText(parsed.data.text);
    if (!textCheck.ok) {
      return NextResponse.json({ error: textCheck.error }, { status: 400 });
    }

    const requestedPin = Boolean(parsed.data.isPinned);
    if (requestedPin && !canPinBoardNote(actor)) {
      return NextResponse.json(
        {
          error: "FORBIDDEN",
          message: "Only the board host can pin notes.",
        },
        { status: 403 }
      );
    }

    let resolvedEntryId: string | null = parsed.data.entryId ?? null;
    let resolvedSeasonId: string | null = parsed.data.seasonId ?? ctx.season.id;

    if (resolvedEntryId) {
      const entry = await prisma.entry.findUnique({
        where: { id: resolvedEntryId },
        select: { id: true, boardId: true, seasonId: true, hiddenAt: true },
      });
      if (!entry || entry.boardId !== ctx.board.id || entry.hiddenAt !== null) {
        return NextResponse.json(
          { error: "Referenced deck entry was not found on this board." },
          { status: 404 }
        );
      }
      if (!parsed.data.seasonId && entry.seasonId) {
        resolvedSeasonId = entry.seasonId;
      }
    }

    if (resolvedSeasonId) {
      const season = await prisma.season.findUnique({
        where: { id: resolvedSeasonId },
        select: { id: true, boardId: true },
      });
      if (!season || season.boardId !== ctx.board.id) {
        return NextResponse.json(
          { error: "Referenced season was not found on this board." },
          { status: 404 }
        );
      }
    }

    const created = await prisma.boardNote.create({
      data: {
        boardId: ctx.board.id,
        seasonId: resolvedSeasonId,
        entryId: resolvedEntryId,
        authorUserId: actor.isHost && !actor.playerMemberId ? actor.hostUserId : null,
        authorMemberId: actor.playerMemberId,
        text: textCheck.text,
        isPinned: requestedPin,
      },
      include: noteInclude,
    });

    return NextResponse.json(
      { note: serializeBoardNote(created, actor) },
      { status: 201, headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    if (err instanceof BoardContextNotFoundError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 404 });
    }
    console.error("POST /api/b/[slug]/notes failed:", err);
    return NextResponse.json(
      { error: "Unable to create Roast Notebook note." },
      { status: 500 }
    );
  }
}
