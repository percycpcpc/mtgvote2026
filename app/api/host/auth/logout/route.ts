import { NextRequest, NextResponse } from "next/server";
import { revokeCurrentHostSession } from "@/lib/host-auth";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    await revokeCurrentHostSession(request);
    return NextResponse.json(
      { ok: true },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    console.error("POST /api/host/auth/logout failed:", err);
    return NextResponse.json({ error: "Unable to log out." }, { status: 500 });
  }
}
