import "server-only";
import crypto from "node:crypto";
import { addDays } from "@/lib/time";
import type { DailyMetrics, GreenLightResult } from "@/lib/types";

/**
 * Green Light: Arjun's experimental activity check (GO / MODIFY / WAIT plus a Gemini-written
 * explanation), served by the same Render service as the readiness model.
 *   POST {base}/readiness/interpret  with  Authorization: Bearer $READINESS_MODEL_TOKEN
 * The verdict comes from fixed rules on how far today's measurements are from the person's own
 * 7-day baseline; Gemini only explains it. It is NOT the Sensor Bio recovery score, NOT the
 * readiness model and NOT the person's check-in, and is always labelled experimental.
 *
 * Only pseudonymous numbers are sent (no names, emails or Sensor Bio ids). Each call costs Gemini
 * credit, so the caller caches results and caps calls per person per day.
 */

const TIMEOUT_MS = 25_000; // Gemini takes ~3 s; leave room for a Render instance waking up
export const GREEN_LIGHT_DISCLAIMER = "Experimental wellness estimate. Not medical advice or a safety check.";

/** Base URL: GREEN_LIGHT_URL, else the origin of READINESS_MODEL_URL (same service). https only, except localhost. */
export function greenLightBase(): string | null {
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
export const greenLightConfigured = () => Boolean(greenLightBase() && process.env.READINESS_MODEL_TOKEN);

const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Pulse Plan field → Green Light field. Sensor Bio gives sleep-time resting values, so "heart rate" is resting heart rate. */
const METRICS = [
  { key: "restingHr", label: "Resting heart rate", category: "heart_rate", field: "average_bpm", baseline: "average_heart_rate_bpm" },
  { key: "hrv", label: "HRV", category: "hrv", field: "average", baseline: "average_hrv_value" },
  { key: "respRate", label: "Respiratory rate", category: "respiratory_rate", field: "average", baseline: "average_respiratory_rate" },
] as const;

/**
 * Build Green Light's input from the person's own daily values: the assessment date, and a
 * baseline = median of the previous 7 days (needs ≥ 4 of them, like Pulse Plan's other baselines).
 * Missing values stay missing (never 0). SpO2 is not available from Pulse Plan's sync.
 */
export function buildGreenLightInput(date: string, metrics: DailyMetrics[]) {
  const byDate = new Map(metrics.map((m) => [m.date, m]));
  const today = byDate.get(date);
  const day: Record<string, unknown> = { date, source: "sensorbio" };
  const baselineValues: Record<string, { value: number; valid_days: number } | null> = {};
  const used: string[] = [];
  for (const m of METRICS) {
    const prior: number[] = [];
    for (let i = 1; i <= 7; i++) {
      const v = byDate.get(addDays(date, -i))?.[m.key];
      if (typeof v === "number") prior.push(v);
    }
    const cur = today?.[m.key];
    const value = typeof cur === "number" ? cur : null;
    day[m.category] = { [m.field]: value, valid_readings: value == null ? 0 : 1 };
    baselineValues[m.baseline] = prior.length >= 4 ? { value: Math.round(median(prior) * 100) / 100, valid_days: prior.length } : null;
    if (value != null && baselineValues[m.baseline]) used.push(m.label);
  }
  day.spo2 = { average_percent: null, valid_readings: 0 };
  baselineValues.average_spo2_percent = null;
  return {
    daily_data: [day],
    baseline_data: { calculation_method: "Median of the previous 7 days (≥ 4 values)", baseline_values: baselineValues },
    used,
  };
}

/** Cache key: same activity, length and numbers on the same day → same answer (no new Gemini call). */
export function greenLightCacheKey(date: string, activity: string, durationMins: number, input: unknown) {
  const h = crypto.createHash("sha256").update(JSON.stringify([activity.trim().toLowerCase(), durationMins, input])).digest("hex").slice(0, 24);
  return `${date}|${h}`;
}

const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

/** Strictly read Green Light's reply. A missing score is "not enough data", never a WAIT about the person. */
export function parseGreenLightReply(j: unknown, base: Omit<GreenLightResult, "status" | "verdict" | "reason" | "explanation" | "score" | "model" | "message">): GreenLightResult {
  const r = (j && typeof j === "object" ? j : {}) as Record<string, unknown>;
  const verdict = r.verdict === "GO" || r.verdict === "MODIFY" || r.verdict === "WAIT" ? r.verdict : null;
  const s = r.readiness_score;
  const score = typeof s === "number" && Number.isFinite(s) && s >= 0 && s <= 100 ? Math.round(s) : null;
  const explanation = str(r.ai_interpretation, 5000);
  const common = { ...base, model: str(r.model, 80), reason: str(r.reason, 300) };
  if (score == null) return { ...common, status: "insufficient_data", verdict: null, explanation: null, score: null, message: "Not enough recent band data for a Green Light check." };
  if (!verdict || !explanation) return { ...common, status: "error", verdict: null, explanation: null, score: null, message: "Green Light sent an incomplete answer." };
  return { ...common, status: "available", verdict, explanation, score, message: "" };
}

export async function requestGreenLight(params: { date: string; activity: string; durationMins: number; metrics: DailyMetrics[] }): Promise<{ result: GreenLightResult; called: boolean; cacheKey: string }> {
  const input = buildGreenLightInput(params.date, params.metrics);
  const cacheKey = greenLightCacheKey(params.date, params.activity, params.durationMins, input);
  const base = { date: params.date, activity: params.activity, durationMins: params.durationMins, metricsUsed: input.used, assessedAt: new Date().toISOString(), disclaimer: GREEN_LIGHT_DISCLAIMER };
  const empty = { verdict: null, reason: null, explanation: null, score: null, model: null } as const;
  // Green Light needs at least two measurements with a baseline; don't spend a Gemini call otherwise.
  if (input.used.length < 2) return { result: { ...base, ...empty, status: "insufficient_data", message: "Not enough recent band data for a Green Light check (needs two measurements with a week of history)." }, called: false, cacheKey };
  const url = greenLightBase();
  if (!url || !process.env.READINESS_MODEL_TOKEN) return { result: { ...base, ...empty, status: "not_configured", message: "Green Light is not set up on this server." }, called: false, cacheKey };

  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${url}/readiness/interpret`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.READINESS_MODEL_TOKEN}` },
      body: JSON.stringify({ daily_data: input.daily_data, baseline_data: input.baseline_data, activity: params.activity, duration_minutes: params.durationMins }),
      signal: ctrl.signal,
      cache: "no-store",
    });
    if (!res.ok) {
      const message = res.status === 401 || res.status === 403 ? "Green Light rejected the token." : res.status === 502 ? "Green Light’s AI explanation is unavailable right now." : res.status === 503 ? "Green Light is not fully set up yet." : `Green Light returned HTTP ${res.status}.`;
      return { result: { ...base, ...empty, status: "error", message }, called: true, cacheKey };
    }
    return { result: parseGreenLightReply(await res.json(), base), called: true, cacheKey };
  } catch (e) {
    const message = (e as Error).name === "AbortError" ? "Green Light took too long to answer. Try again in a minute." : "Couldn’t reach Green Light.";
    return { result: { ...base, ...empty, status: "error", message }, called: true, cacheKey };
  } finally {
    clearTimeout(t);
  }
}
