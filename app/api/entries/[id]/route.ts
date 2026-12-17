import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { serializeEntry } from "@/lib/serializers";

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
    const body = await request.json();
    const parsed = patchEntrySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid edit payload." },
        { status: 400 }
      );
    }

    const existing = await prisma.entry.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Entry not found." }, { status: 404 });
    }

    const isAdmin = await isAdminAuthenticated();
    const { actorId, ownerId, deckName, tagline } = parsed.data;
    const isOwnerOrSubmitter =
      Boolean(actorId) &&
      (actorId === existing.submittedById || actorId === existing.ownerId);

    if (!isAdmin && !isOwnerOrSubmitter) {
      return NextResponse.json(
        { error: "Only the submitter, deck pilot, or the Committee may edit this dossier." },
        { status: 403 }
      );
    }

    if (ownerId) {
      const targetOwner = await prisma.member.findUnique({ where: { id: ownerId } });
      if (!targetOwner) {
        return NextResponse.json({ error: "Selected owner does not exist." }, { status: 400 });
      }
    }

    const updated = await prisma.entry.update({
      where: { id },
      data: {
        ...(ownerId !== undefined ? { ownerId } : {}),
        ...(deckName !== undefined ? { deckName } : {}),
        ...(tagline !== undefined ? { tagline } : {}),
      },
      include: { owner: true, submittedBy: true },
    });

    return NextResponse.json({ entry: serializeEntry(updated) });
  } catch (err) {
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
    let actorId: string | undefined =
      request.nextUrl.searchParams.get("actorId") ?? undefined;

    try {
      const text = await request.text();
      if (text) {
        const parsed = deleteEntrySchema.safeParse(JSON.parse(text));
        if (parsed.success && parsed.data.actorId) {
          actorId = parsed.data.actorId;
        }
      }
    } catch {
      // ignore empty or non-JSON body on DELETE
    }

    const existing = await prisma.entry.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Entry not found." }, { status: 404 });
    }

    const isAdmin = await isAdminAuthenticated();
    const isOwnerOrSubmitter =
      Boolean(actorId) &&
      (actorId === existing.submittedById || actorId === existing.ownerId);

    if (!isAdmin && !isOwnerOrSubmitter) {
      return NextResponse.json(
        { error: "Only the submitter, deck pilot, or the Committee may strike this deck." },
        { status: 403 }
      );
    }

    await prisma.entry.delete({ where: { id } });
    return NextResponse.json({ deleted: true, id });
  } catch (err) {
    console.error("DELETE /api/entries/[id] failed:", err);
    return NextResponse.json({ error: "Unable to delete entry." }, { status: 500 });
  }
}
