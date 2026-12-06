"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useApp } from "@/components/AppState";
import { Icon } from "@/components/Icon";
import { Prov } from "@/components/ui";
import { BandShowcase, CountUp, Marquee, Tagline } from "@/components/fx";
import { Vitals } from "@/components/Vitals";
import { NotifyPrompt } from "@/components/NotifyPrompt";
import { gsap, useGSAP } from "@/components/motion";
import { CheckInSheet, dueCheckIn, type CheckInKind } from "@/components/CheckIns";
import { QuickAdd } from "@/components/QuickAdd";
import { useReadinessModel } from "@/components/useModel";
import { condLabel, condTone } from "@/components/Advice";
import { coverage, freshnessLabel, lastMainSleep } from "@/lib/derive";
import { evaluateCurrent } from "@/lib/scheduler";
import { emptyDoc } from "@/lib/plannerDoc";
import { ACTIVITIES } from "@/lib/activities";
import { addDays, clockLabel, durationLabel, formatDate, localMinutes, todayIn } from "@/lib/time";

function useNow(ms = 30000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}

function Clock({ min, className }: { min: number; className?: string }) {
  const l = clockLabel(min);
  return <span className={className}>{l.replace(/ (am|pm)/, "")}<small>{l.slice(-2)}</small></span>;
}

function Ring({ pct, children }: { pct: number; children: React.ReactNode }) {
  const ref = useRef<SVGCircleElement>(null);
  const C = 2 * Math.PI * 54;
  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => { gsap.from(ref.current, { strokeDashoffset: C, duration: 1.6, ease: "power3.out", delay: 0.2 }); });
    return () => mm.revert();
  }, { dependencies: [] });
  return (
    <div className="ring">
      <svg viewBox="0 0 120 120" aria-hidden>
        <defs><linearGradient id="ringg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffb070" /><stop offset="1" stopColor="#ff5a00" /></linearGradient></defs>
        <circle cx="60" cy="60" r="54" className="ring-track" />
        <circle ref={ref} cx="60" cy="60" r="54" className="ring-bar" strokeDasharray={C} strokeDashoffset={C * (1 - Math.max(0.02, Math.min(1, pct)))} />
      </svg>
      <div className="ring-in">{children}</div>
    </div>
  );
}

export default function HomePage() {
  const { data, setEvidenceOpen } = useApp();
  const root = useRef<HTMLDivElement>(null);
  const [sheet, setSheet] = useState<CheckInKind | null>(null);
  const { prediction, loading: modelLoading } = useReadinessModel(`${data!.date}:${data!.checkIn?.createdAt ?? 0}:${data!.feedback?.createdAt ?? 0}`);
  const now = useNow();
  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.from("[data-reveal]", { opacity: 0, y: 40, scale: 0.97, duration: 1, stagger: 0.09, ease: "expo.out", clearProps: "opacity,transform" });
      gsap.from(".hero-title .w", { yPercent: 115, rotate: 4, duration: 1.1, stagger: 0.07, ease: "expo.out" });
      gsap.from(".hero .tagline-text", { clipPath: "inset(0 100% 0 0)", duration: 1.4, ease: "power3.inOut", delay: 0.35 });
      gsap.from(".hero .bigtime", { y: 30, opacity: 0, duration: 1, ease: "expo.out", delay: 0.45 });
      gsap.from(".bars i", { scaleY: 0, transformOrigin: "50% 100%", duration: 0.9, stagger: 0.05, ease: "expo.out", delay: 0.4 });
      gsap.from(".dayline li", { x: -24, opacity: 0, duration: 0.7, stagger: 0.06, ease: "expo.out", delay: 0.5 });
    });
    return () => mm.revert();
  }, { scope: root });

  const d = data!;
  const s = d.settings;
  const today = d.date;
  const isSynthetic = d.profile.source === "synthetic_demo";
  const isToday = today === todayIn(s.timeZone);
  const nowMin = isToday ? localMinutes(now, s.timeZone) : 12 * 60;
  const hour = Math.floor(nowMin / 60);
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  const doc = d.planner && d.planner.date === today ? d.planner : emptyDoc(today, s);
  const cur = evaluateCurrent({ date: today, timeZone: s.timeZone, dayStart: doc.dayStart, wakeTomorrow: doc.wakeTomorrow, fixed: doc.fixed, flexible: doc.flexible }, s);
  const inBedUtc = d.accepted?.inBedTargetUtc ?? cur.targets.inBedUtc;
  const inBed = localMinutes(inBedUtc, s.timeZone);
  const windDown = d.accepted ? localMinutes(d.accepted.windDownUtc, s.timeZone) : cur.windDownPos;
  const minsLeft = Math.round((inBedUtc - now) / 60000);
  const dayLen = Math.max(1, ((inBed - s.wakeTime + 1440) % 1440) || 1);
  const pct = isToday ? ((nowMin - s.wakeTime + 1440) % 1440) / dayLen : 0;
  const sug = d.sleepSuggestion;

  const due = dueCheckIn(hour);
  const blocks = (d.accepted?.blocks ?? cur.blocks).filter((b) => b.kind === "flexible" || b.kind === "fixed").sort((a, b) => a.start - b.start);
  const cov = coverage(d.metrics, today);

  // Last 7 nights for the sleep tile; missing nights stay empty (never zero).
  const nights = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(today, i - 6);
    const n = d.sleep.find((x) => x.isMainSleep && x.wakeDate === date);
    return { date, mins: n?.asleepMins ?? null };
  });
  const lastSleep = lastMainSleep(d.sleep);
  // Only show what we actually know: no empty tiles.
  const cond = prediction?.condition ?? null;
  const rested = cond && cond.rested.status !== "unknown" ? cond.rested : null;
  const recovered = cond && cond.recovered.status !== "unknown" ? cond.recovered : null;
  const predicted = prediction?.status === "available" ? prediction.predicted_readiness : null;
  const ev = prediction?.evaluation as { value?: number; baseline_mae?: number } | null | undefined;
  const n = prediction?.labels_used ?? 0;
  const who = prediction?.label_source === "synthetic" ? "synthetic demo check-ins" : "your check-ins";
  const stageText =
    prediction?.stage === "personal" ? `Learned from ${n} ${who}${ev?.value != null && ev.baseline_mae != null ? ` · off by ±${ev.value} on average (vs ±${ev.baseline_mae} guessing your average)` : ""}`
    : prediction?.stage === "learning" ? `Learning from ${n} of ${who}; personal after 5`
    : "Starter estimate from your band data. Learns from your morning check-ins.";
  const readyTiles = (modelLoading ? 1 : 0) + (rested ? 1 : 0) + (recovered ? 1 : 0) + (predicted != null ? 1 : 0) + 1;

  return (
    <div ref={root} className="today">
      <NotifyPrompt />

      {/* ---------------- hero ---------------- */}
      <section className="hero card" data-reveal aria-labelledby="hero-h">
        <div className="hero-copy">
          <p className="eyebrow">{formatDate(today, { weekday: "long", month: "long", day: "numeric" })}</p>
          <h1 id="hero-h" className="hero-title">
            {`${greeting}.`.split(" ").map((w, i) => <span key={w}>{i > 0 && " "}<span className="mask"><span className="w">{w}</span></span></span>)}
          </h1>
          <Tagline size="lg" />
          <div className="tonight2">
            <Ring pct={pct}>
              <span className="tiny muted">{minsLeft > 0 ? "until bed" : "past bedtime"}</span>
              <strong className="num">{minsLeft > 0 ? `${Math.floor(minsLeft / 60)}h ${minsLeft % 60}m` : "Now"}</strong>
            </Ring>
            <div className="tonight-times">
              <div>
                <span className="label">In bed by</span>
                <Clock min={inBed} className="bigtime accent" />
              </div>
              <div className="tonight-sub">
                <span><Icon name="moon" size={16} /> Wind down <b>{clockLabel(windDown)}</b></span>
                <span><Icon name="sun" size={16} /> Wake <b>{clockLabel(doc.wakeTomorrow)}</b></span>
              </div>
              <details className="why">
                <summary>Why this time?</summary>
                {s.sleepMode === "manual" ? (
                  <ol className="why-sum">
                    <li><span>Wake up</span><b>{clockLabel(doc.wakeTomorrow)}</b></li>
                    <li><span>Sleep<small>You set this yourself in Settings</small></span><b>− {durationLabel(s.sleepTargetMins)}</b></li>
                    <li><span>Time to fall asleep</span><b>− {s.fallAsleepMins} min</b></li>
                    <li className="why-total"><span>In bed by</span><b>{clockLabel(inBed)}</b></li>
                  </ol>
                ) : (
                  <ol className="why-sum">
                    <li><span>Wake up</span><b>{clockLabel(doc.wakeTomorrow)}</b></li>
                    <li>
                      <span>Sleep you need
                        <small>8 h for adults</small>
                        {sug.catchUpMins > 0 && sug.recentAvgAsleepMins != null && <small>+{sug.catchUpMins} min: you’ve averaged {durationLabel(Math.round(sug.recentAvgAsleepMins))} lately</small>}
                        {!!sug.activityExtraMins && <small>+{sug.activityExtraMins} min: recovery from today’s workout</small>}
                      </span>
                      <b>− {durationLabel(s.sleepTargetMins)}</b>
                    </li>
                    <li><span>Time to fall asleep<small>{sug.settleMeasured ? "How long you usually take, from your band" : "Typical, until your band has 3 nights"}</small></span><b>− {durationLabel(s.fallAsleepMins)}</b></li>
                    <li className="why-total"><span>In bed by</span><b>{clockLabel(inBed)}</b></li>
                  </ol>
                )}
              </details>
            </div>
          </div>
        </div>
        <BandShowcase size={250} className="hero-art" chip={isSynthetic ? <Prov kind="synthetic">Demo data</Prov> : <Prov kind="measured">Synced from your band</Prov>} />
      </section>

      <div data-reveal><Marquee /></div>

      {/* ---------------- check-ins ---------------- */}
      <section className="checkins" aria-label="Daily check-ins" data-reveal>
        {(["morning", "evening"] as const).map((k) => {
          const done = k === "morning" ? !!d.checkIn : !!d.feedback;
          const isDue = !done && k === due;
          return (
            <button key={k} className={`ci-card ci-${k}`} data-due={isDue} data-done={done} onClick={() => setSheet(k)}>
              <span className={`ci-badge ci-badge-${k}`}><Icon name={k === "morning" ? "sun" : "moon"} size={26} /></span>
              <span className="ci-text">
                <span className="ci-title">{k === "morning" ? "Morning check-in" : "Evening check-in"}</span>
                <span className="ci-sub">{done ? (k === "morning" ? `Done · ready ${d.checkIn!.exerciseReadiness}/10` : "Done for today") : k === "morning" ? "How do you feel?" : "How did today go?"}</span>
              </span>
              <span className="ci-state">
                {done ? <span className="ci-done"><Icon name="check" size={18} /></span> : isDue ? <span className="ci-due"><i />Now · 30 sec</span> : <span className="ci-later">{k === "evening" ? "Tonight" : "Anytime"}</span>}
              </span>
            </button>
          );
        })}
      </section>

      {/* ---------------- quick add ---------------- */}
      <div data-reveal><QuickAdd /></div>

      {/* ---------------- today's plan ---------------- */}
      <section className="card plan-card" data-reveal aria-labelledby="plan-h">
        <div className="card-head">
          <h2 id="plan-h" className="h2">Your day</h2>
          <Link href="/planner" className="btn btn-sm magnetic"><Icon name="planner" size={16} /> Edit my plan</Link>
        </div>
        {blocks.length === 0 ? (
          <p className="muted">Nothing planned yet. Type an activity above, or open the planner to add classes and work.</p>
        ) : (
          <ol className="dayline">
            {blocks.map((b) => {
              const past = isToday && b.end <= nowMin;
              const nowOn = isToday && b.start <= nowMin && b.end > nowMin;
              return (
                <li key={b.id} data-kind={b.kind} data-past={past} data-now={nowOn}>
                  <span className="t num">{clockLabel(b.start)}</span>
                  <span className="dot" />
                  <span className="n">{b.title}{b.activityKind ? <span className="tiny muted"> · {ACTIVITIES[b.activityKind].label}</span> : null}</span>
                  <span className="tiny muted num">{durationLabel(b.end - b.start)}</span>
                </li>
              );
            })}
            <li data-kind="sleep"><span className="t num">{clockLabel(inBed)}</span><span className="dot" /><span className="n">Bed</span><span className="tiny muted">{durationLabel(s.sleepTargetMins)} sleep</span></li>
          </ol>
        )}
      </section>

      {/* ---------------- body ---------------- */}
      <section aria-labelledby="vitals-h" data-reveal>
        <div className="card-head">
          <h2 id="vitals-h" className="h2">Your body <span className="h2-accent">vs your usual</span></h2>
          <span className="tiny muted">Usual = your average over the previous 7 days</span>
        </div>
        <Vitals metrics={d.metrics} today={today} lead={
        <Link href="/trends" className="tile tile-sleep vital">
          <div className="tile-head"><span className="tile-label">Last night</span><Prov kind="measured">Sleep</Prov></div>
          {lastSleep?.asleepMins != null ? (
            <div className="tile-big num"><CountUp value={lastSleep.asleepMins / 60} format={(v) => `${Math.floor(v)}h ${Math.round((v % 1) * 60)}m`} /></div>
          ) : <div className="tile-big muted">—</div>}
          <div className="bars" role="img" aria-label="Hours asleep over the last 7 nights; empty bars are nights without data">
            {nights.map((n) => (
              <span key={n.date} title={`${n.date}: ${n.mins != null ? durationLabel(n.mins) : "no data"}`}>
                {n.mins != null ? <i style={{ height: `${Math.min(100, (n.mins / 600) * 100)}%` }} data-short={n.mins < s.sleepTargetMins - 30} /> : <i className="nodata" />}
              </span>
            ))}
            <b style={{ bottom: `${(s.sleepTargetMins / 600) * 100}%` }} title={`Suggested: ${durationLabel(s.sleepTargetMins)}`} />
          </div>
          <span className="tiny muted">{lastSleep ? `${freshnessLabel(lastSleep.wakeDate, today)} · line = ${durationLabel(s.sleepTargetMins)} suggested` : "No sleep data yet"}</span>
        </Link>
        } />
      </section>

      {/* ---------------- how you're doing: rested, recovered, predicted, self-report ---------------- */}
      <section className="ready" aria-labelledby="ready-h" data-reveal aria-busy={modelLoading}>
        <div className="card-head">
          <h2 id="ready-h" className="h2">How you’re doing <span className="h2-accent">today</span></h2>
          <button className="btn btn-ghost btn-sm" onClick={() => setEvidenceOpen(true)}><Icon name="info" size={16} /> How we decide</button>
        </div>
        <div className="ready-grid" data-count={readyTiles}>
          {modelLoading && <div className="tile tile-wait"><span className="adv-spin" aria-hidden /> <span className="small muted">Reading your sleep, recovery and check-ins…</span></div>}
          {rested && (
            <div className="tile" data-tone={condTone(rested)}>
              <div className="tile-head"><span className="tile-label">Rested?</span><Prov kind="measured">Sleep</Prov></div>
              <div className="tile-word">{condLabel(rested, "rested")}</div>
              <span className="tiny muted">{rested.text}</span>
            </div>
          )}
          {recovered && (
            <div className="tile" data-tone={condTone(recovered)}>
              <div className="tile-head"><span className="tile-label">Recovered?</span><Prov kind="measured">Sensor Bio</Prov></div>
              <div className="tile-word">{condLabel(recovered, "recovered")}</div>
              <span className="tiny muted">{recovered.text}</span>
            </div>
          )}
          {predicted != null && prediction && (
            <div className="tile">
              <div className="tile-head"><span className="tile-label">Predicted readiness</span><Prov kind="model">{prediction.label_source === "synthetic" ? "Model · synthetic" : "Model"}</Prov></div>
              <div className="tile-big num">{predicted.toFixed(1)}<small>/10</small></div>
              <span className="tiny muted">{stageText}</span>
              {prediction.drivers && prediction.drivers.length > 0 && (
                <span className="tiny muted">{prediction.drivers.slice(0, 2).map((x) => `${x.label} ${x.effect > 0 ? "+" : "−"}${Math.abs(x.effect).toFixed(1)}`).join(" · ")}</span>
              )}
            </div>
          )}
          <button className="tile tile-btn" onClick={() => setSheet("morning")}>
            <div className="tile-head"><span className="tile-label">You said</span><Prov kind="self">Check-in</Prov></div>
            {d.checkIn ? <div className="tile-big num">{d.checkIn.exerciseReadiness}<small>/10</small></div> : <div className="tile-word">Check in</div>}
            <span className="tiny muted">{d.checkIn ? "Ready to exercise · tap to update" : "30 seconds. Each one teaches the model about you."}</span>
          </button>
        </div>
      </section>

      {cov.withAny === 0 && <p className="small muted" style={{ marginTop: 16 }}>No band data in the last {cov.days} days. Planning still works.</p>}
      <CheckInSheet kind={sheet} onClose={() => setSheet(null)} />
    </div>
  );
}
