import type { ActivityKind, FixedEvent, Intensity, FlexibleActivity, PlanChange, PlanInput, ScheduledBlock, TimeWindow, UserSettings } from "./types";
import { ACTIVITIES } from "./activities";
import { makeActivity, type PlannerDocShape } from "./plannerDoc";
import { planDay, variantOf, type PlanContext } from "./scheduler";

/**
 * Quick add: turn a short phrase ("40 min run after class", "gym 1h", "study 2 hours tonight")
 * into a flexible activity, then ask the deterministic scheduler for the best free slot.
 * Rule-based parsing only (no LLM); unknown words fall back to "Other".
 */
const KEYWORDS: [ActivityKind, RegExp][] = [
  ["strength", /\b(gym|lift(ing)?|weights?|strength|squats?|deadlifts?|bench|crossfit|hiit|workout|train(ing)?)\b/i],
  ["running", /\b(run(ning)?|jog(ging)?|sprints?|5k|10k|track)\b/i],
  ["cycling", /\b(bike|biking|cycl(e|ing)|ride|spin(ning)?|peloton)\b/i],
  ["walking", /\b(walk(ing)?|hike|hiking|stroll)\b/i],
  ["mobility", /\b(yoga|stretch(ing)?|mobility|core|pilates|abs|foam roll(ing)?)\b/i],
  ["focus", /\b(study(ing)?|homework|hw|exam|read(ing)?|essay|paper|write|writing|code|coding|project|work|lab report|problem set|pset|revise|revision)\b/i],
  ["relax", /\b(relax|meditat(e|ion)|breath(e|ing)|nap|chill|unwind|journal(ing)?)\b/i],
];

const WINDOWS: [RegExp, TimeWindow, string][] = [
  [/\b(early morning|before class|first thing)\b/i, { start: 5 * 60 + 30, end: 9 * 60 }, "early morning"],
  [/\bmorning\b/i, { start: 6 * 60, end: 12 * 60 }, "morning"],
  [/\b(lunch|midday|noon)\b/i, { start: 11 * 60 + 30, end: 14 * 60 }, "around lunch"],
  [/\bafternoon\b/i, { start: 12 * 60, end: 17 * 60 + 30 }, "afternoon"],
  [/\b(evening|tonight|after (class|work|school)|later)\b/i, { start: 16 * 60 + 30, end: 21 * 60 + 30 }, "evening"],
];

export interface ParsedActivity {
  kind: ActivityKind;
  title: string;
  durationMins: number;
  durationFromText: boolean;
  window: TimeWindow | null;
  windowLabel: string | null;
  /** From words like "easy jog" / "heavy lifting", or when the person picks an easier version; otherwise the activity's default. */
  intensity?: Intensity;
}

function parseDuration(t: string): number | null {
  const s = t.toLowerCase();
  if (/\b(an?|one) hour and a half\b|\b1\.5 ?h/.test(s)) return 90;
  if (/\bhalf (an )?hour\b/.test(s)) return 30;
  if (/\bquarter (of an )?hour\b/.test(s)) return 15;
  let total = 0;
  let found = false;
  const h = s.match(/(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours)\b/);
  if (h) { total += Math.round(parseFloat(h[1]) * 60); found = true; }
  const m = s.match(/(\d+)\s*(m|min|mins|minute|minutes)\b/);
  if (m) { total += parseInt(m[1], 10); found = true; }
  if (!found && /\b(an?|one) hour\b/.test(s)) return 60;
  if (!found) {
    const bare = s.match(/\b(\d{2,3})\b/); // "run 45"
    if (bare && +bare[1] >= 10 && +bare[1] <= 300) return +bare[1];
  }
  return found ? total : null;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const STEP: Intensity[] = ["light", "moderate", "vigorous"];
/** "easy jog", "light run" → one step easier; "heavy lifting", "hard run" → vigorous. Else null (activity default). */
function parseIntensity(t: string, kind: ActivityKind): Intensity | null {
  const def = ACTIVITIES[kind].defaultIntensity;
  if (/\b(hard|heavy|intense|max|tempo|sprints?|hiit|interval(s)?)\b/i.test(t)) return ACTIVITIES[kind].exercise ? "vigorous" : null;
  const easy = /\b(easy|light|gentle|slow|relaxed|recovery)\b/i.test(t) || (kind === "running" && /\bjog(ging)?\b/i.test(t));
  return easy && def !== "light" ? STEP[STEP.indexOf(def) - 1] : null;
}

export function parseActivity(text: string, settings: UserSettings): ParsedActivity | null {
  const t = text.trim().replace(/\s+/g, " ").slice(0, 80);
  if (!t) return null;
  const kind = KEYWORDS.find(([, re]) => re.test(t))?.[0] ?? "other";
  const d = parseDuration(t);
  const durationMins = Math.max(10, Math.min(300, Math.round((d ?? settings.typicalDurations[kind] ?? ACTIVITIES[kind].defaultMins) / 5) * 5));
  const w = WINDOWS.find(([re]) => re.test(t));
  // Title: the phrase without duration / time-of-day words.
  let title = t
    .replace(/\b(for )?(\d+(?:\.\d+)?\s*(h|hr|hrs|hour|hours|m|min|mins|minute|minutes)\b)/gi, "")
    .replace(/\b(for )?(an?|one|half an?) hour( and a half)?\b/gi, "")
    .replace(/\b(in the |this |tomorrow )?(early morning|morning|afternoon|evening|tonight|lunch|midday|noon|later)\b/gi, "")
    .replace(/\b(after|before) (class|work|school)\b/gi, "")
    .replace(/\b(i want to|i'd like to|i need to|want to|go for a|go for an|go to the|go to|do some|do a|do|a|an)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[,.\-–]+|[,.\-–]+$/g, "")
    .trim();
  if (!title || title.length < 2) title = ACTIVITIES[kind].label;
  const intensity = parseIntensity(t, kind);
  return { kind, title: cap(title).slice(0, 60), durationMins, durationFromText: d != null, window: w?.[1] ?? null, windowLabel: w?.[2] ?? null, ...(intensity ? { intensity } : {}) };
}

export interface Recommendation {
  activity: FlexibleActivity;
  block: ScheduledBlock | null;
  change: PlanChange | null;
  /** Short, human reason. */
  reason: string;
}

/**
 * Find a slot for ONE new activity without moving anything already in the plan: existing
 * placed activities (and their recovery) are treated as fixed for this calculation.
 */
export function recommendSlot(doc: PlannerDocShape, settings: UserSettings, parsed: ParsedActivity, ctx: PlanContext = {}, nowMin: number | null = null): Recommendation {
  const activity = makeActivity(parsed.kind, settings, {
    title: parsed.title,
    priority: 3,
    window: parsed.window,
    variants: [{ id: "main", label: parsed.title, durationMins: parsed.durationMins, intensity: parsed.intensity ?? ACTIVITIES[parsed.kind].defaultIntensity }],
  });
  const asFixed: FixedEvent[] = doc.flexible
    .filter((f) => f.placedStart != null)
    .map((f) => ({ id: `q-${f.id}`, title: f.title, category: "other" as const, start: f.placedStart!, end: f.placedStart! + variantOf(f).durationMins + f.recoveryMins, bufferBefore: 0, bufferAfter: 0 }));
  const dayStart = nowMin != null ? Math.max(doc.dayStart, Math.ceil((nowMin + 10) / 15) * 15) : doc.dayStart;
  const input: PlanInput = { date: doc.date, timeZone: settings.timeZone, dayStart, wakeTomorrow: doc.wakeTomorrow, fixed: [...doc.fixed, ...asFixed], flexible: [activity] };
  const r = planDay(input, settings, ctx);
  const block = r.blocks.find((b) => b.kind === "flexible" && b.refId === activity.id) ?? null;
  const change = r.changes.find((c) => c.activityId === activity.id && c.type !== "consider_alternative") ?? null;
  let reason: string;
  if (!block) reason = "There’s no free slot left today that keeps your bedtime protected.";
  else if (parsed.window && block.start >= parsed.window.start && block.end <= parsed.window.end) reason = `Fits your ${parsed.windowLabel} and stays clear of your wind-down.`;
  else if (parsed.window) reason = `Your ${parsed.windowLabel} is full, so this is the closest free time.`;
  else if (ACTIVITIES[parsed.kind].exercise && (parsed.intensity ?? ACTIVITIES[parsed.kind].defaultIntensity) !== "light") reason = "Free time in your workout window, well before wind-down.";
  else reason = "The best free time around your commitments.";
  return { activity: block ? { ...activity, placedStart: block.start } : activity, block, change, reason };
}
