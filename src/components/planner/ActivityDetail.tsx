"use client";
import type { DailyMetrics, FlexibleActivity, PlanChange, PlanResult, ScheduledBlock, SleepSession, UserSettings } from "@/lib/types";
import { ACTIVITIES } from "@/lib/activities";
import { ActivityImage, Drawer, Prov } from "../ui";
import { Icon } from "../Icon";
import { addDays, clockLabel, durationLabel } from "@/lib/time";
import { variantOf } from "@/lib/scheduler";
import { comparisonShort, latest } from "@/lib/derive";
import { Advice } from "../Advice";

/** Average minutes asleep over measured main sleeps in the last 7 nights (null if none). */
function recentAvgSleep(sleep: SleepSession[], today: string): { avg: number; n: number } | null {
  const from = addDays(today, -6);
  const mins = sleep.filter((s) => s.isMainSleep && s.wakeDate >= from && s.wakeDate <= today && s.asleepMins != null).map((s) => s.asleepMins!);
  return mins.length ? { avg: mins.reduce((a, b) => a + b, 0) / mins.length, n: mins.length } : null;
}

export function ActivityDetail({
  activity,
  block,
  plan,
  change,
  metrics,
  sleep,
  settings,
  today,
  onClose,
  onEdit,
}: {
  activity: FlexibleActivity | null;
  block: ScheduledBlock | null;
  plan: PlanResult | null;
  change: PlanChange | null;
  metrics: DailyMetrics[];
  sleep: SleepSession[];
  settings: UserSettings;
  today: string;
  onClose: () => void;
  onEdit: () => void;
}) {
  if (!activity) return <Drawer open={false} onClose={onClose} title="">{null}</Drawer>;
  const meta = ACTIVITIES[activity.kind];
  const v = variantOf(activity, block?.variantId);
  const rec = latest(metrics, "recoveryScore");
  const hrv = latest(metrics, "hrv");
  const avgSleep = recentAvgSleep(sleep, today);
  const why = change?.explanation ?? (block ? "You placed it here. It doesn’t clash with anything and stays clear of your wind-down." : "No time yet. Add the suggestion on the Plan page.");

  const body = [
    { label: "Recovery", value: rec ? `${Math.round(rec.value)}` : "—", unit: rec ? "/100" : "", note: rec ? comparisonShort(rec.comparison) ?? "No usual yet" : "No data" },
    { label: "HRV", value: hrv ? `${Math.round(hrv.value)}` : "—", unit: hrv ? "ms" : "", note: hrv ? comparisonShort(hrv.comparison) ?? "No usual yet" : "No data" },
    { label: "Sleep / night", value: avgSleep ? durationLabel(Math.round(avgSleep.avg / 5) * 5) : "—", unit: "", note: avgSleep ? `Suggested ${durationLabel(settings.sleepTargetMins)}` : "No data" },
  ];

  return (
    <Drawer open onClose={onClose} labelledBy="ad-title" title={<div><div className="ad-kind">{meta.label}</div><h2 id="ad-title" className="h2" style={{ marginTop: 4 }}>{activity.title}</h2></div>}>
      <div className="ad">
        <ActivityImage name={meta.image} alt={meta.alt} ratio="16 / 7" priority />

        <div className="ad-stats">
          <div><span>Time</span><b className="num">{block ? clockLabel(block.start) : "—"}</b></div>
          <div><span>Length</span><b className="num">{durationLabel(v.durationMins)}</b></div>
          <div><span>Ends</span><b className="num">{block ? clockLabel(block.end) : "—"}</b></div>
        </div>

        <section className="ad-why">
          <h3 className="ad-h">Why this time <Prov kind="plan" /></h3>
          <p>{why}</p>
        </section>

        <section>
          <h3 className="ad-h">Your body lately <Prov kind="measured" /></h3>
          <div className="ad-body">
            {body.map((x) => (
              <div key={x.label}>
                <span className="ad-cap">{x.label}</span>
                <b className="num">{x.value}<small>{x.unit}</small></b>
                <span className="ad-note">{x.note}</span>
              </div>
            ))}
          </div>
          <p className="ad-foot">Recent measurements only, not a safety check.</p>
        </section>

        <section aria-labelledby="adv-h">
          <h3 id="adv-h" className="ad-h">Should you do it today? <Prov kind="model">Your data</Prov></h3>
          <Advice req={{ title: activity.title, kind: activity.kind, intensity: v.intensity, durationMins: v.durationMins, start: block?.start ?? null, activityId: activity.id }} />
        </section>

        {plan && (
          <section className="ad-tonight">
            <span><Icon name="moon" size={18} /> Wind down <b>{clockLabel(plan.windDownStart)}</b></span>
            <span><Icon name="clock" size={18} /> In bed <b>{clockLabel(plan.inBedTarget)}</b></span>
          </section>
        )}

        <div className="row">
          <button className="btn btn-primary" onClick={onEdit}><Icon name="edit" size={18} /> Edit activity</button>
          <span className="small muted">Log it in tonight’s check-in.</span>
        </div>
      </div>
    </Drawer>
  );
}
