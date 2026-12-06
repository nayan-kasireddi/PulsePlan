"use client";
import type { ActivityKind, TimeWindow, UserSettings } from "@/lib/types";
import { ACTIVITIES, ACTIVITY_KINDS } from "@/lib/activities";
import { TimeInput } from "./ui";
import { useApp } from "./AppState";
import { durationLabel } from "@/lib/time";

export const COMMON_ZONES = ["America/Chicago", "America/New_York", "America/Denver", "America/Los_Angeles", "America/Phoenix", "Europe/London", "Europe/Berlin", "Asia/Kolkata", "Asia/Tokyo", "Australia/Sydney", "UTC"];

export function zoneOptions(current: string) {
  let all: string[] = COMMON_ZONES;
  try {
    all = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone") ?? COMMON_ZONES;
  } catch {}
  return Array.from(new Set([current, ...COMMON_ZONES, ...all]));
}

export function SleepFields({ s, set }: { s: UserSettings; set: (s: UserSettings) => void }) {
  const { data } = useApp();
  const sug = data?.sleepSuggestion;
  const manual = s.sleepMode === "manual";
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="st-tz">Time zone</label>
          <select id="st-tz" className="select" value={s.timeZone} onChange={(e) => set({ ...s, timeZone: e.target.value })}>
            {zoneOptions(s.timeZone).map((z) => <option key={z} value={z}>{z.replace(/_/g, " ")}</option>)}
          </select>
        </div>
        <TimeInput id="st-wake" label="Required wake-up time" minutes={s.wakeTime} onChange={(m) => set({ ...s, wakeTime: m })} hint="Default for tomorrow; change it per day in the planner." />
      </div>
      <div className="sleep-mode">
        <div>
          <div className="label">Sleep length</div>
          <div className="h3" style={{ marginTop: 4 }}>{manual ? `Your own: ${durationLabel(s.sleepTargetMins)} + ${s.fallAsleepMins} min to settle` : sug ? `Suggested from your data: ${durationLabel(sug.asleepMins)} + ${sug.settleMins} min to settle` : "Suggested from your data"}</div>
        </div>
        <button type="button" className="btn btn-sm" onClick={() => set({ ...s, sleepMode: manual ? "auto" : "manual", ...(manual || !sug ? {} : { sleepTargetMins: sug.asleepMins, fallAsleepMins: sug.settleMins }) })}>{manual ? "Use the suggestion" : "Set my own"}</button>
      </div>
      {manual && <div className="grid-2">
        <div className="field">
          <label htmlFor="st-target">Sleep length</label>
          <select id="st-target" className="select" value={s.sleepTargetMins} onChange={(e) => set({ ...s, sleepTargetMins: Number(e.target.value) })}>
            {Array.from({ length: 17 }, (_, i) => 420 + i * 15).map((m) => <option key={m} value={m}>{durationLabel(m)}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="st-fall">Minutes to settle</label>
          <input id="st-fall" className="input num" type="number" min={0} max={120} step={5} value={s.fallAsleepMins} onChange={(e) => set({ ...s, fallAsleepMins: Math.min(120, Math.max(0, Number(e.target.value) || 0)) })} />
        </div>
      </div>}
    </div>
  );
}

function WindowRow({ w, onChange, onRemove, i }: { w: TimeWindow; onChange: (w: TimeWindow) => void; onRemove: () => void; i: number }) {
  return (
    <div className="row" style={{ alignItems: "end" }}>
      <div style={{ flex: 1 }}><TimeInput id={`ww-s-${i}`} label={`Window ${i + 1} from`} minutes={w.start} onChange={(m) => onChange({ ...w, start: m })} /></div>
      <div style={{ flex: 1 }}><TimeInput id={`ww-e-${i}`} label="until" minutes={w.end} onChange={(m) => onChange({ ...w, end: m })} /></div>
      <button type="button" className="btn btn-ghost" onClick={onRemove} aria-label={`Remove window ${i + 1}`}>Remove</button>
    </div>
  );
}

export function ActivityFields({ s, set }: { s: UserSettings; set: (s: UserSettings) => void }) {
  const toggle = (k: ActivityKind) => set({ ...s, preferredActivities: s.preferredActivities.includes(k) ? s.preferredActivities.filter((x) => x !== k) : [...s.preferredActivities, k] });
  const badWindow = s.preferredWorkoutWindows.find((w) => w.end <= w.start);
  return (
    <div style={{ display: "grid", gap: 18 }}>
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="label" style={{ marginBottom: 8 }}>Preferred workout windows</legend>
        <div style={{ display: "grid", gap: 10 }}>
          {s.preferredWorkoutWindows.map((w, i) => (
            <WindowRow key={i} i={i} w={w} onChange={(nw) => set({ ...s, preferredWorkoutWindows: s.preferredWorkoutWindows.map((x, j) => (j === i ? nw : x)) })} onRemove={() => set({ ...s, preferredWorkoutWindows: s.preferredWorkoutWindows.filter((_, j) => j !== i) })} />
          ))}
          {badWindow && <p className="error-text" role="alert">Each window must end after it starts.</p>}
          {s.preferredWorkoutWindows.length < 4 && <button type="button" className="btn btn-sm" style={{ justifySelf: "start" }} onClick={() => set({ ...s, preferredWorkoutWindows: [...s.preferredWorkoutWindows, { start: 12 * 60, end: 13 * 60 }] })}>+ Add window</button>}
        </div>
      </fieldset>
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="label" style={{ marginBottom: 8 }}>Activities you like and how long they usually take</legend>
        <div style={{ display: "grid", gap: 4 }}>
          {ACTIVITY_KINDS.filter((k) => k !== "other").map((k) => (
            <div key={k} className="row" style={{ alignItems: "center", justifyContent: "space-between", borderTop: "1px solid var(--line)", padding: "6px 0" }}>
              <label className="check" style={{ paddingTop: 0, alignItems: "center" }}>
                <input type="checkbox" checked={s.preferredActivities.includes(k)} onChange={() => toggle(k)} />
                <span>{ACTIVITIES[k].label}</span>
              </label>
              <div className="row" style={{ alignItems: "center", gap: 8 }}>
                <label htmlFor={`dur-${k}`} className="sr-only">Typical minutes for {ACTIVITIES[k].label}</label>
                <input id={`dur-${k}`} className="input num" style={{ width: 90 }} type="number" min={5} max={480} step={5} value={s.typicalDurations[k] ?? ACTIVITIES[k].defaultMins} onChange={(e) => set({ ...s, typicalDurations: { ...s.typicalDurations, [k]: Math.max(5, Number(e.target.value) || 5) } })} />
                <span className="small muted">min</span>
              </div>
            </div>
          ))}
        </div>
      </fieldset>
      <div className="field" style={{ maxWidth: 360 }}>
        <label htmlFor="st-clear">Keep vigorous sessions clear of wind-down by</label>
        <select id="st-clear" className="select" value={s.vigorousClearanceMins} onChange={(e) => set({ ...s, vigorousClearanceMins: Number(e.target.value) })}>
          {[0, 30, 60, 90, 120, 180].map((m) => <option key={m} value={m}>{m === 0 ? "No preference" : durationLabel(m)}</option>)}
        </select>
        <span className="hint">A planning preference you set, not a physiological rule.</span>
      </div>
    </div>
  );
}

export function NotificationPrefFields({ s, set }: { s: UserSettings; set: (s: UserSettings) => void }) {
  const n = s.notifications;
  const u = (p: Partial<typeof n>) => set({ ...s, notifications: { ...n, ...p } });
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <label className="check"><input type="checkbox" checked={n.windDownReminder} onChange={(e) => u({ windDownReminder: e.target.checked })} /><span>Wind-down reminder</span></label>
      <label className="check"><input type="checkbox" checked={n.inBedReminder} onChange={(e) => u({ inBedReminder: e.target.checked })} /><span>In-bed reminder at the target time</span></label>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="n-lead">Wind-down starts before in-bed target</label>
          <select id="n-lead" className="select" value={n.windDownLeadMins} onChange={(e) => u({ windDownLeadMins: Number(e.target.value) })}>
            {[15, 30, 45, 60, 90].map((m) => <option key={m} value={m}>{m} minutes</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="n-snooze">Snooze length</label>
          <select id="n-snooze" className="select" value={n.snoozeMins} onChange={(e) => u({ snoozeMins: Number(e.target.value) })}>
            {[5, 10, 15, 20].map((m) => <option key={m} value={m}>{m} minutes</option>)}
          </select>
        </div>
      </div>
    </div>
  );
}

export function settingsValid(s: UserSettings) {
  return s.preferredWorkoutWindows.every((w) => w.end > w.start);
}
