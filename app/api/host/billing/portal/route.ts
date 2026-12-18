import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getHostSession, resolveBaseUrl } from "@/lib/host-auth";
import { isStripeConfigured, StripeNotConfiguredError } from "@/lib/stripe";
import {
  StripeBillingError,
  createBoardPortalSession,
} from "@/lib/stripe-billing";

export const dynamic = "force-dynamic";

const portalSchema = z.object({
  boardId: z.string().uuid("Valid board ID required."),
});

export async function POST(request: NextRequest) {
  try {
    const session = await getHostSession(request);
    if (!session) {
      return NextResponse.json({ error: "Host sign-in required." }, { status: 401 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
    }

    const parsed = portalSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Valid board ID required." },
        { status: 400 }
      );
    }

    if (!isStripeConfigured()) {
      return NextResponse.json(
        {
          error: "STRIPE_NOT_CONFIGURED",
          message:
            "Stripe Billing Portal is not configured on this server yet. Set STRIPE_SECRET_KEY to enable billing management.",
        },
        { status: 501, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const result = await createBoardPortalSession({
      boardId: parsed.data.boardId,
      userId: session.user.id,
      baseUrl: resolveBaseUrl(request),
    });

    return NextResponse.json(
      { ok: true, url: result.url },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    if (err instanceof StripeNotConfiguredError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: 501, headers: { "Cache-Control": "private, no-store" } }
      );
    }
    if (err instanceof StripeBillingError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.status, headers: { "Cache-Control": "private, no-store" } }
      );
    }
    console.error("POST /api/host/billing/portal failed:", err);
    return NextResponse.json(
      { error: "Unable to open Stripe Billing Portal." },
      { status: 500 }
    );
  }
}
