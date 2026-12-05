import { describe, expect, it } from "vitest";
import { planDay, evaluateCurrent } from "@/lib/scheduler";
import { computeSleepTargets, dedupeSleepSessions, estimateSleepShortfall } from "@/lib/sleep";
import { personalComparison } from "@/lib/baseline";
import { zonedToUtc, localMinutes, localDate } from "@/lib/time";
import type { FlexibleActivity, PlanInput, UserSettings, SleepSession } from "@/lib/types";

const settings: UserSettings = {
  onboarded: true,
  timeZone: "America/Chicago",
  wakeTime: 420,
  sleepTargetMins: 480,
  fallAsleepMins: 15,
  preferredWorkoutWindows: [{ start: 360, end: 540 }, { start: 1020, end: 1200 }],
  preferredActivities: ["strength"],
  typicalDurations: {},
  vigorousClearanceMins: 60,
  notifications: { windDownReminder: true, inBedReminder: true, windDownLeadMins: 45, snoozeMins: 10 },
};

const act = (o: Partial<FlexibleActivity> & { id: string }): FlexibleActivity => ({
  title: o.id,
  kind: "strength",
  priority: 2,
  variants: [{ id: "full", label: "Full", durationMins: 60, intensity: "vigorous" }],
  window: null,
  recoveryMins: 0,
  placedStart: null,
  currentVariantId: "full",
  ...o,
});

const base = (o: Partial<PlanInput> = {}): PlanInput => ({
  date: "2026-03-10",
  timeZone: "America/Chicago",
  dayStart: 420,
  wakeTomorrow: 420,
  fixed: [],
  flexible: [],
  ...o,
});

describe("sleep targets", () => {
  it("in-bed = wake − target − fall-asleep, crossing midnight", () => {
    const t = computeSleepTargets({ planDate: "2026-03-10", timeZone: "America/Chicago", wakeTomorrow: 420, sleepTargetMins: 480, fallAsleepMins: 15, windDownLeadMins: 45 });
    // 07:00 next day − 8h15 = 22:45 on plan date
    expect(t.inBedPos).toBe(22 * 60 + 45);
    expect(t.windDownPos).toBe(22 * 60);
    expect(localMinutes(t.inBedUtc, "America/Chicago")).toBe(22 * 60 + 45);
  });
  it("in-bed after midnight for late wake times", () => {
    const t = computeSleepTargets({ planDate: "2026-03-10", timeZone: "America/Chicago", wakeTomorrow: 600, sleepTargetMins: 540, fallAsleepMins: 30, windDownLeadMins: 30 });
    // 10:00 − 9h30 = 00:30 next day
    expect(t.inBedPos).toBe(1440 + 30);
    expect(localDate(t.inBedUtc, "America/Chicago")).toBe("2026-03-11");
  });
  it("handles a DST spring-forward night (US, 2026-03-08)", () => {
    const t = computeSleepTargets({ planDate: "2026-03-07", timeZone: "America/Chicago", wakeTomorrow: 420, sleepTargetMins: 480, fallAsleepMins: 0, windDownLeadMins: 0 });
    // Only 7 wall-clock hours... real elapsed time must still be exactly 8h.
    expect(t.wakeUtc - t.inBedUtc).toBe(480 * 60000);
    expect(localMinutes(t.wakeUtc, "America/Chicago")).toBe(420);
  });
  it("same wall-clock wake differs in UTC across time zones", () => {
    const a = zonedToUtc("2026-03-10", 420, "America/Chicago");
    const b = zonedToUtc("2026-03-10", 420, "Asia/Tokyo");
    expect(a - b).toBe(14 * 3600000); // CDT (UTC−5) vs JST (UTC+9)
  });
});

describe("scheduler", () => {
  it("never moves fixed events and never overlaps them", () => {
    const input = base({
      fixed: [{ id: "c1", title: "Class", category: "class", start: 540, end: 720, bufferBefore: 15, bufferAfter: 15 }],
      flexible: [act({ id: "lift" })],
    });
    const r = planDay(input, settings);
    const fx = r.blocks.find((b) => b.kind === "fixed")!;
    expect([fx.start, fx.end]).toEqual([540, 720]);
    const lift = r.blocks.find((b) => b.refId === "lift" && b.kind === "flexible")!;
    expect(lift.end <= 525 || lift.start >= 735).toBe(true);
  });

  it("does not reduce sleep target to make things fit; reports unscheduled instead", () => {
    const input = base({
      fixed: [{ id: "w", title: "Work", category: "work", start: 420, end: 1300, bufferBefore: 0, bufferAfter: 0 }],
      flexible: [act({ id: "lift" })],
    });
    const r = planDay(input, settings);
    expect(r.inBedTarget).toBe(22 * 60 + 45);
    expect(r.sleepWindow.end - r.sleepWindow.start).toBe(480 + 15);
    const ch = r.changes.find((c) => c.activityId === "lift")!;
    expect(ch.type).toBe("unscheduled");
    expect(ch.explanation).toMatch(/Nothing was moved or removed/);
  });

  it("uses a user-defined lighter alternative when the primary does not fit", () => {
    const input = base({
      fixed: [{ id: "w", title: "Work", category: "work", start: 420, end: 1215, bufferBefore: 0, bufferAfter: 0 }],
      flexible: [act({ id: "run", kind: "running", variants: [
        { id: "full", label: "Long run", durationMins: 90, intensity: "vigorous" },
        { id: "short", label: "Easy 20", durationMins: 20, intensity: "light" },
      ] })],
    });
    const r = planDay(input, settings);
    const ch = r.changes.find((c) => c.activityId === "run")!;
    expect(ch.type).toBe("lighter_alternative");
    expect(ch.to?.variantId).toBe("short");
  });

  it("keeps vigorous sessions clear of wind-down per user preference", () => {
    const input = base({ dayStart: 1140, flexible: [act({ id: "lift" })] });
    const r = planDay(input, settings);
    const lift = r.blocks.find((b) => b.refId === "lift" && b.kind === "flexible");
    if (lift) expect(lift.end).toBeLessThanOrEqual(r.windDownStart - 60);
  });

  it("flags current-plan conflicts without moving anything", () => {
    const input = base({
      fixed: [{ id: "m", title: "Meeting", category: "meeting", start: 600, end: 660, bufferBefore: 0, bufferAfter: 0 }],
      flexible: [act({ id: "lift", placedStart: 630 })],
    });
    const cur = evaluateCurrent(input, settings);
    expect(cur.conflicts.join(" ")).toMatch(/lift overlaps Meeting/);
    const r = planDay(input, settings);
    expect(r.changes.find((c) => c.activityId === "lift")?.type).toBe("moved");
  });

  it("is idempotent once a plan is accepted", () => {
    const input = base({ flexible: [act({ id: "a" }), act({ id: "b", kind: "focus", variants: [{ id: "full", label: "Study", durationMins: 120, intensity: "light" }] })] });
    const r1 = planDay(input, settings);
    const accepted = input.flexible.map((f) => {
      const c = r1.changes.find((x) => x.activityId === f.id)!;
      return { ...f, placedStart: c.to!.start, currentVariantId: c.to!.variantId };
    });
    const r2 = planDay({ ...input, flexible: accepted }, settings);
    expect(r2.changes.filter((c) => c.type !== "consider_alternative")).toHaveLength(0);
  });

  it("handles fixed events that cross midnight", () => {
    const input = base({ fixed: [{ id: "n", title: "Night shift", category: "work", start: 1320, end: 120, bufferBefore: 0, bufferAfter: 0 }] });
    const r = planDay(input, settings);
    const fx = r.blocks.find((b) => b.kind === "fixed")!;
    expect(fx.end).toBe(1440 + 120);
    expect(r.conflicts.join(" ")).toMatch(/overlaps your sleep opportunity/);
  });

  it("only suggests (never applies) a lighter option from check-in context", () => {
    const input = base({ flexible: [act({ id: "lift", variants: [
      { id: "full", label: "Heavy", durationMins: 60, intensity: "vigorous" },
      { id: "lite", label: "Technique", durationMins: 30, intensity: "light" },
    ] })] });
    const r = planDay(input, settings, { checkIn: { date: input.date, createdAt: 0, exerciseReadiness: 2, sleepiness: 5, soreness: 8, stress: 3, note: "" } });
    const placed = r.blocks.find((b) => b.refId === "lift" && b.kind === "flexible")!;
    expect(placed.variantId).toBe("full");
    expect(r.changes.some((c) => c.type === "consider_alternative" && c.rules.includes("C1"))).toBe(true);
  });
});

describe("personal comparison", () => {
  const series = (vals: (number | null)[]) => vals.map((v, i) => ({ date: `2026-03-${String(i + 1).padStart(2, "0")}`, value: v }));
  it("requires ≥4 valid prior observations and excludes the assessed day", () => {
    expect(personalComparison(series([50, null, null, null, 60, null, 55, 40]), "2026-03-08")).toBeNull();
    const c = personalComparison(series([50, 52, 54, 56, null, null, null, 40]), "2026-03-08")!;
    expect(c.n).toBe(4);
    expect(c.mean).toBe(53);
    expect(c.position).toBe("below_range");
  });
  it("missing values are not zero", () => {
    expect(personalComparison(series([50, 52, 54, 56, 58, 60, 62, null]), "2026-03-08")).toBeNull();
  });
});

describe("sleep sessions", () => {
  const s = (id: string, start: number, end: number, asleep: number | null, wakeDate = "2026-03-10"): SleepSession => ({
    profileId: "p", id, source: "synthetic_demo", wakeDate, inBedStart: start, inBedEnd: end, sleepOnset: null, wakeTime: null, asleepMins: asleep, inBedMins: (end - start) / 60000, tzOffsetMins: 0, isMainSleep: false,
  });
  it("dedupes overlapping sessions, keeps naps, marks main sleep", () => {
    const H = 3600000;
    const out = dedupeSleepSessions([s("a", 0, 8 * H, 400), s("b", H, 8 * H, 420), s("nap", 14 * H, 15 * H, 50)]);
    expect(out.map((x) => x.id)).toEqual(["b", "nap"]);
    expect(out.find((x) => x.id === "b")!.isMainSleep).toBe(true);
  });
  it("shortfall estimate ignores missing nights rather than counting them as zero sleep", () => {
    const sessions = [s("a", 0, 1, 420, "2026-03-09"), s("b", 0, 1, null, "2026-03-10")].map((x) => ({ ...x, isMainSleep: true }));
    const est = estimateSleepShortfall(sessions, 480, "2026-03-10", 3);
    expect(est.totalShortfallMins).toBe(60);
    expect(est.nightsWithData).toBe(1);
    expect(est.nightsMissing).toBe(2);
  });
});
