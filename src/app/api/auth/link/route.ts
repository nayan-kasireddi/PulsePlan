import { z } from "zod";
import { getSession } from "@/server/access";
import { AuthError, linkAccount } from "@/server/accounts";
import { clientKey, codeSchema, fail_, limited } from "@/server/authRoute";
import { fail, json, parseBody } from "@/server/http";

/** Link the signed-in account to its band data with a one-time invite code. */
export async function POST(req: Request) {
  const { account } = await getSession();
  if (!account) return fail("Sign in first.", 401);
  const key = `link:${clientKey(req)}`;
  if (limited(key)) return fail("Too many attempts. Try again in a few minutes.", 429);
  const p = await parseBody(req, z.object({ code: codeSchema.min(4, "Enter the code from your study team.") }));
  if (!p.ok) return p.res;
  try {
    await linkAccount(account, p.data.code);
    return json({ ok: true });
  } catch (e) {
    if (e instanceof AuthError) { fail_(key); return fail(e.message, e.status); }
    throw e;
  }
}
