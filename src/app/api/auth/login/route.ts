import { z } from "zod";
import { accountsEnabled, checkLogin, normalizeEmail } from "@/server/accounts";
import { clearAttempts, clientKey, emailSchema, fail_, limited, startSession } from "@/server/authRoute";
import { fail, json, parseBody } from "@/server/http";

export async function POST(req: Request) {
  if (!accountsEnabled()) return fail("Accounts are not set up on this server (PULSEPLAN_SESSION_SECRET).", 503);
  const p = await parseBody(req, z.object({ email: emailSchema, password: z.string().min(1).max(200) }));
  if (!p.ok) return p.res;
  const key = `login:${clientKey(req)}:${normalizeEmail(p.data.email)}`;
  if (limited(key)) return fail("Too many attempts. Try again in a few minutes.", 429);
  const acc = await checkLogin(p.data.email, p.data.password);
  if (!acc) { fail_(key); return fail("Email or password is incorrect.", 401); }
  clearAttempts(key);
  await startSession(acc.email);
  return json({ ok: true, linked: Boolean(acc.profileId) });
}
