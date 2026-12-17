import crypto from "node:crypto";
import { cookies } from "next/headers";
import { ADMIN_COOKIE_NAME } from "./constants";

function getAdminPin(): string {
  return (process.env.ADMIN_PIN || "").trim();
}

function computeExpectedToken(pin: string): string {
  return crypto
    .createHmac("sha256", `jankies-2026-vault:${pin}`)
    .update("committee-session-v1")
    .digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyAdminPin(pin: string): boolean {
  const expected = getAdminPin();
  if (!expected) return false;
  return safeEqual(pin.trim(), expected);
}

export async function isAdminAuthenticated(): Promise<boolean> {
  const expected = getAdminPin();
  if (!expected) return false;
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  if (!token) return false;
  return safeEqual(token, computeExpectedToken(expected));
}

export async function setAdminSessionCookie(): Promise<void> {
  const expected = getAdminPin();
  const cookieStore = await cookies();
  cookieStore.set(ADMIN_COOKIE_NAME, computeExpectedToken(expected), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 14, // 14 days
  });
}

export async function clearAdminSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(ADMIN_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}
