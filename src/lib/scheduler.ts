/**
 * Deterministic day planner. Independent of any ML model or LLM.
 * Rules are documented in docs/PLANNING_RULES.md; rule ids appear in each change.
 *
 * Guarantees (tested in tests/scheduler.test.ts):
 * - Fixed events are never moved, shortened or removed.
 * - Flexible activities are never deleted; if they cannot fit they are reported as unscheduled.
 * - The user's selected sleep target is never reduced to make things fit.
 * - Proposed flexible blocks never overlap fixed events, buffers, wind-down, sleep, or each other.
 */
import type {
  ActivityVariant,
  CheckIn,
  FixedEvent,
  FlexibleActivity,
  PlanChange,
  PlanInput,
  PlanResult,
  ScheduledBlock,
  TimeWindow,
  UserSettings,
} from "./types";
import { ACTIVITIES } from "./activities";
import { computeSleepTargets } from "./sleep";
import { clockLabel, durationLabel } from "./time";
import type { Comparison } from "./baseline";

export const GRID = 15; // minutes

export interface PlanContext {
  checkIn?: CheckIn | null;
  recovery?: { score: number; comparison: Comparison | null; date: string } | null;
}

type Interval = { start: number; end: number; label: string };

const overlaps = (a: { start: number; end: number }, b: { start: number; end: number }) => a.start < b.end && b.start < a.end;

function fixedSpan(f: FixedEvent) {
  const end = f.end <= f.start ? f.end + 1440 : f.end; // crosses midnight
  return { start: f.start, end };
}

export function variantOf(a: FlexibleActivity, id?: string): ActivityVariant {
  return a.variants.find((v) => v.id === (id ?? a.currentVariantId)) ?? a.variants[0];
}

function isVigorous(v: ActivityVariant) {
  return v.intensity === "vigorous";
}

interface Frame {
  dayStart: number;
  windDownPos: number;
  inBedPos: number;
  wakePos: number;
  busy: Interval[];
  clearance: number;
}

function fits(frame: Frame, start: number, v: ActivityVariant, recoveryMins: number, busy: Interval[]): { ok: boolean; reason?: string } {
  const end = start + v.durationMins;
  const endWithRecovery = end + recoveryMins;
  if (start < frame.dayStart) return { ok: false, reason: "before your day starts" };
  if (endWithRecovery > frame.windDownPos) return { ok: false, reason: "runs into your wind-down block" };
  if (isVigorous(v) && end > frame.windDownPos - frame.clearance)
    return { ok: false, reason: `ends within ${frame.clearance} min of wind-down (your vigorous-session preference)` };
  const hit = busy.find((b) => overlaps({ start, end: endWithRecovery }, b));
  if (hit) return { ok: false, reason: `overlaps ${hit.label}` };
  return { ok: true };
}

function search(frame: Frame, windows: TimeWindow[], v: ActivityVariant, recoveryMins: number, busy: Interval[]): number | null {
  for (const w of windows) {
    const wStart = Math.max(w.start, frame.dayStart);
    const first = Math.ceil(wStart / GRID) * GRID;
    for (let s = first; s + v.durationMins <= w.end; s += GRID) {
      if (fits(frame, s, v, recoveryMins, busy).ok) return s;
    }
  }
  return null;
}

function windowsFor(a: FlexibleActivity, settings: UserSettings, frame?: { dayStart: number; windDownPos: number }): { preferred: TimeWindow[]; label: string } {
  if (a.window) return { preferred: [a.window], label: "the window you chose for it" };
  const ww = [...settings.preferredWorkoutWindows].sort((x, y) => x.start - y.start);
  if (ACTIVITIES[a.kind].exercise && ww.length) return { preferred: ww, label: "your preferred workout windows" };
  // R2b: non-exercise activities try time OUTSIDE workout windows first, so workouts keep their slots.
  if (frame && ww.length) {
    const gaps: TimeWindow[] = [];
    let cur = frame.dayStart;
    for (const w of ww) {
      if (w.start > cur) gaps.push({ start: cur, end: Math.min(w.start, frame.windDownPos) });
      cur = Math.max(cur, w.end);
    }
    if (cur < frame.windDownPos) gaps.push({ start: cur, end: frame.windDownPos });
    const valid = gaps.filter((g) => g.end > g.start);
    if (valid.length) return { preferred: valid, label: "time outside your workout windows" };
  }
  return { preferred: [], label: "" };
}

function windowText(w: TimeWindow) {
  return `${clockLabel(w.start)}–${clockLabel(w.end)}`;
}

/** Evaluate the user's own placements and report conflicts (nothing is moved). */
export function evaluateCurrent(input: PlanInput, settings: UserSettings) {
  const t = computeSleepTargets({
    planDate: input.date,
    timeZone: input.timeZone,
    wakeTomorrow: input.wakeTomorrow,
    sleepTargetMins: settings.sleepTargetMins,
    fallAsleepMins: settings.fallAsleepMins,
    windDownLeadMins: settings.notifications.windDownLeadMins,
  });
  const blocks = baseBlocks(input, t.inBedPos, t.windDownPos, t.wakePos);
  const conflicts: string[] = [];
  const placed: { a: FlexibleActivity; v: ActivityVariant; start: number }[] = [];
  for (const a of input.flexible) {
    if (a.placedStart == null) continue;
    const v = variantOf(a);
    placed.push({ a, v, start: a.placedStart });
    blocks.push({ id: `cur-${a.id}`, refId: a.id, kind: "flexible", title: a.title, start: a.placedStart, end: a.placedStart + v.durationMins, activityKind: a.kind, variantId: v.id, intensity: v.intensity });
    if (a.recoveryMins > 0)
      blocks.push({ id: `cur-rec-${a.id}`, refId: a.id, kind: "recovery", title: `Recovery after ${a.title}`, start: a.placedStart + v.durationMins, end: a.placedStart + v.durationMins + a.recoveryMins });
  }
  const hard = blocks.filter((b) => b.kind !== "flexible" && b.kind !== "recovery");
  for (const p of placed) {
    const span = { start: p.start, end: p.start + p.v.durationMins + p.a.recoveryMins };
    for (const h of hard) if (overlaps(span, h)) conflicts.push(`${p.a.title} overlaps ${h.kind === "sleep" ? "your sleep opportunity" : h.kind === "winddown" ? "your wind-down block" : h.title}.`);
    for (const q of placed) if (q !== p && q.a.id > p.a.id && overlaps(span, { start: q.start, end: q.start + q.v.durationMins + q.a.recoveryMins })) conflicts.push(`${p.a.title} overlaps ${q.a.title}.`);
  }
  conflicts.push(...fixedConflicts(input, t.inBedPos, t.wakePos));
  blocks.sort((a, b) => a.start - b.start);
  return { blocks, conflicts: [...new Set(conflicts)], inBedPos: t.inBedPos, windDownPos: t.windDownPos, wakePos: t.wakePos, targets: t };
}

function fixedConflicts(input: PlanInput, inBedPos: number, wakePos: number) {
  const out: string[] = [];
  const spans = input.fixed.map((f) => ({ f, ...fixedSpan(f) }));
  for (let i = 0; i < spans.length; i++)
    for (let j = i + 1; j < spans.length; j++)
      if (overlaps(spans[i], spans[j])) out.push(`Fixed events "${spans[i].f.title}" and "${spans[j].f.title}" overlap. Both were kept as entered.`);
  for (const s of spans)
    if (overlaps(s, { start: inBedPos, end: wakePos }))
      out.push(`"${s.f.title}" overlaps your sleep opportunity (${clockLabel(inBedPos)}–${clockLabel(wakePos)}). It was kept as entered; your sleep target was not changed.`);
  return out;
}

function baseBlocks(input: PlanInput, inBedPos: number, windDownPos: number, wakePos: number): ScheduledBlock[] {
  const blocks: ScheduledBlock[] = [];
  for (const f of input.fixed) {
    const s = fixedSpan(f);
    blocks.push({ id: `fx-${f.id}`, refId: f.id, kind: "fixed", title: f.title, start: s.start, end: s.end });
    if (f.bufferBefore > 0) blocks.push({ id: `bb-${f.id}`, refId: f.id, kind: "buffer", title: `Prep / travel · ${f.title}`, start: s.start - f.bufferBefore, end: s.start });
    if (f.bufferAfter > 0) blocks.push({ id: `ba-${f.id}`, refId: f.id, kind: "buffer", title: `Travel · ${f.title}`, start: s.end, end: s.end + f.bufferAfter });
  }
  blocks.push({ id: "winddown", refId: null, kind: "winddown", title: "Wind-down", start: windDownPos, end: inBedPos });
  blocks.push({ id: "sleep", refId: null, kind: "sleep", title: "Sleep opportunity", start: inBedPos, end: wakePos });
  return blocks;
}

export function planDay(input: PlanInput, settings: UserSettings, ctx: PlanContext = {}): PlanResult {
  const t = computeSleepTargets({
    planDate: input.date,
    timeZone: input.timeZone,
    wakeTomorrow: input.wakeTomorrow,
    sleepTargetMins: settings.sleepTargetMins,
    fallAsleepMins: settings.fallAsleepMins,
    windDownLeadMins: settings.notifications.windDownLeadMins,
  });
  const base = baseBlocks(input, t.inBedPos, t.windDownPos, t.wakePos);
  const busy: Interval[] = base
    .filter((b) => b.kind === "fixed" || b.kind === "buffer")
    .map((b) => ({ start: b.start, end: b.end, label: b.kind === "buffer" ? `the buffer around ${b.title.split(" · ")[1] ?? b.title}` : `"${b.title}"` }));
  const frame: Frame = { dayStart: input.dayStart, windDownPos: t.windDownPos, inBedPos: t.inBedPos, wakePos: t.wakePos, busy, clearance: settings.vigorousClearanceMins };

  const blocks: ScheduledBlock[] = [...base];
  const changes: PlanChange[] = [];
  const notes: string[] = [];
  const order = [...input.flexible].sort(
    (a, b) => b.priority - a.priority || Number(b.placedStart != null) - Number(a.placedStart != null) || variantOf(b).durationMins - variantOf(a).durationMins,
  );

  const placeBlocks = (a: FlexibleActivity, v: ActivityVariant, start: number) => {
    blocks.push({ id: `fl-${a.id}`, refId: a.id, kind: "flexible", title: a.title, start, end: start + v.durationMins, activityKind: a.kind, variantId: v.id, intensity: v.intensity });
    busy.push({ start, end: start + v.durationMins, label: `"${a.title}"` });
    if (a.recoveryMins > 0) {
      blocks.push({ id: `rc-${a.id}`, refId: a.id, kind: "recovery", title: `Recovery · ${a.title}`, start: start + v.durationMins, end: start + v.durationMins + a.recoveryMins });
      busy.push({ start: start + v.durationMins, end: start + v.durationMins + a.recoveryMins, label: `recovery after "${a.title}"` });
    }
  };

  for (const a of order) {
    const current = variantOf(a);
    const from = a.placedStart != null ? { start: a.placedStart, variantId: current.id } : null;
    const { preferred, label } = windowsFor(a, settings, frame);
    const fullDay: TimeWindow[] = [{ start: frame.dayStart, end: frame.windDownPos }];

    // R1: keep the user's own placement if it fits.
    if (a.placedStart != null) {
      const f = fits(frame, a.placedStart, current, a.recoveryMins, busy);
      if (f.ok) {
        placeBlocks(a, current, a.placedStart);
        continue;
      }
      // Fall through and re-place, explaining the conflict.
      const s = search(frame, preferred.length ? preferred : fullDay, current, a.recoveryMins, busy) ?? search(frame, fullDay, current, a.recoveryMins, busy);
      if (s != null) {
        placeBlocks(a, current, s);
        changes.push({
          id: `chg-${a.id}`,
          activityId: a.id,
          type: "moved",
          title: a.title,
          from,
          to: { start: s, variantId: current.id },
          explanation: `At ${clockLabel(a.placedStart)} it ${f.reason}. ${clockLabel(s)} is the earliest open slot${preferred.length && preferred.some((w) => s >= w.start && s + current.durationMins <= w.end) ? ` in ${label}` : ""} that keeps fixed events, buffers and your sleep target intact.`,
          rules: ["R1", "R2"],
        });
        continue;
      }
    } else {
      // R2: place in preferred window, then anywhere in the day.
      const sPref = preferred.length ? search(frame, preferred, current, a.recoveryMins, busy) : null;
      const s = sPref ?? search(frame, fullDay, current, a.recoveryMins, busy);
      if (s != null) {
        placeBlocks(a, current, s);
        const inPref = sPref != null;
        changes.push({
          id: `chg-${a.id}`,
          activityId: a.id,
          type: "placed",
          title: a.title,
          from: null,
          to: { start: s, variantId: current.id },
          explanation: inPref
            ? `Placed at ${clockLabel(s)}, the earliest open slot in ${label} (${preferred.map(windowText).join(", ")}).`
            : preferred.length
              ? `No room in ${label}, so this is the earliest open slot elsewhere in your day.`
              : `Placed at ${clockLabel(s)}, the earliest open slot between your commitments.`,
          rules: inPref ? ["R2"] : ["R2", "R3"],
        });
        continue;
      }
    }

    // R4: try the user's own lighter/shorter alternatives, in the order they listed them.
    let placedAlt = false;
    for (const alt of a.variants.filter((v) => v.id !== current.id)) {
      if (alt.durationMins >= current.durationMins && alt.intensity === current.intensity) continue;
      const s = (preferred.length ? search(frame, preferred, alt, a.recoveryMins, busy) : null) ?? search(frame, fullDay, alt, a.recoveryMins, busy);
      if (s != null) {
        placeBlocks(a, alt, s);
        changes.push({
          id: `chg-${a.id}`,
          activityId: a.id,
          type: "lighter_alternative",
          title: a.title,
          from,
          to: { start: s, variantId: alt.id },
          explanation: `The ${durationLabel(current.durationMins)} version does not fit before your wind-down without moving a fixed event or shortening sleep. Your alternative "${alt.label}" (${durationLabel(alt.durationMins)}) fits at ${clockLabel(s)}.`,
          rules: ["R4"],
        });
        placedAlt = true;
        break;
      }
    }
    if (placedAlt) continue;

    // R5: cannot fit — report, never delete.
    changes.push({
      id: `chg-${a.id}`,
      activityId: a.id,
      type: "unscheduled",
      title: a.title,
      from,
      to: { start: null, variantId: current.id },
      explanation: explainNoFit(frame, a, current, busy),
      rules: ["R5"],
    });
  }

  // C1/C2: context-based suggestions to CONSIDER a user-defined lighter alternative. Never automatic.
  for (const a of input.flexible) {
    const placed = blocks.find((b) => b.kind === "flexible" && b.refId === a.id);
    if (!placed) continue;
    const v = variantOf(a, placed.variantId);
    if (v.intensity !== "vigorous") continue;
    const lighter = a.variants.find((x) => x.id !== v.id && (x.intensity !== "vigorous" || x.durationMins < v.durationMins));
    if (!lighter) continue;
    const reasons: string[] = [];
    const rules: string[] = [];
    const ci = ctx.checkIn;
    if (ci && (ci.soreness >= 7 || ci.exerciseReadiness <= 3)) {
      const parts = [];
      if (ci.soreness >= 7) parts.push(`soreness ${ci.soreness}/10`);
      if (ci.exerciseReadiness <= 3) parts.push(`exercise readiness ${ci.exerciseReadiness}/10`);
      reasons.push(`you reported ${parts.join(" and ")} this morning`);
      rules.push("C1");
    }
    const rc = ctx.recovery;
    if (rc?.comparison && rc.comparison.position === "below_range") {
      reasons.push(`your Sensor Bio recovery score (${Math.round(rc.score)}) is below your range over the previous ${rc.comparison.n} measured days (${Math.round(rc.comparison.min)}–${Math.round(rc.comparison.max)})`);
      rules.push("C2");
    }
    if (!reasons.length) continue;
    if (changes.some((c) => c.activityId === a.id && c.type === "lighter_alternative")) continue;
    changes.push({
      id: `consider-${a.id}`,
      activityId: a.id,
      type: "consider_alternative",
      title: a.title,
      from: { start: placed.start, variantId: v.id },
      to: { start: placed.start, variantId: lighter.id },
      explanation: `Because ${reasons.join(", and ")}, you might prefer your lighter option "${lighter.label}" (${durationLabel(lighter.durationMins)}). This is a prompt to check in with yourself, not a safety judgement.`,
      rules,
    });
  }

  // Consequence notes (N1): tight gaps before wind-down.
  const lastBeforeWind = blocks
    .filter((b) => (b.kind === "flexible" || b.kind === "recovery" || b.kind === "fixed" || b.kind === "buffer") && b.end <= t.windDownPos)
    .sort((x, y) => y.end - x.end)[0];
  if (lastBeforeWind && t.windDownPos - lastBeforeWind.end < 45 && lastBeforeWind.kind !== "buffer") {
    notes.push(`${lastBeforeWind.title} leaves ${durationLabel(t.windDownPos - lastBeforeWind.end)} before your wind-down block at ${clockLabel(t.windDownPos)}.`);
  }

  blocks.sort((a, b) => a.start - b.start || kindOrder(a.kind) - kindOrder(b.kind));
  return {
    date: input.date,
    inBedTarget: t.inBedPos,
    windDownStart: t.windDownPos,
    sleepWindow: { start: t.inBedPos, end: t.wakePos },
    blocks,
    changes,
    conflicts: fixedConflicts(input, t.inBedPos, t.wakePos),
    notes,
  };
}

function kindOrder(k: ScheduledBlock["kind"]) {
  return ["buffer", "fixed", "flexible", "recovery", "winddown", "sleep"].indexOf(k);
}

function explainNoFit(frame: Frame, a: FlexibleActivity, v: ActivityVariant, busy: Interval[]): string {
  // Largest free gap in the plannable day.
  const sorted = [...busy].filter((b) => b.end > frame.dayStart && b.start < frame.windDownPos).sort((x, y) => x.start - y.start);
  let cursor = frame.dayStart;
  let largest = 0;
  for (const b of sorted) {
    largest = Math.max(largest, b.start - cursor);
    cursor = Math.max(cursor, b.end);
  }
  largest = Math.max(largest, frame.windDownPos - cursor);
  const need = v.durationMins + a.recoveryMins;
  const alt = a.variants.length > 1 ? " None of your alternatives fit either." : " Adding a shorter alternative in the activity editor would give the planner another option.";
  return `Needs ${durationLabel(need)}${a.recoveryMins ? " including recovery" : ""}, but the largest open gap before wind-down (${clockLabel(frame.windDownPos)}) is ${durationLabel(Math.max(0, largest))}.${alt} It stays on your list, unscheduled. Nothing was moved or removed to make room.`;
}

/** Plain-language scheduling consequence for one placed block (used by the detail view). */
export function consequenceFor(block: ScheduledBlock, result: { windDownStart: number; blocks: ScheduledBlock[] }): string | null {
  const after = result.blocks.filter((b) => b.start >= block.end && b.id !== block.id && b.refId !== block.refId).sort((x, y) => x.start - y.start)[0];
  const dur = block.end - block.start;
  if (!after) return null;
  const gap = after.start - block.end;
  const label =
    after.kind === "winddown" ? "your wind-down block" : after.kind === "sleep" ? "your in-bed target" : after.kind === "buffer" ? `the prep/travel buffer for ${after.title.split(" · ").slice(1).join(" · ")}` : after.title;
  if (gap <= 60)
    return `Keeping this ${durationLabel(dur)} session leaves ${gap <= 0 ? "no time" : `only ${durationLabel(gap)}`} before ${label}.`;
  return `After this session there are ${durationLabel(gap)} before ${label}.`;
}
