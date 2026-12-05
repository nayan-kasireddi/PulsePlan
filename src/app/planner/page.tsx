"use client";
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Flip } from "gsap/Flip";
import { useApp, type PlannerDoc } from "@/components/AppState";
import { gsap, prefersReducedMotion } from "@/components/motion";
import { Icon } from "@/components/Icon";
import { Notice, Prov, TimeInput } from "@/components/ui";
import { Timeline } from "@/components/planner/Timeline";
import { ActivityForm, FixedEventForm } from "@/components/planner/Editors";
import { ActivityDetail } from "@/components/planner/ActivityDetail";
import { evaluateCurrent, planDay, variantOf } from "@/lib/scheduler";
import { applyChange, changeKey, emptyDoc, exampleDoc } from "@/lib/plannerDoc";
import { clockLabel, durationLabel, formatDate, localMinutes, todayIn } from "@/lib/time";
import { latest } from "@/lib/derive";
import type { FixedEvent, FlexibleActivity, PlanChange, PlanInput } from "@/lib/types";

gsap.registerPlugin(Flip);

const CHANGE_LABEL: Record<PlanChange["type"], string> = {
  placed: "Placed",
  moved: "Moved",
  lighter_alternative: "Your shorter / lighter option",
  unscheduled: "Could not fit",
  conflict: "Conflict",
  consider_alternative: "Worth considering",
};
const CHANGE_ICON: Record<PlanChange["type"], string> = { placed: "plus", moved: "clock", lighter_alternative: "down", unscheduled: "alert", conflict: "alert", consider_alternative: "info" };

type Step = { label: string; state: "todo" | "active" | "done" };

function PlannerInner() {
  const { data, savePlanner, acceptPlan, toast } = useApp();
  const params = useSearchParams();
  const settings = data!.settings;
  const date = data!.date;
  const doc: PlannerDoc = data!.planner && data!.planner.date === date ? data!.planner : emptyDoc(date, settings);
  const [editing, setEditing] = useState<{ type: "fixed" | "activity"; id?: string } | null>(null);
  const [tab, setTab] = useState<"commitments" | "activities">("commitments");
  const [view, setView] = useState<"plan" | "proposed" | "compare">("plan");
  const [ran, setRan] = useState(false);
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const flipState = useRef<Flip.FlipState | null>(null);
  const timelineRef = useRef<HTMLDivElement>(null);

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

  // Animate timeline rearrangement (Flip) after state changes.
  useLayoutEffect(() => {
    if (flipState.current && timelineRef.current && !prefersReducedMotion()) {
      Flip.from(flipState.current, { duration: 0.5, ease: "expo.out", targets: timelineRef.current.querySelectorAll("[data-flip-id]"), absolute: false, nested: true });
    }
    flipState.current = null;
  });
  const captureFlip = () => {
    if (timelineRef.current) flipState.current = Flip.getState(timelineRef.current.querySelectorAll("[data-flip-id]"));
  };

  const update = useCallback((d: PlannerDoc, flip = true) => {
    if (flip) captureFlip();
    savePlanner(d);
  }, [savePlanner]);

  // Plan generation with progress tied to the real work (context fetch, scheduling, saving).
  const run = useCallback(async () => {
    const s: Step[] = [
      { label: "Loading today’s measurements and check-in", state: "active" },
      { label: "Placing commitments and buffers", state: "todo" },
      { label: `Reserving your sleep opportunity (${durationLabel(settings.sleepTargetMins)} target)`, state: "todo" },
      { label: `Fitting ${doc.flexible.length} flexible ${doc.flexible.length === 1 ? "activity" : "activities"}`, state: "todo" },
      { label: "Saving the draft", state: "todo" },
    ];
    setSteps([...s]);
    const bar = progressRef.current?.firstElementChild as HTMLElement | null;
    const advance = (i: number) => {
      s.forEach((x, j) => (x.state = j < i ? "done" : j === i ? "active" : "todo"));
      setSteps([...s]);
      if (bar) gsap.to(bar, { scaleX: i / s.length, duration: prefersReducedMotion() ? 0 : 0.35, ease: "power2.out" });
    };
    await fetch("/api/model/readiness", { cache: "no-store" }).catch(() => null); // real context round-trip
    advance(1);
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    advance(2);
    advance(3);
    captureFlip();
    setRan(true);
    setView(window.matchMedia("(min-width: 1100px)").matches ? "compare" : "proposed");
    advance(4);
    await fetch("/api/planner", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(doc) }).catch(() => null);
    advance(5);
    setTimeout(() => setSteps(null), 900);
  }, [doc, settings.sleepTargetMins]);

  const autoRan = useRef(false);
  useEffect(() => {
    if (params.get("run") === "1" && !autoRan.current && doc.flexible.length) {
      autoRan.current = true;
      run();
    }
  }, [params, run, doc.flexible.length]);

  const commit = async (d: PlannerDoc, message: string) => {
    captureFlip();
    const acc = await acceptPlan(d);
    if (acc) {
      const tz = acc.timeZone;
      toast({ title: message, body: `Reminders updated: wind-down ${clockLabel(localMinutes(acc.windDownUtc, tz))}, in bed ${clockLabel(localMinutes(acc.inBedTargetUtc, tz))}.` });
    }
  };
  const acceptOne = (c: PlanChange) => commit(applyChange(doc, c), `Accepted: ${c.title}`);
  const rejectOne = (c: PlanChange) => update({ ...doc, rejected: [...doc.rejected, changeKey(c)] }, false);
  const acceptAll = () => commit(proposedDoc, "Proposed plan accepted");

  const acceptedInBed = data!.accepted?.inBedTargetUtc ?? null;
  const bedtimeChanged = acceptedInBed != null && acceptedInBed !== current.targets.inBedUtc;

  const detail = detailId ? doc.flexible.find((f) => f.id === detailId) ?? null : null;
  const detailBlock = detail ? (view === "plan" ? current.blocks : proposedEval.blocks).find((b) => b.kind === "flexible" && b.refId === detail.id) ?? null : null;

  const columns =
    view === "compare"
      ? [
          { key: "cur", title: "Your plan", blocks: current.blocks, conflictIds, draggable: true },
          { key: "pro", title: "Proposed", aside: <Prov kind="plan">Suggestion</Prov>, blocks: proposedEval.blocks, changedIds },
        ]
      : view === "proposed"
        ? [{ key: "pro", title: "Proposed", aside: <Prov kind="plan">Suggestion</Prov>, blocks: proposedEval.blocks, changedIds }]
        : [{ key: "cur", title: "Your plan", blocks: current.blocks, conflictIds, draggable: true }];
  const firstStart = Math.min(doc.dayStart, ...current.blocks.filter((b) => b.kind !== "sleep").map((b) => b.start));

  const moveActivity = (id: string, start: number) => {
    const f = doc.flexible.find((x) => x.id === id);
    if (!f) return;
    update({ ...doc, flexible: doc.flexible.map((x) => (x.id === id ? { ...x, placedStart: Math.max(0, start) } : x)) });
  };

  const saveFixed = (f: FixedEvent) => {
    const exists = doc.fixed.some((x) => x.id === f.id);
    update({ ...doc, fixed: exists ? doc.fixed.map((x) => (x.id === f.id ? f : x)) : [...doc.fixed, f] });
    setEditing(null);
    toast({ title: exists ? "Commitment updated" : "Commitment added", body: "It stays fixed; the plan recalculates around it." });
  };
  const saveActivity = (a: FlexibleActivity) => {
    const exists = doc.flexible.some((x) => x.id === a.id);
    update({ ...doc, flexible: exists ? doc.flexible.map((x) => (x.id === a.id ? a : x)) : [...doc.flexible, a] });
    setEditing(null);
    toast({ title: exists ? "Activity updated" : "Activity added", body: exists ? undefined : "Run “Plan my day” to find it a slot, or drag it on the timeline." });
  };

  const agendaBlocks = (view === "plan" ? current.blocks : proposedEval.blocks).filter((b) => b.kind !== "buffer" && b.kind !== "recovery");

  return (
    <div>
      <header className="today-head" style={{ marginBottom: 28 }}>
        <div>
          <h1 className="h1">Planner</h1>
          <p className="muted small" style={{ marginTop: 8 }}>{formatDate(date)} · {settings.timeZone.replace(/_/g, " ")}</p>
          <p className="lede">Add what is fixed and what you would like to fit in. Pulse Plan keeps your commitments and sleep target intact and shows every change it suggests.</p>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button className="btn btn-primary btn-lg" onClick={run} disabled={!doc.flexible.length} aria-describedby={!doc.flexible.length ? "run-hint" : undefined}>
            <Icon name="planner" /> Plan my day
          </button>
        </div>
      </header>
      {!doc.flexible.length && <p id="run-hint" className="hint" style={{ marginTop: -16, marginBottom: 20 }}>Add at least one flexible activity to plan.</p>}

      {steps && (
        <div className="panel" style={{ marginBottom: 24 }} role="status" aria-live="polite">
          <div className="progress" ref={progressRef}><div /></div>
          <ol className="steps">
            {steps.map((s) => (
              <li key={s.label} data-state={s.state}>
                <Icon name={s.state === "done" ? "check" : s.state === "active" ? "clock" : "arrowRight"} size={16} />
                {s.label}
              </li>
            ))}
          </ol>
        </div>
      )}

      <div className="planner">
        <aside className="inputs" aria-label="Plan inputs">
          <div className="panel" style={{ display: "grid", gap: 14 }}>
            <div className="grid-2">
              <TimeInput id="wake-tomorrow" label="Tomorrow’s wake-up" minutes={doc.wakeTomorrow} onChange={(m) => update({ ...doc, wakeTomorrow: m })} />
              <TimeInput id="day-start" label="Plan from" minutes={doc.dayStart} onChange={(m) => update({ ...doc, dayStart: m })} />
            </div>
            <div style={{ display: "flex", gap: 24, flexWrap: "wrap" }}>
              <div>
                <div className="label">In-bed target</div>
                <div className="bigtime" style={{ fontSize: "1.9rem" }}>{clockLabel(current.inBedPos)}</div>
              </div>
              <div>
                <div className="label">Wind-down from</div>
                <div className="bigtime" style={{ fontSize: "1.9rem", color: "var(--orange-hi)" }}>{clockLabel(current.windDownPos)}</div>
              </div>
            </div>
            <p className="hint">{clockLabel(1440 + doc.wakeTomorrow)} wake − {durationLabel(settings.sleepTargetMins)} selected sleep target − {settings.fallAsleepMins} min to fall asleep. Your target, not a wearable measurement.</p>
            {isToday && <button className="btn btn-sm" style={{ justifySelf: "start" }} onClick={() => update({ ...doc, dayStart: Math.ceil(localMinutes(Date.now(), settings.timeZone) / 15) * 15 })}>Plan from now</button>}
          </div>

          <div className="panel">
            <div className="seg" role="tablist" aria-label="Inputs" style={{ marginBottom: 14 }}>
              <button role="tab" aria-selected={tab === "commitments"} onClick={() => setTab("commitments")}>Fixed ({doc.fixed.length})</button>
              <button role="tab" aria-selected={tab === "activities"} onClick={() => setTab("activities")}>Flexible ({doc.flexible.length})</button>
            </div>

            {editing?.type === "fixed" ? (
              <FixedEventForm initial={doc.fixed.find((f) => f.id === editing.id)} onSave={saveFixed} onCancel={() => setEditing(null)} />
            ) : editing?.type === "activity" ? (
              <ActivityForm initial={doc.flexible.find((f) => f.id === editing.id)} settings={settings} onSave={saveActivity} onCancel={() => setEditing(null)} />
            ) : tab === "commitments" ? (
              <div role="tabpanel">
                {doc.fixed.length === 0 ? (
                  <p className="small muted" style={{ marginBottom: 12 }}>Classes, work, meetings and appointments go here. They never move.</p>
                ) : (
                  <ul className="item-list">
                    {[...doc.fixed].sort((a, b) => a.start - b.start).map((f) => (
                      <li key={f.id} className="item">
                        <div>
                          <div className="item-title">{f.title}</div>
                          <div className="item-meta num">{clockLabel(f.start)}–{clockLabel(f.end)} {f.bufferBefore || f.bufferAfter ? `· buffers ${f.bufferBefore}/${f.bufferAfter} min` : ""}</div>
                        </div>
                        <div className="item-actions">
                          <button className="btn btn-ghost icon-btn" aria-label={`Edit ${f.title}`} onClick={() => setEditing({ type: "fixed", id: f.id })}><Icon name="edit" size={18} /></button>
                          <button className="btn btn-ghost icon-btn btn-danger" aria-label={`Remove ${f.title}`} onClick={() => { update({ ...doc, fixed: doc.fixed.filter((x) => x.id !== f.id) }); toast({ title: `Removed ${f.title}`, actions: [{ label: "Undo", onClick: () => update(doc) }] }); }}><Icon name="trash" size={18} /></button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                <button className="btn" style={{ marginTop: 12, width: "100%" }} onClick={() => setEditing({ type: "fixed" })}><Icon name="plus" /> Add commitment</button>
              </div>
            ) : (
              <div role="tabpanel">
                {doc.flexible.length === 0 ? (
                  <p className="small muted" style={{ marginBottom: 12 }}>Workouts, study blocks and downtime you would like to fit in. Give each a priority and, if you like, a shorter or lighter alternative.</p>
                ) : (
                  <ul className="item-list">
                    {[...doc.flexible].sort((a, b) => b.priority - a.priority).map((f) => {
                      const v = variantOf(f);
                      return (
                        <li key={f.id} className="item">
                          <button className="btn-ghost" style={{ background: "none", border: 0, padding: 0, textAlign: "left", cursor: "pointer", color: "inherit" }} onClick={() => setDetailId(f.id)}>
                            <div className="item-title">{f.title}</div>
                            <div className="item-meta">{durationLabel(v.durationMins)} · {f.priority === 3 ? "must try" : f.priority === 2 ? "important" : "nice to have"} · {f.placedStart != null ? clockLabel(f.placedStart) : "not placed"}{f.variants.length > 1 ? ` · ${f.variants.length - 1} alt.` : ""}</div>
                          </button>
                          <div className="item-actions">
                            <button className="btn btn-ghost icon-btn" aria-label={`Edit ${f.title}`} onClick={() => setEditing({ type: "activity", id: f.id })}><Icon name="edit" size={18} /></button>
                            <button className="btn btn-ghost icon-btn btn-danger" aria-label={`Remove ${f.title}`} onClick={() => { update({ ...doc, flexible: doc.flexible.filter((x) => x.id !== f.id) }); toast({ title: `Removed ${f.title}`, actions: [{ label: "Undo", onClick: () => update(doc) }] }); }}><Icon name="trash" size={18} /></button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
                <button className="btn" style={{ marginTop: 12, width: "100%" }} onClick={() => setEditing({ type: "activity" })}><Icon name="plus" /> Add activity</button>
              </div>
            )}
          </div>
          {!doc.fixed.length && !doc.flexible.length && (
            <button className="btn btn-ghost" onClick={() => update(exampleDoc(date, settings), false)}>Start from an example day</button>
          )}
        </aside>

        <section aria-label="Schedule" style={{ minWidth: 0 }}>
          <div className="section-head" style={{ marginBottom: 12 }}>
            <div className="seg" role="group" aria-label="Timeline view">
              <button aria-pressed={view === "plan"} onClick={() => setView("plan")}>Your plan</button>
              <button aria-pressed={view === "proposed"} onClick={() => setView("proposed")}>Proposed</button>
              <button aria-pressed={view === "compare"} onClick={() => setView("compare")} className="hide-mobile">Compare</button>
            </div>
            {(ran || data!.accepted) && applicable.length > 0 && (
              <button className="btn btn-primary" onClick={acceptAll}><Icon name="check" /> Accept all {applicable.length} changes</button>
            )}
          </div>

          {bedtimeChanged && (
            <div style={{ marginBottom: 12 }}>
              <Notice tone="warn" icon="moon">
                Your in-bed target is now <strong>{clockLabel(current.inBedPos)}</strong> (saved plan: {clockLabel(localMinutes(acceptedInBed!, settings.timeZone))}).{" "}
                <button className="btn btn-sm" style={{ marginLeft: 6 }} onClick={() => commit(doc, "Plan saved")}>Save and update reminders</button>
              </Notice>
            </div>
          )}
          {current.conflicts.length > 0 && (
            <div style={{ marginBottom: 12 }}>
              <Notice tone="bad" icon="alert">
                <strong>Conflicts in your plan</strong>
                <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>{current.conflicts.map((c) => <li key={c}>{c}</li>)}</ul>
              </Notice>
            </div>
          )}

          <div ref={timelineRef} className="tl-desktop">
            {doc.fixed.length + doc.flexible.length === 0 ? (
              <div className="panel" style={{ padding: 40 }}>
                <h2 className="h2">Your day is a blank page</h2>
                <p className="muted" style={{ marginTop: 8, maxWidth: "52ch" }}>Add your fixed commitments first, then the activities you want to fit in. Or load an example day to see how the planner works.</p>
                <div className="row" style={{ marginTop: 18 }}>
                  <button className="btn btn-primary" onClick={() => { setTab("commitments"); setEditing({ type: "fixed" }); }}><Icon name="plus" /> Add a commitment</button>
                  <button className="btn" onClick={() => update(exampleDoc(date, settings), false)}>Load an example day</button>
                </div>
              </div>
            ) : (
              <Timeline columns={columns} rangeStart={firstStart} inBed={current.inBedPos} wake={current.wakePos} nowPos={nowPos} onOpen={setDetailId} onMove={moveActivity} />
            )}
            <p className="hint" style={{ marginTop: 8 }}>Drag an orange block in “Your plan” to move it, or focus it and press Alt + ↑/↓. Fixed events are locked.</p>
          </div>

          <ol className="agenda tl-mobile" aria-label={view === "plan" ? "Your plan, as a list" : "Proposed plan, as a list"}>
            {agendaBlocks.map((b) => (
              <li key={b.id}>
                <span className="t">{clockLabel(b.start)}</span>
                {b.kind === "flexible" ? (
                  <button className={`a blk-flexible ${b.intensity === "vigorous" ? "vig" : ""}`} style={{ textAlign: "left", width: "100%", border: "1px solid rgba(255,106,19,.6)", minHeight: 44 }} onClick={() => setDetailId(b.refId!)}>
                    <strong>{b.title}</strong><div className="small">{durationLabel(b.end - b.start)}{conflictIds.has(b.refId!) && view === "plan" ? " · conflict" : ""}</div>
                  </button>
                ) : (
                  <div className={`a blk-${b.kind}`}>
                    <strong>{b.kind === "sleep" ? "Sleep opportunity" : b.title}</strong>
                    <div className="small">{b.kind === "sleep" ? `until ${clockLabel(current.wakePos)}` : `until ${clockLabel(b.end)}`}</div>
                  </div>
                )}
              </li>
            ))}
          </ol>

          <div className="section" style={{ marginTop: 32 }}>
            <div className="section-head">
              <h2 className="h2">Suggested changes</h2>
              <Prov kind="plan">Planning suggestions</Prov>
            </div>
            {!ran && !data!.accepted ? (
              <p className="muted">Run “Plan my day” to see suggestions. Nothing changes until you accept it.</p>
            ) : visible.length === 0 ? (
              <p className="muted">No changes to suggest. Your plan fits around your commitments and sleep target.</p>
            ) : (
              <ul className="changes" style={{ listStyle: "none", padding: 0, margin: 0 }}>
                {visible.map((c) => {
                  const act = doc.flexible.find((f) => f.id === c.activityId);
                  const toV = act && c.to ? act.variants.find((v) => v.id === c.to!.variantId) : null;
                  return (
                    <li key={c.id} className="change">
                      <span className="change-icon" aria-hidden><Icon name={CHANGE_ICON[c.type]} size={18} /></span>
                      <div>
                        <div className="change-type">{CHANGE_LABEL[c.type]}</div>
                        <div className="h3" style={{ marginTop: 2 }}>
                          {c.title}
                          {c.to?.start != null && c.type !== "consider_alternative" && <span className="muted num" style={{ fontWeight: 500 }}> → {clockLabel(c.to.start)}{toV ? ` · ${toV.label}, ${durationLabel(toV.durationMins)}` : ""}</span>}
                        </div>
                        <p className="small" style={{ color: "var(--ivory-2)", marginTop: 4, maxWidth: "70ch" }}>{c.explanation}</p>
                        <div className="change-actions">
                          {c.type === "unscheduled" ? (
                            <>
                              <button className="btn btn-sm" onClick={() => { setTab("activities"); setEditing({ type: "activity", id: c.activityId }); }}>Edit activity</button>
                              <button className="btn btn-sm btn-ghost" onClick={() => rejectOne(c)}>Keep on my list</button>
                            </>
                          ) : (
                            <>
                              <button className="btn btn-sm btn-primary" onClick={() => acceptOne(c)}><Icon name="check" size={16} /> {c.type === "consider_alternative" ? `Switch to ${toV?.label ?? "lighter option"}` : "Accept"}</button>
                              <button className="btn btn-sm btn-ghost" onClick={() => rejectOne(c)}>{c.type === "consider_alternative" ? "Keep as planned" : "Reject"}</button>
                            </>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            {proposal.notes.map((n) => <p key={n} className="small" style={{ marginTop: 12, color: "var(--ivory-2)" }}><Icon name="info" size={14} /> {n}</p>)}
            {data!.accepted && (
              <p className="small muted" style={{ marginTop: 16 }}>
                Saved plan from {new Date(data!.accepted.acceptedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}. <a href={`/api/reminders/ics?date=${date}`}>Download sleep reminders (.ics)</a>
              </p>
            )}
            {!data!.accepted && doc.flexible.some((f) => f.placedStart != null) && visible.length === 0 && (
              <button className="btn" style={{ marginTop: 12 }} onClick={() => commit(doc, "Plan saved")}>Save this plan and set reminders</button>
            )}
          </div>
        </section>
      </div>

      <ActivityDetail
        activity={detail}
        block={detailBlock}
        plan={view === "plan" ? { ...proposal, blocks: current.blocks, windDownStart: current.windDownPos, inBedTarget: current.inBedPos } : { ...proposal, blocks: proposedEval.blocks }}
        change={detail ? visible.find((c) => c.activityId === detail.id) ?? null : null}
        metrics={data!.metrics}
        sleep={data!.sleep}
        settings={settings}
        today={date}
        onClose={() => setDetailId(null)}
        onSwitchVariant={(vid) => detail && update({ ...doc, flexible: doc.flexible.map((f) => (f.id === detail.id ? { ...f, currentVariantId: vid } : f)) })}
        onEdit={() => { if (detail) { setTab("activities"); setEditing({ type: "activity", id: detail.id }); setDetailId(null); } }}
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

