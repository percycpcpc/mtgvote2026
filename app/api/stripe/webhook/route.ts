import { NextRequest, NextResponse } from "next/server";
import {
  isStripeWebhookConfigured,
  StripeNotConfiguredError,
} from "@/lib/stripe";
import {
  StripeBillingError,
  verifyAndHandleStripeWebhook,
} from "@/lib/stripe-billing";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    if (!isStripeWebhookConfigured()) {
      return NextResponse.json(
        {
          error: "STRIPE_NOT_CONFIGURED",
          message: "Stripe webhook handling is not configured on this server.",
        },
        { status: 501 }
      );
    }

    const rawBody = await request.text();
    const signature = request.headers.get("stripe-signature");

    const result = await verifyAndHandleStripeWebhook({
      rawBody,
      signature,
    });

    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof StripeNotConfiguredError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: 501 }
      );
    }
    if (err instanceof StripeBillingError) {
      return NextResponse.json(
        { error: err.code, message: err.message },
        { status: err.status }
      );
    }
    console.error("POST /api/stripe/webhook failed:", err);
    return NextResponse.json(
      { error: "WEBHOOK_PROCESSING_FAILED" },
      { status: 500 }
    );
  }
}
