import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { invalidateDefaultBoardSeasonCache } from "@/lib/board-context";
import { normalizeEmail } from "@/lib/host-auth";
import { prisma } from "@/lib/prisma";
import { requireSuperAdminApi, superJson } from "@/lib/super-admin";

export const dynamic = "force-dynamic";

const transferSchema = z.object({
  targetEmail: z
    .string()
    .trim()
    .email("Enter a valid target email address.")
    .max(254, "Target email is too long."),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ boardId: string }> }
) {
  try {
    const auth = await requireSuperAdminApi(request);
    if (auth instanceof NextResponse) {
      return auth;
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return superJson({ error: "Invalid JSON payload." }, 400);
    }

    const parsed = transferSchema.safeParse(body);
    if (!parsed.success) {
      return superJson(
        { error: parsed.error.issues[0]?.message ?? "Invalid target email." },
        400
      );
    }

    const { boardId } = await context.params;
    const targetEmail = normalizeEmail(parsed.data.targetEmail);

    const board = await prisma.board.findUnique({
      where: { id: boardId },
      select: {
        id: true,
        slug: true,
        isDefault: true,
        ownerUserId: true,
        owner: {
          select: {
            id: true,
            email: true,
            name: true,
          },
        },
      },
    });

    if (!board) {
      return superJson({ error: "Board not found." }, 404);
    }

    const targetUser = await prisma.user.upsert({
      where: { email: targetEmail },
      update: {},
      create: { email: targetEmail },
      select: {
        id: true,
        email: true,
        name: true,
      },
    });

    if (board.ownerUserId !== targetUser.id) {
      await prisma.board.update({
        where: { id: board.id },
        data: { ownerUserId: targetUser.id },
      });

      if (board.isDefault) {
        invalidateDefaultBoardSeasonCache();
      }
    }

    console.info("[super-admin] board ownership transferred", {
      boardId: board.id,
      slug: board.slug,
      previousOwnerEmail: board.owner.email,
      targetEmail: targetUser.email,
      actorEmail: auth.session.user.email,
    });

    return superJson({
      boardId: board.id,
      owner: {
        id: targetUser.id,
        email: targetUser.email,
        name: targetUser.name,
      },
    });
  } catch (err) {
    console.error("POST /api/super/boards/[boardId]/transfer failed:", err);
    return superJson({ error: "Unable to transfer board ownership." }, 500);
  }
}
