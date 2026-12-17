import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { setAdminSessionCookie, verifyAdminPin } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

const loginSchema = z.object({
  pin: z.string().min(1, "Enter the Committee Vault PIN."),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "PIN required." },
        { status: 400 }
      );
    }

    if (!(process.env.ADMIN_PIN || "").trim()) {
      return NextResponse.json(
        { error: "ADMIN_PIN is not configured on the server." },
        { status: 503 }
      );
    }

    if (!verifyAdminPin(parsed.data.pin)) {
      return NextResponse.json(
        { error: "Access denied. The velvet rope remains firmly latched." },
        { status: 401 }
      );
    }

    await setAdminSessionCookie();
    return NextResponse.json({ authenticated: true });
  } catch (err) {
    console.error("POST /api/admin/login failed:", err);
    return NextResponse.json({ error: "Unable to verify PIN." }, { status: 500 });
  }
}
