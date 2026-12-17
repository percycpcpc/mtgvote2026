import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { serializeVoteEvent } from "@/lib/serializers";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const rawLimit = Number(request.nextUrl.searchParams.get("limit") ?? "20");
    const limit = Number.isFinite(rawLimit)
      ? Math.min(Math.max(Math.trunc(rawLimit), 1), 100)
      : 20;

    const events = await prisma.voteEvent.findMany({
      orderBy: { createdAt: "desc" },
      take: limit,
    });

    return NextResponse.json({ events: events.map(serializeVoteEvent) });
  } catch (err) {
    console.error("GET /api/events failed:", err);
    return NextResponse.json({ error: "Unable to fetch red carpet whispers." }, { status: 500 });
  }
}
