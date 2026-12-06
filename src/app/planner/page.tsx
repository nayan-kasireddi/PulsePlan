"use client";
import { Suspense, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Flip } from "gsap/Flip";
import { useApp, type PlannerDoc } from "@/components/AppState";
import { gsap, prefersReducedMotion, useGSAP } from "@/components/motion";
import { Icon } from "@/components/Icon";
import { Drawer, Notice, Prov, TimeInput } from "@/components/ui";
import { QuickAdd } from "@/components/QuickAdd";
import { Timeline } from "@/components/planner/Timeline";
import { ActivityForm, FixedEventForm } from "@/components/planner/Editors";
import { ActivityDetail } from "@/components/planner/ActivityDetail";
import { evaluateCurrent, planDay, variantOf } from "@/lib/scheduler";
import { applyChange, changeKey, emptyDoc, exampleDoc } from "@/lib/plannerDoc";
import { clockLabel, durationLabel, localMinutes, todayIn } from "@/lib/time";
import { latest } from "@/lib/derive";
import { ACTIVITIES } from "@/lib/activities";
import type { FixedEvent, FlexibleActivity, PlanChange, PlanInput } from "@/lib/types";

gsap.registerPlugin(Flip);

const CHANGE_LABEL: Record<PlanChange["type"], string> = {
  placed: "Free time found",
  moved: "Better time",
  lighter_alternative: "Shorter option fits",
  unscheduled: "Doesn’t fit today",
  conflict: "Clash",
  consider_alternative: "Worth considering",
};
const CHANGE_ICON: Record<PlanChange["type"], string> = { placed: "plus", moved: "clock", lighter_alternative: "down", unscheduled: "alert", conflict: "alert", consider_alternative: "info" };
const CAT_LABEL: Record<FixedEvent["category"], string> = { class: "Class", work: "Work", meeting: "Meeting", appointment: "Appointment", other: "Commitment" };

type Row =
  | { kind: "fixed"; id: string; start: number; end: number; title: string; sub: string; item: FixedEvent }
  | { kind: "flex"; id: string; start: number; end: number; title: string; sub: string; item: FlexibleActivity; conflict: boolean };

function PlannerInner() {
  const { data, savePlanner, acceptPlan, toast } = useApp();
  const settings = data!.settings;
  const date = data!.date;
  const doc: PlannerDoc = data!.planner && data!.planner.date === date ? data!.planner : emptyDoc(date, settings);
  const [editing, setEditing] = useState<{ type: "fixed" | "activity"; id?: string } | null>(null);
  const [view, setView] = useState<"list" | "timeline">("list");
  const [detailId, setDetailId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const flipState = useRef<Flip.FlipState | null>(null);

  const input: PlanInput = { date, timeZone: settings.timeZone, dayStart: doc.dayStart, wakeTomorrow: doc.wakeTomorrow, fixed: doc.fixed, flexible: doc.flexible };
  const checkIn = data!.checkIn;
  const rec = latest(data!.metrics, "recoveryScore");
  const ctx = useMemo(() => ({ checkIn, recovery: rec && rec.date === date ? { score: rec.value, comparison: rec.comparison, date: rec.date } : null }), [checkIn, rec, date]);
  const current = useMemo(() => evaluateCurrent(input, settings), [JSON.stringify(input), settings]); // eslint-disable-line react-hooks/exhaustive-deps
  const proposal = useMemo(() => planDay(input, settings, ctx), [JSON.stringify(input), settings, ctx]); // eslint-disable-line react-hooks/exhaustive-deps
  const visible = proposal.changes.filter((c) => !doc.rejected.includes(changeKey(c)));
  const applicable = visible.filter((c) => c.type !== "unscheduled" && c.type !== "consider_alternative");
  const proposedDoc = applicable.reduce((d, c) => applyChange(d, c), doc as PlannerDoc);
  const proposedEval = useMemo(() => evaluateCurrent({ ...input, flexible: proposedDoc.flexible }, settings), [JSON.stringify(proposedDoc.flexible), JSON.stringify(input), settings]); // eslint-disable-line react-hooks/exhaustive-deps
  const conflictIds = new Set(doc.flexible.filter((f) => current.conflicts.some((c) => c.startsWith(f.title + " overlaps"))).map((f) => f.id));
  const changedIds = new Set(applicable.map((c) => c.activityId));

  const isToday = date === todayIn(settings.timeZone);
  const nowPos = isToday ? localMinutes(Date.now(), settings.timeZone) : null;

  /* ---------------- motion ---------------- */
  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.from(".plan-head .w", { yPercent: 115, duration: 1, ease: "expo.out", stagger: 0.06 });
      gsap.from("[data-reveal]", { opacity: 0, y: 34, duration: 0.9, stagger: 0.08, ease: "expo.out", clearProps: "opacity,transform" });
      gsap.from(".sb-item, .sg-card", { opacity: 0, x: -18, duration: 0.6, stagger: 0.04, ease: "expo.out", delay: 0.35, clearProps: "opacity,transform" });
    });
    return () => mm.revert();
  }, { scope: root });

  useLayoutEffect(() => {
    const st = flipState.current;
    flipState.current = null;
    if (!st || !root.current || prefersReducedMotion()) return;
    Flip.from(st, {
      targets: root.current.querySelectorAll("[data-flip-id]"),
      duration: 0.6,
      ease: "expo.out",
      absolute: false,
      nested: true,
      onEnter: (els) => gsap.fromTo(els, { opacity: 0, scale: 0.92, y: 12 }, { opacity: 1, scale: 1, y: 0, duration: 0.55, ease: "back.out(1.6)" }),
    });
  });
  const captureFlip = () => {
    if (root.current) flipState.current = Flip.getState(root.current.querySelectorAll("[data-flip-id]"));
  };

  /* ---------------- saving ---------------- */
  // Every add / remove / accept is saved as the day's plan, so Home and reminders stay in sync.
  const save = useCallback(async (d: PlannerDoc, title: string, undo?: PlannerDoc) => {
    captureFlip();
    setBusy(true);
    const acc = await acceptPlan(d);
    setBusy(false);
    if (acc) toast({ title, body: `In bed by ${clockLabel(localMinutes(acc.inBedTargetUtc, acc.timeZone))}.`, actions: undo ? [{ label: "Undo", onClick: () => { captureFlip(); acceptPlan(undo); } }] : undefined });
  }, [acceptPlan, toast]);
  const draft = useCallback((d: PlannerDoc) => { captureFlip(); savePlanner(d); }, [savePlanner]);

  const accept = (c: PlanChange) => save(applyChange(doc, c), `${c.title} added at ${c.to?.start != null ? clockLabel(c.to.start) : "its slot"}`, doc);
  const skip = (c: PlanChange) => { captureFlip(); savePlanner({ ...doc, rejected: [...doc.rejected, changeKey(c)] }); };
  const acceptAll = () => save(proposedDoc, `Added ${applicable.length} suggestion${applicable.length === 1 ? "" : "s"}`, doc);
  const removeFixed = (f: FixedEvent) => save({ ...doc, fixed: doc.fixed.filter((x) => x.id !== f.id) }, `Removed ${f.title}`, doc);
  const removeFlex = (f: FlexibleActivity) => save({ ...doc, flexible: doc.flexible.filter((x) => x.id !== f.id) }, `Removed ${f.title}`, doc);
  const unplace = (f: FlexibleActivity) => save({ ...doc, flexible: doc.flexible.map((x) => (x.id === f.id ? { ...x, placedStart: null } : x)) }, `${f.title} taken off the schedule`, doc);

  const saveFixed = (f: FixedEvent) => {
    const exists = doc.fixed.some((x) => x.id === f.id);
    setEditing(null);
    save({ ...doc, fixed: exists ? doc.fixed.map((x) => (x.id === f.id ? f : x)) : [...doc.fixed, f] }, exists ? "Commitment updated" : `${f.title} added`, doc);
  };
  const saveActivity = (a: FlexibleActivity) => {
    const exists = doc.flexible.some((x) => x.id === a.id);
    setEditing(null);
    save({ ...doc, flexible: exists ? doc.flexible.map((x) => (x.id === a.id ? a : x)) : [...doc.flexible, a] }, exists ? "Activity updated" : `${a.title} added. See the suggested time →`, doc);
  };
  const moveActivity = (id: string, start: number) => {
    const f = doc.flexible.find((x) => x.id === id);
    if (f) save({ ...doc, flexible: doc.flexible.map((x) => (x.id === id ? { ...x, placedStart: Math.max(0, start) } : x)) }, `${f.title} moved to ${clockLabel(start)}`, doc);
  };

  const acceptedInBed = data!.accepted?.inBedTargetUtc ?? null;
  const bedtimeChanged = acceptedInBed != null && acceptedInBed !== current.targets.inBedUtc;

  /* ---------------- rows ---------------- */
  const rows: Row[] = [
    ...doc.fixed.map((f): Row => ({ kind: "fixed", id: f.id, start: f.start, end: f.end, title: f.title, sub: CAT_LABEL[f.category], item: f })),
    ...doc.flexible.filter((f) => f.placedStart != null).map((f): Row => {
      const v = variantOf(f);
      return { kind: "flex", id: f.id, start: f.placedStart!, end: f.placedStart! + v.durationMins, title: f.title, sub: `${ACTIVITIES[f.kind].label}${v.id !== f.variants[0].id ? ` · ${v.label}` : ""}`, item: f, conflict: conflictIds.has(f.id) };
    }),
  ].sort((a, b) => a.start - b.start);
  const unplaced = doc.flexible.filter((f) => f.placedStart == null);
  const changeFor = (id: string) => applicable.find((c) => c.activityId === id) ?? null;
  const empty = doc.fixed.length + doc.flexible.length === 0;

  const detail = detailId ? doc.flexible.find((f) => f.id === detailId) ?? null : null;
  const detailBlock = detail ? current.blocks.find((b) => b.kind === "flexible" && b.refId === detail.id) ?? null : null;
  const firstStart = Math.min(doc.dayStart, ...current.blocks.filter((b) => b.kind !== "sleep").map((b) => b.start));

  return (
    <div ref={root} className="plan2">
      {/* ---------------- header + bedtime summary ---------------- */}
      <header className="plan-head" data-reveal>
        <div>
          <h1 className="h1"><span className="mask"><span className="w">Plan</span></span>{" "}<span className="mask"><span className="w accent">your day</span></span></h1>
          <p className="lede">Add or remove anything. We fit it around your sleep.</p>
        </div>
        <div className="plan-sum" role="group" aria-label="Tonight">
          <div className="ps-cell ps-wake">
            <TimeInput id="wake-tomorrow" label="Wake tomorrow" minutes={doc.wakeTomorrow} onChange={(m) => draft({ ...doc, wakeTomorrow: m })} />
          </div>
          <div className="ps-cell"><span className="label">Wind down</span><b className="num">{clockLabel(current.windDownPos)}</b></div>
          <div className="ps-cell ps-bed"><span className="label">In bed by</span><b className="num">{clockLabel(current.inBedPos)}</b></div>
        </div>
      </header>

      <div data-reveal><QuickAdd onPlanner /></div>

      {bedtimeChanged && (
        <div style={{ marginBottom: 14 }} data-reveal>
          <Notice tone="warn" icon="moon">
            Your bedtime is now <strong>{clockLabel(current.inBedPos)}</strong> (saved: {clockLabel(localMinutes(acceptedInBed!, settings.timeZone))}).{" "}
            <button className="btn btn-sm" style={{ marginLeft: 6 }} onClick={() => save(doc, "Plan saved")}>Save and update reminders</button>
          </Notice>
        </div>
      )}
      {current.conflicts.length > 0 && (
        <div style={{ marginBottom: 14 }}>
          <Notice tone="bad" icon="alert">
            <strong>Two things overlap</strong>
            <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>{current.conflicts.map((c) => <li key={c}>{c}</li>)}</ul>
          </Notice>
        </div>
      )}

      <div className="board-bar" data-reveal>
        <div className="seg hide-mobile" role="group" aria-label="View">
          <button aria-pressed={view === "list"} onClick={() => setView("list")}><Icon name="list" size={16} /> List</button>
          <button aria-pressed={view === "timeline"} onClick={() => setView("timeline")}><Icon name="clock" size={16} /> Timeline</button>
        </div>
        <div className="row">
          <button className="btn magnetic" onClick={() => setEditing({ type: "fixed" })}><Icon name="lock" size={18} /> Have to do</button>
          <button className="btn btn-primary magnetic" onClick={() => setEditing({ type: "activity" })}><Icon name="plus" size={18} /> Want to do</button>
        </div>
      </div>

      {view === "list" ? (
        <div className="board">
          {/* ---------------- my schedule ---------------- */}
          <section className="col col-mine" aria-labelledby="mine-h" data-reveal>
            <div className="col-head">
              <h2 id="mine-h" className="h2">My schedule</h2>
              <span className="col-count num">{rows.length}</span>
            </div>
            {empty ? (
              <div className="col-empty">
                <p className="h3">Nothing here yet</p>
                <p className="small muted">Type an activity above, or add what you have to do.</p>
                <button className="btn" onClick={() => draft(exampleDoc(date, settings))}>Try an example day</button>
              </div>
            ) : (
              <ol className="sb-list">
                {rows.length === 0 && <li className="small muted" style={{ padding: "8px 4px" }}>Nothing has a time yet. Add a suggestion from the right.</li>}
                {rows.map((r) => (
                  <li key={r.id} data-flip-id={`row-${r.id}`} className="sb-item" data-kind={r.kind} data-conflict={r.kind === "flex" && r.conflict}>
                    <span className="sb-time num"><b>{clockLabel(r.start)}</b><span>{durationLabel(r.end - r.start)}</span></span>
                    <span className="sb-bar" aria-hidden />
                    <button className="sb-main" onClick={() => (r.kind === "flex" ? setDetailId(r.id) : setEditing({ type: "fixed", id: r.id }))}>
                      <span className="sb-title">{r.title}</span>
                      <span className="sb-sub">{r.kind === "fixed" ? <><Icon name="lock" size={13} /> {r.sub} · fixed</> : r.sub}{r.kind === "flex" && r.conflict ? " · overlaps" : ""}</span>
                    </button>
                    <span className="sb-actions">
                      <button className="icon-btn btn btn-ghost" aria-label={`Edit ${r.title}`} onClick={() => setEditing({ type: r.kind === "fixed" ? "fixed" : "activity", id: r.id })}><Icon name="edit" size={18} /></button>
                      {r.kind === "flex" && <button className="icon-btn btn btn-ghost" aria-label={`Take ${r.title} off the schedule`} title="Take off schedule (keep in list)" onClick={() => unplace(r.item)}><Icon name="down" size={18} /></button>}
                      <button className="icon-btn btn btn-ghost sb-del" aria-label={`Remove ${r.title}`} disabled={busy} onClick={() => (r.kind === "fixed" ? removeFixed(r.item) : removeFlex(r.item))}><Icon name="close" size={18} /></button>
                    </span>
                  </li>
                ))}
                <li className="sb-item sb-sleep" data-kind="sleep" data-flip-id="row-bed">
                  <span className="sb-time num"><b>{clockLabel(current.windDownPos)}</b><span>wind down</span></span>
                  <span className="sb-bar" aria-hidden />
                  <span className="sb-main"><span className="sb-title"><Icon name="moon" size={16} /> In bed by {clockLabel(current.inBedPos)}</span><span className="sb-sub">{durationLabel(settings.sleepTargetMins)} sleep · wake {clockLabel(doc.wakeTomorrow)}</span></span>
                </li>
              </ol>
            )}

            {unplaced.length > 0 && (
              <div className="sb-unplaced">
                <h3 className="label">Waiting for a time ({unplaced.length})</h3>
                <ul>
                  {unplaced.map((f) => {
                    const c = changeFor(f.id);
                    return (
                      <li key={f.id} data-flip-id={`un-${f.id}`} className="sb-item sb-wait">
                        <button className="sb-main" onClick={() => setDetailId(f.id)}>
                          <span className="sb-title">{f.title}</span>
                          <span className="sb-sub">{durationLabel(variantOf(f).durationMins)} · {f.priority === 3 ? "must do" : f.priority === 2 ? "important" : "nice to have"}</span>
                        </button>
                        <span className="sb-actions">
                          {c?.to?.start != null ? (
                            <button className="btn btn-sm btn-primary" onClick={() => accept(c)} disabled={busy}><Icon name="plus" size={16} /> {clockLabel(c.to.start)}</button>
                          ) : <span className="tiny muted">No free time</span>}
                          <button className="icon-btn btn btn-ghost sb-del" aria-label={`Remove ${f.title}`} onClick={() => removeFlex(f)}><Icon name="close" size={18} /></button>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            {isToday && <button className="btn btn-ghost btn-sm" style={{ marginTop: 12 }} onClick={() => draft({ ...doc, dayStart: Math.ceil(localMinutes(Date.now(), settings.timeZone) / 15) * 15 })}><Icon name="clock" size={16} /> Only plan from now on</button>}
          </section>

          {/* ---------------- suggestions ---------------- */}
          <section className="col col-sug" aria-labelledby="sug-h" data-reveal>
            <div className="col-head">
              <h2 id="sug-h" className="h2">Suggested</h2>
              <Prov kind="plan">Suggestion</Prov>
            </div>
            {applicable.length > 1 && (
              <button className="btn btn-primary btn-block sg-all magnetic" onClick={acceptAll} disabled={busy}><Icon name="check" /> Add all {applicable.length}</button>
            )}
            {visible.length === 0 ? (
              <div className="col-empty">
                <span className="sg-ok" aria-hidden><Icon name="check" size={26} /></span>
                <p className="h3">{doc.flexible.length ? "Your day fits" : "Nothing to suggest yet"}</p>
                <p className="small muted">{doc.flexible.length ? "Everything has a time and your bedtime is protected." : "Add something you want to do and we’ll find the best time."}</p>
              </div>
            ) : (
              <ul className="sg-list">
                {visible.map((c) => {
                  const act = doc.flexible.find((f) => f.id === c.activityId);
                  const toV = act && c.to ? act.variants.find((v) => v.id === c.to!.variantId) : null;
                  const dur = toV?.durationMins ?? (act ? variantOf(act).durationMins : 0);
                  return (
                    <li key={c.id} data-flip-id={`sg-${c.id}`} className="sg-card" data-type={c.type}>
                      <div className="sg-top">
                        <span className="sg-ic" aria-hidden><Icon name={CHANGE_ICON[c.type]} size={18} /></span>
                        <span className="sg-type">{CHANGE_LABEL[c.type]}</span>
                      </div>
                      <div className="sg-title">{c.title}</div>
                      {c.to?.start != null && c.type !== "unscheduled" && (
                        <div className="sg-when num"><b>{clockLabel(c.to.start)}</b> – {clockLabel(c.to.start + dur)}{toV && act && toV.id !== act.variants[0].id ? <span> · {toV.label}</span> : null}</div>
                      )}
                      <p className="sg-why">{c.explanation}</p>
                      <div className="sg-actions">
                        {c.type === "unscheduled" ? (
                          <>
                            <button className="btn btn-sm" onClick={() => setEditing({ type: "activity", id: c.activityId })}>Make it shorter</button>
                            <button className="btn btn-sm btn-ghost" onClick={() => skip(c)}>Dismiss</button>
                          </>
                        ) : (
                          <>
                            <button className="btn btn-sm btn-primary" onClick={() => accept(c)} disabled={busy}><Icon name="plus" size={16} /> {c.type === "consider_alternative" ? `Switch to ${toV?.label ?? "lighter"}` : "Add"}</button>
                            <button className="btn btn-sm btn-ghost" onClick={() => skip(c)}><Icon name="close" size={14} /> {c.type === "consider_alternative" ? "Keep mine" : "Skip"}</button>
                          </>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            {proposal.notes.map((n) => <p key={n} className="small" style={{ marginTop: 12, color: "var(--ivory-2)" }}><Icon name="info" size={14} /> {n}</p>)}
            {doc.rejected.length > 0 && <button className="btn btn-ghost btn-sm" style={{ marginTop: 10 }} onClick={() => draft({ ...doc, rejected: [] })}>Show {doc.rejected.length} skipped again</button>}
          </section>
        </div>
      ) : (
        <div className="tl-desktop" data-reveal>
          {empty ? (
            <p className="muted">Add something first to see it on the timeline.</p>
          ) : (
            <Timeline
              columns={[
                { key: "cur", title: "My schedule", blocks: current.blocks, conflictIds, draggable: true },
                { key: "pro", title: "With suggestions", aside: <Prov kind="plan">Suggestion</Prov>, blocks: proposedEval.blocks, changedIds },
              ]}
              rangeStart={firstStart}
              inBed={current.inBedPos}
              wake={current.wakePos}
              nowPos={nowPos}
              onOpen={setDetailId}
              onMove={moveActivity}
            />
          )}
          <p className="hint" style={{ marginTop: 8 }}>Drag orange blocks to move them (or Alt + ↑/↓).</p>
        </div>
      )}

      {data!.accepted && (
        <p className="small muted" style={{ marginTop: 24 }}>
          Saved {new Date(data!.accepted.acceptedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} · <a href={`/api/reminders/ics?date=${date}`}>Add bedtime reminders to your calendar</a>
        </p>
      )}

      <Drawer
        open={!!editing}
        onClose={() => setEditing(null)}
        title={<h2 className="h2">{editing?.type === "fixed" ? (editing.id ? "Edit commitment" : "Have to do") : editing?.id ? "Edit activity" : "Want to do"}</h2>}
      >
        {editing?.type === "fixed" ? (
          <>
            <p className="small muted" style={{ marginBottom: 16 }}>Classes, work, appointments. These never move.</p>
            <FixedEventForm key={editing.id ?? "new"} initial={doc.fixed.find((f) => f.id === editing.id)} onSave={saveFixed} onCancel={() => setEditing(null)} />
          </>
        ) : editing?.type === "activity" ? (
          <>
            <p className="small muted" style={{ marginBottom: 16 }}>Workouts, study, downtime. We suggest the best time.</p>
            <ActivityForm key={editing.id ?? "new"} initial={doc.flexible.find((f) => f.id === editing.id)} settings={settings} onSave={saveActivity} onCancel={() => setEditing(null)} />
          </>
        ) : null}
      </Drawer>

      <ActivityDetail
        activity={detail}
        block={detailBlock}
        plan={{ ...proposal, blocks: current.blocks, windDownStart: current.windDownPos, inBedTarget: current.inBedPos }}
        change={detail ? visible.find((c) => c.activityId === detail.id) ?? null : null}
        metrics={data!.metrics}
        sleep={data!.sleep}
        settings={settings}
        today={date}
        onClose={() => setDetailId(null)}
        onSwitchVariant={(vid) => detail && save({ ...doc, flexible: doc.flexible.map((f) => (f.id === detail.id ? { ...f, currentVariantId: vid } : f)) }, "Option switched", doc)}
        onEdit={() => { if (detail) { setEditing({ type: "activity", id: detail.id }); setDetailId(null); } }}
      />
    </div>
  );
}

export default function PlannerPage() {
  return (
    <Suspense>
      <PlannerInner />
    </Suspense>
  );
}
