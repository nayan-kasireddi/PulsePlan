"use client";
import { useMemo, useState } from "react";
import { useApp } from "@/components/AppState";
import { TimeChart, type Point } from "@/components/Chart";
import { Prov } from "@/components/ui";
import { addDays, clockLabel, durationLabel, formatDate, withOffset } from "@/lib/time";
import { METRIC_META, type MetricKey } from "@/lib/derive";
import { personalComparison, BASELINE_MIN_OBS, BASELINE_WINDOW_DAYS } from "@/lib/baseline";

type View = "sleepDuration" | "sleepTiming" | "restingHr" | "hrv" | "steps" | "recoveryScore" | "sleepScore" | "activityScore";

const VIEWS: { key: View; label: string }[] = [
  { key: "sleepDuration", label: "Sleep duration" },
  { key: "sleepTiming", label: "Sleep timing" },
  { key: "restingHr", label: "Resting HR" },
  { key: "hrv", label: "HRV" },
  { key: "steps", label: "Steps" },
  { key: "recoveryScore", label: "Recovery score" },
  { key: "sleepScore", label: "Sleep score" },
  { key: "activityScore", label: "Activity score" },
];

export default function TrendsPage() {
  const { data } = useApp();
  const d = data!;
  const [picked, setView] = useState<View>("sleepDuration");
  const [table, setTable] = useState(false);
  const dates = useMemo(() => Array.from({ length: 14 }, (_, i) => addDays(d.date, -13 + i)), [d.date]);
  // Only offer band metrics that have at least one value in these two weeks (e.g. no
  // recovery / sleep / activity score tabs when the band never reported them). Sleep stays.
  const views = useMemo(() => VIEWS.filter((v) => {
    if (v.key === "sleepDuration" || v.key === "sleepTiming") return true;
    return dates.some((date) => typeof d.metrics.find((x) => x.date === date)?.[v.key as MetricKey] === "number");
  }), [d.metrics, dates]);
  const view: View = views.some((v) => v.key === picked) ? picked : "sleepDuration";

  const main = (date: string) => d.sleep.find((s) => s.isMainSleep && s.wakeDate === date) ?? null;

  let points: Point[] = [];
  let unit = "";
  let fmt = (v: number) => String(Math.round(v));
  let kind: "line" | "bar" | "range" = "line";
  let title = "";
  let definition = "";
  let yTick: ((v: number) => string) | undefined;
  let yDomain: [number, number] | undefined;
  let reference: { value: number; label: string } | null = null;

  if (view === "sleepDuration") {
    points = dates.map((date) => ({ date, value: main(date)?.asleepMins != null ? main(date)!.asleepMins! / 60 : null }));
    unit = "hours";
    fmt = (v) => durationLabel(v * 60);
    kind = "bar";
    title = "Time asleep";
    definition = `Light + deep + REM sleep. Dashed line: ${durationLabel(d.settings.sleepTargetMins)} ${d.settings.sleepMode === "manual" ? "(your setting)" : "suggested"}.`;
    reference = { value: d.settings.sleepTargetMins / 60, label: d.settings.sleepMode === "manual" ? "your setting" : "suggested" };
  } else if (view === "sleepTiming") {
    // Minutes relative to midnight of the wake date: bedtime is negative (previous evening).
    points = dates.map((date) => {
      const s = main(date);
      if (!s) return { date, value: null, lo: null, hi: null };
      const a = withOffset(s.inBedStart, s.tzOffsetMins);
      const b = withOffset(s.wakeTime ?? s.inBedEnd, s.tzOffsetMins);
      const lo = a.date === date ? a.minutes : a.minutes - 1440;
      const hi = b.date === date ? b.minutes : b.minutes + 1440;
      // y = −t so later times sit lower; the top of the bar (hi) is bedtime.
      return { date, value: 1, lo: -hi, hi: -lo };
    });
    // Plot inverted so later times are lower, like a calendar.
    unit = "time";
    kind = "range";
    fmt = (v) => clockLabel(-v);
    yTick = (v) => clockLabel(-v).replace(":00", "");
    yDomain = [-12 * 60, 4 * 60];
    title = "Sleep timing: in bed → wake";
    definition = "Each bar runs from getting into bed (top) to waking (bottom), in the time zone the device recorded.";
  } else {
    const k = view as MetricKey;
    const mm = METRIC_META[k];
    points = dates.map((date) => ({ date, value: (d.metrics.find((x) => x.date === date)?.[k] as number | null | undefined) ?? null }));
    unit = mm.unit.replace("/", "of ");
    fmt = (v) => (k === "steps" ? Math.round(v).toLocaleString() : v.toFixed(mm.decimals));
    kind = k === "steps" ? "bar" : "line";
    title = mm.label;
    definition = mm.definition;
    if (k.endsWith("Score")) yDomain = [0, 100];
  }

  const series = points.map((p) => ({ date: p.date, value: view === "sleepTiming" ? null : p.value }));
  const last = [...points].reverse().find((p) => p.value != null && view !== "sleepTiming");
  const cmp = last ? personalComparison(series, last.date) : null;
  const band = cmp && view !== "sleepTiming" ? { lo: cmp.min, hi: cmp.max } : null;
  const withData = points.filter((p) => (view === "sleepTiming" ? p.lo != null : p.value != null)).length;

  return (
    <div>
      <h1 className="h1">Trends</h1>
      <p className="muted small" style={{ marginTop: 8 }}>{formatDate(dates[0], { month: "short", day: "numeric" })} – {formatDate(d.date, { month: "short", day: "numeric" })} · {d.profileName ?? d.profile.label}</p>
      <p className="lede">Your last two weeks. Gaps mean no data that day.</p>

      <div className="seg" role="group" aria-label="Metric" style={{ marginTop: 28 }}>
        {views.map((v) => <button key={v.key} aria-pressed={view === v.key} onClick={() => setView(v.key)}>{v.label}</button>)}
      </div>

      <section className="section" style={{ marginTop: 28 }} aria-labelledby="chart-title">
        <div className="section-head">
          <div>
            <h2 id="chart-title" className="h2">{title}</h2>
            <p className="small muted" style={{ marginTop: 6, maxWidth: "70ch" }}>{definition}</p>
          </div>
          {d.profile.source === "synthetic_demo" ? <Prov kind="synthetic">Synthetic demo data</Prov> : <Prov kind="measured">Measured · Sensor Bio</Prov>}
        </div>
        {withData === 0 ? (
          <div className="panel" style={{ padding: 40 }}><p className="h3">No data for this metric in the last 14 days</p><p className="small muted" style={{ marginTop: 6 }}>It may not be reported for this profile, or the device was not worn.</p></div>
        ) : (
          <TimeChart points={points} kind={kind} unit={unit} format={fmt} label={title} band={band} yDomain={yDomain} yTick={yTick} reference={reference} />
        )}
        <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap", marginTop: 12 }}>
          <span className="small muted">{withData} of 14 days have data.</span>
          {band && <span className="small muted" title={`Range over the ${cmp!.n} measured days before ${last!.date} (previous ${BASELINE_WINDOW_DAYS} days, needs ${BASELINE_MIN_OBS}+ days, that day excluded).`}><Prov kind="compare">Shaded band</Prov> = your usual range</span>}
          <button className="btn btn-sm" onClick={() => setTable((t) => !t)} aria-expanded={table}>{table ? "Hide" : "Show"} data table</button>
        </div>
        {table && (
          <div style={{ overflowX: "auto", marginTop: 16 }}>
            <table className="data-table">
              <caption className="sr-only">{title} by day</caption>
              <thead><tr><th scope="col">Date</th><th scope="col">{view === "sleepTiming" ? "In bed → wake" : `Value (${unit})`}</th></tr></thead>
              <tbody>
                {points.map((p) => (
                  <tr key={p.date}>
                    <td>{formatDate(p.date, { weekday: "short", month: "short", day: "numeric" })}</td>
                    <td>{view === "sleepTiming" ? (p.lo != null && p.hi != null ? `${fmt(p.hi)} → ${fmt(p.lo)}` : "No data") : p.value != null ? fmt(p.value) : "No data"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
