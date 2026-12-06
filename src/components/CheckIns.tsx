"use client";
import { useState } from "react";
import { useApp } from "./AppState";
import { Drawer, Slider } from "./ui";
import { Icon } from "./Icon";
import { emptyDoc } from "@/lib/plannerDoc";
import { variantOf } from "@/lib/scheduler";
import { formatDate } from "@/lib/time";
import type { EveningFeedback } from "@/lib/types";

export type CheckInKind = "morning" | "evening";

/** Which check-in matters right now (local hour). Morning until 3 pm, evening after. */
export function dueCheckIn(hour: number): CheckInKind {
  return hour < 15 ? "morning" : "evening";
}

export function MorningForm({ onDone }: { onDone: () => void }) {
  const { data, saveCheckIn } = useApp();
  const prev = data!.checkIn;
  const [v, setV] = useState({ exerciseReadiness: prev?.exerciseReadiness ?? 5, sleepiness: prev?.sleepiness ?? 5, soreness: prev?.soreness ?? 3, stress: prev?.stress ?? 4, note: prev?.note ?? "" });
  const [saving, setSaving] = useState(false);
  return (
    <form
      className="ci-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setSaving(true);
        const ok = await saveCheckIn({ date: data!.date, ...v });
        setSaving(false);
        if (ok) onDone();
      }}
    >
      <Slider id="ci-ready" label="Ready to exercise?" value={v.exerciseReadiness} onChange={(x) => setV({ ...v, exerciseReadiness: x })} low="not at all" high="fully" />
      <Slider id="ci-sleepy" label="Sleepy?" value={v.sleepiness} onChange={(x) => setV({ ...v, sleepiness: x })} low="wide awake" high="very" />
      <Slider id="ci-sore" label="Sore?" value={v.soreness} onChange={(x) => setV({ ...v, soreness: x })} low="not at all" high="very" />
      <Slider id="ci-stress" label="Stressed?" value={v.stress} onChange={(x) => setV({ ...v, stress: x })} low="calm" high="very" />
      <div className="field">
        <label htmlFor="ci-note">Anything else? <span className="muted">(optional)</span></label>
        <input id="ci-note" className="input" maxLength={500} value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} />
      </div>
      <button className="btn btn-primary btn-lg btn-block" disabled={saving}>{saving ? "Saving…" : prev ? "Update" : "Done"} <Icon name="check" /></button>
    </form>
  );
}

export function EveningForm({ onDone }: { onDone: () => void }) {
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
  const [saving, setSaving] = useState(false);
  const setAct = (i: number, p: Partial<EveningFeedback["activities"][number]>) => setActs(acts.map((a, j) => (j === i ? { ...a, ...p } : a)));
  return (
    <form
      className="ci-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setSaving(true);
        const ok = await saveFeedback({ date: d.date, activities: acts, manageability: manage, energy, note });
        setSaving(false);
        if (ok) onDone();
      }}
    >
      {acts.length > 0 && (
        <fieldset className="ci-acts">
          <legend className="label">Did you do it?</legend>
          {acts.map((a, i) => {
            const f = doc.flexible.find((x) => x.id === a.activityId);
            return (
              <div key={a.activityId} className="ci-act">
                <div>
                  <div className="h3">{a.title}</div>
                  <div className="tiny muted">{f ? `${variantOf(f).durationMins} min planned` : ""}</div>
                </div>
                <div className="seg" role="group" aria-label={`Did ${a.title} happen?`}>
                  <button type="button" aria-pressed={a.happened === true} onClick={() => setAct(i, { happened: true, followedSuggestion: true })}>Yes</button>
                  <button type="button" aria-pressed={a.happened === false} onClick={() => setAct(i, { happened: false, actualMins: null })}>No</button>
                </div>
                {a.happened && (
                  <div className="ci-act-more">
                    <label className="tiny" htmlFor={`am-${a.activityId}`}>Minutes</label>
                    <input id={`am-${a.activityId}`} className="input num" style={{ maxWidth: 110 }} type="number" min={0} max={600} placeholder={f ? String(variantOf(f).durationMins) : ""} value={a.actualMins ?? ""} onChange={(e) => setAct(i, { actualMins: e.target.value === "" ? null : Math.max(0, Number(e.target.value)) })} />
                    <label className="check tiny" style={{ minHeight: 0, paddingTop: 0 }}>
                      <input type="checkbox" checked={a.followedSuggestion === true} onChange={(e) => setAct(i, { followedSuggestion: e.target.checked })} /> At the suggested time
                    </label>
                  </div>
                )}
              </div>
            );
          })}
        </fieldset>
      )}
      <Slider id="ev-manage" label="How manageable was today?" value={manage} onChange={setManage} low="overwhelming" high="easy" />
      <Slider id="ev-energy" label="Energy right now?" value={energy} onChange={setEnergy} low="drained" high="great" />
      <div className="field">
        <label htmlFor="ev-note">Anything else? <span className="muted">(optional)</span></label>
        <input id="ev-note" className="input" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <button className="btn btn-primary btn-lg btn-block" disabled={saving}>{saving ? "Saving…" : prev ? "Update" : "Done"} <Icon name="check" /></button>
    </form>
  );
}

export function CheckInSheet({ kind, onClose }: { kind: CheckInKind | null; onClose: () => void }) {
  const { data, toast } = useApp();
  if (!data) return null;
  const done = (k: CheckInKind) => () => {
    onClose();
    toast({ title: k === "morning" ? "Morning check-in saved" : "Evening check-in saved", body: k === "morning" ? "Nice. See you tonight." : "Sleep well." });
  };
  return (
    <Drawer
      open={kind != null}
      onClose={onClose}
      labelledBy="ci-title"
      title={
        <div className="ci-head">
          <span className={`ci-badge ci-badge-${kind}`}><Icon name={kind === "evening" ? "moon" : "sun"} size={22} /></span>
          <div>
            <h2 className="h2">{kind === "evening" ? "Evening check-in" : "Morning check-in"}</h2>
            <p className="small muted">{formatDate(data.date, { weekday: "long", month: "short", day: "numeric" })} · 30 seconds</p>
          </div>
        </div>
      }
    >
      {kind === "morning" && <MorningForm onDone={done("morning")} />}
      {kind === "evening" && <EveningForm onDone={done("evening")} />}
    </Drawer>
  );
}
