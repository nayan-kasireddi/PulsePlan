import { z } from "zod";
import { getSession } from "@/server/access";
import { getMeasurements, getSettings } from "@/server/data";
import { getDoc, putDoc } from "@/server/db";
import { fail, json, parseBody } from "@/server/http";
import { greenLightCacheKey, buildGreenLightInput, requestGreenLight } from "@/server/greenlight";
import { isValidTimeZone, todayIn } from "@/lib/time";
import type { GreenLightResult } from "@/lib/types";

export const maxDuration = 30;
const DAILY_LIMIT = 20; // Gemini calls per person per day (cached answers don't count)

/**
 * Experimental Green Light check for one activity, on the person's own current profile.
 * Signed-in accounts and admins only (each new answer spends Gemini credit). The same activity,
 * length and numbers on the same day return the saved answer without a new call.
 */
export async function POST(req: Request) {
  const { uid, account, isAdmin, profile } = await getSession();
  if (!account && !isAdmin) return fail("Sign in to use Green Light.", 401);
  const p = await parseBody(req, z.object({
    activity: z.string().trim().min(1, "Name the activity.").max(120),
    durationMins: z.number().int().min(1).max(1440),
    refresh: z.boolean().optional(),
  }));
  if (!p.ok) return p.res;
  const settings = await getSettings(uid, profile);
  const date = todayIn(isValidTimeZone(settings.timeZone) ? settings.timeZone : profile.timeZone);
  const m = await getMeasurements(profile);

  const key = greenLightCacheKey(date, p.data.activity, p.data.durationMins, buildGreenLightInput(date, m.metrics));
  const cached = await getDoc<GreenLightResult>(uid, profile.id, "greenlight", key);
  if (cached && cached.status === "available" && !p.data.refresh) return json({ result: cached, cached: true });

  const countKey = `count|${date}`;
  const used = (await getDoc<{ n: number }>(uid, profile.id, "greenlight", countKey))?.n ?? 0;
  if (used >= DAILY_LIMIT) return fail(`You’ve used today’s ${DAILY_LIMIT} Green Light checks. Try again tomorrow.`, 429);

  const { result, called } = await requestGreenLight({ date, activity: p.data.activity, durationMins: p.data.durationMins, metrics: m.metrics });
  if (called) await putDoc(uid, profile.id, "greenlight", countKey, { n: used + 1 });
  if (result.status === "available") await putDoc(uid, profile.id, "greenlight", key, result);
  return json({ result, cached: false });
}
