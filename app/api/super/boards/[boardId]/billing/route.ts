import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { invalidateDefaultBoardSeasonCache } from "@/lib/board-context";
import { prisma } from "@/lib/prisma";
import {
  classifyBoardBillingBucket,
  computeExtendedTrialEndsAt,
  requireSuperAdminApi,
  serializeSuperBilling,
  superJson,
} from "@/lib/super-admin";

export const dynamic = "force-dynamic";

const billingActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("comp_internal"),
  }),
  z.object({
    action: z.literal("extend_trial"),
    days: z
      .number()
      .int("Trial extension days must be a whole number.")
      .min(1, "Trial extension must be at least 1 day.")
      .max(90, "Trial extension cannot exceed 90 days."),
  }),
]);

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

    const parsed = billingActionSchema.safeParse(body);
    if (!parsed.success) {
      return superJson(
        { error: parsed.error.issues[0]?.message ?? "Invalid billing action." },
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
        billing: true,
      },
    });

    if (!board) {
      return superJson({ error: "Board not found." }, 404);
    }

    const updatedBilling =
      parsed.data.action === "comp_internal"
        ? await prisma.boardBilling.upsert({
            where: { boardId: board.id },
            create: {
              boardId: board.id,
              source: "internal",
              effectiveStatus: "active",
              trialEndsAt: null,
              graceEndsAt: null,
              firstFailedAt: null,
              cancelAtPeriodEnd: false,
              lastSyncedAt: now,
            },
            update: {
              source: "internal",
              effectiveStatus: "active",
              trialEndsAt: null,
              graceEndsAt: null,
              firstFailedAt: null,
              cancelAtPeriodEnd: false,
              lastSyncedAt: now,
            },
          })
        : await prisma.boardBilling.upsert({
            where: { boardId: board.id },
            create: {
              boardId: board.id,
              source: "trial",
              effectiveStatus: "trialing",
              trialEndsAt: computeExtendedTrialEndsAt(
                board.billing?.trialEndsAt,
                parsed.data.days,
                now
              ),
              firstFailedAt: null,
              graceEndsAt: null,
              cancelAtPeriodEnd: false,
              lastSyncedAt: now,
            },
            update: {
              source: "trial",
              effectiveStatus: "trialing",
              trialEndsAt: computeExtendedTrialEndsAt(
                board.billing?.trialEndsAt,
                parsed.data.days,
                now
              ),
              firstFailedAt: null,
              graceEndsAt: null,
              cancelAtPeriodEnd: false,
              lastSyncedAt: now,
            },
          });

    if (board.isDefault) {
      invalidateDefaultBoardSeasonCache();
    }

    console.info("[super-admin] board billing updated", {
      boardId: board.id,
      slug: board.slug,
      action: parsed.data.action,
      days: parsed.data.action === "extend_trial" ? parsed.data.days : undefined,
      actorEmail: auth.session.user.email,
    });

    return superJson({
      boardId: board.id,
      billing: serializeSuperBilling(updatedBilling),
      billingBucket: classifyBoardBillingBucket(
        { disabledAt: board.disabledAt, billing: updatedBilling },
        now
      ),
    });
  } catch (err) {
    console.error("POST /api/super/boards/[boardId]/billing failed:", err);
    return superJson({ error: "Unable to update board billing." }, 500);
  }
}
