import type { DailyMetrics, SleepSession } from "@/lib/types";
import { withOffset } from "@/lib/time";

/**
 * Pure mapping from verified Sensor Bio API response shapes (inspected 2026-12-05,
 * see docs/SENSORBIO.md) to the internal model. No network here, so it is unit-testable.
 */

export const PLAUSIBLE = {
  restingHr: [25, 150] as const, // bpm
  hrv: [1, 300] as const, // ms rMSSD
  respRate: [4, 40] as const, // breaths/min
};

function plausible(v: unknown, [lo, hi]: readonly [number, number], label: string, notes: string[]): number | null {
  if (typeof v !== "number" || !Number.isFinite(v)) return null;
  if (v === 0) {
    notes.push(`${label} reported as 0; treated as missing (implausible).`);
    return null;
  }
  if (v < lo || v > hi) {
    notes.push(`${label} ${v} outside plausible range ${lo}–${hi}; treated as missing.`);
    return null;
  }
  return v;
}

/** Scores: `{ data: { recovery: { value, avg, ... }, sleep: { value, duration_secs, ... }, activity: { value, ... } } }`.
 *  The API states a score may be absent or 0 when not yet processed, so 0 is treated as missing. */
export function mapScore(obj: unknown): number | null {
  if (!obj || typeof obj !== "object") return null;
  const o = obj as Record<string, unknown>;
  if (o.processing === true) return null;
  const v = o.value;
  return typeof v === "number" && v > 0 && v <= 100 ? v : null;
}

export interface RawSleep {
  start_timestamp?: number;
  end_timestamp?: number;
  tz_offset?: number;
  light_sleep_mins?: number;
  deep_sleep_mins?: number;
  rem_sleep_mins?: number;
  awake_time_mins?: number;
  fall_asleep_mins?: number;
  sleep_onset?: number;
  wakeup_time?: number;
  biometrics?: { resting_bpm?: number; resting_hrv?: number; hrv?: number; brpm?: number } | null;
}

export function mapSleepSession(profileId: string, raw: RawSleep, source: SleepSession["source"]): SleepSession | null {
  const start = raw.start_timestamp;
  const end = raw.end_timestamp;
  if (typeof start !== "number" || typeof end !== "number" || end <= start) return null;
  const tz = typeof raw.tz_offset === "number" ? raw.tz_offset : 0;
  const stages = [raw.light_sleep_mins, raw.deep_sleep_mins, raw.rem_sleep_mins];
  const asleep = stages.every((x) => typeof x === "number") ? (stages as number[]).reduce((a, b) => a + b, 0) : null;
  const wake = typeof raw.wakeup_time === "number" && raw.wakeup_time > 0 ? raw.wakeup_time : null;
  return {
    profileId,
    id: `${profileId}-${start}`,
    source,
    wakeDate: withOffset(wake ?? end, tz).date,
    inBedStart: start,
    inBedEnd: end,
    sleepOnset: typeof raw.sleep_onset === "number" && raw.sleep_onset > 0 ? raw.sleep_onset : null,
    wakeTime: wake,
    asleepMins: asleep && asleep > 0 ? asleep : null,
    inBedMins: Math.round((end - start) / 60000),
    tzOffsetMins: tz,
    isMainSleep: false,
  };
}

/** Build one DailyMetrics row from per-date API responses. Missing stays null. */
export function mapDaily(params: {
  profileId: string;
  date: string;
  scores: { recovery?: unknown; sleep?: unknown; activity?: unknown } | null;
  mainSleep: RawSleep | null;
  steps: number | null;
}): DailyMetrics {
  const notes: string[] = [];
  const b = params.mainSleep?.biometrics ?? null;
  const hrvRaw = b ? (typeof b.resting_hrv === "number" && b.resting_hrv > 0 ? b.resting_hrv : b.hrv) : null;
  return {
    profileId: params.profileId,
    date: params.date,
    source: "sensorbio_api",
    recoveryScore: mapScore(params.scores?.recovery),
    sleepScore: mapScore(params.scores?.sleep),
    activityScore: mapScore(params.scores?.activity),
    restingHr: plausible(b?.resting_bpm, PLAUSIBLE.restingHr, "Resting HR", notes),
    hrv: plausible(hrvRaw, PLAUSIBLE.hrv, "HRV", notes),
    respRate: plausible(b?.brpm, PLAUSIBLE.respRate, "Respiratory rate", notes),
    steps: typeof params.steps === "number" && params.steps >= 0 ? params.steps : null,
    lastSyncAt: null,
    qualityNotes: notes,
  };
}
