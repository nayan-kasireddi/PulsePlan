"use client";
import Link from "next/link";
import { useRef } from "react";
import { Icon } from "./Icon";
import { Prov } from "./ui";
import { CountUp } from "./fx";
import { gsap, useGSAP } from "./motion";
import { comparisonShort, freshnessLabel, latest, METRIC_META, type MetricKey } from "@/lib/derive";
import { BASELINE_MIN_OBS, BASELINE_WINDOW_DAYS } from "@/lib/baseline";
import { addDays } from "@/lib/time";
import type { DailyMetrics } from "@/lib/types";

type VitalKey = Extract<MetricKey, "restingHr" | "hrv" | "steps">;

const VITAL: Record<VitalKey, { icon: string; title: string; reference: string }> = {
  restingHr: { icon: "heart", title: "Resting heart rate", reference: "Typical adult resting range: 60–100 bpm" },
  hrv: { icon: "wave", title: "Heart-rate variability", reference: "HRV is very personal, so compare it with your own usual" },
  steps: { icon: "steps", title: "Steps", reference: "A common daily goal is 7,000–10,000 steps" },
};

const fmt = (k: VitalKey, v: number) => (k === "steps" ? Math.round(v).toLocaleString() : Math.round(v).toString());

/** Seven-day sparkline; missing days break the line (never drawn as zero). */
function Spark({ points, lo, hi }: { points: (number | null)[]; lo: number; hi: number }) {
  const W = 120, H = 34, pad = 3;
  const x = (i: number) => pad + (i * (W - pad * 2)) / (points.length - 1);
  const y = (v: number) => H - pad - ((v - lo) / Math.max(1e-6, hi - lo)) * (H - pad * 2);
  const segs: string[] = [];
  let cur = "";
  points.forEach((v, i) => {
    if (v == null) { if (cur) segs.push(cur); cur = ""; return; }
    cur += `${cur ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
  });
  if (cur) segs.push(cur);
  const lastI = points.map((v, i) => (v == null ? -1 : i)).filter((i) => i >= 0).pop();
  return (
    <svg className="spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
      {segs.map((d, i) => <path key={i} d={d} className="spark-line" pathLength={1} />)}
      {lastI != null && <circle cx={x(lastI)} cy={y(points[lastI]!)} r={3.2} className="spark-dot" />}
    </svg>
  );
}

function Vital({ k, metrics, today }: { k: VitalKey; metrics: DailyMetrics[]; today: string }) {
  const m = METRIC_META[k];
  const meta = VITAL[k];
  const l = latest(metrics, k);
  const c = l?.comparison ?? null;
  const end = l?.date ?? today;
  const series = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(end, i - 6);
    const row = metrics.find((r) => r.date === date);
    return (row?.[k] as number | null | undefined) ?? null;
  });
  const vals = [...series.filter((v): v is number => v != null), ...(c ? [c.min, c.max] : [])];
  const lo = vals.length ? Math.min(...vals) : 0;
  const hi = vals.length ? Math.max(...vals) : 1;
  const span = Math.max(1, hi - lo);
  const dLo = lo - span * 0.25, dHi = hi + span * 0.25;
  const pos = (v: number) => `${(((v - dLo) / (dHi - dLo)) * 100).toFixed(1)}%`;
  const priorDays = c?.n ?? 0;

  return (
    <Link href="/trends" className="vital" data-k={k} aria-label={`${meta.title}: ${l ? `${fmt(k, l.value)} ${m.unit}` : "no data"}${c ? `, your usual is ${fmt(k, c.mean)}` : ""}. Open trends.`}>
      <div className="vital-head">
        <span className="vital-icon"><Icon name={meta.icon} size={20} /></span>
        <span className="vital-title">{m.short}</span>
        <Prov kind="measured" />
      </div>
      {l ? (
        <>
          <div className="vital-nums">
            <div className="vital-now">
              <span className="vital-cap">Latest</span>
              <span className="vital-big num"><CountUp value={l.value} format={(v) => fmt(k, v)} /><small>{k === "steps" ? "" : m.unit}</small></span>
            </div>
            <div className="vital-usual">
              <span className="vital-cap">Your usual</span>
              {c ? <span className="vital-avg num">{fmt(k, c.mean)}<small>{k === "steps" ? "" : m.unit}</small></span> : <span className="vital-avg muted">—</span>}
              <span className="vital-cap-2">{c ? `avg of ${priorDays} days` : `needs ${BASELINE_MIN_OBS} of ${BASELINE_WINDOW_DAYS} days`}</span>
            </div>
          </div>
          {c ? (
            <div className="gauge" aria-hidden>
              <span className="gauge-band" style={{ left: pos(c.min), width: `calc(${pos(c.max)} - ${pos(c.min)})` }} />
              <span className="gauge-avg" style={{ left: pos(c.mean) }}><em>avg</em></span>
              <span className="gauge-dot" data-pos={c.position} style={{ left: pos(l.value) }} />
            </div>
          ) : null}
          <div className="vital-foot">
            <span className="vital-pill" data-pos={c?.position ?? "none"}>{comparisonShort(c) ?? "Building your usual"}</span>
            <Spark points={series} lo={dLo} hi={dHi} />
          </div>
          <span className="vital-ref">{freshnessLabel(l.date, today)} · {meta.reference}</span>
        </>
      ) : (
        <>
          <div className="vital-big muted">—</div>
          <span className="vital-ref">No data yet · {meta.reference}</span>
        </>
      )}
    </Link>
  );
}

export function Vitals({ metrics, today, lead }: { metrics: DailyMetrics[]; today: string; lead?: React.ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.from(".gauge-dot", { left: "50%", scale: 0, duration: 1.4, ease: "elastic.out(1, 0.55)", delay: 0.6, stagger: 0.12 });
      gsap.from(".gauge-band", { scaleX: 0, transformOrigin: "0 50%", duration: 1, ease: "expo.out", delay: 0.4, stagger: 0.12 });
      gsap.fromTo(".spark-line", { strokeDasharray: 1, strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 1.4, ease: "power2.inOut", delay: 0.5, stagger: 0.1 });
      gsap.from(".spark-dot", { scale: 0, transformOrigin: "50% 50%", duration: 0.6, ease: "back.out(3)", delay: 1.6, stagger: 0.1 });
    });
    return () => mm.revert();
  }, { scope: root });
  return (
    <div className="vitals" ref={root}>
      {lead}
      {(["restingHr", "hrv", "steps"] as const).map((k) => <Vital key={k} k={k} metrics={metrics} today={today} />)}
    </div>
  );
}
