import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { BoardContextNotFoundError } from "@/lib/board-context";
import { getPlayerSession } from "@/lib/player-auth";
import { prisma } from "@/lib/prisma";
import {
  enforceBoardWriteAccess,
  resolveRequestBoardSeason,
} from "@/lib/request-scope";
import { getEntryInclude, serializeEntry } from "@/lib/serializers";

export const dynamic = "force-dynamic";

const patchEntrySchema = z.object({
  actorId: z.string().uuid().optional(),
  ownerId: z.string().uuid().optional(),
  deckName: z.string().trim().max(80).optional(),
  tagline: z.string().trim().max(160).optional(),
});

const deleteEntrySchema = z.object({
  actorId: z.string().uuid().optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const ctx = await resolveRequestBoardSeason(request, { bypassCache: true });

    const writeError = enforceBoardWriteAccess(ctx);
    if (writeError) return writeError;

    const body = await request.json();
    const parsed = patchEntrySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid edit payload." },
        { status: 400 }
      );
    }

    const scope = ctx ? { boardId: ctx.board.id, seasonId: ctx.season.id } : null;
    const existing = await prisma.entry.findUnique({ where: { id } });
    if (
      !existing ||
      (scope &&
        (existing.boardId !== scope.boardId || existing.seasonId !== scope.seasonId))
    ) {
      return NextResponse.json({ error: "Entry not found." }, { status: 404 });
    }

    const targetBoardId = scope?.boardId ?? existing.boardId ?? undefined;
    const [isAdmin, sessionMemberId] = await Promise.all([
      isAdminAuthenticated(targetBoardId),
      targetBoardId ? getPlayerSession(targetBoardId, request) : Promise.resolve(null),
    ]);

    const { actorId: claimedActorId, ownerId, deckName, tagline } = parsed.data;
    if (!isAdmin && claimedActorId && claimedActorId !== sessionMemberId) {
      return NextResponse.json(
        { error: "FORBIDDEN_ACTOR_MISMATCH" },
        { status: 403 }
      );
    }

    const isOwnerOrSubmitter =
      Boolean(sessionMemberId) &&
      (sessionMemberId === existing.submittedById ||
        sessionMemberId === existing.ownerId);

    if (!isAdmin && !isOwnerOrSubmitter) {
      return NextResponse.json(
        { error: "Only the submitter, deck pilot, or the board host may edit this deck." },
        { status: 403 }
      );
    }

    if (ownerId) {
      const targetOwner = await prisma.member.findUnique({ where: { id: ownerId } });
      if (
        !targetOwner ||
        (targetBoardId && targetOwner.boardId && targetOwner.boardId !== targetBoardId)
      ) {
        return NextResponse.json(
          { error: "Selected pilot does not belong to this board." },
          { status: 400 }
        );
      }
    }

    const updated = await prisma.entry.update({
      where: { id },
      data: {
        ...(ownerId !== undefined ? { ownerId } : {}),
        ...(deckName !== undefined ? { deckName } : {}),
        ...(tagline !== undefined ? { tagline } : {}),
      },
      include: getEntryInclude(scope ?? undefined),
    });

    return NextResponse.json({ entry: serializeEntry(updated) });
  } catch (err) {
    if (err instanceof BoardContextNotFoundError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 404 });
    }
    console.error("PATCH /api/entries/[id] failed:", err);
    return NextResponse.json({ error: "Unable to update entry." }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const ctx = await resolveRequestBoardSeason(request, { bypassCache: true });

    const writeError = enforceBoardWriteAccess(ctx);
    if (writeError) return writeError;

    let claimedActorId: string | undefined =
      request.nextUrl.searchParams.get("actorId") ?? undefined;

    try {
      const text = await request.text();
      if (text) {
        const parsed = deleteEntrySchema.safeParse(JSON.parse(text));
        if (parsed.success && parsed.data.actorId) {
          claimedActorId = parsed.data.actorId;
        }
      }
    } catch {
      // ignore empty or non-JSON body on DELETE
    }

    const scope = ctx ? { boardId: ctx.board.id, seasonId: ctx.season.id } : null;
    const existing = await prisma.entry.findUnique({ where: { id } });
    if (
      !existing ||
      (scope &&
        (existing.boardId !== scope.boardId || existing.seasonId !== scope.seasonId))
    ) {
      return NextResponse.json({ error: "Entry not found." }, { status: 404 });
    }

    const targetBoardId = scope?.boardId ?? existing.boardId ?? undefined;
    const [isAdmin, sessionMemberId] = await Promise.all([
      isAdminAuthenticated(targetBoardId),
      targetBoardId ? getPlayerSession(targetBoardId, request) : Promise.resolve(null),
    ]);

    if (!isAdmin && claimedActorId && claimedActorId !== sessionMemberId) {
      return NextResponse.json(
        { error: "FORBIDDEN_ACTOR_MISMATCH" },
        { status: 403 }
      );
    }

    const isOwnerOrSubmitter =
      Boolean(sessionMemberId) &&
      (sessionMemberId === existing.submittedById ||
        sessionMemberId === existing.ownerId);

    if (!isAdmin && !isOwnerOrSubmitter) {
      return NextResponse.json(
        { error: "Only the submitter, deck pilot, or the board host may remove this deck." },
        { status: 403 }
      );
    }

    await prisma.entry.delete({ where: { id } });
    return NextResponse.json({ deleted: true, id });
  } catch (err) {
    if (err instanceof BoardContextNotFoundError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 404 });
    }
    console.error("DELETE /api/entries/[id] failed:", err);
    return NextResponse.json({ error: "Unable to delete entry." }, { status: 500 });
  }
}
