import { describe, expect, it } from "vitest";
import { syntheticHistory, isDemoId, DEMO_PROFILES } from "@/server/demo/synthetic";
import { conditionDetails } from "@/lib/condition";
import { parseActivity } from "@/lib/quickAdd";
import { defaultSettings } from "@/server/data";

const NOW = Date.UTC(2026, 11, 6, 19, 0);

describe("synthetic demo personas", () => {
  it("has a well-rested and a short-on-sleep person, both labelled synthetic", () => {
    expect(DEMO_PROFILES.map((p) => p.id)).toEqual(["demo", "demo-tired"]);
    expect(DEMO_PROFILES.every((p) => p.source === "synthetic_demo" && /synthetic/i.test(p.label))).toBe(true);
    expect(isDemoId("demo-tired")).toBe(true);
    expect(isDemoId("p01")).toBe(false);
  });
  it("short on sleep: 4 h 05 min last night, resting HR up and HRV down vs their usual", () => {
    const h = syntheticHistory("demo-tired", "America/Chicago", 14, NOW);
    const today = h.metrics[h.metrics.length - 1];
    const lastNight = h.sleep.filter((s) => s.isMainSleep).at(-1)!;
    expect(lastNight.wakeDate).toBe(today.date);
    expect(lastNight.asleepMins).toBe(245);
    const usual = h.metrics.slice(4, 11).filter((m) => m.restingHr != null);
    const rhrUsual = usual.reduce((a, m) => a + m.restingHr!, 0) / usual.length;
    expect(today.restingHr!).toBeGreaterThan(rhrUsual * 1.1);
    expect(today.recoveryScore).toBeLessThan(40);
    expect(h.sleep.every((s) => s.profileId === "demo-tired")).toBe(true);
  });
  it("well rested: about 8 h a night and high recovery", () => {
    const h = syntheticHistory("demo", "America/Chicago", 14, NOW);
    expect(h.sleep.filter((s) => s.isMainSleep).at(-1)!.asleepMins).toBe(495);
    expect(h.metrics.at(-1)!.recoveryScore).toBeGreaterThanOrEqual(80);
  });
});

describe("conditionDetails", () => {
  it("lays out sleep vs need, sleepiness, HRV and resting HR with one plain sentence", () => {
    const d = conditionDetails({
      band: { asleep_minutes_last_night: 245, sleep_target_minutes: 555, recovery_score: 34, hrv: 47, hrv_baseline: 61, resting_hr: 62, resting_hr_baseline: 54, sleep_note: null, recovery_note: null },
      survey: { today: { sleepiness: 9 } },
    });
    expect(d.rested.facts[0]).toMatchObject({ label: "Sleep", value: "4 h 5 min", tone: "bad" });
    expect(d.rested.facts[1]).toMatchObject({ label: "Sleepiness", value: "9/10", tone: "bad" });
    expect(d.recovered.facts.map((f) => f.label)).toEqual(["Recovery", "HRV", "Resting heart rate"]);
    expect(d.recovered.facts[2].value).toBe("+15%");
    expect(d.recovered.meaning).toMatch(/still under strain/);
    expect(d.rested.note).toBeNull();
  });
  it("says when it uses the latest synced night, and stays empty without data", () => {
    const d = conditionDetails({ band: { asleep_minutes_last_night: 476, sleep_target_minutes: 525, sleep_note: "latest synced night" }, survey: { today: null } });
    expect(d.rested.note).toMatch(/latest synced night/);
    const none = conditionDetails({ band: {}, survey: { today: null } });
    expect(none.rested.facts).toEqual([]);
    expect(none.recovered.meaning).toBeNull();
  });
});

describe("quick add intensity words", () => {
  const st = defaultSettings("America/Chicago");
  it("easy jog is moderate, heavy lifting is vigorous, a walk keeps its default", () => {
    expect(parseActivity("20 min easy jog", st)).toMatchObject({ kind: "running", durationMins: 20, intensity: "moderate" });
    expect(parseActivity("2 hours heavy lifting", st)).toMatchObject({ kind: "strength", durationMins: 120, intensity: "vigorous" });
    expect(parseActivity("30 min walk", st)!.intensity).toBeUndefined();
  });
});
