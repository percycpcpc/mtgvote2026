import { NextRequest, NextResponse } from "next/server";
import {
  PLAYER_COOKIE_NAME,
  revokeCurrentPlayerSession,
} from "@/lib/player-auth";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    await revokeCurrentPlayerSession(request);
    const res = NextResponse.json(
      { ok: true },
      { headers: { "Cache-Control": "private, no-store" } }
    );
    res.cookies.set(PLAYER_COOKIE_NAME, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 0,
    });
    return res;
  } catch (err) {
    console.error("POST /api/b/[slug]/logout failed:", err);
    return NextResponse.json({ error: "Unable to sign out." }, { status: 500 });
  }
}
