import { getSession } from "@/server/access";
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
  return json({ ok: true, settings: p.data });
}
