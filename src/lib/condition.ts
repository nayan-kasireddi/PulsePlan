import type { ConditionDetails, ConditionFact } from "./types";
import { durationLabel } from "./time";

/** The facts Pulse Plan sends to the rules (see src/server/advice.ts adviceFacts). */
export interface ConditionInput {
  band: Record<string, number | string | null>;
  survey: { today: Record<string, number> | null };
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const pct = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : "±"}${Math.abs(Math.round(v))}%`;

/**
 * Rested / recovered as a few labelled numbers plus one plain sentence, so a person can scan
 * them. Same numbers the rules use; nothing is shown that wasn't measured or self-reported.
 */
export function conditionDetails(f: ConditionInput): ConditionDetails {
  const b = f.band;
  const today = f.survey.today;
  const rested: ConditionFact[] = [];
  const asleep = num(b.asleep_minutes_last_night);
  const target = num(b.sleep_target_minutes) ?? 480;
  if (asleep != null) {
    const short = target - asleep;
    rested.push({ label: "Sleep", value: durationLabel(asleep), detail: `of ${durationLabel(target)} you need`, tone: short <= 30 ? "good" : short <= 90 ? "warn" : "bad", meter: Math.max(0, Math.min(1, asleep / target)) });
  }
  const sleepy = num(today?.sleepiness);
  if (sleepy != null) rested.push({ label: "Sleepiness", value: `${sleepy}/10`, detail: "how sleepy you feel", tone: sleepy >= 7 ? "bad" : sleepy >= 5 ? "warn" : "good" });

  const recovered: ConditionFact[] = [];
  const rec = num(b.recovery_score);
  if (rec != null) recovered.push({ label: "Recovery", value: `${Math.round(rec)}/100`, detail: "Sensor Bio score", tone: rec >= 67 ? "good" : rec >= 50 ? "warn" : "bad" });
  const hrv = num(b.hrv), hrvB = num(b.hrv_baseline);
  const hrvDev = hrv != null && hrvB ? ((hrv - hrvB) / hrvB) * 100 : null;
  if (hrvDev != null) recovered.push({ label: "HRV", value: pct(hrvDev), detail: `${Math.round(hrv!)} ms vs usual ${Math.round(hrvB!)} · higher is better`, tone: hrvDev > -5 ? "good" : hrvDev > -15 ? "warn" : "bad" });
  const rhr = num(b.resting_hr), rhrB = num(b.resting_hr_baseline);
  const rhrDev = rhr != null && rhrB ? ((rhr - rhrB) / rhrB) * 100 : null;
  if (rhrDev != null) recovered.push({ label: "Resting heart rate", value: pct(rhrDev), detail: `${Math.round(rhr!)} bpm vs usual ${Math.round(rhrB!)} · lower is better`, tone: rhrDev < 4 ? "good" : rhrDev < 7 ? "warn" : "bad" });
  const sore = num(today?.soreness);
  if (sore != null && sore >= 5) recovered.push({ label: "Soreness", value: `${sore}/10`, detail: "from your check-in", tone: sore >= 7 ? "bad" : "warn" });

  return {
    rested: { facts: rested, note: typeof b.sleep_note === "string" && asleep != null ? "From your latest synced night" : null },
    recovered: { facts: recovered, note: typeof b.recovery_note === "string" ? "From yesterday’s data (today’s isn’t synced yet)" : null, meaning: meaning(hrvDev, rhrDev, rec) },
  };
}

/** One short sentence on what HRV and resting heart rate together say. */
function meaning(hrvDev: number | null, rhrDev: number | null, rec: number | null): string | null {
  const hrvDown = hrvDev != null && hrvDev <= -5;
  const rhrUp = rhrDev != null && rhrDev >= 4;
  if (hrvDev == null && rhrDev == null) {
    if (rec == null) return null;
    return rec >= 67 ? "Your band says your body has bounced back." : rec >= 50 ? "Your band says you’re partly recovered." : "Your band says your body is still recovering.";
  }
  if (hrvDown && rhrUp) return "Lower HRV and a higher resting heart rate: your body is still under strain.";
  if (rhrUp) return "HRV looks fine, but a higher resting heart rate means your body is still working a bit.";
  if (hrvDown) return "Resting heart rate is normal, but lower HRV means you’re not fully recovered.";
  return "Calm heart and steady HRV: your body has bounced back.";
}
