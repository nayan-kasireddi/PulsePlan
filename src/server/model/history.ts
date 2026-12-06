import "server-only";
import type { CheckIn, DailyMetrics, EveningFeedback, FlexibleActivity, Profile, SleepSession } from "@/lib/types";
import { addDays } from "@/lib/time";
import { variantOf } from "@/lib/scheduler";
import { listDocs } from "../db";
import { buildFeatures, type HistoryExample, type SurveyExtras } from "./adapter";

/**
 * Training data for the readiness model (schema 0.2), from the person's OWN check-ins:
 *   label    = the morning check-in's "ready to exercise?" (0–10)
 *   features = that day's band data + the previous evening's check-in (energy, hard minutes done)
 * Check-ins an admin typed while viewing someone (writtenBy "admin") are never used for training.
 * The synthetic demo gets clearly labelled synthetic check-ins so the learning can be shown.
 */

type PlannerShape = { flexible?: FlexibleActivity[] };

const NO_EXTRAS: SurveyExtras = { eveningEnergyPrev: null, vigorousMinsPrev: null };

/** The evening check-in from the day before `date`, as model inputs. */
export function extrasFor(date: string, feedback: Map<string, EveningFeedback>, planners: Map<string, PlannerShape>): SurveyExtras {
  const prev = addDays(date, -1);
  const fb = feedback.get(prev);
  if (!fb || fb.writtenBy === "admin") return NO_EXTRAS;
  const plan = planners.get(prev);
  let vig: number | null = null;
  if (plan?.flexible) {
    vig = 0;
    for (const a of fb.activities ?? []) {
      if (a.happened !== true) continue;
      const act = plan.flexible.find((f) => f.id === a.activityId);
      if (!act) continue;
      const v = variantOf(act);
      if (v.intensity === "vigorous") vig += a.actualMins ?? v.durationMins;
    }
  }
  return { eveningEnergyPrev: typeof fb.energy === "number" ? fb.energy : null, vigorousMinsPrev: vig };
}

/** Deterministic, clearly synthetic "check-ins" for the demo profile (never shown as a person's answers). */
export function syntheticLabels(metrics: DailyMetrics[], sleep: SleepSession[], before: string): { date: string; label: number }[] {
  const out: { date: string; label: number }[] = [];
  for (const m of metrics) {
    if (m.date >= before || m.recoveryScore == null) continue;
    const night = sleep.find((s) => s.isMainSleep && s.wakeDate === m.date);
    const asleep = night?.asleepMins ?? 420;
    const wobble = ((m.date.split("-").reduce((a, b) => a * 31 + Number(b), 7) % 7) - 3) / 3; // −1…+1, fixed per date
    // Readiness ≈ 3 + recovery and sleep effects; a 4 h night lands around 2/10, a good night around 8/10.
    const label = 3 + 0.05 * m.recoveryScore + (asleep - 420) / 60 + wobble * 0.6;
    out.push({ date: m.date, label: Math.max(0, Math.min(10, Math.round(label))) });
  }
  return out;
}

export async function loadModelInputs(uid: string, profile: Profile, date: string, metrics: DailyMetrics[], sleep: SleepSession[]): Promise<{ extras: SurveyExtras; history: HistoryExample[] }> {
  const [checkins, feedback, planners] = await Promise.all([
    listDocs<CheckIn>(uid, profile.id, "checkin"),
    listDocs<EveningFeedback>(uid, profile.id, "feedback"),
    listDocs<PlannerShape>(uid, profile.id, "planner"),
  ]);
  const fb = new Map(feedback.map((d) => [d.key, d.value]));
  const pl = new Map(planners.map((d) => [d.key, d.value]));
  const demo = profile.source === "synthetic_demo";

  const labels = new Map<string, { label: number; source: HistoryExample["label_source"] }>();
  if (demo) for (const s of syntheticLabels(metrics, sleep, date)) labels.set(s.date, { label: s.label, source: "synthetic" });
  for (const { key, value } of checkins) {
    // Today's own answer is what we're predicting, so it is never a training example for today.
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || key >= date || value.writtenBy === "admin") continue;
    const n = value.exerciseReadiness;
    if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > 10) continue;
    labels.set(key, { label: n, source: demo ? "demo" : "participant" });
  }

  const history: HistoryExample[] = [...labels.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .slice(-400)
    .map(([d, l]) => ({ date: d, features: buildFeatures(d, metrics, sleep, extrasFor(d, fb, pl)), label: l.label, label_source: l.source }));
  return { extras: extrasFor(date, fb, pl), history };
}
