import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { BoardContextNotFoundError, getBoardSeason } from "@/lib/board-context";
import {
  extractClientIp,
  normalizeEmail,
  requestHostMagicLink,
  resolveBaseUrl,
} from "@/lib/host-auth";
import { RATE_LIMITS, buildRateLimitResponse } from "@/lib/rate-limit";
import { buildBoardJoinReturnPath } from "@/lib/safe-return-path";

export const dynamic = "force-dynamic";

const playerMagicLinkSchema = z.object({
  email: z
    .string()
    .trim()
    .min(3, "Enter a valid email address.")
    .max(254, "Email address is too long.")
    .email("Enter a valid email address."),
  inviteToken: z.string().trim().min(1).max(256).optional(),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const ctx = await getBoardSeason(slug);

    if (!ctx.board.requireVerifiedPlayers) {
      return NextResponse.json(
        {
          error: "VERIFIED_PLAYERS_NOT_ENABLED",
          message: "This board does not require verified player sign-in.",
        },
        { status: 403, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON payload." },
        { status: 400, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const parsed = playerMagicLinkSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Enter a valid email address." },
        { status: 400, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const redirectPath = buildBoardJoinReturnPath(
      ctx.board.slug,
      parsed.data.inviteToken
    );
    if (!redirectPath) {
      return NextResponse.json(
        { error: "INVALID_INVITE_TOKEN", message: "Invalid invite token." },
        { status: 400, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const email = normalizeEmail(parsed.data.email);
    const ip = extractClientIp(request);
    const baseUrl = resolveBaseUrl(request);

    const result = await requestHostMagicLink({
      email,
      ip,
      baseUrl,
      redirectPath,
    });

    if (result.rateLimited) {
      return buildRateLimitResponse(
        result.retryAfterSeconds ?? 900,
        RATE_LIMITS.loginEmail.message
      );
    }

    const payload: Record<string, unknown> = {
      ok: true,
      message: "Check your email for a single-use sign-in link (valid for 15 minutes).",
    };

    if (
      process.env.NODE_ENV !== "production" &&
      !(process.env.RESEND_API_KEY || "").trim() &&
      result.devMagicLink
    ) {
      payload.devMagicLink = result.devMagicLink;
    }

    return NextResponse.json(payload, {
      status: 200,
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (err) {
    if (err instanceof BoardContextNotFoundError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: 404, headers: { "Cache-Control": "private, no-store" } }
      );
    }
    console.error("POST /api/b/[slug]/auth/request failed:", err);
    return NextResponse.json(
      { error: "Unable to send sign-in link right now. Please try again." },
      { status: 500, headers: { "Cache-Control": "private, no-store" } }
    );
  }
}
