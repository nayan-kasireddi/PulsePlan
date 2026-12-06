import { getSession } from "@/server/access";
import { putDoc } from "@/server/db";
import { getMeasurements, getSettings, plannedLoad, withSleepSuggestion } from "@/server/data";
import { json, parseBody } from "@/server/http";
import { plannerSchema } from "@/lib/schemas";
import { evaluateCurrent } from "@/lib/scheduler";
import type { AcceptedPlan, PlanInput } from "@/lib/types";
import { scheduleFromAccepted } from "@/server/push";

/** Accept the user's (updated) planner as the day's plan. The server recomputes bedtime instants. */
export async function POST(req: Request) {
  const { uid, profile } = await getSession();
  const p = await parseBody(req, plannerSchema);
  if (!p.ok) return p.res;
  const { settings } = withSleepSuggestion(await getSettings(uid, profile), (await getMeasurements(profile)).sleep, p.data.date, plannedLoad(p.data.flexible));
  const input: PlanInput = { date: p.data.date, timeZone: settings.timeZone, dayStart: p.data.dayStart, wakeTomorrow: p.data.wakeTomorrow, fixed: p.data.fixed, flexible: p.data.flexible };
  const cur = evaluateCurrent(input, settings);
  const accepted: AcceptedPlan = {
    date: p.data.date,
    acceptedAt: Date.now(),
    blocks: cur.blocks,
    inBedTargetUtc: cur.targets.inBedUtc,
    windDownUtc: cur.targets.windDownUtc,
    timeZone: settings.timeZone,
  };
  await putDoc(uid, profile.id, "planner", p.data.date, { ...p.data, savedAt: Date.now() });
  await putDoc(uid, profile.id, "accepted", p.data.date, accepted);
  await scheduleFromAccepted(uid, profile.id, accepted); // replaces any outdated push reminders
  return json({ ok: true, accepted, conflicts: cur.conflicts });
}
