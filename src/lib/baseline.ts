import { addDays } from "./time";

/**
 * Prototype personal comparison (documented in docs/PLANNING_RULES.md, rule B1):
 * compare a day's value with the PREVIOUS 7 calendar days, excluding the day being
 * assessed, and only when at least 4 of those days have a valid observation.
 * Missing values are skipped, never treated as zero.
 */
export const BASELINE_WINDOW_DAYS = 7;
export const BASELINE_MIN_OBS = 4;

export interface Comparison {
  value: number;
  mean: number;
  min: number;
  max: number;
  n: number;
  diff: number; // value - mean
  position: "below_range" | "within_range" | "above_range";
}

export function personalComparison(series: { date: string; value: number | null }[], date: string): Comparison | null {
  const byDate = new Map(series.map((p) => [p.date, p.value]));
  const value = byDate.get(date);
  if (value == null || !Number.isFinite(value)) return null;
  const prior: number[] = [];
  for (let i = 1; i <= BASELINE_WINDOW_DAYS; i++) {
    const v = byDate.get(addDays(date, -i));
    if (v != null && Number.isFinite(v)) prior.push(v);
  }
  if (prior.length < BASELINE_MIN_OBS) return null;
  const mean = prior.reduce((a, b) => a + b, 0) / prior.length;
  const min = Math.min(...prior);
  const max = Math.max(...prior);
  return {
    value,
    mean,
    min,
    max,
    n: prior.length,
    diff: value - mean,
    position: value < min ? "below_range" : value > max ? "above_range" : "within_range",
  };
}
