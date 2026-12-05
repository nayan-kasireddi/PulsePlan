import { cookies } from "next/headers";
import { z } from "zod";
import { ADMIN_COOKIE, PROFILE_COOKIE, adminConfigured, checkPasscode, signAdmin } from "@/server/access";
import { json, fail, parseBody } from "@/server/http";

const attempts = new Map<string, { n: number; until: number }>();

/** Unlock real-data access with the local admin passcode. */
export async function POST(req: Request) {
  if (!adminConfigured()) return fail("Real-data access is not set up. Add PULSEPLAN_ADMIN_PASSCODE to .env.local and restart.", 503);
  const ip = req.headers.get("x-forwarded-for") || "local";
  const a = attempts.get(ip);
  if (a && a.until > Date.now()) return fail("Too many attempts. Try again in a minute.", 429);
  const p = await parseBody(req, z.object({ passcode: z.string().min(1).max(200) }));
  if (!p.ok) return p.res;
  if (!checkPasscode(p.data.passcode)) {
    const n = (a?.n ?? 0) + 1;
    attempts.set(ip, { n, until: n >= 5 ? Date.now() + 60000 : 0 });
    return fail("That passcode is not correct.", 401);
  }
  attempts.delete(ip);
  (await cookies()).set(ADMIN_COOKIE, signAdmin(), { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 12 * 3600 });
  return json({ ok: true });
}

export async function DELETE() {
  const jar = await cookies();
  jar.delete(ADMIN_COOKIE);
  jar.set(PROFILE_COOKIE, "demo", { path: "/", sameSite: "lax" });
  return json({ ok: true });
}
