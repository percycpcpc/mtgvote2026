import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getHostSession, getOwnedBoard } from "@/lib/host-auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const resolveReportSchema = z.object({
  status: z.enum(["open", "dismissed", "actioned"]),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ boardId: string; reportId: string }> }
) {
  try {
    const session = await getHostSession(request);
    if (!session) {
      return NextResponse.json(
        { error: "Host sign-in required." },
        { status: 401, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const { boardId, reportId } = await context.params;
    const board = await getOwnedBoard(boardId, session.user.id);
    if (!board) {
      return NextResponse.json({ error: "Board not found." }, { status: 404 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
    }

    const parsed = resolveReportSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid report status." },
        { status: 400 }
      );
    }

    const existing = await prisma.contentReport.findUnique({
      where: { id: reportId },
    });
    if (!existing || existing.boardId !== board.id) {
      return NextResponse.json({ error: "Report not found." }, { status: 404 });
    }

    const now = new Date();
    const updated = await prisma.contentReport.update({
      where: { id: existing.id },
      data: {
        status: parsed.data.status,
        resolvedAt: parsed.data.status === "open" ? null : now,
      },
    });

    return NextResponse.json(
      {
        ok: true,
        report: {
          id: updated.id,
          status: updated.status,
          resolvedAt: updated.resolvedAt ? updated.resolvedAt.toISOString() : null,
        },
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    console.error("PATCH /api/host/boards/[boardId]/reports/[reportId] failed:", err);
    return NextResponse.json(
      { error: "Unable to update moderation report." },
      { status: 500 }
    );
  }
}
