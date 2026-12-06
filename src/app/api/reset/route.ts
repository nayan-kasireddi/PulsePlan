import { getSession } from "@/server/access";
import { deleteUserDocs } from "@/server/db";
import { cancelScheduled } from "@/server/push";
import { fail, json } from "@/server/http";

/**
 * "Start over": deletes this browser's own saved documents (settings, plans, check-ins,
 * evening feedback, push subscriptions) so the next load shows the initial setup again.
 * Measurements, profiles and other people's data are never touched.
 */
export async function POST() {
  const { uid } = await getSession();
  if (!uid || uid === "anonymous") return fail("No saved data is linked to this browser.");
  cancelScheduled(uid);
  const removed = await deleteUserDocs(uid);
  return json({ ok: true, removed });
}
