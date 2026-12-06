import { z } from "zod";
import { getSession } from "@/server/access";
import { getMeasurements, getSettings, plannedLoad, withSleepSuggestion } from "@/server/data";
import { getDoc, putDoc } from "@/server/db";
import { fail, json, parseBody } from "@/server/http";
import { predictReadiness } from "@/server/model/adapter";
import { loadModelInputs } from "@/server/model/history";
import { adviceCacheKey, buildAdviceFacts, requestAdvice } from "@/server/advice";
import { activitySleepExtra, computeSleepTargets } from "@/lib/sleep";
import { ACTIVITIES } from "@/lib/activities";
import { clockLabel, isValidTimeZone, localMinutes, todayIn } from "@/lib/time";
import { variantOf } from "@/lib/scheduler";
import type { ActivityAdvice, ActivityKind, CheckIn, FlexibleActivity, ReadinessPrediction } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const PER_PERSON_DAILY = 25; // AI explanations per person per day (cached answers don't count)
const ALL_DAILY = 600; // AI explanations per day across everyone (protects the Gemini budget)
const SYS = "__system__";

/**
 * "Should I do this today?" for one activity: verdict (yes / caution / no), rested and recovered,
 * readiness (today's check-in, else the learned model), an easier version if needed, tonight's
 * bedtime with this activity in the plan (rule S5), and a Gemini-written explanation.
 */
export async function POST(req: Request) {
  const { uid, profile } = await getSession();
  const p = await parseBody(req, z.object({
    title: z.string().trim().min(1).max(80),
    kind: z.enum(Object.keys(ACTIVITIES) as [ActivityKind, ...ActivityKind[]]),
    intensity: z.enum(["light", "moderate", "vigorous"]),
    durationMins: z.number().int().min(5).max(600),
    start: z.number().int().min(0).max(1439).nullable(),
    /** When asking about an activity already in the plan, so it isn't counted twice. */
    activityId: z.string().max(80).optional(),
    refresh: z.boolean().optional(),
  }));
  if (!p.ok) return p.res;
  const a = p.data;
  const settings = await getSettings(uid, profile);
  const tz = isValidTimeZone(settings.timeZone) ? settings.timeZone : profile.timeZone;
  const date = todayIn(tz);
  const m = await getMeasurements(profile);
  const checkIn = await getDoc<CheckIn>(uid, profile.id, "checkin", date);
  const facts = await buildAdviceFacts(uid, profile, date, m, settings, checkIn);

  // Readiness: today's saved prediction, else ask the model now.
  let prediction = await getDoc<ReadinessPrediction>(uid, profile.id, "model", date);
  if (!prediction) {
    const { extras, history } = await loadModelInputs(uid, profile, date, m.metrics, m.sleep);
    prediction = await predictReadiness({ participantId: profile.id, date, metrics: m.metrics, sleep: m.sleep, checkIn, timeZone: tz, extras, history, isDemo: profile.source === "synthetic_demo" });
    if (prediction.status === "available") await putDoc(uid, profile.id, "model", date, prediction);
  }

  // Tonight's bedtime with this activity in the plan (S1–S5).
  const planner = await getDoc<{ flexible?: FlexibleActivity[]; wakeTomorrow?: number }>(uid, profile.id, "planner", date);
  const others = plannedLoad((planner?.flexible ?? []).filter((f) => f.id !== a.activityId));
  const exercise = ACTIVITIES[a.kind].exercise;
  const mine = { title: a.title, intensity: a.intensity, durationMins: a.durationMins, exercise };
  const without = withSleepSuggestion(settings, m.sleep, date, others).settings;
  const withIt = withSleepSuggestion(settings, m.sleep, date, [...others, mine]).settings;
  const targets = (st: typeof withIt) => computeSleepTargets({ planDate: date, timeZone: tz, wakeTomorrow: planner?.wakeTomorrow ?? settings.wakeTime, sleepTargetMins: st.sleepTargetMins, fallAsleepMins: st.fallAsleepMins, windDownLeadMins: settings.notifications.windDownLeadMins });
  const t = targets(withIt);
  const base = targets(without);
  const extraMins = withIt.sleepTargetMins - without.sleepTargetMins;
  const bedtime: ActivityAdvice["bedtime"] = {
    inBed: t.inBedPos,
    windDown: t.windDownPos,
    asleepMins: withIt.sleepTargetMins,
    extraMins,
    reason: extraMins > 0 ? activitySleepExtra([...others, mine]).reason : null,
    baseInBed: base.inBedPos,
    baseAsleepMins: without.sleepTargetMins,
  };

  // Workouts that end before this one starts: heart rate stays up for a while after a hard session.
  const startAt = a.start ?? localMinutes(Date.now(), tz);
  const earlier_today = (planner?.flexible ?? [])
    .filter((f) => f.id !== a.activityId && f.placedStart != null && ACTIVITIES[f.kind]?.exercise)
    .map((f) => {
      const v = variantOf(f);
      return { title: f.title, intensity: v.intensity, duration_minutes: v.durationMins, exercise: true, minutes_before_start: startAt - (f.placedStart! + v.durationMins) };
    })
    .filter((e) => e.minutes_before_start >= 0);

  const body = {
    participant_id: profile.id, // pseudonymous only
    assessment_date: date,
    activity: {
      title: a.title,
      kind: a.kind,
      intensity: a.intensity,
      duration_minutes: a.durationMins,
      exercise,
      start_local: a.start != null ? clockLabel(a.start) : null, // "5:00 pm": the AI repeats it as written
      minutes_before_winddown: a.start != null ? t.windDownPos - (a.start + a.durationMins) : null,
    },
    readiness: { predicted: prediction.status === "available" ? prediction.predicted_readiness : null, labels_used: prediction.labels_used ?? 0, label_source: prediction.label_source ?? null },
    ...facts,
    earlier_today,
    sleep_plan: { bedtime_local: clockLabel(t.inBedPos), wind_down_local: clockLabel(t.windDownPos), asleep_minutes: withIt.sleepTargetMins, extra_sleep_minutes: extraMins, reason: bedtime.reason },
  };

  const key = adviceCacheKey(date, body);
  const cached = await getDoc<ActivityAdvice>(uid, profile.id, "advice", key);
  if (cached && cached.status === "available" && !a.refresh) return json({ advice: cached, cached: true });

  // Spend a Gemini call only within the daily limits; the verdict itself never depends on it.
  const mineKey = `count|${date}`;
  const allKey = `advice-count|${date}`;
  const used = (await getDoc<{ n: number }>(uid, profile.id, "advice", mineKey))?.n ?? 0;
  const usedAll = (await getDoc<{ n: number }>(SYS, "_", "advice", allKey))?.n ?? 0;
  const explain = used < PER_PERSON_DAILY && usedAll < ALL_DAILY;
  const advice = await requestAdvice({ ...body, explain }, bedtime);
  if (explain && advice.explanation) {
    await putDoc(uid, profile.id, "advice", mineKey, { n: used + 1 });
    await putDoc(SYS, "_", "advice", allKey, { n: usedAll + 1 });
  }
  if (advice.status === "available") await putDoc(uid, profile.id, "advice", key, advice);
  if (advice.status === "not_configured") return fail(advice.message, 503);
  return json({ advice, cached: false });
}
