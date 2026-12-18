import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { invalidateDefaultBoardSeasonCache } from "@/lib/board-context";
import { runBackfill } from "@/scripts/backfill-boards.mjs";

export const dynamic = "force-dynamic";

const backfillSchema = z.object({
  dryRun: z.boolean().optional().default(false),
});

export async function POST(request: NextRequest) {
  try {
    if (!(await isAdminAuthenticated())) {
      return NextResponse.json(
        { error: "Committee Vault authentication required." },
        { status: 401 }
      );
    }

    let rawBody: unknown = {};
    try {
      const text = await request.text();
      if (text.trim()) rawBody = JSON.parse(text);
    } catch {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const parsed = backfillSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid backfill payload." }, { status: 400 });
    }

    const result = await runBackfill({
      prisma,
      dryRun: parsed.data.dryRun,
      ownerEmail: process.env.OWNER_EMAIL || undefined,
      logger: console,
    });

    if (!parsed.data.dryRun) {
      invalidateDefaultBoardSeasonCache();
    }

    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    console.error("POST /api/admin/backfill-boards failed:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Backfill failed." },
      { status: 500 }
    );
  }
}
