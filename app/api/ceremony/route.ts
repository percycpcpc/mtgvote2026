import { NextRequest, NextResponse } from "next/server";
import { getCeremonyData } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const viewerId = request.nextUrl.searchParams.get("viewerId");
    const data = await getCeremonyData(viewerId);
    return NextResponse.json(data);
  } catch (err) {
    console.error("GET /api/ceremony failed:", err);
    return NextResponse.json(
      { error: "Unable to load live ceremony standings." },
      { status: 500 }
    );
  }
}
