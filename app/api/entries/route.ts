import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { resolveCommanderByName } from "@/lib/scryfall";
import { ENTRY_INCLUDE, serializeEntry } from "@/lib/serializers";

export const dynamic = "force-dynamic";

const createEntrySchema = z.object({
  actorId: z.string().uuid("Valid voter profile required."),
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

export async function GET() {
  try {
    const entries = await prisma.entry.findMany({
      include: ENTRY_INCLUDE,
      orderBy: { createdAt: "asc" },
    });
    return NextResponse.json({ entries: entries.map(serializeEntry) });
  } catch (err) {
    console.error("GET /api/entries failed:", err);
    return NextResponse.json({ error: "Could not load entries." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = createEntrySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid nominee submission." },
        { status: 400 }
      );
    }

    const { actorId, scryfallName, ownerId, deckName, tagline } = parsed.data;

    const [actor, owner] = await Promise.all([
      prisma.member.findUnique({ where: { id: actorId } }),
      prisma.member.findUnique({ where: { id: ownerId } }),
    ]);

    if (!actor) {
      return NextResponse.json(
        { error: "Your guest badge could not be found. Pick your name again." },
        { status: 400 }
      );
    }
    if (!owner) {
      return NextResponse.json(
        { error: "The selected deck pilot is not on the guest list." },
        { status: 400 }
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

    const created = await prisma.entry.create({
      data: {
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
      include: ENTRY_INCLUDE,
    });

    return NextResponse.json({ entry: serializeEntry(created) }, { status: 201 });
  } catch (err) {
    console.error("POST /api/entries failed:", err);
    return NextResponse.json(
      { error: "The Academy scribe spilled ink on your nomination. Please retry." },
      { status: 500 }
    );
  }
}
