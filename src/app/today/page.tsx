"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useApp } from "@/components/AppState";
import { Icon } from "@/components/Icon";
import { Prov } from "@/components/ui";
import { CountUp, useFloat } from "@/components/fx";
import { gsap, useGSAP } from "@/components/motion";
import { CheckInSheet, dueCheckIn, type CheckInKind } from "@/components/CheckIns";
import { QuickAdd } from "@/components/QuickAdd";
import { useReadinessModel } from "@/components/useModel";
import { comparisonShort, comparisonText, coverage, freshnessLabel, lastMainSleep, latest, METRIC_META, type MetricKey } from "@/lib/derive";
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

export default function TodayPage() {
  const { data, setEvidenceOpen } = useApp();
  const root = useRef<HTMLDivElement>(null);
  const band = useRef<HTMLDivElement>(null);
  const [sheet, setSheet] = useState<CheckInKind | null>(null);
  const { prediction } = useReadinessModel(data!.date);
  const now = useNow();
  useFloat(band, 12);
  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.from("[data-reveal]", { opacity: 0, y: 26, duration: 0.8, stagger: 0.08, ease: "expo.out", clearProps: "opacity,transform" });
      gsap.from(".hero-title .w", { yPercent: 110, duration: 0.9, stagger: 0.06, ease: "expo.out" });
      gsap.from(".bars i", { scaleY: 0, transformOrigin: "50% 100%", duration: 0.9, stagger: 0.05, ease: "expo.out", delay: 0.4 });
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
  const rec = latest(d.metrics, "recoveryScore");
  const tiles: MetricKey[] = ["restingHr", "hrv", "steps"];

  return (
    <div ref={root} className="today">
      {/* ---------------- hero ---------------- */}
      <section className="hero card" data-reveal aria-labelledby="hero-h">
        <div className="hero-copy">
          <p className="eyebrow">{formatDate(today, { weekday: "long", month: "long", day: "numeric" })}</p>
          <h1 id="hero-h" className="hero-title">
            <span className="mask"><span className="w">{greeting}.</span></span>
          </h1>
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
                <ul>
                  {s.sleepMode === "manual" ? <li>You set {durationLabel(s.sleepTargetMins)} of sleep yourself (Settings).</li> : sug.basis.map((b) => <li key={b.text}>{b.text}</li>)}
                  <li>So: {durationLabel(s.sleepTargetMins)} asleep + {s.fallAsleepMins} min to settle before your {clockLabel(doc.wakeTomorrow)} wake-up.</li>
                </ul>
              </details>
            </div>
          </div>
        </div>
        <div className="hero-art" aria-hidden>
          <div className="halo" />
          <div className="orbit"><i /><i /><i /></div>
          <div ref={band} className="band">
            <img src="/images/brand/band.webp" alt="" width={404} height={618} fetchPriority="high" />
          </div>
          <span className="band-chip">{isSynthetic ? <Prov kind="synthetic">Demo data</Prov> : <Prov kind="measured">Synced from your band</Prov>}</span>
        </div>
      </section>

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
          <Link href="/planner?run=1" className="btn btn-sm"><Icon name="planner" size={16} /> Plan my day</Link>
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
      <section className="bento" aria-label="Your body" data-reveal>
        <Link href="/trends" className="tile tile-sleep">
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
        {tiles.map((k) => {
          const l = latest(d.metrics, k);
          const m = METRIC_META[k];
          return (
            <Link href="/trends" key={k} className="tile">
              <div className="tile-head"><span className="tile-label">{m.short}</span><Prov kind="measured" /></div>
              {l ? (
                <>
                  <div className="tile-big num"><CountUp value={l.value} format={(v) => (k === "steps" ? Math.round(v).toLocaleString() : v.toFixed(m.decimals))} /><small>{k === "steps" ? "" : m.unit}</small></div>
                  <span className="tiny" title={comparisonText(l.comparison, m.unit, m.decimals) ?? undefined}>{comparisonShort(l.comparison) ?? <span className="muted">Building your baseline</span>}</span>
                  <span className="tiny muted">{freshnessLabel(l.date, today)}</span>
                </>
              ) : <><div className="tile-big muted">—</div><span className="tiny muted">No data yet</span></>}
            </Link>
          );
        })}
      </section>

      {/* ---------------- readiness: three separate views ---------------- */}
      <section className="ready" aria-labelledby="ready-h" data-reveal>
        <div className="card-head">
          <h2 id="ready-h" className="h2">Readiness</h2>
          <button className="btn btn-ghost btn-sm" onClick={() => setEvidenceOpen(true)}><Icon name="info" size={16} /> Three views, never combined</button>
        </div>
        <div className="ready-grid">
          <div className="tile">
            <div className="tile-head"><span className="tile-label">Recovery</span><Prov kind="measured">Sensor Bio</Prov></div>
            {rec ? <div className="tile-big num"><CountUp value={rec.value} /><small>/100</small></div> : <div className="tile-big muted">—</div>}
            <span className="tiny muted">{rec ? freshnessLabel(rec.date, today) : "Not available yet"}</span>
          </div>
          <div className="tile">
            <div className="tile-head"><span className="tile-label">Predicted</span><Prov kind="model">Model</Prov></div>
            {prediction?.status === "available" && prediction.predicted_readiness != null ? (
              <><div className="tile-big num">{prediction.predicted_readiness.toFixed(1)}<small>/10</small></div><span className="tiny muted">{prediction.is_fixture ? "Synthetic fixture" : prediction.model_version}</span></>
            ) : <><div className="tile-big soon">Soon</div><span className="tiny muted">Model coming soon</span></>}
          </div>
          <button className="tile tile-btn" onClick={() => setSheet("morning")}>
            <div className="tile-head"><span className="tile-label">You said</span><Prov kind="self">Check-in</Prov></div>
            {d.checkIn ? <div className="tile-big num">{d.checkIn.exerciseReadiness}<small>/10</small></div> : <div className="tile-big soon">?</div>}
            <span className="tiny muted">{d.checkIn ? "Tap to update" : "Tap to check in"}</span>
          </button>
        </div>
      </section>

      {cov.withAny === 0 && <p className="small muted" style={{ marginTop: 16 }}>No band data in the last {cov.days} days. Planning still works.</p>}
      <CheckInSheet kind={sheet} onClose={() => setSheet(null)} />
    </div>
  );
}
