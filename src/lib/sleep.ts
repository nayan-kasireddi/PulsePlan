import type { SleepSession } from "./types";
import { durationLabel, zonedToUtc } from "./time";

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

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

/* ------------------------------------------------------------------------------------------------
 * Suggested sleep (planning suggestion, not a medical recommendation). Rules S1–S4 in
 * docs/PLANNING_RULES.md. Deterministic; only uses measured main sleeps that end BEFORE `date`.
 * ---------------------------------------------------------------------------------------------- */
export const SLEEP_GUIDELINE = { minMins: 7 * 60, maxMins: 9 * 60, baseMins: 8 * 60 } as const;
export const DEFAULT_SETTLE_MINS = 15;

export interface SleepBasis {
  kind: "guideline" | "measured" | "default";
  text: string;
}
export interface SleepSuggestion {
  /** Suggested time asleep. */
  asleepMins: number;
  /** Expected time in bed but not asleep (falling asleep + awake), from your data or a default. */
  settleMins: number;
  /** asleepMins + settleMins */
  inBedMins: number;
  recentAvgAsleepMins: number | null;
  nightsUsed: number;
  basis: SleepBasis[];
  /** S2: minutes added because recent nights were short. */
  catchUpMins: number;
  /** S4: settle time comes from the person's own nights (else a default). */
  settleMeasured: boolean;
  /** S5: minutes added for today's hard training, and the title of the main session. */
  activityExtraMins?: number;
  activityReason?: string | null;
}

const round5 = (n: number) => Math.round(n / 5) * 5;
const round15 = (n: number) => Math.round(n / 15) * 15;
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function suggestSleep(sessions: SleepSession[], date: string, lookbackDays = 7): SleepSuggestion {
  const [y, m, d] = date.split("-").map(Number);
  const window = new Set<string>();
  for (let i = 1; i <= lookbackDays; i++) window.add(new Date(Date.UTC(y, m - 1, d - i)).toISOString().slice(0, 10));
  // Include the night that ended this morning (wakeDate === date) as well: it is the latest data.
  window.add(date);
  const nights = sessions.filter((s) => s.isMainSleep && window.has(s.wakeDate) && s.asleepMins != null && s.asleepMins > 0);
  const basis: SleepBasis[] = [{ kind: "guideline", text: "Adults: 7–9 h of sleep. We start from 8 h." }];

  // S1 base
  let asleep: number = SLEEP_GUIDELINE.baseMins;

  // S2 recent shortfall (needs ≥3 measured nights): add half the average nightly shortfall, ≤ 1 h.
  let avg: number | null = null;
  if (nights.length >= 3) {
    avg = nights.reduce((a, s) => a + (s.asleepMins as number), 0) / nights.length;
    const short = SLEEP_GUIDELINE.baseMins - avg;
    if (short >= 20) {
      const add = Math.min(60, round15(short / 2));
      asleep += add;
      basis.push({ kind: "measured", text: `You averaged ${Math.floor(avg / 60)} h ${Math.round(avg % 60)} min asleep over ${nights.length} nights, so we add ${add} min to help you catch up.` });
    } else {
      basis.push({ kind: "measured", text: `You averaged ${Math.floor(avg / 60)} h ${Math.round(avg % 60)} min asleep over ${nights.length} nights. No catch-up needed.` });
    }
  }
  // S3 bounds: never below 7 h, never above 9 h 30.
  asleep = Math.max(SLEEP_GUIDELINE.minMins, Math.min(9 * 60 + 30, asleep));

  // S4 settle time = median (time in bed − time asleep) on measured nights, 10–60 min; else default.
  let settle = DEFAULT_SETTLE_MINS;
  const gaps = nights.map((s) => s.inBedMins - (s.asleepMins as number)).filter((g) => g >= 0);
  if (gaps.length >= 3) {
    settle = Math.max(10, Math.min(60, round5(median(gaps))));
    basis.push({ kind: "measured", text: `You usually spend ${settle} min in bed awake, so we leave room for that.` });
  } else {
    basis.push({ kind: "default", text: `We allow ${settle} min to fall asleep until your band has a few nights of data.` });
  }
  return { asleepMins: asleep, settleMins: settle, inBedMins: asleep + settle, recentAvgAsleepMins: avg, nightsUsed: nights.length, basis, catchUpMins: asleep - SLEEP_GUIDELINE.baseMins, settleMeasured: gaps.length >= 3 };
}

/* ------------------------------------------------------------------------------------------------
 * S5 activity-based extra sleep (planning suggestion). A hard session today earns a little more
 * sleep tonight, so the suggested bedtime moves earlier. Bounded: at most +30 min, and the S3 cap
 * (9 h 30) still applies. Light activity and non-exercise never change sleep.
 * ---------------------------------------------------------------------------------------------- */
export interface PlannedLoad {
  title: string;
  intensity: "light" | "moderate" | "vigorous";
  durationMins: number;
  exercise: boolean;
}

export function activitySleepExtra(acts: PlannedLoad[]): { extraMins: number; reason: string | null } {
  const hard = acts.filter((a) => a.exercise && a.intensity !== "light" && a.durationMins > 0);
  if (!hard.length) return { extraMins: 0, reason: null };
  const vig = hard.filter((a) => a.intensity === "vigorous").reduce((t, a) => t + a.durationMins, 0);
  const mod = hard.filter((a) => a.intensity === "moderate").reduce((t, a) => t + a.durationMins, 0);
  const load = vig + mod / 2; // vigorous minutes count double compared with moderate ones
  const extraMins = load >= 75 ? 30 : load >= 30 ? 15 : 0;
  if (!extraMins) return { extraMins: 0, reason: null };
  const label = (a: PlannedLoad) => `${a.title.toLowerCase()} (${durationLabel(a.durationMins)})`;
  const last = hard[hard.length - 1]; // the activity being asked about is passed last
  const what =
    hard.length === 1
      ? `Today’s ${last.intensity === "vigorous" ? "hard" : "long"} ${last.title.toLowerCase()} (${durationLabel(last.durationMins)}) needs extra recovery`
      : hard.length === 2
        ? `${cap(label(hard[1]))} plus ${label(hard[0])} make today a hard training day`
        : `${cap(label(last))} plus ${hard.length - 1} other workouts make today a hard training day`;
  return { extraMins, reason: `${what}, so we add ${extraMins} min of sleep tonight to help you recover.` };
}

/** Apply S5 on top of S1–S4, keeping the S3 upper bound. */
export function withActivityExtra(sug: SleepSuggestion, acts: PlannedLoad[]): SleepSuggestion & { activityExtraMins: number } {
  const { extraMins, reason } = activitySleepExtra(acts);
  const asleep = Math.min(9 * 60 + 30, sug.asleepMins + extraMins);
  const added = asleep - sug.asleepMins;
  if (!added) return { ...sug, activityExtraMins: 0, activityReason: null };
  return { ...sug, asleepMins: asleep, inBedMins: asleep + sug.settleMins, basis: [...sug.basis, { kind: "measured", text: reason! }], activityExtraMins: added, activityReason: reason };
}
