import "server-only";
import type { CheckIn, DailyMetrics, ReadinessPrediction, SleepSession } from "@/lib/types";
import { addDays } from "@/lib/time";

/**
 * Replaceable readiness-model adapter. Contract: docs/MODEL_CONTRACT.md (schema 0.2).
 * Schema 0.2 adds `history`: the person's own morning check-ins (label = "ready to exercise" 0–10)
 * with the features for each of those days, so the model learns from them.
 *
 * Modes (env READINESS_MODEL_MODE):
 *   - unset / "pending"  -> status "model_pending", predicted_readiness null  (DEFAULT)
 *   - "remote"           -> POST the request JSON to READINESS_MODEL_URL
 *   - "fixture"          -> returns docs/model-contract/example-response.json values, flagged is_fixture=true
 *                           and only for the synthetic demo profile. Never used for real participants.
 */
export const SCHEMA_VERSION = "0.2";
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
/** Inputs from the person's own evening check-in the day before (null when there wasn't one). */
export interface SurveyExtras {
  eveningEnergyPrev: number | null;
  vigorousMinsPrev: number | null;
}

export interface HistoryExample {
  date: string;
  features: ModelFeature[];
  label: number;
  label_source: "participant" | "synthetic" | "demo";
}

export function buildFeatures(date: string, metrics: DailyMetrics[], sleep: SleepSession[], extras: SurveyExtras = { eveningEnergyPrev: null, vigorousMinsPrev: null }): ModelFeature[] {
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
    f("evening_energy_prev", extras.eveningEnergyPrev, "self-report 0-10", "evening check-in on the previous day"),
    f("vigorous_minutes_prev", extras.vigorousMinsPrev, "min", "vigorous planned activities marked done in the previous evening check-in"),
  ];
}

export function buildRequest(params: { participantId: string; date: string; metrics: DailyMetrics[]; sleep: SleepSession[]; checkIn: CheckIn | null; timeZone: string; extras?: SurveyExtras; history?: HistoryExample[] }) {
  return {
    schema_version: SCHEMA_VERSION,
    assessed_at: new Date().toISOString(),
    assessment_date: params.date,
    time_zone: params.timeZone,
    participant_id: params.participantId, // pseudonymous only
    prediction_target: PREDICTION_TARGET,
    features: buildFeatures(params.date, params.metrics, params.sleep, params.extras),
    history: (params.history ?? []).slice(-400),
  };
}

/** Render's free instances sleep when idle and take ~30–50 s to wake; the warm-up ping covers most of that. */
const timeoutMs = () => Number(process.env.READINESS_MODEL_TIMEOUT_MS) || 30_000;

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
  let target: URL;
  try { target = new URL(url); } catch { return { ...base, status: "error", message: "READINESS_MODEL_URL is not a valid URL." }; }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(target.hostname);
  // The token and participant features must never travel unencrypted to another machine.
  if (target.protocol !== "https:" && !(local && target.protocol === "http:")) return { ...base, status: "error", message: "READINESS_MODEL_URL must use https://." };
  const ctrl = new AbortController();
  const limit = timeoutMs();
  const t = setTimeout(() => ctrl.abort(), limit); // covers the whole exchange, including reading the reply
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...(process.env.READINESS_MODEL_TOKEN ? { authorization: `Bearer ${process.env.READINESS_MODEL_TOKEN}` } : {}) },
      body: JSON.stringify(buildRequest(params)),
      signal: ctrl.signal,
      cache: "no-store",
    });
    if (!res.ok) return { ...base, status: "error", message: res.status === 401 || res.status === 403 ? "Model service rejected the token." : `Model service returned HTTP ${res.status}.` };
    return parseModelReply(await res.json(), base);
  } catch (e) {
    return { ...base, status: "error", message: `Model service unavailable (${(e as Error).name === "AbortError" ? `timed out after ${limit / 1000} s` : (e as Error).name}).` };
  } finally {
    clearTimeout(t);
  }
}

const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

/**
 * Strictly read the model's reply (docs/MODEL_CONTRACT.md). A number is shown only when the model
 * says "available" AND the number is within 0–10; anything else never displays a prediction.
 */
export function parseModelReply(j: unknown, base: ReadinessPrediction): ReadinessPrediction {
  const r = (j && typeof j === "object" ? j : {}) as Record<string, unknown>;
  const n = r.predicted_readiness;
  const p = typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 10 ? Math.round(n * 10) / 10 : null;
  const evaluation = r.evaluation && typeof r.evaluation === "object" && !Array.isArray(r.evaluation) ? (r.evaluation as Record<string, unknown>) : null;
  const stage = (["starter", "learning", "personal"] as const).find((x) => x === r.stage) ?? null;
  const label_source = (["participant", "synthetic", "demo"] as const).find((x) => x === r.label_source) ?? null;
  const labels_used = typeof r.labels_used === "number" && Number.isInteger(r.labels_used) && r.labels_used >= 0 ? r.labels_used : 0;
  const drivers = Array.isArray(r.drivers)
    ? r.drivers
        .filter((d): d is { feature: string; label: string; effect: number } => !!d && typeof d === "object" && typeof d.label === "string" && typeof d.feature === "string" && typeof d.effect === "number" && Number.isFinite(d.effect))
        .slice(0, 5)
        .map((d) => ({ feature: d.feature.slice(0, 60), label: d.label.slice(0, 80), effect: Math.round(d.effect * 10) / 10 }))
    : [];
  const common = { model_version: str(r.model_version, 80), evaluation, stage, label_source, labels_used, drivers };
  if (r.status === "available" && p != null) return { ...base, ...common, status: "available", predicted_readiness: p, message: str(r.message, 200) ?? "" };
  // The service is up but has no trained model deployed yet: same "coming soon" state as no model.
  if (r.status === "model_pending") return { ...base, ...common, status: "model_pending", predicted_readiness: null, message: str(r.message, 200) ?? base.message };
  if (r.status === "insufficient_data") return { ...base, ...common, status: "insufficient_data", predicted_readiness: null, message: str(r.message, 200) ?? "Not enough recent band data for a prediction yet." };
  return {
    ...base,
    ...common,
    status: "error",
    predicted_readiness: null,
    message: r.status === "available" ? "Model reply had no valid readiness number (0–10)." : str(r.message, 200) ?? "Model service returned an error.",
  };
}
