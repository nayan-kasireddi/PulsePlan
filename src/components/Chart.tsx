"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { scaleBand, scaleLinear } from "d3-scale";
import { line as d3line } from "d3-shape";
import { gsap, prefersReducedMotion } from "./motion";
import { formatDate } from "@/lib/time";

export interface Point {
  date: string;
  value: number | null;
  /** optional range for "sleep timing" charts: start/end in minutes relative to midnight */
  lo?: number | null;
  hi?: number | null;
}

/**
 * Single-series time chart (no legend; the title names the series).
 * - Missing days render as an explicit "no data" tick, never as zero.
 * - Lines break across gaps (d3 `defined`), so no misleading continuous line.
 * - Hover/focus crosshair + tooltip; arrow keys move between days.
 * - Optional reference band (previous-7-day personal range) in neutral ivory.
 */
export function TimeChart({
  points,
  kind,
  unit,
  format,
  label,
  band,
  yDomain,
  yTick,
  reference,
}: {
  points: Point[];
  kind: "line" | "bar" | "range";
  unit: string;
  format: (v: number) => string;
  label: string;
  band?: { lo: number; hi: number } | null;
  yDomain?: [number, number];
  yTick?: (v: number) => string;
  reference?: { value: number; label: string } | null;
}) {
  const W = 760;
  const H = 300;
  const m = { t: 28, r: 16, b: 40, l: 52 };
  const ref = useRef<SVGSVGElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);

  const x = useMemo(() => scaleBand<string>().domain(points.map((p) => p.date)).range([m.l, W - m.r]).padding(kind === "bar" ? 0.5 : 0.2), [points, kind]); // eslint-disable-line react-hooks/exhaustive-deps
  const vals = points.flatMap((p) => (kind === "range" ? [p.lo, p.hi] : [p.value])).filter((v): v is number => v != null);
  const domain: [number, number] = yDomain ?? (vals.length ? [kind === "bar" ? 0 : Math.min(...vals, band?.lo ?? Infinity) * 0.92, Math.max(...vals, band?.hi ?? -Infinity, reference?.value ?? -Infinity) * 1.06] : [0, 1]);
  const y = scaleLinear().domain(domain).nice(5).range([H - m.b, m.t]);
  const cx = (d: string) => (x(d) ?? 0) + x.bandwidth() / 2;
  const path = d3line<Point>().defined((p) => p.value != null).x((p) => cx(p.date)).y((p) => y(p.value as number))(points);
  const ticks = y.ticks(5);

  // Animate a data change: line draws, bars grow from baseline.
  const sig = points.map((p) => `${p.date}:${p.value}:${p.lo}:${p.hi}`).join("|");
  useEffect(() => {
    if (!ref.current || prefersReducedMotion()) return;
    const ctx = gsap.context(() => {
      const ln = ref.current!.querySelector<SVGPathElement>(".series-line");
      if (ln) {
        const len = ln.getTotalLength();
        gsap.fromTo(ln, { strokeDasharray: len, strokeDashoffset: len }, { strokeDashoffset: 0, duration: 0.8, ease: "power2.out", clearProps: "strokeDasharray,strokeDashoffset" });
      }
      gsap.from(".series-bar", { scaleY: 0, transformOrigin: "50% 100%", duration: 0.5, stagger: 0.025, ease: "expo.out" });
      gsap.from(".series-dot", { opacity: 0, duration: 0.3, stagger: 0.02, delay: 0.2 });
    }, ref);
    return () => ctx.revert();
  }, [sig]);

  const h = hover != null ? points[hover] : null;
  const tipX = h ? (cx(h.date) / W) * 100 : 0;
  const tipY = h ? ((kind === "range" ? (h.hi != null ? y(h.hi) : H / 2) : h.value != null ? y(h.value) : H / 2) / H) * 100 : 0;

  return (
    <div className="chart-wrap chart" ref={wrap}>
      <svg
        ref={ref}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`${label}. ${points.filter((p) => p.value != null || p.lo != null).length} of ${points.length} days have data. Use the table below for exact values.`}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") setHover((v) => Math.min(points.length - 1, (v ?? -1) + 1));
          if (e.key === "ArrowLeft") setHover((v) => Math.max(0, (v ?? points.length) - 1));
          if (e.key === "Escape") setHover(null);
        }}
        onBlur={() => setHover(null)}
        onPointerLeave={() => setHover(null)}
        onPointerMove={(e) => {
          const r = ref.current!.getBoundingClientRect();
          const px = ((e.clientX - r.left) / r.width) * W;
          let best = 0;
          let bd = Infinity;
          points.forEach((p, i) => {
            const dd = Math.abs(cx(p.date) - px);
            if (dd < bd) { bd = dd; best = i; }
          });
          setHover(best);
        }}
      >
        <g className="axis">
          {ticks.map((t) => (
            <g key={t}>
              <line className="gridline" x1={m.l} x2={W - m.r} y1={y(t)} y2={y(t)} />
              <text x={m.l - 10} y={y(t)} dy="0.32em" textAnchor="end">{yTick ? yTick(t) : t}</text>
            </g>
          ))}
          {points.map((p, i) => (i % 2 === points.length % 2 || points.length <= 8 ? (
            <text key={p.date} x={cx(p.date)} y={H - m.b + 18} textAnchor="middle">{formatDate(p.date, { month: "short", day: "numeric" })}</text>
          ) : null))}
          <text x={m.l - 44} y={10} style={{ fontSize: 11 }}>{unit}</text>
        </g>
        {band && (
          <rect x={m.l} width={W - m.l - m.r} y={y(band.hi)} height={Math.max(1, y(band.lo) - y(band.hi))} fill="rgba(244,236,224,0.06)" stroke="rgba(244,236,224,0.18)" strokeDasharray="3 4" />
        )}
        {reference && (
          <g aria-hidden>
            <line x1={m.l} x2={W - m.r} y1={y(reference.value)} y2={y(reference.value)} stroke="rgba(244,236,224,0.7)" strokeWidth={1.5} strokeDasharray="6 5" />
            <text x={W - m.r} y={y(reference.value) - 6} textAnchor="end" style={{ fontSize: 11, fill: "var(--ivory-2)" }}>{reference.label}</text>
          </g>
        )}
        {h && <line x1={cx(h.date)} x2={cx(h.date)} y1={m.t} y2={H - m.b} stroke="rgba(244,236,224,0.35)" />}
        {/* missing-data markers: hatched stub at baseline, never a zero value */}
        {points.map((p) => (p.value == null && p.lo == null ? (
          <g key={`na-${p.date}`} aria-hidden>
            <line x1={cx(p.date) - 6} x2={cx(p.date) + 6} y1={H - m.b - 4} y2={H - m.b - 4} stroke="rgba(244,236,224,0.45)" strokeWidth={2} strokeDasharray="2 2" />
            <text x={cx(p.date)} y={H - m.b - 10} textAnchor="middle" style={{ fontSize: 9, fill: "var(--ivory-3)" }}>no data</text>
          </g>
        ) : null))}
        {kind === "bar" && points.map((p) => p.value != null && (
          <rect key={p.date} className="series-bar" x={x(p.date)} width={x.bandwidth()} y={y(p.value)} height={Math.max(0, y(domain[0] < 0 ? 0 : y.domain()[0]) - y(p.value))} rx={4} fill={hover != null && points[hover].date === p.date ? "#ff8a45" : "#ff6a13"} />
        ))}
        {kind === "range" && points.map((p) => p.lo != null && p.hi != null && (
          <rect key={p.date} className="series-bar" x={cx(p.date) - Math.min(9, x.bandwidth() / 2)} width={Math.min(18, x.bandwidth())} y={y(p.hi)} height={Math.max(2, y(p.lo) - y(p.hi))} rx={4} fill="#ff6a13" />
        ))}
        {kind === "line" && path && (
          <>
            <path className="series-line" d={path} fill="none" stroke="#ff6a13" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {points.map((p) => p.value != null && (
              <circle key={p.date} className="series-dot" cx={cx(p.date)} cy={y(p.value)} r={hover != null && points[hover].date === p.date ? 6 : 4} fill="#ff6a13" stroke="#151311" strokeWidth={2} />
            ))}
          </>
        )}
      </svg>
      {h && (
        <div className="chart-tip" style={{ left: `${tipX}%`, top: `${tipY}%` }} role="status">
          <div style={{ fontWeight: 700 }}>{formatDate(h.date, { weekday: "short", month: "short", day: "numeric" })}</div>
          {kind === "range"
            ? h.lo != null && h.hi != null ? <div className="num">{format(h.hi)} → {format(h.lo)}</div> : <div>No data recorded</div>
            : h.value != null ? <div className="num">{format(h.value)} {unit}</div> : <div>No data recorded</div>}
        </div>
      )}
    </div>
  );
}
