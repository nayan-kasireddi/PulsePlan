import { getSession } from "@/server/access";
import { getMeasurements, getSettings } from "@/server/data";
import { getDoc, putDoc } from "@/server/db";
import { predictReadiness } from "@/server/model/adapter";
import { loadModelInputs } from "@/server/model/history";
import { buildAdviceFacts, requestCondition } from "@/server/advice";
import { json } from "@/server/http";
import { isValidTimeZone, todayIn } from "@/lib/time";
import type { CheckIn } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Today's model prediction (learned from the person's own check-ins) and the rested / recovered
 * read-out. Both come from the Green Light service; no Gemini call is made here.
 */
export async function GET(req: Request) {
  const { uid, profile } = await getSession();
  const settings = await getSettings(uid, profile);
  const tz = isValidTimeZone(settings.timeZone) ? settings.timeZone : profile.timeZone;
  const asked = new URL(req.url).searchParams.get("date");
  const date = asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : todayIn(tz);
  const m = await getMeasurements(profile);
  const checkIn = await getDoc<CheckIn>(uid, profile.id, "checkin", date);
  const { extras, history } = await loadModelInputs(uid, profile, date, m.metrics, m.sleep);
  const facts = await buildAdviceFacts(uid, profile, date, m, settings, checkIn);
  const [prediction, condition] = await Promise.all([
    predictReadiness({ participantId: profile.id, date, metrics: m.metrics, sleep: m.sleep, checkIn, timeZone: tz, extras, history, isDemo: profile.source === "synthetic_demo" }),
    requestCondition(profile.id, date, facts),
  ]);
  // Activity advice reuses today's prediction instead of asking the model again.
  if (prediction.status === "available") await putDoc(uid, profile.id, "model", date, prediction);
  return json({ ...prediction, condition });
}
