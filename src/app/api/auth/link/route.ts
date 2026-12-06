import { cookies } from "next/headers";
import { z } from "zod";
import { PROFILE_COOKIE, getSession } from "@/server/access";
import { AuthError, linkAccount, linkAccountToProfile } from "@/server/accounts";
import { clientKey, codeSchema, fail_, limited } from "@/server/authRoute";
import { getProfileRow } from "@/server/db";
import { fail, json, parseBody } from "@/server/http";

/**
 * Link the signed-in account to its band data, saved on the account so it shows on every device.
 *   { code }      one-time band code from the study team (anyone signed in)
 *   { profileId } admin-unlocked sessions only: link their own account to a participant directly
 */
export async function POST(req: Request) {
  const { account, isAdmin } = await getSession();
  if (!account) return fail("Sign in first.", 401);
  const key = `link:${clientKey(req)}`;
  if (limited(key)) return fail("Too many attempts. Try again in a few minutes.", 429);
  const p = await parseBody(req, z.object({ code: codeSchema.min(4, "Enter the code from your study team.").optional(), profileId: z.string().min(1).max(20).optional() }));
  if (!p.ok) return p.res;
  try {
    if (p.data.profileId) {
      if (!isAdmin) return fail("Unlock admin access first.", 403);
      const row = await getProfileRow(p.data.profileId);
      if (!row || row.source === "synthetic_demo") return fail("Unknown participant.", 404);
      await linkAccountToProfile(account, row.id);
    } else {
      if (!p.data.code) return fail("Enter the code from your study team.");
      await linkAccount(account, p.data.code);
    }
    (await cookies()).delete(PROFILE_COOKIE); // show the account's own linked band from now on
    return json({ ok: true });
  } catch (e) {
    if (e instanceof AuthError) { fail_(key); return fail(e.message, e.status); }
    throw e;
  }
}
