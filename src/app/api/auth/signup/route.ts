import { z } from "zod";
import { AuthError, createAccount } from "@/server/accounts";
import { clientKey, codeSchema, emailSchema, fail_, limited, passwordSchema, startSession } from "@/server/authRoute";
import { fail, json, parseBody } from "@/server/http";

/** Create an account. An optional invite code links it to the person's own band data. */
export async function POST(req: Request) {
  const key = `signup:${clientKey(req)}`;
  if (limited(key)) return fail("Too many attempts. Try again in a few minutes.", 429);
  const p = await parseBody(req, z.object({ email: emailSchema, password: passwordSchema, code: codeSchema.optional() }));
  if (!p.ok) return p.res;
  try {
    const acc = await createAccount(p.data.email, p.data.password, p.data.code);
    await startSession(acc);
    return json({ ok: true, linked: Boolean(acc.profileId) });
  } catch (e) {
    if (e instanceof AuthError) { fail_(key); return fail(e.message, e.status); }
    throw e;
  }
}
