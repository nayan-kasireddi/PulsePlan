"use client";
import { useState } from "react";
import type { ActivityKind, FixedEvent, FlexibleActivity, Intensity, UserSettings } from "@/lib/types";
import { ACTIVITIES, ACTIVITY_KINDS } from "@/lib/activities";
import { ActivityImage, TimeInput } from "../ui";
import { makeActivity, newId } from "@/lib/plannerDoc";
import { durationLabel } from "@/lib/time";

export function FixedEventForm({ initial, onSave, onCancel }: { initial?: FixedEvent; onSave: (f: FixedEvent) => void; onCancel: () => void }) {
  const [f, setF] = useState<FixedEvent>(
    initial ?? { id: newId(), title: "", category: "class", start: 9 * 60, end: 10 * 60, bufferBefore: 10, bufferAfter: 10 },
  );
  const [err, setErr] = useState<string | null>(null);
  const crosses = f.end <= f.start;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!f.title.trim()) return setErr("Give the commitment a name.");
        if (f.end === f.start) return setErr("End time must differ from start time.");
        onSave({ ...f, title: f.title.trim() });
      }}
      style={{ display: "grid", gap: 12 }}
      aria-label={initial ? "Edit commitment" : "Add commitment"}
    >
      <div className="field">
        <label htmlFor="fx-title">Commitment</label>
        <input id="fx-title" className="input" value={f.title} placeholder="e.g. Physiology lecture" aria-invalid={!!err && !f.title.trim()} onChange={(e) => { setF({ ...f, title: e.target.value }); setErr(null); }} autoFocus />
      </div>
      <div className="field">
        <label htmlFor="fx-cat">Type</label>
        <select id="fx-cat" className="select" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value as FixedEvent["category"] })}>
          <option value="class">Class</option>
          <option value="work">Work</option>
          <option value="meeting">Meeting</option>
          <option value="appointment">Appointment</option>
          <option value="other">Other</option>
        </select>
      </div>
      <div className="grid-2">
        <TimeInput id="fx-start" label="Starts" minutes={f.start} onChange={(m) => setF({ ...f, start: m })} />
        <TimeInput id="fx-end" label="Ends" minutes={f.end % 1440} onChange={(m) => setF({ ...f, end: m })} hint={crosses ? "Ends after midnight" : undefined} />
      </div>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="fx-bb">Prep / travel before</label>
          <input id="fx-bb" className="input num" type="number" min={0} max={240} step={5} value={f.bufferBefore} onChange={(e) => setF({ ...f, bufferBefore: Math.max(0, Number(e.target.value) || 0) })} />
          <span className="hint">minutes</span>
        </div>
        <div className="field">
          <label htmlFor="fx-ba">Travel after</label>
          <input id="fx-ba" className="input num" type="number" min={0} max={240} step={5} value={f.bufferAfter} onChange={(e) => setF({ ...f, bufferAfter: Math.max(0, Number(e.target.value) || 0) })} />
          <span className="hint">minutes</span>
        </div>
      </div>
      {err && <p className="error-text" role="alert">{err}</p>}
      <div className="row">
        <button type="submit" className="btn btn-primary">{initial ? "Save commitment" : "Add commitment"}</button>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

export function ActivityPicker({ value, onChange }: { value: ActivityKind; onChange: (k: ActivityKind) => void }) {
  return (
    <div className="picker" role="radiogroup" aria-label="Activity type">
      {ACTIVITY_KINDS.filter((k) => k !== "other").map((k) => (
        <button
          type="button"
          key={k}
          className="pick"
          role="radio"
          aria-checked={value === k}
          onClick={() => onChange(k)}
          onKeyDown={(e) => {
            const list: ActivityKind[] = ACTIVITY_KINDS.filter((x) => x !== "other");
            const i = list.indexOf(value);
            if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); onChange(list[(i + 1) % list.length]); }
            if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); onChange(list[(i - 1 + list.length) % list.length]); }
          }}
          tabIndex={value === k ? 0 : -1}
        >
          <ActivityImage name={ACTIVITIES[k].image} alt="" ratio="4 / 3" sizes="120px" />
          <span>{ACTIVITIES[k].label}</span>
        </button>
      ))}
    </div>
  );
}

const INTENSITIES: { v: Intensity; label: string }[] = [
  { v: "light", label: "Light" },
  { v: "moderate", label: "Moderate" },
  { v: "vigorous", label: "Vigorous" },
];

export function ActivityForm({ initial, settings, onSave, onCancel }: { initial?: FlexibleActivity; settings: UserSettings; onSave: (a: FlexibleActivity) => void; onCancel: () => void }) {
  const [a, setA] = useState<FlexibleActivity>(initial ?? makeActivity(settings.preferredActivities[0] ?? "strength", settings));
  const [useWindow, setUseWindow] = useState(Boolean(a.window));
  const [err, setErr] = useState<string | null>(null);
  const main = a.variants[0];
  const alts = a.variants.slice(1);
  const setVariant = (i: number, p: Partial<(typeof a.variants)[number]>) => setA({ ...a, variants: a.variants.map((v, j) => (j === i ? { ...v, ...p } : v)) });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!a.title.trim()) return setErr("Give the activity a name.");
        if (a.window && a.window.end <= a.window.start) return setErr("Preferred window must end after it starts.");
        const ids = new Set(a.variants.map((v) => v.id));
        onSave({ ...a, title: a.title.trim(), window: useWindow ? a.window ?? { start: 17 * 60, end: 19 * 60 } : null, currentVariantId: ids.has(a.currentVariantId) ? a.currentVariantId : a.variants[0].id });
      }}
      style={{ display: "grid", gap: 14 }}
      aria-label={initial ? "Edit activity" : "Add activity"}
    >
      <div className="field">
        <span className="label" id="pick-label">What kind of activity?</span>
        <ActivityPicker
          value={a.kind}
          onChange={(k) => {
            const m = ACTIVITIES[k];
            const isDefaultTitle = !initial && Object.values(ACTIVITIES).some((x) => x.label === a.title);
            setA({ ...a, kind: k, title: isDefaultTitle ? m.label : a.title, variants: a.variants.map((v, i) => (i === 0 && !initial ? { ...v, durationMins: settings.typicalDurations[k] ?? m.defaultMins, intensity: m.defaultIntensity } : v)) });
          }}
        />
      </div>
      <div className="field">
        <label htmlFor="ac-title">Name</label>
        <input id="ac-title" className="input" value={a.title} onChange={(e) => { setA({ ...a, title: e.target.value }); setErr(null); }} />
      </div>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="ac-dur">Duration</label>
          <input id="ac-dur" className="input num" type="number" min={5} max={480} step={5} value={main.durationMins} onChange={(e) => setVariant(0, { durationMins: Math.max(5, Number(e.target.value) || 5) })} />
          <span className="hint">minutes · {durationLabel(main.durationMins)}</span>
        </div>
        <div className="field">
          <label htmlFor="ac-int">Intensity</label>
          <select id="ac-int" className="select" value={main.intensity} onChange={(e) => setVariant(0, { intensity: e.target.value as Intensity })}>
            {INTENSITIES.map((i) => <option key={i.v} value={i.v}>{i.label}</option>)}
          </select>
        </div>
      </div>
      <div className="field">
        <span className="label">Priority</span>
        <div className="seg" role="group" aria-label="Priority">
          {([3, 2, 1] as const).map((p) => (
            <button type="button" key={p} aria-pressed={a.priority === p} onClick={() => setA({ ...a, priority: p })}>
              {p === 3 ? "Must try" : p === 2 ? "Important" : "Nice to have"}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <label htmlFor="ac-rec">Recovery / cool-down block after</label>
        <input id="ac-rec" className="input num" type="number" min={0} max={120} step={5} value={a.recoveryMins} onChange={(e) => setA({ ...a, recoveryMins: Math.max(0, Number(e.target.value) || 0) })} />
        <span className="hint">minutes you want kept free afterwards (your choice)</span>
      </div>
      <label className="check">
        <input type="checkbox" checked={useWindow} onChange={(e) => { setUseWindow(e.target.checked); if (e.target.checked && !a.window) setA({ ...a, window: { start: 17 * 60, end: 19 * 60 } }); }} />
        <span>Only between specific times<br /><span className="hint">Otherwise {ACTIVITIES[a.kind].exercise ? "your preferred workout windows are tried first" : "any open time is used"}.</span></span>
      </label>
      {useWindow && a.window && (
        <div className="grid-2">
          <TimeInput id="ac-ws" label="From" minutes={a.window.start} onChange={(m) => setA({ ...a, window: { ...a.window!, start: m } })} />
          <TimeInput id="ac-we" label="Until" minutes={a.window.end} onChange={(m) => setA({ ...a, window: { ...a.window!, end: m } })} />
        </div>
      )}
      <fieldset style={{ border: "1px solid var(--line)", borderRadius: 10, padding: 14, margin: 0, display: "grid", gap: 10 }}>
        <legend className="label" style={{ padding: "0 6px" }}>Shorter or lighter alternatives</legend>
        <p className="hint">Used only if the full version does not fit, or offered for you to consider. Pulse Plan never invents these.</p>
        {alts.map((v, i) => (
          <div key={v.id} className="grid-3" style={{ alignItems: "end" }}>
            <div className="field"><label htmlFor={`alt-l-${v.id}`}>Label</label><input id={`alt-l-${v.id}`} className="input" value={v.label} onChange={(e) => setVariant(i + 1, { label: e.target.value })} /></div>
            <div className="field"><label htmlFor={`alt-d-${v.id}`}>Minutes</label><input id={`alt-d-${v.id}`} className="input num" type="number" min={5} max={480} step={5} value={v.durationMins} onChange={(e) => setVariant(i + 1, { durationMins: Math.max(5, Number(e.target.value) || 5) })} /></div>
            <div className="field">
              <label htmlFor={`alt-i-${v.id}`}>Intensity</label>
              <div style={{ display: "flex", gap: 6 }}>
                <select id={`alt-i-${v.id}`} className="select" value={v.intensity} onChange={(e) => setVariant(i + 1, { intensity: e.target.value as Intensity })}>
                  {INTENSITIES.map((x) => <option key={x.v} value={x.v}>{x.label}</option>)}
                </select>
                <button type="button" className="btn btn-ghost icon-btn" aria-label={`Remove alternative ${v.label}`} onClick={() => setA({ ...a, variants: a.variants.filter((x) => x.id !== v.id) })}>×</button>
              </div>
            </div>
          </div>
        ))}
        {a.variants.length < 4 && (
          <button type="button" className="btn btn-sm" style={{ justifySelf: "start" }} onClick={() => setA({ ...a, variants: [...a.variants, { id: newId(), label: "Shorter version", durationMins: Math.max(10, Math.round(main.durationMins / 2 / 5) * 5), intensity: main.intensity === "vigorous" ? "moderate" : "light" }] })}>
            + Add an alternative
          </button>
        )}
      </fieldset>
      {err && <p className="error-text" role="alert">{err}</p>}
      <div className="row">
        <button type="submit" className="btn btn-primary">{initial ? "Save activity" : "Add activity"}</button>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
