import type { DailyMetrics, Profile, SleepSession } from "@/lib/types";
import { addDays, todayIn, zonedToUtc } from "@/lib/time";

/**
 * EXPLICITLY SYNTHETIC demo data. Generated deterministically; it does not describe any real
 * person and is labelled "Synthetic demo data" everywhere it appears. Two personas, picked in
 * Settings → Data source:
 *   - "demo"        well rested: ~8 h nights, steady HRV and resting heart rate, high recovery;
 *   - "demo-tired"  short on sleep: three short nights ending in 4 h 05 min last night, HRV down
 *                   and resting heart rate up vs their own usual, low recovery.
 * Includes realistic gaps (a missing night, a missing HRV value) and a nap so the UI's
 * missing-data and dedupe behaviour can be shown.
 */
const TZ = "America/Chicago";
export const DEMO_PROFILES: Profile[] = [
  { id: "demo", label: "Demo: well rested (synthetic)", source: "synthetic_demo", timeZone: TZ },
  { id: "demo-tired", label: "Demo: short on sleep (synthetic)", source: "synthetic_demo", timeZone: TZ },
];
export const DEMO_PROFILE = DEMO_PROFILES[0];
export const isDemoId = (id: string | null | undefined) => DEMO_PROFILES.some((p) => p.id === id);
export const demoProfile = (id: string) => DEMO_PROFILES.find((p) => p.id === id) ?? null;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

interface Night { asleep: number; bedMin: number; rhr: number; hrv: number; recovery: number; sleepScore: number }

/** One day of numbers for a persona. `i` = days ago (0 = last night / today). */
function personaDay(id: string, i: number, r: () => number): Night {
  const j = (span: number) => (r() - 0.5) * span; // jitter
  if (id === "demo-tired") {
    // Usual week: ~7 h 20, then three short nights. Body numbers drift the wrong way with them.
    const short = [245, 320, 350][i] as number | undefined; // last night 4 h 05 min
    return {
      asleep: short ?? Math.round(440 + j(50)),
      bedMin: short != null ? 1440 + 90 + Math.round(j(30)) : 1380 + Math.round(j(50)), // ~01:30 vs ~23:00
      rhr: [62, 58, 56][i] ?? Math.round(54 + j(4)),
      hrv: [47, 53, 57][i] ?? Math.round(62 + j(8)),
      recovery: [34, 48, 58][i] ?? Math.round(72 + j(12)),
      sleepScore: [38, 52, 60][i] ?? Math.round(76 + j(12)),
    };
  }
  return {
    asleep: i === 0 ? 495 : Math.round(475 + j(40)), // last night 8 h 15 min
    bedMin: 1350 + Math.round(j(30)), // ~22:30
    rhr: i === 0 ? 51 : Math.round(52 + j(3)),
    hrv: i === 0 ? 70 : Math.round(66 + j(8)),
    recovery: i === 0 ? 86 : Math.round(82 + j(10)),
    sleepScore: i === 0 ? 88 : Math.round(84 + j(10)),
  };
}

export function syntheticHistory(profileId = DEMO_PROFILE.id, timeZone = TZ, days = 14, now = Date.now()) {
  const r = rng(profileId === "demo-tired" ? 20261206 : 20261205);
  const today = todayIn(timeZone, now);
  const metrics: DailyMetrics[] = [];
  const sleep: SleepSession[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = addDays(today, -i);
    const missingNight = i === 9; // one night with no wearable data
    const n = personaDay(profileId, i, r);
    const latency = 8 + Math.round(r() * 14);
    const awake = 12 + Math.round(r() * 20);
    const inBed = n.asleep + latency + awake;
    const start = n.bedMin >= 1440 ? zonedToUtc(date, n.bedMin - 1440, timeZone) : zonedToUtc(addDays(date, -1), n.bedMin, timeZone);
    const end = start + inBed * 60000;
    if (!missingNight) {
      sleep.push({
        profileId,
        id: `${profileId}-${date}`,
        source: "synthetic_demo",
        wakeDate: date,
        inBedStart: start,
        inBedEnd: end,
        sleepOnset: start + latency * 60000,
        wakeTime: end - 4 * 60000,
        asleepMins: n.asleep,
        inBedMins: inBed,
        tzOffsetMins: -360,
        isMainSleep: true,
      });
    }
    if (i === 4) {
      const ns = zonedToUtc(date, 15 * 60 + 10, timeZone);
      sleep.push({ profileId, id: `${profileId}-nap-${date}`, source: "synthetic_demo", wakeDate: date, inBedStart: ns, inBedEnd: ns + 32 * 60000, sleepOnset: null, wakeTime: null, asleepMins: 24, inBedMins: 32, tzOffsetMins: -360, isMainSleep: false });
    }
    metrics.push({
      profileId,
      date,
      source: "synthetic_demo",
      recoveryScore: missingNight ? null : Math.max(20, Math.min(95, n.recovery)),
      sleepScore: missingNight ? null : Math.max(20, Math.min(98, n.sleepScore)),
      activityScore: i === 0 ? null : Math.round(62 + (r() - 0.5) * 30),
      restingHr: missingNight ? null : n.rhr,
      hrv: missingNight || i === 6 ? null : n.hrv,
      respRate: missingNight ? null : Math.round((14.5 + (r() - 0.5) * 1.6 + (profileId === "demo-tired" && i === 0 ? 1.2 : 0)) * 10) / 10,
      steps: i === 0 ? null : Math.round(8200 + (r() - 0.5) * 5000),
      lastSyncAt: now - 50 * 60000,
      qualityNotes: missingNight ? ["No wearable data recorded for this night (synthetic gap)."] : i === 6 ? ["HRV not available for this night (synthetic gap)."] : [],
    });
  }
  return { metrics, sleep };
}
