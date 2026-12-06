import { z } from "zod";
import { getSession } from "@/server/access";
import { createInvite } from "@/server/accounts";
import { getProfileRow } from "@/server/db";
import { fail, json, parseBody } from "@/server/http";

/** Admin-only: create a single-use invite code that links one account to one participant. */
export async function POST(req: Request) {
  const { isAdmin } = await getSession();
  if (!isAdmin) return fail("Admin access required.", 403);
  const p = await parseBody(req, z.object({ profileId: z.string().regex(/^[a-z]\d{2,3}$/) }));
  if (!p.ok) return p.res;
  if (!(await getProfileRow(p.data.profileId))) return fail("Unknown profile.", 404);
  const inv = await createInvite(p.data.profileId);
  return json({ ok: true, ...inv });
}
