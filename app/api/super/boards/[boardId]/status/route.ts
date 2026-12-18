import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { invalidateDefaultBoardSeasonCache } from "@/lib/board-context";
import { prisma } from "@/lib/prisma";
import { requireSuperAdminApi, superJson } from "@/lib/super-admin";

export const dynamic = "force-dynamic";

const statusSchema = z.object({
  disabled: z.boolean(),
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

    const parsed = statusSchema.safeParse(body);
    if (!parsed.success) {
      return superJson(
        { error: parsed.error.issues[0]?.message ?? "Invalid board status payload." },
        400
      );
    }

    const { boardId } = await context.params;
    const now = new Date();

    const board = await prisma.board.findUnique({
      where: { id: boardId },
      select: {
        id: true,
        slug: true,
        isDefault: true,
        disabledAt: true,
      },
    });

    if (!board) {
      return superJson({ error: "Board not found." }, 404);
    }

    if (parsed.data.disabled && board.isDefault) {
      return superJson(
        {
          error:
            "Cannot disable the default board; transfer or unset default first.",
        },
        400
      );
    }

    const nextDisabledAt = parsed.data.disabled ? now : null;

    const result = await prisma.$transaction(async (tx) => {
      const updated = await tx.board.update({
        where: { id: board.id },
        data: { disabledAt: nextDisabledAt },
        select: {
          id: true,
          slug: true,
          disabledAt: true,
        },
      });

      let revokedPlayerSessions = 0;
      if (parsed.data.disabled) {
        const revoked = await tx.playerSession.updateMany({
          where: {
            boardId: board.id,
            revokedAt: null,
          },
          data: {
            revokedAt: now,
          },
        });
        revokedPlayerSessions = revoked.count;
      }

      return { updated, revokedPlayerSessions };
    });

    invalidateDefaultBoardSeasonCache();

    console.info("[super-admin] board status updated", {
      boardId: board.id,
      slug: board.slug,
      disabled: parsed.data.disabled,
      revokedPlayerSessions: result.revokedPlayerSessions,
      actorEmail: auth.session.user.email,
    });

    return superJson({
      boardId: result.updated.id,
      disabled: result.updated.disabledAt !== null,
      disabledAt: result.updated.disabledAt
        ? result.updated.disabledAt.toISOString()
        : null,
      revokedPlayerSessions: result.revokedPlayerSessions,
    });
  } catch (err) {
    console.error("POST /api/super/boards/[boardId]/status failed:", err);
    return superJson({ error: "Unable to update board status." }, 500);
  }
}
