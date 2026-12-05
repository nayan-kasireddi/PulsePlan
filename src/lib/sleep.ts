import type { SleepSession } from "./types";
import { zonedToUtc } from "./time";

/**
 * in-bed target = required wake time − selected sleep duration − estimated time to fall asleep.
 *
 * `wakeTomorrow` is minutes after local midnight of the day AFTER `planDate`.
 * Returns positions in minutes from local midnight of `planDate` (may be ≥ 1440
 * if the in-bed target is after midnight), plus the real instants in `timeZone`.
 */
export function computeSleepTargets(params: {
  planDate: string;
  timeZone: string;
  wakeTomorrow: number;
  sleepTargetMins: number;
  fallAsleepMins: number;
  windDownLeadMins: number;
}) {
  const { planDate, timeZone, wakeTomorrow, sleepTargetMins, fallAsleepMins, windDownLeadMins } = params;
  // Compute with real instants so DST nights are handled correctly.
  const wakeUtc = zonedToUtc(planDate, 1440 + wakeTomorrow, timeZone);
  const inBedUtc = wakeUtc - (sleepTargetMins + fallAsleepMins) * 60000;
  const windDownUtc = inBedUtc - windDownLeadMins * 60000;
  const midnightUtc = zonedToUtc(planDate, 0, timeZone);
  // Positions relative to the plan date's wall clock.
  const toPos = (utc: number) => {
    // Find wall-clock minutes by matching against plan-date grid (handles DST by searching offset)
    const approx = Math.round((utc - midnightUtc) / 60000);
    for (const delta of [0, 60, -60, 30, -30]) {
      const cand = approx + delta;
      if (zonedToUtc(planDate, cand, timeZone) === utc) return cand;
    }
    return approx;
  };
  return {
    wakeUtc,
    inBedUtc,
    windDownUtc,
    wakePos: 1440 + wakeTomorrow,
    inBedPos: toPos(inBedUtc),
    windDownPos: toPos(windDownUtc),
  };
}

/**
 * Deduplicate overlapping sleep sessions: when two sessions overlap in time
 * (e.g. the same night reported twice, or by API and import), keep the one with
 * more asleep time (then longer in-bed time). Non-overlapping naps are kept.
 */
export function dedupeSleepSessions(sessions: SleepSession[]): SleepSession[] {
  const sorted = [...sessions].sort((a, b) => a.inBedStart - b.inBedStart);
  const out: SleepSession[] = [];
  for (const s of sorted) {
    const prev = out[out.length - 1];
    if (prev && s.inBedStart < prev.inBedEnd && s.inBedEnd > prev.inBedStart) {
      const better = (s.asleepMins ?? -1) > (prev.asleepMins ?? -1) || ((s.asleepMins ?? -1) === (prev.asleepMins ?? -1) && s.inBedMins > prev.inBedMins);
      if (better) out[out.length - 1] = s;
      continue;
    }
    out.push(s);
  }
  // Recompute main-sleep flags: longest session per wake date.
  const byDate = new Map<string, SleepSession>();
  for (const s of out) {
    const cur = byDate.get(s.wakeDate);
    const len = s.asleepMins ?? s.inBedMins;
    if (!cur || len > (cur.asleepMins ?? cur.inBedMins)) byDate.set(s.wakeDate, s);
  }
  return out.map((s) => ({ ...s, isMainSleep: byDate.get(s.wakeDate)?.id === s.id }));
}

/**
 * ESTIMATED recent sleep shortfall relative to the user-selected target.
 * Sums max(0, target − asleep) over nights WITH data in the lookback window.
 * Nights without data are counted separately and never treated as zero sleep.
 * This is a planning estimate, not a biological "sleep debt" measurement.
 */
export function estimateSleepShortfall(sessions: SleepSession[], targetMins: number, endDate: string, lookbackDays = 7) {
  const main = sessions.filter((s) => s.isMainSleep);
  const dates: string[] = [];
  const [y, m, d] = endDate.split("-").map(Number);
  for (let i = lookbackDays - 1; i >= 0; i--) dates.push(new Date(Date.UTC(y, m - 1, d - i)).toISOString().slice(0, 10));
  let shortfall = 0;
  let nightsWithData = 0;
  const perNight: { date: string; asleepMins: number | null; shortfall: number | null }[] = [];
  for (const date of dates) {
    const s = main.find((x) => x.wakeDate === date);
    const asleep = s?.asleepMins ?? null;
    if (asleep == null) {
      perNight.push({ date, asleepMins: null, shortfall: null });
      continue;
    }
    nightsWithData++;
    const sf = Math.max(0, targetMins - asleep);
    shortfall += sf;
    perNight.push({ date, asleepMins: asleep, shortfall: sf });
  }
  return { totalShortfallMins: nightsWithData ? shortfall : null, nightsWithData, nightsMissing: lookbackDays - nightsWithData, perNight };
}
