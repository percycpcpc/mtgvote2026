import { NextRequest, NextResponse } from "next/server";
import { searchCommanders } from "@/lib/scryfall";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const q = (request.nextUrl.searchParams.get("q") ?? "").trim();
    if (q.length < 2) {
      return NextResponse.json({ suggestions: [] });
    }
    if (q.length > 80) {
      return NextResponse.json(
        { error: "Search query is too long." },
        { status: 400 }
      );
    }

    const suggestions = await searchCommanders(q);
    return NextResponse.json({ suggestions });
  } catch (err) {
    console.error("GET /api/scryfall/autocomplete failed:", err);
    return NextResponse.json(
      { error: "Scryfall oracle is momentarily distracted. Try again in a moment." },
      { status: 502 }
    );
  }
}
