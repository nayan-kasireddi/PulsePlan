import { describe, expect, it } from "vitest";
import { suggestSleep } from "@/lib/sleep";
import type { SleepSession } from "@/lib/types";

const night = (wakeDate: string, asleep: number | null, inBed: number, main = true): SleepSession => ({
  profileId: "t", id: `${wakeDate}-${inBed}`, source: "synthetic_demo", wakeDate,
  inBedStart: 0, inBedEnd: inBed * 60000, sleepOnset: null, wakeTime: null,
  asleepMins: asleep, inBedMins: inBed, tzOffsetMins: 0, isMainSleep: main,
});
const week = (asleep: number, inBed: number) => ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"].map((d) => night(d, asleep, inBed));

describe("suggestSleep (S1–S4)", () => {
  it("S1/S4: no data -> 8 h asleep + default 15 min settle, labelled as default", () => {
    const s = suggestSleep([], "2026-12-05");
    expect(s).toMatchObject({ asleepMins: 480, settleMins: 15, inBedMins: 495, nightsUsed: 0, recentAvgAsleepMins: null });
    expect(s.basis.map((b) => b.kind)).toEqual(["guideline", "default"]);
  });

  it("S2: well-rested history adds nothing; S4 uses measured median awake-in-bed time", () => {
    const s = suggestSleep(week(470, 500), "2026-12-05");
    expect(s.asleepMins).toBe(480);
    expect(s.settleMins).toBe(30);
    expect(s.inBedMins).toBe(510);
  });

  it("S2: short recent sleep adds half the average shortfall, rounded to 15 min", () => {
    // avg 6 h 30 -> 90 min short -> +45 min
    expect(suggestSleep(week(390, 410), "2026-12-05").asleepMins).toBe(525);
  });

  it("S2/S3: catch-up is capped at +1 h and the total at 9 h 30", () => {
    expect(suggestSleep(week(240, 260), "2026-12-05").asleepMins).toBe(540);
  });

  it("never suggests less than 7 h, even for very long sleepers", () => {
    expect(suggestSleep(week(600, 620), "2026-12-05").asleepMins).toBeGreaterThanOrEqual(420);
  });

  it("missing nights are ignored, never treated as zero sleep (needs ≥3 measured nights)", () => {
    const sparse = [night("2026-12-04", 300, 320), night("2026-12-05", null, 480), night("2026-12-03", 300, 320, false)];
    const s = suggestSleep(sparse, "2026-12-05");
    expect(s.nightsUsed).toBe(1);
    expect(s.asleepMins).toBe(480); // not enough data to adjust
    expect(s.settleMins).toBe(15);
  });

  it("settle time is clamped to 10–60 min and ignores nights outside the window", () => {
    const s = suggestSleep([...week(400, 520), night("2026-11-01", 100, 600)], "2026-12-05");
    expect(s.settleMins).toBe(60);
  });
});
