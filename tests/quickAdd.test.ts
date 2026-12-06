import { describe, expect, it } from "vitest";
import { parseActivity, recommendSlot } from "@/lib/quickAdd";
import { emptyDoc } from "@/lib/plannerDoc";
import type { UserSettings } from "@/lib/types";

const S: UserSettings = {
  onboarded: true, timeZone: "America/Chicago", wakeTime: 420, sleepTargetMins: 480, fallAsleepMins: 15,
  preferredWorkoutWindows: [{ start: 390, end: 540 }, { start: 1020, end: 1170 }], preferredActivities: ["running"],
  typicalDurations: { running: 40, focus: 90 }, vigorousClearanceMins: 90,
  notifications: { windDownReminder: true, inBedReminder: true, windDownLeadMins: 45, snoozeMins: 10 },
};

describe("parseActivity", () => {
  it.each([
    ["40 min run", "running", 40],
    ["gym for an hour", "strength", 60],
    ["study 2 hours", "focus", 120],
    ["yoga", "mobility", 20],
    ["bike ride 1.5h", "cycling", 90],
    ["walk half an hour", "walking", 30],
    ["1h 30m homework", "focus", 90],
    ["paint", "other", 30],
  ])("%s -> %s %i min", (text, kind, mins) => {
    const p = parseActivity(text, S)!;
    expect(p.kind).toBe(kind);
    expect(p.durationMins).toBe(mins);
  });
  it("uses the person's typical duration when none is typed", () => {
    expect(parseActivity("run", S)!.durationMins).toBe(40);
  });
  it("reads a time of day and keeps a clean title", () => {
    const p = parseActivity("45 min run after class", S)!;
    expect(p.windowLabel).toBe("evening");
    expect(p.title).toBe("Run");
  });
  it("returns null for empty input", () => expect(parseActivity("   ", S)).toBeNull());
});

describe("recommendSlot", () => {
  const doc = { ...emptyDoc("2026-03-10", S), fixed: [{ id: "c", title: "Class", category: "class" as const, start: 540, end: 960, bufferBefore: 0, bufferAfter: 0 }] };
  it("places a run in a free workout window and never into fixed time or wind-down", () => {
    const r = recommendSlot(doc, S, parseActivity("40 min run", S)!);
    expect(r.block).not.toBeNull();
    const b = r.block!;
    expect(b.end - b.start).toBe(40);
    expect(b.end <= 540 || b.start >= 960).toBe(true);
  });
  it("does not move activities already in the plan", () => {
    const placed = { ...doc, flexible: [{ id: "x", title: "Lift", kind: "strength" as const, priority: 2 as const, variants: [{ id: "main", label: "Lift", durationMins: 60, intensity: "vigorous" as const }], window: null, recoveryMins: 15, placedStart: 1020, currentVariantId: "main" }] };
    const r = recommendSlot(placed, S, parseActivity("30 min walk evening", S)!);
    expect(r.block).not.toBeNull();
    expect(r.block!.start >= 1095 || r.block!.end <= 1020).toBe(true);
  });
  it("starts after the current time when planning later in the day", () => {
    const r = recommendSlot(doc, S, parseActivity("20 min yoga", S)!, {}, 970);
    expect(r.block!.start).toBeGreaterThanOrEqual(980);
  });
});
