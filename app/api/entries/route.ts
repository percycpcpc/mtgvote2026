import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { BoardContextNotFoundError } from "@/lib/board-context";
import { getPlayerSession } from "@/lib/player-auth";
import { prisma } from "@/lib/prisma";
import {
  RATE_LIMITS,
  buildRateLimitResponse,
  consumeRateLimit,
} from "@/lib/rate-limit";
import {
  enforceBoardWriteAccess,
  resolveRequestBoardSeason,
} from "@/lib/request-scope";
import { resolveCommanderByName } from "@/lib/scryfall";
import { getEntryInclude, serializeEntry } from "@/lib/serializers";

export const dynamic = "force-dynamic";

const MAX_SEASON_DECKS = 250;

const createEntrySchema = z.object({
  actorId: z.string().uuid("Invalid voter profile ID.").optional(),
  scryfallName: z
    .string()
    .trim()
    .min(1, "Please pick a Commander card.")
    .max(120, "Commander name too long."),
  ownerId: z.string().uuid("Valid deck owner required."),
  deckName: z
    .string()
    .trim()
    .max(80, "Deck nickname must be 80 characters or fewer.")
    .optional()
    .default(""),
  tagline: z
    .string()
    .trim()
    .max(160, "Roast tagline must be 160 characters or fewer.")
    .optional()
    .default(""),
});

export async function GET(request: NextRequest) {
  try {
    const ctx = await resolveRequestBoardSeason(request);
    const scope = ctx ? { boardId: ctx.board.id, seasonId: ctx.season.id } : null;
    const entries = await prisma.entry.findMany({
      where: {
        ...(scope ? { boardId: scope.boardId, seasonId: scope.seasonId } : {}),
        hiddenAt: null,
      },
      include: getEntryInclude(scope ?? undefined),
      orderBy: { createdAt: "asc" },
    });
    return NextResponse.json({ entries: entries.map(serializeEntry) });
  } catch (err) {
    if (err instanceof BoardContextNotFoundError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 404 });
    }
    console.error("GET /api/entries failed:", err);
    return NextResponse.json({ error: "Could not load entries." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await resolveRequestBoardSeason(request, { bypassCache: true });

    const writeError = enforceBoardWriteAccess(ctx);
    if (writeError) return writeError;

    const body = await request.json();
    const parsed = createEntrySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid nominee submission." },
        { status: 400 }
      );
    }

    const { actorId: claimedActorId, scryfallName, ownerId, deckName, tagline } =
      parsed.data;

    const sessionMemberId = await getPlayerSession(ctx?.board.id ?? "default", request);
    if (!sessionMemberId) {
      return NextResponse.json(
        {
          error: "PLAYER_SESSION_REQUIRED",
          message: "Claim your player badge before nominating a deck.",
        },
        { status: 401 }
      );
    }
    if (claimedActorId && claimedActorId !== sessionMemberId) {
      return NextResponse.json(
        {
          error: "FORBIDDEN_ACTOR_MISMATCH",
          message: "Submitted actor identity does not match your active player session.",
        },
        { status: 403 }
      );
    }

    const actorId = sessionMemberId;
    const scope = ctx ? { boardId: ctx.board.id, seasonId: ctx.season.id } : null;

    const nominateLimit = await consumeRateLimit({
      prefix: RATE_LIMITS.nominateMember.prefix,
      subject: `${scope?.boardId ?? "default"}:${actorId}`,
      limit: RATE_LIMITS.nominateMember.limit,
      windowMs: RATE_LIMITS.nominateMember.windowMs,
    });
    if (!nominateLimit.allowed) {
      return buildRateLimitResponse(
        nominateLimit.retryAfterSeconds,
        RATE_LIMITS.nominateMember.message
      );
    }

    const [actor, owner, seasonEntryCount] = await Promise.all([
      prisma.member.findUnique({ where: { id: actorId } }),
      prisma.member.findUnique({ where: { id: ownerId } }),
      scope
        ? prisma.entry.count({
            where: { boardId: scope.boardId, seasonId: scope.seasonId },
          })
        : Promise.resolve(0),
    ]);

    if (!actor || (scope && actor.boardId && actor.boardId !== scope.boardId)) {
      return NextResponse.json(
        { error: "Your player badge could not be found on this board." },
        { status: 403 }
      );
    }
    if (!owner || (scope && owner.boardId && owner.boardId !== scope.boardId)) {
      return NextResponse.json(
        { error: "The selected deck pilot is not on this board's roster." },
        { status: 400 }
      );
    }
    if (scope && seasonEntryCount >= MAX_SEASON_DECKS) {
      return NextResponse.json(
        {
          error: `This season has reached the ${MAX_SEASON_DECKS}-deck cap. Remove an entry or start a new season.`,
        },
        { status: 409 }
      );
    }

    const resolved = await resolveCommanderByName(scryfallName);
    if (!resolved) {
      return NextResponse.json(
        {
          error: `Scryfall has never heard of "${scryfallName}". Try selecting from the autocomplete dropdown.`,
        },
        { status: 400 }
      );
    }

    const boardId = scope?.boardId ?? owner.boardId ?? null;
    const seasonId = scope?.seasonId ?? null;

    const created = await prisma.entry.create({
      data: {
        ...(boardId ? { boardId } : {}),
        ...(seasonId ? { seasonId } : {}),
        scryfallId: resolved.scryfallId,
        commanderName: resolved.commanderName,
        imageUrl: resolved.imageUrl,
        artCropUrl: resolved.artCropUrl,
        displayImageUrl: resolved.displayImageUrl ?? null,
        artRefreshedAt: new Date(),
        setCode: resolved.setCode,
        colors: resolved.colors,
        deckName,
        tagline,
        ownerId: owner.id,
        submittedById: actor.id,
        isDemo: false,
      },
      include: getEntryInclude(scope ?? undefined),
    });

    if (scope && typeof prisma.season?.update === "function") {
      await prisma.season.update({
        where: { id: scope.seasonId },
        data: { revision: { increment: 1 } },
      });
    }

    return NextResponse.json({ entry: serializeEntry(created) }, { status: 201 });
  } catch (err) {
    if (err instanceof BoardContextNotFoundError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 404 });
    }
    console.error("POST /api/entries failed:", err);
    return NextResponse.json(
      { error: "The Academy scribe spilled ink on your nomination. Please retry." },
      { status: 500 }
    );
  }
}
