import { getSession } from "@/server/access";
import { putDoc } from "@/server/db";
import { json, parseBody } from "@/server/http";
import { feedbackSchema } from "@/lib/schemas";

export async function PUT(req: Request) {
  const { uid, profile, account } = await getSession();
  const p = await parseBody(req, feedbackSchema);
  if (!p.ok) return p.res;
  // Who wrote it, so training data only uses the participant's own reports (never an admin testing).
  const writtenBy = profile.source === "synthetic_demo" ? "demo" : account?.profileId === profile.id ? "participant" : "admin";
  const doc = { ...p.data, createdAt: Date.now(), writtenBy };
  await putDoc(uid, profile.id, "feedback", p.data.date, doc);
  return json({ ok: true, feedback: doc });
}
