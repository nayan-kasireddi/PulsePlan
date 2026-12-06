import "server-only";
import crypto from "node:crypto";
import type { ActivityAdvice, CheckIn, Condition, DailyMetrics, EveningFeedback, Profile, SleepSession, TodayCondition, UserSettings } from "@/lib/types";
import { addDays } from "@/lib/time";
import { suggestSleep } from "@/lib/sleep";
import { conditionDetails } from "@/lib/condition";
import { getDoc } from "./db";

/**
 * Activity advice and the rested / recovered read-out, from Arjun's Green Light service
 * (POST {base}/activity/advise, Bearer $READINESS_MODEL_TOKEN):
 *   - the verdict (yes / caution / no) comes from fixed, explainable rules on the service over
 *     last night's sleep vs the person's target, Sensor Bio recovery, HRV / resting HR vs their own
 *     7-day usual, today's check-in, the readiness model's prediction, and the activity itself;
 *   - Gemini only writes the plain-language explanation (and only when `explain` is true).
 * Only pseudonymous numbers are sent (no names, emails or Sensor Bio ids).
 */

export const ADVICE_DISCLAIMER = "Wellness guidance from your own data. Not medical advice or a safety check.";
const TIMEOUT_MS = 40_000; // Gemini ~3 s; leaves room for a sleeping Render instance to wake

/** Service base URL: GREEN_LIGHT_URL, else the origin of READINESS_MODEL_URL. https only, except localhost. */
export function serviceBase(): string | null {
  const raw = process.env.GREEN_LIGHT_URL || process.env.READINESS_MODEL_URL;
  if (!raw) return null;
  try {
    const u = new URL(raw);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
    if (u.protocol !== "https:" && !(local && u.protocol === "http:")) return null;
    return process.env.GREEN_LIGHT_URL ? raw.replace(/\/+$/, "") : u.origin;
  } catch {
    return null;
  }
}
export const adviceConfigured = () => Boolean(serviceBase() && process.env.READINESS_MODEL_TOKEN);

const mean7 = (byDate: Map<string, DailyMetrics>, date: string, k: "hrv" | "restingHr") => {
  const vals: number[] = [];
  for (let i = 1; i <= 7; i++) {
    const v = byDate.get(addDays(date, -i))?.[k];
    if (typeof v === "number") vals.push(v);
  }
  return vals.length >= 4 ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10 : null;
};

export interface AdviceFacts {
  band: Record<string, number | string | null>;
  survey: { today: Record<string, number> | null; yesterday_evening: { energy: number } | null };
}

/**
 * The measured and self-reported facts the rules look at. Uses last night / today when synced,
 * else the latest synced night / day (yesterday), labelled so the text says which.
 * Missing stays null (never 0, never "tired").
 */
export function adviceFacts(date: string, metrics: DailyMetrics[], sleep: SleepSession[], sleepTargetMins: number, checkIn: CheckIn | null, eveningBefore: EveningFeedback | null): AdviceFacts {
  const byDate = new Map(metrics.map((m) => [m.date, m]));
  const yesterday = addDays(date, -1);
  const hasBody = (m: DailyMetrics | undefined) => !!m && (m.recoveryScore != null || m.hrv != null || m.restingHr != null);
  const dayDate = hasBody(byDate.get(date)) ? date : hasBody(byDate.get(yesterday)) ? yesterday : date;
  const day = byDate.get(dayDate);
  const mainOn = (d: string) => sleep.find((s) => s.isMainSleep && s.wakeDate === d && s.asleepMins != null);
  const night = mainOn(date) ?? mainOn(yesterday);
  return {
    band: {
      asleep_minutes_last_night: night?.asleepMins ?? null,
      sleep_note: night && night.wakeDate !== date ? "latest synced night; last night isn’t synced yet" : null,
      sleep_target_minutes: sleepTargetMins,
      recovery_score: day?.recoveryScore ?? null,
      recovery_note: day && dayDate !== date ? "yesterday’s; today’s isn’t synced yet" : null,
      hrv: day?.hrv ?? null,
      hrv_baseline: mean7(byDate, dayDate, "hrv"),
      resting_hr: day?.restingHr ?? null,
      resting_hr_baseline: mean7(byDate, dayDate, "restingHr"),
    },
    survey: {
      today: checkIn ? { exercise_readiness: checkIn.exerciseReadiness, soreness: checkIn.soreness, sleepiness: checkIn.sleepiness, stress: checkIn.stress } : null,
      yesterday_evening: eveningBefore && typeof eveningBefore.energy === "number" ? { energy: eveningBefore.energy } : null,
    },
  };
}

export async function buildAdviceFacts(uid: string, profile: Profile, date: string, m: { metrics: DailyMetrics[]; sleep: SleepSession[] }, settings: UserSettings, checkIn: CheckIn | null) {
  // "Rested" compares with the S1–S4 suggestion (or the person's own manual target), not with
  // extra sleep added for today's workouts.
  const target = settings.sleepMode === "manual" ? settings.sleepTargetMins : suggestSleep(m.sleep, date).asleepMins;
  const evening = await getDoc<EveningFeedback>(uid, profile.id, "feedback", addDays(date, -1));
  return adviceFacts(date, m.metrics, m.sleep, target, checkIn, evening);
}

const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const STATUSES = ["rested", "recovered", "somewhat", "not_rested", "not_recovered", "unknown"] as const;
function condition(v: unknown): Condition | null {
  const r = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const status = STATUSES.find((s) => s === r.status);
  const text = str(r.text, 200);
  return status && text ? { status, text, short: str(r.short, 120) } : null;
}

async function post(path: string, body: unknown): Promise<{ ok: true; json: unknown } | { ok: false; message: string }> {
  const base = serviceBase();
  if (!base || !process.env.READINESS_MODEL_TOKEN) return { ok: false, message: "not_configured" };
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${base}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.READINESS_MODEL_TOKEN}` },
      body: JSON.stringify(body),
      signal: ctrl.signal,
      cache: "no-store",
    });
    if (!res.ok) {
      const message = res.status === 401 || res.status === 403 ? "The advice service rejected the token." : res.status === 404 ? "The advice service hasn’t been updated with activity advice yet." : `The advice service returned HTTP ${res.status}.`;
      return { ok: false, message };
    }
    return { ok: true, json: await res.json() };
  } catch (e) {
    return { ok: false, message: (e as Error).name === "AbortError" ? "The advice service took too long (it may be waking up). Try again in a moment." : "Couldn’t reach the advice service." };
  } finally {
    clearTimeout(t);
  }
}

/** Rested / recovered for today (no Gemini call). Null when the service can't answer. */
export async function requestCondition(participantId: string, date: string, facts: AdviceFacts): Promise<TodayCondition | null> {
  const r = await post("/activity/advise", { participant_id: participantId, assessment_date: date, activity: { title: "Today", intensity: "moderate", exercise: true }, ...facts, explain: false });
  if (!r.ok) return null;
  const j = (r.json ?? {}) as Record<string, unknown>;
  const rested = condition(j.rested);
  const recovered = condition(j.recovered);
  return rested && recovered ? { rested, recovered, details: conditionDetails(facts) } : null;
}

export interface AdviceActivity {
  title: string;
  kind: string;
  intensity: "light" | "moderate" | "vigorous";
  duration_minutes: number;
  exercise: boolean;
  start_local: string | null;
  minutes_before_winddown: number | null;
}

export function adviceCacheKey(date: string, body: unknown) {
  return `${date}|${crypto.createHash("sha256").update(JSON.stringify(body)).digest("hex").slice(0, 24)}`;
}

export function parseAdvice(j: unknown, extra: Pick<ActivityAdvice, "bedtime">): ActivityAdvice {
  const r = (j && typeof j === "object" ? j : {}) as Record<string, unknown>;
  const verdict = r.verdict === "yes" || r.verdict === "caution" || r.verdict === "no" ? r.verdict : null;
  const empty: ActivityAdvice = { status: "error", verdict: null, label: null, rested: null, recovered: null, readiness: null, reasons: [], adjustment: null, explanation: null, model: null, bedtime: extra.bedtime, message: "The advice service sent an incomplete answer.", disclaimer: ADVICE_DISCLAIMER };
  if (!verdict) return empty;
  const rd = (r.readiness && typeof r.readiness === "object" ? r.readiness : {}) as Record<string, unknown>;
  const val = typeof rd.value === "number" && Number.isFinite(rd.value) && rd.value >= 0 && rd.value <= 10 ? Math.round(rd.value * 10) / 10 : null;
  const reasons = (Array.isArray(r.reasons) ? r.reasons : [])
    .map((x) => (x && typeof x === "object" ? (x as Record<string, unknown>) : {}))
    .map((x) => ({ text: str(x.text, 240), short: str(x.short, 120), tone: (["good", "warn", "bad", "neutral"] as const).find((t) => t === x.tone) ?? "neutral", source: str(x.source, 30) ?? "" }))
    .filter((x): x is ActivityAdvice["reasons"][number] => !!x.text)
    .slice(0, 8);
  const a = (r.adjustment && typeof r.adjustment === "object" ? r.adjustment : null) as Record<string, unknown> | null;
  const intensity = a && (["light", "moderate", "vigorous"] as const).find((i) => i === a.intensity);
  const dur = a && typeof a.duration_minutes === "number" && a.duration_minutes >= 5 && a.duration_minutes <= 600 ? Math.round(a.duration_minutes) : null;
  return {
    status: "available",
    verdict,
    label: str(r.label, 40) ?? { yes: "Yes, go for it", caution: "Maybe, with caution", no: "Not today" }[verdict],
    rested: condition(r.rested),
    recovered: condition(r.recovered),
    readiness: { value: val, source: rd.source === "check-in" || rd.source === "model" ? rd.source : null },
    reasons,
    adjustment: intensity && dur ? { intensity, duration_minutes: dur, text: str(a!.text, 200) ?? "" } : null,
    explanation: str(r.explanation, 2000),
    model: str(r.model, 80),
    bedtime: extra.bedtime,
    message: "",
    disclaimer: ADVICE_DISCLAIMER,
  };
}

export async function requestAdvice(body: { participant_id: string; assessment_date: string; activity: AdviceActivity; earlier_today: { title: string; intensity: string; duration_minutes: number; exercise: boolean; minutes_before_start: number }[]; readiness: { predicted: number | null; labels_used: number; label_source: string | null }; sleep_plan: Record<string, unknown>; explain: boolean } & AdviceFacts, bedtime: ActivityAdvice["bedtime"]): Promise<ActivityAdvice> {
  const r = await post("/activity/advise", body);
  if (!r.ok) {
    const notConfigured = r.message === "not_configured";
    return { ...parseAdvice(null, { bedtime }), status: notConfigured ? "not_configured" : "error", message: notConfigured ? "Activity advice is not set up on this server." : r.message };
  }
  return parseAdvice(r.json, { bedtime });
}

