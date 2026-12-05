import { getSession } from "@/server/access";
import { getDoc } from "@/server/db";
import { getSettings } from "@/server/data";
import { buildIcs } from "@/lib/ics";
import { todayIn } from "@/lib/time";
import type { AcceptedPlan } from "@/lib/types";

/** Downloadable calendar reminders for the accepted plan (fallback for closed-app reminders). */
export async function GET(req: Request) {
  const { uid, profile } = await getSession();
  const settings = await getSettings(uid, profile);
  const date = new URL(req.url).searchParams.get("date") || todayIn(settings.timeZone);
  const plan = await getDoc<AcceptedPlan>(uid, profile.id, "accepted", date);
  if (!plan) return new Response("Accept a plan first, then download its reminders.", { status: 404 });
  const ics = buildIcs({ date, windDownUtc: plan.windDownUtc, inBedUtc: plan.inBedTargetUtc, acceptedAt: plan.acceptedAt });
  return new Response(ics, { headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": `attachment; filename="pulseplan-sleep-${date}.ics"` } });
}
