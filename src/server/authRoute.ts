import "server-only";
import { cookies } from "next/headers";
import { z } from "zod";
import { GUEST_COOKIE, SESSION_COOKIE, signSession } from "./accounts";
import { PROFILE_COOKIE } from "./access";

export const emailSchema = z.string().trim().email("Enter a valid email address.").max(200);
export const passwordSchema = z.string().min(8, "Use at least 8 characters.").max(200);
export const codeSchema = z.string().trim().max(40);

/** Very small in-memory limiter (per server instance) for sign-in and code attempts. */
const attempts = new Map<string, { n: number; until: number }>();
export function limited(key: string): boolean {
  const a = attempts.get(key);
  return Boolean(a && a.until > Date.now());
}
export function fail_(key: string) {
  const n = (attempts.get(key)?.n ?? 0) + 1;
  attempts.set(key, { n, until: n >= 8 ? Date.now() + 5 * 60000 : 0 });
}
export const clearAttempts = (key: string) => attempts.delete(key);
export const clientKey = (req: Request) => req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";

export async function startSession(email: string) {
  const jar = await cookies();
  const s = signSession(email);
  jar.set(SESSION_COOKIE, s.value, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: s.maxAge });
  jar.delete(GUEST_COOKIE);
  jar.delete(PROFILE_COOKIE); // a signed-in person sees their own linked data
}
