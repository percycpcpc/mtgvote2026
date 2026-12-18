import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getHostSession, resolveBaseUrl } from "@/lib/host-auth";
import { isStripeCheckoutConfigured, StripeNotConfiguredError } from "@/lib/stripe";
import {
  StripeBillingError,
  createBoardCheckoutSession,
} from "@/lib/stripe-billing";

export const dynamic = "force-dynamic";

const checkoutSchema = z.object({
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

    const parsed = checkoutSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Valid board ID required." },
        { status: 400 }
      );
    }

    if (!isStripeCheckoutConfigured()) {
      return NextResponse.json(
        {
          error: "STRIPE_NOT_CONFIGURED",
          message:
            "Stripe Checkout is not configured on this server yet ($5/month per board). Set STRIPE_SECRET_KEY and STRIPE_PRICE_ID to enable live checkout.",
        },
        { status: 501, headers: { "Cache-Control": "private, no-store" } }
      );
    }

    const result = await createBoardCheckoutSession({
      boardId: parsed.data.boardId,
      userId: session.user.id,
      userEmail: session.user.email,
      userName: session.user.name,
      baseUrl: resolveBaseUrl(request),
    });

    return NextResponse.json(
      {
        ok: true,
        url: result.url,
        sessionId: result.sessionId,
        trialIncluded: result.trialIncluded,
      },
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
    console.error("POST /api/host/billing/checkout failed:", err);
    return NextResponse.json(
      { error: "Unable to start billing checkout." },
      { status: 500 }
    );
  }
}
