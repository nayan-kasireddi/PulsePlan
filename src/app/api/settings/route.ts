import { getSession } from "@/server/access";
import { PERSON_PROFILE } from "@/server/data";
import { putDoc } from "@/server/db";
import { json, fail, parseBody } from "@/server/http";
import { settingsSchema } from "@/lib/schemas";
import { isValidTimeZone } from "@/lib/time";

export async function PUT(req: Request) {
  const { uid, profile } = await getSession();
  const p = await parseBody(req, settingsSchema);
  if (!p.ok) return p.res;
  if (!isValidTimeZone(p.data.timeZone)) return fail("Unknown time zone.");
  await putDoc(uid, profile.id, "settings", "_", p.data);
  // Person-level copy: setup follows the person when their profile changes (band linked later,
  // or an admin switching participants), so they are never asked to set up twice.
  await putDoc(uid, PERSON_PROFILE, "settings", "_", p.data);
  return json({ ok: true, settings: p.data });
}
