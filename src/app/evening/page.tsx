"use client";
import Link from "next/link";
import { useState } from "react";
import { useApp } from "@/components/AppState";
import { Notice, Slider } from "@/components/ui";
import { emptyDoc } from "@/lib/plannerDoc";
import { variantOf } from "@/lib/scheduler";
import { formatDate } from "@/lib/time";
import type { EveningFeedback } from "@/lib/types";

export default function EveningPage() {
  const { data, saveFeedback } = useApp();
  const d = data!;
  const doc = d.planner && d.planner.date === d.date ? d.planner : emptyDoc(d.date, d.settings);
  const prev = d.feedback;
  const [acts, setActs] = useState<EveningFeedback["activities"]>(
    doc.flexible.map((f) => prev?.activities.find((a) => a.activityId === f.id) ?? { activityId: f.id, title: f.title, happened: null, actualMins: null, followedSuggestion: null }),
  );
  const [manage, setManage] = useState(prev?.manageability ?? 5);
  const [energy, setEnergy] = useState(prev?.energy ?? 5);
  const [note, setNote] = useState(prev?.note ?? "");
  const [saved, setSaved] = useState<number | null>(null);
  const setAct = (i: number, p: Partial<EveningFeedback["activities"][number]>) => setActs(acts.map((a, j) => (j === i ? { ...a, ...p } : a)));
  const tri = (v: boolean | null, set: (v: boolean | null) => void, label: string) => (
    <div className="seg" role="group" aria-label={label}>
      <button type="button" aria-pressed={v === true} onClick={() => set(true)}>Yes</button>
      <button type="button" aria-pressed={v === false} onClick={() => set(false)}>No</button>
      <button type="button" aria-pressed={v === null} onClick={() => set(null)}>Skip</button>
    </div>
  );

  return (
    <div style={{ maxWidth: 760 }}>
      <p className="muted small"><Link href="/today">Today</Link> / Evening check-out</p>
      <h1 className="h1" style={{ marginTop: 8 }}>How did today go?</h1>
      <p className="lede">{formatDate(d.date)}. Every answer is optional.</p>

      <form
        style={{ display: "grid", gap: 28, marginTop: 32 }}
        onSubmit={async (e) => {
          e.preventDefault();
          const ok = await saveFeedback({ date: d.date, activities: acts, manageability: manage, energy, note });
          if (ok) setSaved(Date.now());
        }}
      >
        <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="h2" style={{ marginBottom: 12 }}>Planned activities</legend>
          {acts.length === 0 ? (
            <p className="muted">No flexible activities were planned today.</p>
          ) : (
            <ul className="item-list">
              {acts.map((a, i) => {
                const f = doc.flexible.find((x) => x.id === a.activityId);
                return (
                  <li key={a.activityId} style={{ padding: "16px 0", borderTop: i ? "1px solid var(--line)" : 0, display: "grid", gap: 10 }}>
                    <div className="h3">{a.title} <span className="muted small">· planned {f ? variantOf(f).durationMins : "?"} min</span></div>
                    <div className="row" style={{ alignItems: "center" }}>
                      <span className="small" style={{ minWidth: 130 }}>Did it happen?</span>
                      {tri(a.happened, (v) => setAct(i, { happened: v }), `Did ${a.title} happen?`)}
                    </div>
                    {a.happened && (
                      <div className="row" style={{ alignItems: "center" }}>
                        <label className="small" htmlFor={`am-${a.activityId}`} style={{ minWidth: 130 }}>Actual minutes</label>
                        <input id={`am-${a.activityId}`} className="input num" style={{ maxWidth: 140 }} type="number" min={0} max={600} value={a.actualMins ?? ""} onChange={(e) => setAct(i, { actualMins: e.target.value === "" ? null : Math.max(0, Number(e.target.value)) })} />
                      </div>
                    )}
                    <div className="row" style={{ alignItems: "center" }}>
                      <span className="small" style={{ minWidth: 130 }}>Followed the suggestion?</span>
                      {tri(a.followedSuggestion, (v) => setAct(i, { followedSuggestion: v }), `Followed the suggestion for ${a.title}?`)}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </fieldset>
        <div className="grid-2" style={{ gap: 24 }}>
          <Slider id="ev-manage" label="How manageable did the day feel?" value={manage} onChange={setManage} low="overwhelming" high="very manageable" />
          <Slider id="ev-energy" label="Energy / recovery right now" value={energy} onChange={setEnergy} low="drained" high="fully recovered" />
        </div>
        <div className="field">
          <label htmlFor="ev-note">Notes <span className="muted">(optional)</span></label>
          <textarea id="ev-note" className="textarea" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <div className="row"><button className="btn btn-primary btn-lg">{prev ? "Update check-out" : "Save check-out"}</button></div>
        {saved && (
          <Notice icon="check">
            Saved at {new Date(saved).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} for {d.date}. This is stored with your plan for later review. Pulse Plan does not yet adjust itself from these answers; personalisation will be added later.
          </Notice>
        )}
      </form>
    </div>
  );
}
