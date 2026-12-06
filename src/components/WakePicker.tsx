"use client";
import { Icon } from "./Icon";
import { clockLabel } from "@/lib/time";

const QUICK_WAKE = [6 * 60, 6 * 60 + 30, 7 * 60, 7 * 60 + 30, 8 * 60, 9 * 60];

/** Big wake-up time picker: ±15 min steppers, common times and an exact time input. */
export function WakePicker({ value, onChange }: { value: number; onChange: (m: number) => void }) {
  const bump = (d: number) => onChange((value + d + 1440) % 1440);
  const l = clockLabel(value);
  const v = `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
  return (
    <div className="wake">
      <div className="wake-row">
        <button type="button" className="wake-step" onClick={() => bump(-15)} aria-label="15 minutes earlier"><Icon name="down" /></button>
        <div className="wake-time num" aria-live="polite">{l.replace(/ (am|pm)/, "")}<small>{l.slice(-2)}</small></div>
        <button type="button" className="wake-step" onClick={() => bump(15)} aria-label="15 minutes later"><Icon name="up" /></button>
      </div>
      <div className="qa-chips" role="group" aria-label="Common wake-up times">
        {QUICK_WAKE.map((m) => <button key={m} type="button" className="chip" aria-pressed={m === value} onClick={() => onChange(m)}>{clockLabel(m)}</button>)}
      </div>
      <label className="tiny muted wake-exact">Exact time <input type="time" className="input num" value={v} step={300} onChange={(e) => { const [h, mm] = e.target.value.split(":").map(Number); if (Number.isFinite(h) && Number.isFinite(mm)) onChange(h * 60 + mm); }} /></label>
    </div>
  );
}
