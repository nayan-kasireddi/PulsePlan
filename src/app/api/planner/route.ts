import { getSession } from "@/server/access";
import { putDoc } from "@/server/db";
import { json, parseBody } from "@/server/http";
import { plannerSchema } from "@/lib/schemas";

export async function PUT(req: Request) {
  const { uid, profile } = await getSession();
  const p = await parseBody(req, plannerSchema);
  if (!p.ok) return p.res;
  await putDoc(uid, profile.id, "planner", p.data.date, { ...p.data, savedAt: Date.now() });
  return json({ ok: true });
}
