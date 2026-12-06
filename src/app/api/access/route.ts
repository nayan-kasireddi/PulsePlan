import { cookies } from "next/headers";
import { z } from "zod";
import { ADMIN_COOKIE, ADMIN_HOURS, PROFILE_COOKIE, adminConfigured, checkPasscode, getSession, signAdmin } from "@/server/access";
import { setAccountAdmin } from "@/server/accounts";
import { json, fail, parseBody } from "@/server/http";
import { clearAttempts, clientKey, fail_, limited } from "@/server/authRoute";

/** Unlock real-data access with the local admin passcode. */
export async function POST(req: Request) {
  if (!adminConfigured()) return fail("Real-data access is not set up. Add PULSEPLAN_ADMIN_PASSCODE to .env.local and restart.", 503);
  const ip = `admin:${clientKey(req)}`;
  if (limited(ip) || limited("admin:global")) return fail("Too many attempts. Try again in a few minutes.", 429);
  const p = await parseBody(req, z.object({ passcode: z.string().min(1).max(200) }));
  if (!p.ok) return p.res;
  if (!checkPasscode(p.data.passcode)) {
    fail_(ip, 5);
    fail_("admin:global", 30); // caps guessing even if the client IP header is spoofed
    return fail("That passcode is not correct.", 401);
  }
  clearAttempts(ip);
  const { uid, account } = await getSession();
  if (uid === "anonymous") return fail("Reload the page and try again.", 400);
  // Signed in: unlock the account, so every device signed in to it is unlocked too.
  if (account) await setAccountAdmin(account, Date.now() + ADMIN_HOURS * 3600 * 1000);
  else (await cookies()).set(ADMIN_COOKIE, await signAdmin(uid), { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/", maxAge: ADMIN_HOURS * 3600 });
  return json({ ok: true, everyDevice: Boolean(account) });
}

/** Lock: ends admin access (for an account, on every device signed in to it). */
export async function DELETE() {
  const { account } = await getSession();
  if (account) await setAccountAdmin(account, null);
  const jar = await cookies();
  jar.delete(ADMIN_COOKIE);
  jar.delete(PROFILE_COOKIE);
  return json({ ok: true });
}
