import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  extractClientIp,
  normalizeEmail,
  requestHostMagicLink,
  resolveBaseUrl,
} from "@/lib/host-auth";

export const dynamic = "force-dynamic";

const requestSchema = z.object({
  email: z
    .string()
    .trim()
    .min(3, "Enter a valid email address.")
    .max(254, "Email address is too long.")
    .email("Enter a valid email address."),
});

export async function POST(request: NextRequest) {
  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
    }

    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Enter a valid email address." },
        { status: 400 }
      );
    }

    const email = normalizeEmail(parsed.data.email);
    const ip = extractClientIp(request);
    const baseUrl = resolveBaseUrl(request);

    const result = await requestHostMagicLink({
      email,
      ip,
      baseUrl,
    });

    if (result.rateLimited) {
      return NextResponse.json(
        {
          error: "Too many sign-in emails requested. Please wait a few minutes and try again.",
          retryAfterSeconds: result.retryAfterSeconds ?? 900,
        },
        {
          status: 429,
          headers: {
            "Retry-After": String(result.retryAfterSeconds ?? 900),
            "Cache-Control": "private, no-store",
          },
        }
      );
    }

    const payload: Record<string, unknown> = {
      ok: true,
      message: "Check your email for a single-use sign-in link (valid for 15 minutes).",
    };

    // Only expose dev magic link outside production when RESEND_API_KEY is absent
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
    console.error("POST /api/host/auth/request failed:", err);
    return NextResponse.json(
      { error: "Unable to send sign-in link right now. Please try again." },
      { status: 500 }
    );
  }
}
