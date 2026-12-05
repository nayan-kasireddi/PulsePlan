import { getSession } from "@/server/access";
import { putDoc } from "@/server/db";
import { json, parseBody } from "@/server/http";
import { feedbackSchema } from "@/lib/schemas";

export async function PUT(req: Request) {
  const { uid, profile } = await getSession();
  const p = await parseBody(req, feedbackSchema);
  if (!p.ok) return p.res;
  const doc = { ...p.data, createdAt: Date.now() };
  await putDoc(uid, profile.id, "feedback", p.data.date, doc);
  return json({ ok: true, feedback: doc });
}
