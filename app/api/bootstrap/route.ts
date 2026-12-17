import { NextRequest, NextResponse } from "next/server";
import { getBootstrapData } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const viewerId = request.nextUrl.searchParams.get("viewerId");
    const data = await getBootstrapData(viewerId);
    return NextResponse.json(data);
  } catch (err) {
    console.error("GET /api/bootstrap failed:", err);
    return NextResponse.json(
      { error: "Unable to load the Red Carpet dossier." },
      { status: 500 }
    );
  }
}
