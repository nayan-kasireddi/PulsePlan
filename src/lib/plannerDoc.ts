import type { ActivityKind, FixedEvent, FlexibleActivity, Intensity, PlanChange, UserSettings } from "./types";
import { ACTIVITIES } from "./activities";

export interface PlannerDocShape {
  date: string;
  wakeTomorrow: number;
  dayStart: number;
  fixed: FixedEvent[];
  flexible: FlexibleActivity[];
  rejected: string[];
}

export const newId = () => Math.random().toString(36).slice(2, 10);

export function emptyDoc(date: string, s: UserSettings): PlannerDocShape {
  return { date, wakeTomorrow: s.wakeTime, dayStart: s.wakeTime, fixed: [], flexible: [], rejected: [] };
}

export function makeActivity(kind: ActivityKind, s: UserSettings, o: Partial<FlexibleActivity> = {}): FlexibleActivity {
  const meta = ACTIVITIES[kind];
  const dur = s.typicalDurations[kind] ?? meta.defaultMins;
  return {
    id: newId(),
    title: meta.label,
    kind,
    priority: 2,
    variants: [{ id: "main", label: "Full session", durationMins: dur, intensity: meta.defaultIntensity }],
    window: null,
    recoveryMins: meta.exercise && meta.defaultIntensity !== "light" ? 15 : 0,
    placedStart: null,
    currentVariantId: "main",
    ...o,
  };
}

/** A clearly-labelled example day for first-time users. */
export function exampleDoc(date: string, s: UserSettings): PlannerDocShape {
  const v = (id: string, label: string, durationMins: number, intensity: Intensity) => ({ id, label, durationMins, intensity });
  return {
    ...emptyDoc(date, s),
    fixed: [
      { id: newId(), title: "Lecture · Biostatistics", category: "class", start: 9 * 60 + 30, end: 10 * 60 + 50, bufferBefore: 20, bufferAfter: 10 },
      { id: newId(), title: "Lab shift", category: "work", start: 13 * 60, end: 17 * 60, bufferBefore: 15, bufferAfter: 20 },
      { id: newId(), title: "Team dinner", category: "appointment", start: 19 * 60 + 30, end: 21 * 60, bufferBefore: 15, bufferAfter: 15 },
    ],
    flexible: [
      makeActivity("strength", s, { title: "Lower-body strength", priority: 3, variants: [v("main", "Full session", 75, "vigorous"), v("short", "Shorter session", 40, "vigorous"), v("light", "Technique & mobility", 25, "light")], recoveryMins: 15 }),
      makeActivity("focus", s, { title: "Problem set", priority: 3, variants: [v("main", "Deep work block", 120, "light"), v("short", "Focused hour", 60, "light")] }),
      makeActivity("running", s, { title: "Easy run", priority: 1, variants: [v("main", "Easy run", 35, "moderate"), v("walk", "Brisk walk instead", 25, "light")], recoveryMins: 10 }),
      makeActivity("relax", s, { title: "Stretch & breathe", priority: 1, variants: [v("main", "Stretch", 15, "light")] }),
    ],
  };
}

export function changeKey(c: PlanChange) {
  return `${c.activityId}:${c.type}:${c.to?.start ?? "x"}:${c.to?.variantId ?? ""}`;
}

export function applyChange(doc: PlannerDocShape, c: PlanChange): PlannerDocShape {
  if (!c.to || c.type === "unscheduled") return doc;
  return {
    ...doc,
    flexible: doc.flexible.map((f) => (f.id === c.activityId ? { ...f, placedStart: c.to!.start, currentVariantId: c.to!.variantId } : f)),
  };
}
