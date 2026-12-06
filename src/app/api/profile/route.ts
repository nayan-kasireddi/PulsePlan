import { cookies } from "next/headers";
import { z } from "zod";
import { PROFILE_COOKIE, getSession } from "@/server/access";
import { getProfileRow } from "@/server/db";
import { json, fail, parseBody } from "@/server/http";

/** Select the active profile. Real participants require admin unlock. */
export async function POST(req: Request) {
  const { isAdmin } = await getSession();
  const p = await parseBody(req, z.object({ profileId: z.string().min(1).max(20) }));
  if (!p.ok) return p.res;
  if (p.data.profileId !== "demo") {
    if (!isAdmin) return fail("Unlock real-data access first.", 403);
    if (!(await getProfileRow(p.data.profileId))) return fail("Unknown profile.", 404);
  }
  (await cookies()).set(PROFILE_COOKIE, p.data.profileId, { path: "/", sameSite: "lax", httpOnly: true, secure: process.env.NODE_ENV === "production", maxAge: 30 * 86400 });
  return json({ ok: true });
}
