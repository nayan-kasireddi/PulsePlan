import type { DailyMetrics, Profile, SleepSession } from "@/lib/types";
import { addDays, todayIn, zonedToUtc } from "@/lib/time";

/**
 * EXPLICITLY SYNTHETIC demo data. Generated deterministically; it does not describe
 * any real person and is labelled "Synthetic demo data" everywhere it appears.
 * Includes realistic gaps (a missing night, a missing HRV value) and a nap so the
 * UI's missing-data and dedupe behaviour can be demonstrated.
 */
export const DEMO_PROFILE: Profile = { id: "demo", label: "Demo athlete (synthetic)", source: "synthetic_demo", timeZone: "America/Chicago" };

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function syntheticHistory(timeZone = DEMO_PROFILE.timeZone, days = 14, now = Date.now()) {
  const r = rng(20261205);
  const today = todayIn(timeZone, now);
  const metrics: DailyMetrics[] = [];
  const sleep: SleepSession[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = addDays(today, -i);
    const missingNight = i === 9; // one night with no wearable data
    const bedMin = 1380 + Math.round((r() - 0.4) * 80); // around 23:00 previous evening
    const asleep = 390 + Math.round((r() - 0.5) * 110) - (i === 1 ? 70 : 0);
    const latency = 8 + Math.round(r() * 20);
    const awake = 15 + Math.round(r() * 25);
    const inBed = asleep + latency + awake;
    const start = zonedToUtc(addDays(date, -1), bedMin, timeZone);
    const end = start + inBed * 60000;
    const rhr = 54 + Math.round((r() - 0.5) * 6) + (i === 1 ? 4 : 0);
    const hrv = Math.round(62 + (r() - 0.5) * 18 - (i === 1 ? 14 : 0));
    if (!missingNight) {
      sleep.push({
        profileId: "demo",
        id: `demo-${date}`,
        source: "synthetic_demo",
        wakeDate: date,
        inBedStart: start,
        inBedEnd: end,
        sleepOnset: start + latency * 60000,
        wakeTime: end - 4 * 60000,
        asleepMins: asleep,
        inBedMins: inBed,
        tzOffsetMins: -360,
        isMainSleep: true,
      });
    }
    if (i === 4) {
      const ns = zonedToUtc(date, 15 * 60 + 10, timeZone);
      sleep.push({ profileId: "demo", id: `demo-nap-${date}`, source: "synthetic_demo", wakeDate: date, inBedStart: ns, inBedEnd: ns + 32 * 60000, sleepOnset: null, wakeTime: null, asleepMins: 24, inBedMins: 32, tzOffsetMins: -360, isMainSleep: false });
    }
    metrics.push({
      profileId: "demo",
      date,
      source: "synthetic_demo",
      recoveryScore: missingNight ? null : Math.max(20, Math.min(95, Math.round(66 + (r() - 0.5) * 24 - (i === 1 ? 22 : 0)))),
      sleepScore: missingNight ? null : Math.round(70 + (r() - 0.5) * 22),
      activityScore: i === 0 ? null : Math.round(60 + (r() - 0.5) * 40),
      restingHr: missingNight ? null : rhr,
      hrv: missingNight || i === 6 ? null : hrv,
      respRate: missingNight ? null : Math.round((14.5 + (r() - 0.5) * 1.6) * 10) / 10,
      steps: i === 0 ? null : Math.round(7200 + (r() - 0.5) * 6000),
      lastSyncAt: now - 50 * 60000,
      qualityNotes: missingNight ? ["No wearable data recorded for this night (synthetic gap)."] : i === 6 ? ["HRV not available for this night (synthetic gap)."] : [],
    });
  }
  return { metrics, sleep };
}
