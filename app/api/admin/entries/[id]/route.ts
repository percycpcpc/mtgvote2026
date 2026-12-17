import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { serializeEntry } from "@/lib/serializers";

export const dynamic = "force-dynamic";

const adminPatchEntrySchema = z.object({
  ownerId: z.string().uuid().optional(),
  deckName: z.string().trim().max(80).optional(),
  tagline: z.string().trim().max(160).optional(),
  isDemo: z.boolean().optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    if (!(await isAdminAuthenticated())) {
      return NextResponse.json(
        { error: "Committee Vault authentication required." },
        { status: 401 }
      );
    }

    const { id } = await context.params;
    const body = await request.json();
    const parsed = adminPatchEntrySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid entry update." },
        { status: 400 }
      );
    }

    const updated = await prisma.entry.update({
      where: { id },
      data: parsed.data,
      include: { owner: true, submittedBy: true },
    });

    return NextResponse.json({ entry: serializeEntry(updated) });
  } catch (err) {
    console.error("PATCH /api/admin/entries/[id] failed:", err);
    return NextResponse.json({ error: "Unable to update entry." }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    if (!(await isAdminAuthenticated())) {
      return NextResponse.json(
        { error: "Committee Vault authentication required." },
        { status: 401 }
      );
    }
    const { id } = await context.params;
    await prisma.entry.delete({ where: { id } });
    return NextResponse.json({ deleted: true, id });
  } catch (err) {
    console.error("DELETE /api/admin/entries/[id] failed:", err);
    return NextResponse.json({ error: "Unable to delete entry." }, { status: 500 });
  }
}
