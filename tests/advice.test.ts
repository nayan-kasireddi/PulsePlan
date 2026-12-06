import { describe, expect, it } from "vitest";
import { activitySleepExtra, suggestSleep, withActivityExtra } from "@/lib/sleep";
import { adviceFacts, parseAdvice } from "@/server/advice";
import { extrasFor, syntheticLabels } from "@/server/model/history";
import type { DailyMetrics, EveningFeedback, FlexibleActivity } from "@/lib/types";

const m = (date: string, recoveryScore: number | null, hrv: number | null) => ({ profileId: "p", date, source: "synthetic_demo", recoveryScore, hrv, restingHr: 55, sleepScore: null, activityScore: null, respRate: null, steps: null, lastSyncAt: 0, qualityNotes: [] }) as unknown as DailyMetrics;
const run = (intensity: "light" | "moderate" | "vigorous", durationMins: number, exercise = true) => ({ title: "Run", intensity, durationMins, exercise });

describe("S5 activity-based extra sleep", () => {
  it("adds nothing for light activity, study or short sessions", () => {
    expect(activitySleepExtra([run("light", 120), run("moderate", 200, false), run("vigorous", 20)]).extraMins).toBe(0);
  });
  it("adds 15 min for a hard session and 30 min for a big day, never past 9 h 30", () => {
    expect(activitySleepExtra([run("vigorous", 45)])).toMatchObject({ extraMins: 15, reason: "Today’s hard run (45 min) needs extra recovery, so we add 15 min of sleep tonight to help you recover." });
    expect(activitySleepExtra([run("vigorous", 60), run("moderate", 60)]).extraMins).toBe(30);
    expect(activitySleepExtra([{ ...run("moderate", 45), title: "Run" }, { ...run("vigorous", 300), title: "Gym" }]).reason).toBe("Gym (5 h) plus run (45 min) make today a hard training day, so we add 30 min of sleep tonight to help you recover.");
    const base = suggestSleep([], "2026-12-05");
    expect(withActivityExtra(base, [run("vigorous", 45)])).toMatchObject({ asleepMins: 495, inBedMins: 510, activityExtraMins: 15 });
    const long = { ...base, asleepMins: 9 * 60 + 20 };
    expect(withActivityExtra(long, [run("vigorous", 90)]).asleepMins).toBe(9 * 60 + 30);
  });
});

describe("advice facts and reply", () => {
  it("keeps missing values null and uses a 7-day usual only with ≥4 days", () => {
    const f = adviceFacts("2026-12-05", [m("2026-12-05", null, 50), m("2026-12-04", 70, 60), m("2026-12-03", 70, 62)], [], 480, null, null);
    expect(f.band).toMatchObject({ recovery_score: null, hrv: 50, hrv_baseline: null, asleep_minutes_last_night: null, sleep_target_minutes: 480 });
    expect(f.survey).toEqual({ today: null, yesterday_evening: null });
  });
  it("falls back to the latest synced night and day, and says so", () => {
    const night = { profileId: "p", id: "n", source: "synthetic_demo", wakeDate: "2026-12-04", inBedStart: 0, inBedEnd: 1, sleepOnset: null, wakeTime: null, asleepMins: 400, inBedMins: 430, tzOffsetMins: 0, isMainSleep: true } as never;
    const f = adviceFacts("2026-12-05", [m("2026-12-04", 72, 58)], [night], 480, null, null);
    expect(f.band).toMatchObject({ asleep_minutes_last_night: 400, recovery_score: 72, hrv: 58 });
    expect(f.band.sleep_note).toMatch(/latest synced night/);
    expect(f.band.recovery_note).toMatch(/yesterday/);
    const none = adviceFacts("2026-12-05", [m("2026-12-02", 72, 58)], [], 480, null, null);
    expect(none.band).toMatchObject({ asleep_minutes_last_night: null, recovery_score: null, sleep_note: null, recovery_note: null });
  });
  it("never shows a verdict from a broken reply, and keeps only known fields", () => {
    expect(parseAdvice({ verdict: "maybe" }, { bedtime: null }).status).toBe("error");
    const a = parseAdvice({ verdict: "caution", rested: { status: "somewhat", text: "Slept 6 h" }, recovered: { status: "bogus", text: "x" }, reasons: [{ text: "Hi", tone: "evil" }, {}], adjustment: { intensity: "moderate", duration_minutes: 30, text: "Easier" }, explanation: "Go easy." }, { bedtime: null });
    expect(a).toMatchObject({ status: "available", verdict: "caution", label: "Maybe, with caution", rested: { status: "somewhat" }, recovered: null, reasons: [{ text: "Hi", tone: "neutral" }], adjustment: { intensity: "moderate", duration_minutes: 30 } });
  });
});

describe("model training data", () => {
  it("uses the previous evening's energy and the vigorous minutes actually done", () => {
    const act = { id: "a1", title: "Run", kind: "running", priority: 3, variants: [{ id: "main", label: "Run", durationMins: 40, intensity: "vigorous" }], window: null, recoveryMins: 0, placedStart: 1000, currentVariantId: "main" } as unknown as FlexibleActivity;
    const fb = { date: "2026-12-04", createdAt: 0, activities: [{ activityId: "a1", title: "Run", happened: true, actualMins: 35, followedSuggestion: null }], manageability: 5, energy: 3, note: "", writtenBy: "participant" } as EveningFeedback;
    expect(extrasFor("2026-12-05", new Map([["2026-12-04", fb]]), new Map([["2026-12-04", { flexible: [act] }]]))).toEqual({ eveningEnergyPrev: 3, vigorousMinsPrev: 35 });
    expect(extrasFor("2026-12-05", new Map([["2026-12-04", { ...fb, writtenBy: "admin" }]]), new Map())).toEqual({ eveningEnergyPrev: null, vigorousMinsPrev: null });
  });
  it("synthetic demo labels are 0–10, only before today, and skip days without recovery", () => {
    const ms = [m("2026-12-03", 80, 60), m("2026-12-04", null, 60), m("2026-12-05", 70, 60)];
    const l = syntheticLabels(ms, [], "2026-12-05");
    expect(l.map((x) => x.date)).toEqual(["2026-12-03"]);
    expect(l[0].label).toBeGreaterThanOrEqual(0);
    expect(l[0].label).toBeLessThanOrEqual(10);
  });
});
