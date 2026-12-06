import "server-only";
import type { DailyMetrics, FlexibleActivity, Profile, SleepSession, UserSettings } from "@/lib/types";
import { syntheticHistory, DEMO_PROFILE, isDemoId } from "./demo/synthetic";
import { getDoc, lastSync, loadDailyMetrics, loadSleepSessions } from "./db";
import { dedupeSleepSessions, suggestSleep, withActivityExtra, type PlannedLoad, type SleepSuggestion } from "@/lib/sleep";
import { ACTIVITIES } from "@/lib/activities";
import { variantOf } from "@/lib/scheduler";

export function defaultSettings(timeZone: string): UserSettings {
  return {
    onboarded: false,
    timeZone,
    wakeTime: 7 * 60,
    sleepTargetMins: 8 * 60,
    fallAsleepMins: 15,
    preferredWorkoutWindows: [
      { start: 6 * 60 + 30, end: 9 * 60 },
      { start: 17 * 60, end: 19 * 60 + 30 },
    ],
    preferredActivities: ["strength", "running", "walking"],
    typicalDurations: { strength: 60, running: 40, walking: 30, cycling: 45, mobility: 20, focus: 90, relax: 20 },
    vigorousClearanceMins: 90,
    notifications: { windDownReminder: true, inBedReminder: true, windDownLeadMins: 45, snoozeMins: 10 },
  };
}

/** Profile slot for a person's own latest settings (not tied to any participant). */
export const PERSON_PROFILE = "_";

/** Settings for this person + profile; falls back to the person's latest settings, then their demo setup. */
export async function getSettings(uid: string, profile: Profile): Promise<UserSettings> {
  const saved =
    (await getDoc<UserSettings>(uid, profile.id, "settings")) ??
    (await getDoc<UserSettings>(uid, PERSON_PROFILE, "settings")) ??
    (profile.id !== DEMO_PROFILE.id ? await getDoc<UserSettings>(uid, DEMO_PROFILE.id, "settings") : null);
  const d = defaultSettings(profile.timeZone);
  return saved ? { ...d, ...saved, notifications: { ...d.notifications, ...saved.notifications } } : d;
}

/** Placed activities in a plan, as the load that rule S5 looks at. */
export function plannedLoad(flexible: FlexibleActivity[] | undefined): PlannedLoad[] {
  return (flexible ?? []).filter((f) => f.placedStart != null).map((f) => {
    const v = variantOf(f);
    return { title: f.title, intensity: v.intensity, durationMins: v.durationMins, exercise: ACTIVITIES[f.kind]?.exercise ?? false };
  });
}

/** Apply the data-driven sleep suggestion (S1–S4, plus S5 for today's planned workouts) unless the person chose manual sleep settings. */
export function withSleepSuggestion(settings: UserSettings, sleep: SleepSession[], date: string, activities: PlannedLoad[] = []): { settings: UserSettings; sleepSuggestion: SleepSuggestion } {
  const sleepSuggestion = withActivityExtra(suggestSleep(sleep, date), activities);
  if (settings.sleepMode === "manual") return { settings, sleepSuggestion };
  return { settings: { ...settings, sleepMode: "auto", sleepTargetMins: sleepSuggestion.asleepMins, fallAsleepMins: sleepSuggestion.settleMins }, sleepSuggestion };
}

/** Measurements for the selected profile only (never the full roster). */
export async function getMeasurements(profile: Profile): Promise<{ metrics: DailyMetrics[]; sleep: SleepSession[]; lastSync: Awaited<ReturnType<typeof lastSync>> }> {
  if (isDemoId(profile.id)) {
    const h = syntheticHistory(profile.id, profile.timeZone);
    return { metrics: h.metrics, sleep: dedupeSleepSessions(h.sleep), lastSync: null };
  }
  const [metrics, sleep, last] = await Promise.all([loadDailyMetrics(profile.id), loadSleepSessions(profile.id), lastSync(profile.id)]);
  return { metrics, sleep: dedupeSleepSessions(sleep), lastSync: last };
}
