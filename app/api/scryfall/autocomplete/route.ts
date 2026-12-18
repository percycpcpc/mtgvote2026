import { NextRequest, NextResponse } from "next/server";
import { extractClientIp } from "@/lib/host-auth";
import {
  RATE_LIMITS,
  buildRateLimitResponse,
  consumeRateLimit,
} from "@/lib/rate-limit";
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

    const ip = extractClientIp(request);
    const searchLimit = await consumeRateLimit({
      prefix: RATE_LIMITS.searchIp.prefix,
      subject: ip,
      limit: RATE_LIMITS.searchIp.limit,
      windowMs: RATE_LIMITS.searchIp.windowMs,
    });
    if (!searchLimit.allowed) {
      return buildRateLimitResponse(
        searchLimit.retryAfterSeconds,
        RATE_LIMITS.searchIp.message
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
