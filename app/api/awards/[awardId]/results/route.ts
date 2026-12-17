import { NextRequest, NextResponse } from "next/server";
import { getAwardResultsData } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ awardId: string }> }
) {
  try {
    const { awardId } = await context.params;
    const viewerId = request.nextUrl.searchParams.get("viewerId");
    const data = await getAwardResultsData(awardId, viewerId);
    if (!data) {
      return NextResponse.json({ error: "Award category not found." }, { status: 404 });
    }
    return NextResponse.json(data);
  } catch (err) {
    console.error("GET /api/awards/[awardId]/results failed:", err);
    return NextResponse.json(
      { error: "Unable to fetch live standings for this category." },
      { status: 500 }
    );
  }
}
