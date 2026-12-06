import "server-only";
import { cookies } from "next/headers";
import { z } from "zod";
import { GUEST_COOKIE, SESSION_COOKIE, signSession } from "./accounts";
import { ADMIN_COOKIE, PROFILE_COOKIE } from "./access";

export const emailSchema = z.string().trim().email("Enter a valid email address.").max(200);
export const passwordSchema = z.string().min(8, "Use at least 8 characters.").max(200);
export const codeSchema = z.string().trim().max(40);

/**
 * Small in-memory limiter (per server instance) for sign-in, passcode and code attempts.
 * `max` failures inside `windowMs` lock the key for `windowMs`. Entries expire; the map is bounded.
 */
const attempts = new Map<string, { n: number; first: number; until: number }>();
const WINDOW = 10 * 60000;
export function limited(key: string): boolean {
  const a = attempts.get(key);
  return Boolean(a && a.until > Date.now());
}
export function fail_(key: string, max = 8) {
  const now = Date.now();
  if (attempts.size > 5000) for (const [k, v] of attempts) if (v.until < now && now - v.first > WINDOW) attempts.delete(k);
  const prev = attempts.get(key);
  const a = prev && now - prev.first < WINDOW ? prev : { n: 0, first: now, until: 0 };
  a.n++;
  if (a.n >= max) a.until = now + WINDOW;
  attempts.set(key, a);
}
export const clearAttempts = (key: string) => attempts.delete(key);
/** Client IP as set by the hosting proxy (Vercel sets x-real-ip / overwrites x-forwarded-for). */
export const clientKey = (req: Request) => req.headers.get("x-real-ip")?.trim() || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";

export async function startSession(acc: { email: string; id: string }) {
  const jar = await cookies();
  const s = await signSession(acc);
  jar.set(SESSION_COOKIE, s.value, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: s.maxAge });
  jar.delete(GUEST_COOKIE);
  jar.delete(PROFILE_COOKIE); // a signed-in person sees their own linked data
  jar.delete(ADMIN_COOKIE); // admin access never carries over from a previous session
}
