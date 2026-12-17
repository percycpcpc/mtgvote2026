import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { fetchCardById, isDeprecatedScryfallUrl } from "@/lib/scryfall";

export const dynamic = "force-dynamic";

const refreshArtSchema = z.object({
  force: z.boolean().optional().default(false),
  entryIds: z.array(z.string().uuid()).max(200).optional(),
});

function needsArtRefresh(entry: {
  imageUrl: string;
  artCropUrl: string;
  displayImageUrl: string | null;
  artRefreshedAt: Date | null;
}): boolean {
  return (
    !entry.artRefreshedAt ||
    !entry.displayImageUrl ||
    isDeprecatedScryfallUrl(entry.imageUrl) ||
    isDeprecatedScryfallUrl(entry.artCropUrl) ||
    isDeprecatedScryfallUrl(entry.displayImageUrl)
  );
}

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
      if (text.trim().length > 0) {
        rawBody = JSON.parse(text);
      }
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON payload." },
        { status: 400 }
      );
    }

    const parsed = refreshArtSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid refresh options." },
        { status: 400 }
      );
    }

    const { force, entryIds } = parsed.data;

    const entries = await prisma.entry.findMany({
      where: entryIds && entryIds.length > 0 ? { id: { in: entryIds } } : undefined,
      select: {
        id: true,
        scryfallId: true,
        commanderName: true,
        imageUrl: true,
        artCropUrl: true,
        displayImageUrl: true,
        artRefreshedAt: true,
      },
      orderBy: { createdAt: "asc" },
    });

    let refreshed = 0;
    let skipped = 0;
    const failures: Array<{ entryId: string; scryfallId: string; reason: string }> = [];

    for (const entry of entries) {
      if (!force && !needsArtRefresh(entry)) {
        skipped += 1;
        continue;
      }

      try {
        const resolved = await fetchCardById(entry.scryfallId);
        if (!resolved) {
          failures.push({
            entryId: entry.id,
            scryfallId: entry.scryfallId,
            reason: "Card not found or missing image URIs on Scryfall.",
          });
          continue;
        }

        await prisma.entry.update({
          where: { id: entry.id },
          data: {
            imageUrl: resolved.imageUrl,
            artCropUrl: resolved.artCropUrl,
            displayImageUrl: resolved.displayImageUrl ?? null,
            artRefreshedAt: new Date(),
          },
        });
        refreshed += 1;
      } catch (err) {
        failures.push({
          entryId: entry.id,
          scryfallId: entry.scryfallId,
          reason: err instanceof Error ? err.message : "Scryfall lookup failed.",
        });
      }
    }

    return NextResponse.json({
      ok: true,
      scanned: entries.length,
      refreshed,
      skipped,
      failed: failures.length,
      failures,
    });
  } catch (err) {
    console.error("POST /api/admin/refresh-art failed:", err);
    return NextResponse.json(
      { error: "Unable to refresh Scryfall card art." },
      { status: 500 }
    );
  }
}
