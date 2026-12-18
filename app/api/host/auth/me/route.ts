import { NextRequest, NextResponse } from "next/server";
import { getHostSession } from "@/lib/host-auth";
import { getConfiguredOAuthProviders } from "@/lib/oauth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const oauthProviders = getConfiguredOAuthProviders();
    const session = await getHostSession(request);
    if (!session) {
      return NextResponse.json(
        { user: null, oauthProviders },
        { headers: { "Cache-Control": "private, no-store" } }
      );
    }

    return NextResponse.json(
      {
        user: {
          id: session.user.id,
          email: session.user.email,
          name: session.user.name,
          trialUsedAt: session.user.trialUsedAt
            ? session.user.trialUsedAt.toISOString()
            : null,
        },
        oauthProviders,
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (err) {
    console.error("GET /api/host/auth/me failed:", err);
    return NextResponse.json({ error: "Unable to verify host session." }, { status: 500 });
  }
}
