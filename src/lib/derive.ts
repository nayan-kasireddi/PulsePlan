import type { DailyMetrics, SleepSession, UserSettings } from "./types";
import { personalComparison, type Comparison } from "./baseline";
import { addDays, daysBetween } from "./time";

export type MetricKey = "recoveryScore" | "sleepScore" | "activityScore" | "restingHr" | "hrv" | "steps" | "respRate";

export const METRIC_META: Record<MetricKey, { label: string; unit: string; short: string; higherIs: "neutral"; decimals: number; definition: string }> = {
  recoveryScore: { label: "Sensor Bio recovery score", short: "Recovery score", unit: "/100", higherIs: "neutral", decimals: 0, definition: "Platform score (0–100) computed by Sensor Bio from overnight biometrics. Not a Pulse Plan score." },
  sleepScore: { label: "Sensor Bio sleep score", short: "Sleep score", unit: "/100", higherIs: "neutral", decimals: 0, definition: "Platform sleep-quality score (0–100). A score, not a duration." },
  activityScore: { label: "Sensor Bio activity score", short: "Activity score", unit: "/100", higherIs: "neutral", decimals: 0, definition: "Platform score (0–100) for meeting the activity goal." },
  restingHr: { label: "Resting heart rate", short: "Resting HR", unit: "bpm", higherIs: "neutral", decimals: 0, definition: "Resting heart rate from the main sleep's biometrics, beats per minute." },
  hrv: { label: "Heart-rate variability", short: "HRV", unit: "ms", higherIs: "neutral", decimals: 0, definition: "rMSSD from the main sleep's biometrics, milliseconds." },
  steps: { label: "Steps", short: "Steps", unit: "steps", higherIs: "neutral", decimals: 0, definition: "Step count for the local day." },
  respRate: { label: "Respiratory rate", short: "Resp. rate", unit: "br/min", higherIs: "neutral", decimals: 1, definition: "Breaths per minute during main sleep, where reported." },
};

/** Most recent date with a non-null value for a metric. */
export function latest(metrics: DailyMetrics[], key: MetricKey): { date: string; value: number; comparison: Comparison | null } | null {
  const sorted = [...metrics].sort((a, b) => b.date.localeCompare(a.date));
  const row = sorted.find((m) => m[key] != null);
  if (!row) return null;
  const series = metrics.map((m) => ({ date: m.date, value: m[key] as number | null }));
  return { date: row.date, value: row[key] as number, comparison: personalComparison(series, row.date) };
}

export function lastMainSleep(sleep: SleepSession[]): SleepSession | null {
  return [...sleep].filter((s) => s.isMainSleep).sort((a, b) => b.inBedEnd - a.inBedEnd)[0] ?? null;
}

export function freshnessLabel(date: string, today: string): string {
  const d = daysBetween(date, today);
  if (d <= 0) return "today";
  if (d === 1) return "yesterday";
  return `${d} days ago`;
}

export function comparisonText(c: Comparison | null, unit: string, decimals = 0): string | null {
  if (!c) return null;
  const f = (v: number) => v.toFixed(decimals);
  const range = `${f(c.min)}–${f(c.max)}${unit.startsWith("/") ? "" : ` ${unit}`}`;
  if (c.position === "within_range") return `Within your range over the previous ${c.n} measured days (${range}).`;
  return `${c.position === "below_range" ? "Below" : "Above"} your range over the previous ${c.n} measured days (${range}).`;
}

/** Very short comparison label for tiles; the full range sentence goes in the tooltip. */
export function comparisonShort(c: Comparison | null): string | null {
  if (!c) return null;
  return c.position === "within_range" ? "In your usual range" : c.position === "below_range" ? "Below your usual" : "Above your usual";
}

export function coverage(metrics: DailyMetrics[], today: string, days = 14) {
  let withAny = 0;
  for (let i = 0; i < days; i++) {
    const m = metrics.find((x) => x.date === addDays(today, -i));
    if (m && (m.recoveryScore != null || m.hrv != null || m.restingHr != null || m.steps != null)) withAny++;
  }
  return { withAny, days };
}

export function defaultWakeTomorrow(s: UserSettings) {
  return s.wakeTime;
}
