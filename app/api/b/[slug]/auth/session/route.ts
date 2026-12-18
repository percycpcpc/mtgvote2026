import { NextRequest, NextResponse } from "next/server";
import { BoardContextNotFoundError, getBoardSeason } from "@/lib/board-context";
import { getHostSession, isEmailDeliveryConfigured } from "@/lib/host-auth";
import { isDiscordOAuthConfigured } from "@/lib/oauth";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    await getBoardSeason(slug);

    const session = await getHostSession(request);
    return NextResponse.json(
      {
        user: session
          ? {
              id: session.user.id,
              email: session.user.email,
              name: session.user.name,
              imageUrl: session.user.imageUrl ?? null,
            }
          : null,
        providers: {
          discord: isDiscordOAuthConfigured(),
          email: isEmailDeliveryConfigured(),
        },
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    if (err instanceof BoardContextNotFoundError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: 404, headers: { "Cache-Control": "private, no-store" } }
      );
    }
    console.error("GET /api/b/[slug]/auth/session failed:", err);
    return NextResponse.json(
      { error: "Unable to verify player sign-in session." },
      { status: 500, headers: { "Cache-Control": "private, no-store" } }
    );
  }
}
