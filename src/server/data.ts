import "server-only";
import type { DailyMetrics, Profile, SleepSession, UserSettings } from "@/lib/types";
import { syntheticHistory, DEMO_PROFILE } from "./demo/synthetic";
import { getDoc, lastSync, loadDailyMetrics, loadSleepSessions } from "./db";
import { dedupeSleepSessions } from "@/lib/sleep";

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

export function getSettings(uid: string, profile: Profile): UserSettings {
  const saved = getDoc<UserSettings>(uid, profile.id, "settings");
  const d = defaultSettings(profile.timeZone);
  return saved ? { ...d, ...saved, notifications: { ...d.notifications, ...saved.notifications } } : d;
}

/** Measurements for the selected profile only (never the full roster). */
export function getMeasurements(profile: Profile): { metrics: DailyMetrics[]; sleep: SleepSession[]; lastSync: ReturnType<typeof lastSync> } {
  if (profile.id === DEMO_PROFILE.id) {
    const h = syntheticHistory(profile.timeZone);
    return { metrics: h.metrics, sleep: dedupeSleepSessions(h.sleep), lastSync: null };
  }
  return { metrics: loadDailyMetrics(profile.id), sleep: dedupeSleepSessions(loadSleepSessions(profile.id)), lastSync: lastSync(profile.id) };
}
