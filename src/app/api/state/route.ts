import { getSession, adminConfigured } from "@/server/access";
import { getMeasurements, getSettings } from "@/server/data";
import { getDoc } from "@/server/db";
import { sensorBioConfigured } from "@/server/sensorbio/client";
import { json } from "@/server/http";
import { todayIn, isValidTimeZone } from "@/lib/time";
import type { AcceptedPlan, CheckIn, EveningFeedback } from "@/lib/types";

export const dynamic = "force-dynamic";

/** Bootstrap payload for the SELECTED profile only. */
export async function GET(req: Request) {
  const { uid, isAdmin, profile } = await getSession();
  const settings = await getSettings(uid, profile);
  const tz = isValidTimeZone(settings.timeZone) ? settings.timeZone : profile.timeZone;
  const url = new URL(req.url);
  const date = url.searchParams.get("date") || todayIn(tz);
  const m = await getMeasurements(profile);
  return json({
    profile,
    access: { isAdmin, adminConfigured: adminConfigured(), sensorBioConfigured: sensorBioConfigured() },
    settings,
    date,
    metrics: m.metrics,
    sleep: m.sleep,
    lastSync: m.lastSync,
    planner: await getDoc(uid, profile.id, "planner", date),
    accepted: await getDoc<AcceptedPlan>(uid, profile.id, "accepted", date),
    checkIn: await getDoc<CheckIn>(uid, profile.id, "checkin", date),
    feedback: await getDoc<EveningFeedback>(uid, profile.id, "feedback", date),
    push: { configured: Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY), publicKey: process.env.VAPID_PUBLIC_KEY || null },
  });
}
