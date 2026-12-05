import "server-only";
import type { CheckIn, DailyMetrics, ReadinessPrediction, SleepSession } from "@/lib/types";
import { addDays } from "@/lib/time";

/**
 * Replaceable readiness-model adapter. Contract: docs/MODEL_CONTRACT.md (schema 0.1-proposed).
 *
 * Modes (env READINESS_MODEL_MODE):
 *   - unset / "pending"  -> status "model_pending", predicted_readiness null  (DEFAULT)
 *   - "remote"           -> POST the request JSON to READINESS_MODEL_URL
 *   - "fixture"          -> returns docs/model-contract/example-response.json values, flagged is_fixture=true
 *                           and only for the synthetic demo profile. Never used for real participants.
 */
export const SCHEMA_VERSION = "0.1-proposed";
export const PREDICTION_TARGET = "Next self-reported exercise readiness (0–10) from the morning check-in on the assessment date.";

export interface ModelFeature {
  name: string;
  value: number | null;
  unit: string;
  lookback: string;
  missing: boolean;
}

/**
 * Proposed feature construction. Deliberately simple and REPLACEABLE: the teammate owns
 * the final feature list. Every feature has a missingness indicator; nothing is imputed here.
 */
export function buildFeatures(date: string, metrics: DailyMetrics[], sleep: SleepSession[]): ModelFeature[] {
  const byDate = new Map(metrics.map((m) => [m.date, m]));
  const today = byDate.get(date);
  const mainSleep = sleep.find((s) => s.isMainSleep && s.wakeDate === date) ?? null;
  const prior = (k: keyof DailyMetrics) => {
    const vals: number[] = [];
    for (let i = 1; i <= 7; i++) {
      const v = byDate.get(addDays(date, -i))?.[k];
      if (typeof v === "number") vals.push(v);
    }
    return vals.length >= 4 ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  };
  const f = (name: string, value: number | null | undefined, unit: string, lookback: string): ModelFeature => ({ name, value: value ?? null, unit, lookback, missing: value == null });
  return [
    f("sensorbio_recovery_score", today?.recoveryScore, "score 0-100", "assessment date"),
    f("sensorbio_sleep_score", today?.sleepScore, "score 0-100", "night ending on assessment date"),
    f("hrv_rmssd", today?.hrv, "ms", "main sleep ending on assessment date"),
    f("hrv_rmssd_prior7_mean", prior("hrv"), "ms", "previous 7 days excl. assessment date, ≥4 obs"),
    f("resting_hr", today?.restingHr, "bpm", "main sleep ending on assessment date"),
    f("resting_hr_prior7_mean", prior("restingHr"), "bpm", "previous 7 days excl. assessment date, ≥4 obs"),
    f("asleep_minutes", mainSleep?.asleepMins, "min", "main sleep ending on assessment date"),
    f("steps_prev_day", byDate.get(addDays(date, -1))?.steps, "steps", "previous local day"),
  ];
}

export function buildRequest(params: { participantId: string; date: string; metrics: DailyMetrics[]; sleep: SleepSession[]; checkIn: CheckIn | null; timeZone: string }) {
  return {
    schema_version: SCHEMA_VERSION,
    assessed_at: new Date().toISOString(),
    assessment_date: params.date,
    time_zone: params.timeZone,
    participant_id: params.participantId, // pseudonymous only
    prediction_target: PREDICTION_TARGET,
    features: buildFeatures(params.date, params.metrics, params.sleep),
  };
}

export async function predictReadiness(params: Parameters<typeof buildRequest>[0] & { isDemo: boolean }): Promise<ReadinessPrediction> {
  const mode = process.env.READINESS_MODEL_MODE || "pending";
  const base: ReadinessPrediction = {
    schema_version: SCHEMA_VERSION,
    status: "model_pending",
    predicted_readiness: null,
    model_version: null,
    prediction_target: PREDICTION_TARGET,
    assessed_at: new Date().toISOString(),
    is_fixture: false,
    evaluation: null,
    message: "Readiness model coming soon.",
  };
  if (mode === "fixture" && params.isDemo) {
    return { ...base, status: "available", predicted_readiness: 6.4, model_version: "fixture-0 (SYNTHETIC — not a trained model)", is_fixture: true, message: "Synthetic fixture response for UI testing. Not a real prediction." };
  }
  if (mode !== "remote") return base;
  const url = process.env.READINESS_MODEL_URL;
  if (!url) return { ...base, status: "error", message: "READINESS_MODEL_URL is not set." };
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...(process.env.READINESS_MODEL_TOKEN ? { authorization: `Bearer ${process.env.READINESS_MODEL_TOKEN}` } : {}) },
      body: JSON.stringify(buildRequest(params)),
      signal: ctrl.signal,
    });
    clearTimeout(t);
    if (!res.ok) return { ...base, status: "error", message: `Model service returned HTTP ${res.status}.` };
    const j = (await res.json()) as Partial<ReadinessPrediction>;
    const p = typeof j.predicted_readiness === "number" && j.predicted_readiness >= 0 && j.predicted_readiness <= 10 ? j.predicted_readiness : null;
    return {
      ...base,
      status: j.status === "available" && p != null ? "available" : j.status === "insufficient_data" ? "insufficient_data" : p == null ? "error" : "available",
      predicted_readiness: p,
      model_version: j.model_version ?? null,
      evaluation: (j.evaluation as Record<string, unknown>) ?? null,
      message: j.message ?? "",
    };
  } catch (e) {
    return { ...base, status: "error", message: `Model service unavailable (${(e as Error).name}).` };
  }
}
