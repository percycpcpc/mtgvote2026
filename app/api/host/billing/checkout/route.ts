import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getHostSession, getOwnedBoard } from "@/lib/host-auth";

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

    const board = await getOwnedBoard(parsed.data.boardId, session.user.id);
    if (!board) {
      return NextResponse.json({ error: "Board not found." }, { status: 404 });
    }

    if (!(process.env.STRIPE_SECRET_KEY || "").trim()) {
      return NextResponse.json(
        {
          error: "STRIPE_NOT_CONFIGURED",
          message:
            "Stripe Checkout will be activated in Phase 2 ($5/month per board). Contact Percy for early pilot activation.",
        },
        { status: 501 }
      );
    }

    return NextResponse.json(
      {
        error: "STRIPE_NOT_CONFIGURED",
        message: "Stripe Checkout session wiring is scheduled for Phase 2.",
      },
      { status: 501 }
    );
  } catch (err) {
    console.error("POST /api/host/billing/checkout failed:", err);
    return NextResponse.json(
      { error: "Unable to start billing checkout." },
      { status: 500 }
    );
  }
}
