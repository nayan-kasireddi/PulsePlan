"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { useApp } from "@/components/AppState";
import { Icon } from "@/components/Icon";
import { ActivityImage, Notice, Prov, Slider } from "@/components/ui";
import { useReveal } from "@/components/motion";
import { useReadinessModel } from "@/components/useModel";
import { comparisonText, coverage, freshnessLabel, lastMainSleep, latest, METRIC_META, type MetricKey } from "@/lib/derive";
import { evaluateCurrent } from "@/lib/scheduler";
import { emptyDoc } from "@/lib/plannerDoc";
import { estimateSleepShortfall } from "@/lib/sleep";
import { clockLabel, durationLabel, formatDate, localMinutes, todayIn, withOffset } from "@/lib/time";
import { ACTIVITIES, SLEEP_IMAGE } from "@/lib/activities";

function CheckInForm({ onDone }: { onDone: () => void }) {
  const { data, saveCheckIn, toast } = useApp();
  const prev = data!.checkIn;
  const [v, setV] = useState({ exerciseReadiness: prev?.exerciseReadiness ?? 5, sleepiness: prev?.sleepiness ?? 5, soreness: prev?.soreness ?? 3, stress: prev?.stress ?? 4, note: prev?.note ?? "" });
  const [saving, setSaving] = useState(false);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setSaving(true);
        const ok = await saveCheckIn({ date: data!.date, ...v });
        setSaving(false);
        if (ok) {
          toast({ title: "Check-in saved", body: "Recorded for today. It informs today’s suggestions and is kept for future evaluation." });
          onDone();
        }
      }}
      style={{ display: "grid", gap: 18 }}
    >
      <div className="grid-2" style={{ gap: 20 }}>
        <Slider id="ci-ready" label="Exercise readiness" value={v.exerciseReadiness} onChange={(x) => setV({ ...v, exerciseReadiness: x })} low="not ready" high="fully ready" />
        <Slider id="ci-sleepy" label="Sleepiness" value={v.sleepiness} onChange={(x) => setV({ ...v, sleepiness: x })} low="wide awake" high="very sleepy" />
        <Slider id="ci-sore" label="Soreness" value={v.soreness} onChange={(x) => setV({ ...v, soreness: x })} low="none" high="very sore" />
        <Slider id="ci-stress" label="Stress" value={v.stress} onChange={(x) => setV({ ...v, stress: x })} low="calm" high="very stressed" />
      </div>
      <div className="field">
        <label htmlFor="ci-note">Note <span className="muted">(optional)</span></label>
        <textarea id="ci-note" className="textarea" maxLength={500} value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} placeholder="Anything worth remembering about how you feel?" />
      </div>
      <div className="row">
        <button className="btn btn-primary" disabled={saving}>{saving ? "Saving…" : prev ? "Update check-in" : "Save check-in"}</button>
        <button type="button" className="btn btn-ghost" onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}

export default function TodayPage() {
  const { data } = useApp();
  const root = useRef<HTMLDivElement>(null);
  const [checking, setChecking] = useState(false);
  const { prediction } = useReadinessModel(data!.date);
  useReveal(root, []);
  const d = data!;
  const s = d.settings;
  const today = d.date;
  const isSynthetic = d.profile.source === "synthetic_demo";

  const rec = latest(d.metrics, "recoveryScore");
  const sleepMain = lastMainSleep(d.sleep);
  const short = estimateSleepShortfall(d.sleep, s.sleepTargetMins, today, 7);
  const cov = coverage(d.metrics, today);
  const doc = d.planner && d.planner.date === today ? d.planner : emptyDoc(today, s);
  const cur = evaluateCurrent({ date: today, timeZone: s.timeZone, dayStart: doc.dayStart, wakeTomorrow: doc.wakeTomorrow, fixed: doc.fixed, flexible: doc.flexible }, s);
  const inBed = d.accepted ? localMinutes(d.accepted.inBedTargetUtc, s.timeZone) : cur.inBedPos;
  const windDown = d.accepted ? localMinutes(d.accepted.windDownUtc, s.timeZone) : cur.windDownPos;
  const nowMin = today === todayIn(s.timeZone) ? localMinutes(Date.now(), s.timeZone) : 0;
  const planBlocks = (d.accepted?.blocks ?? cur.blocks).filter((b) => b.kind === "flexible");
  const upcoming = planBlocks.filter((b) => b.end > nowMin).sort((a, b) => a.start - b.start)[0] ?? null;
  const upAct = upcoming ? doc.flexible.find((f) => f.id === upcoming.refId) : null;

  const ledger: MetricKey[] = ["restingHr", "hrv", "steps", "sleepScore"];

  return (
    <div ref={root}>
      <header className="today-head" data-reveal>
        <div>
          <h1 className="h1">{formatDate(today, { weekday: "long" })}<br /><span style={{ color: "var(--ivory-3)" }}>{formatDate(today, { month: "long", day: "numeric" })}</span></h1>
          <p className="muted small" style={{ marginTop: 10 }}>{d.profile.label} · {isSynthetic ? <Prov kind="synthetic">Synthetic demo data</Prov> : <Prov kind="measured">Sensor Bio</Prov>}</p>
        </div>
        <Link href="/planner?run=1" className="btn btn-primary btn-lg"><Icon name="planner" /> Plan my day</Link>
      </header>

      {cov.withAny === 0 && (
        <div style={{ marginTop: 20 }} data-reveal>
          <Notice tone="warn" icon="alert">No measurements are available for this profile in the last {cov.days} days. Planning still works; measured context will appear once data is synced or imported (Settings → Data source).</Notice>
        </div>
      )}

      <section className="tonight" aria-label="Tonight" data-reveal>
        <div>
          <div className="label">In-bed target</div>
          <div className="bigtime">{clockLabel(inBed).replace(/ (am|pm)/, "")}<small>{clockLabel(inBed).slice(-2)}</small></div>
        </div>
        <div>
          <div className="label">Wind-down reminder</div>
          <div className="bigtime" style={{ color: "var(--orange-hi)" }}>{clockLabel(windDown).replace(/ (am|pm)/, "")}<small>{clockLabel(windDown).slice(-2)}</small></div>
        </div>
        <div>
          <div className="label">Wake tomorrow</div>
          <div className="bigtime">{clockLabel(doc.wakeTomorrow).replace(/ (am|pm)/, "")}<small>{clockLabel(doc.wakeTomorrow).slice(-2)}</small></div>
        </div>
        <p className="small muted" style={{ alignSelf: "end", maxWidth: "36ch" }}>
          From your selected {durationLabel(s.sleepTargetMins)} sleep target and {s.fallAsleepMins} min to fall asleep. {d.accepted ? "From your saved plan." : "Save a plan to turn on reminders."}
        </p>
      </section>

      <section className="section" style={{ marginTop: 40 }} aria-labelledby="readiness-h" data-reveal>
        <div className="section-head">
          <h2 id="readiness-h" className="h2">Three separate signals</h2>
          <span className="small muted">Kept apart on purpose. None of them is a combined score.</span>
        </div>
        <div className="lanes">
          <div className="lane">
            <Prov kind="measured">Sensor Bio recovery score</Prov>
            {rec ? (
              <>
                <div className="score">{Math.round(rec.value)}<span className="muted" style={{ fontSize: "1.2rem" }}>/100</span></div>
                <p className="small muted">Measured {freshnessLabel(rec.date, today)} ({rec.date}).</p>
                <p className="small">{comparisonText(rec.comparison, "/100") ?? <span className="muted">Not enough recent history for a personal comparison (needs 4 of the previous 7 days).</span>}</p>
              </>
            ) : (
              <p className="small muted">No recovery score available.</p>
            )}
          </div>
          <div className="lane">
            <Prov kind="model">Predicted readiness</Prov>
            {prediction?.status === "available" && prediction.predicted_readiness != null ? (
              <>
                <div className="score">{prediction.predicted_readiness.toFixed(1)}<span className="muted" style={{ fontSize: "1.2rem" }}>/10</span></div>
                <p className="small muted">{prediction.is_fixture ? "Synthetic fixture: not a trained model." : `Model ${prediction.model_version}`}</p>
              </>
            ) : (
              <>
                <p className="h3" style={{ color: "var(--ivory-2)" }}>Readiness model coming soon</p>
                <p className="small muted">A teammate’s model will predict how ready you are likely to say you feel. Until then, nothing is shown here.</p>
              </>
            )}
          </div>
          <div className="lane">
            <Prov kind="self">Your check-in</Prov>
            {d.checkIn ? (
              <>
                <div className="score">{d.checkIn.exerciseReadiness}<span className="muted" style={{ fontSize: "1.2rem" }}>/10</span></div>
                <p className="small muted">Exercise readiness · sleepiness {d.checkIn.sleepiness} · soreness {d.checkIn.soreness} · stress {d.checkIn.stress}</p>
                <button className="btn btn-sm" style={{ alignSelf: "start" }} onClick={() => setChecking(true)}>Edit check-in</button>
              </>
            ) : (
              <>
                <p className="h3">How do you feel this morning?</p>
                <p className="small muted">Four quick sliders. Your answers inform today’s suggestions and future evaluation.</p>
                <button className="btn btn-primary btn-sm" style={{ alignSelf: "start" }} onClick={() => setChecking(true)}>Start check-in</button>
              </>
            )}
          </div>
        </div>
        {checking && (
          <div className="panel" style={{ marginTop: 16 }}>
            <h3 className="h3" style={{ marginBottom: 14 }}>Morning check-in · {formatDate(today, { month: "short", day: "numeric" })}</h3>
            <CheckInForm onDone={() => setChecking(false)} />
          </div>
        )}
      </section>

      <section className="section" aria-labelledby="measured-h" data-reveal>
        <div className="section-head">
          <h2 id="measured-h" className="h2">Last night & recent days</h2>
          <Link href="/trends" className="small">See two-week trends →</Link>
        </div>
        <div className="feature" style={{ marginBottom: 28 }}>
          <div>
            <Prov kind="measured">Last main sleep</Prov>
            {sleepMain ? (
              <>
                <div className="bigtime" style={{ marginTop: 6 }}>{durationLabel(sleepMain.asleepMins)}<small>asleep</small></div>
                <p className="small" style={{ marginTop: 6 }}>
                  {durationLabel(sleepMain.inBedMins)} in bed · {clockLabel(withOffset(sleepMain.inBedStart, sleepMain.tzOffsetMins).minutes)} → {clockLabel(withOffset(sleepMain.wakeTime ?? sleepMain.inBedEnd, sleepMain.tzOffsetMins).minutes)}
                </p>
                <p className="small muted">Night ending {sleepMain.wakeDate} ({freshnessLabel(sleepMain.wakeDate, today)}).</p>
                <p className="small" style={{ marginTop: 10 }}>
                  <Prov kind="compare">vs your target</Prov>{" "}
                  {short.totalShortfallMins != null ? (
                    <span className="muted">Estimated {durationLabel(short.totalShortfallMins)} below your {durationLabel(s.sleepTargetMins)} target over {short.nightsWithData} measured nights this week{short.nightsMissing ? `; ${short.nightsMissing} night${short.nightsMissing > 1 ? "s" : ""} without data not counted` : ""}. An estimate, not a measure of biological sleep debt.</span>
                  ) : <span className="muted">No sleep data this week.</span>}
                </p>
              </>
            ) : (
              <p className="muted" style={{ marginTop: 8 }}>No sleep session recorded recently.</p>
            )}
          </div>
          <ActivityImage name={SLEEP_IMAGE.image} alt={SLEEP_IMAGE.alt} ratio="16 / 9" hover />
        </div>
        <div className="ledger">
          {ledger.map((k) => {
            const l = latest(d.metrics, k);
            const m = METRIC_META[k];
            return (
              <div key={k}>
                <Prov kind="measured">{m.short}</Prov>
                {l ? (
                  <>
                    <div className="v">{k === "steps" ? Math.round(l.value).toLocaleString() : l.value.toFixed(m.decimals)}<small>{m.unit}</small></div>
                    <span className="tiny muted">{l.date} · {freshnessLabel(l.date, today)}</span>
                    <span className="tiny" style={{ color: "var(--ivory-2)" }}>{comparisonText(l.comparison, m.unit, m.decimals) ?? "Not enough history to compare."}</span>
                  </>
                ) : (
                  <><div className="v muted">—</div><span className="tiny muted">Not available</span></>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="section" aria-labelledby="next-h" data-reveal>
        <div className="section-head">
          <h2 id="next-h" className="h2">Up next</h2>
          <Prov kind="plan">{d.accepted ? "From your saved plan" : "From your draft plan"}</Prov>
        </div>
        {upcoming && upAct ? (
          <Link href="/planner" className="feature" style={{ textDecoration: "none", color: "inherit" }}>
            <ActivityImage name={ACTIVITIES[upAct.kind].image} alt={ACTIVITIES[upAct.kind].alt} hover ratio="16 / 9" />
            <div>
              <p className="small muted">{ACTIVITIES[upAct.kind].label}</p>
              <h3 className="h2" style={{ marginTop: 4 }}>{upcoming.title}</h3>
              <p className="bigtime" style={{ marginTop: 10, fontSize: "2rem" }}>{clockLabel(upcoming.start)} – {clockLabel(upcoming.end)}</p>
              <p className="small muted" style={{ marginTop: 8 }}>{durationLabel(upcoming.end - upcoming.start)}{upAct.recoveryMins ? ` + ${upAct.recoveryMins} min recovery` : ""}. Open the planner for details and alternatives.</p>
            </div>
          </Link>
        ) : (
          <div className="panel" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
            <div>
              <p className="h3">Nothing scheduled yet</p>
              <p className="small muted">Tell Pulse Plan what is fixed today and what you want to fit in.</p>
            </div>
            <Link href="/planner" className="btn">Open planner <Icon name="arrowRight" size={18} /></Link>
          </div>
        )}
      </section>

      <section className="section" aria-labelledby="eve-h" data-reveal>
        <div className="section-head">
          <h2 id="eve-h" className="h2">Evening check-out</h2>
        </div>
        <div className="panel" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
          <p className="small" style={{ color: "var(--ivory-2)", maxWidth: "60ch" }}>
            {d.feedback ? `Saved at ${new Date(d.feedback.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}. You can update it until bed.` : "At the end of the day, note what actually happened. It takes a minute and is stored with today’s date."}
          </p>
          <Link href="/evening" className="btn">{d.feedback ? "Update check-out" : "Log my day"}</Link>
        </div>
      </section>
    </div>
  );
}
