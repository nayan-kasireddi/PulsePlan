"use client";
import type { DailyMetrics, FlexibleActivity, PlanChange, PlanResult, ScheduledBlock, SleepSession, UserSettings } from "@/lib/types";
import { ACTIVITIES } from "@/lib/activities";
import { ActivityImage, Drawer, Prov } from "../ui";
import { clockLabel, durationLabel } from "@/lib/time";
import { consequenceFor, variantOf } from "@/lib/scheduler";
import { comparisonText, latest, METRIC_META } from "@/lib/derive";
import { estimateSleepShortfall } from "@/lib/sleep";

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
  onSwitchVariant,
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
  onSwitchVariant: (variantId: string) => void;
  onEdit: () => void;
}) {
  const open = Boolean(activity);
  if (!activity) return <Drawer open={false} onClose={onClose} title="">{null}</Drawer>;
  const meta = ACTIVITIES[activity.kind];
  const v = variantOf(activity, block?.variantId);
  const rec = latest(metrics, "recoveryScore");
  const hrv = latest(metrics, "hrv");
  const short = estimateSleepShortfall(sleep, settings.sleepTargetMins, today, 7);
  const consequence = block && plan ? consequenceFor(block, plan) : null;
  const recEnd = block ? block.end + activity.recoveryMins : null;

  return (
    <Drawer open={open} onClose={onClose} labelledBy="ad-title" title={<div><div className="small muted">{meta.label}</div><h2 id="ad-title" className="h2" style={{ marginTop: 4 }}>{activity.title}</h2></div>}>
      <ActivityImage name={meta.image} alt={meta.alt} priority />
      <p className="tiny muted" style={{ marginTop: 6 }}>Illustrative photo, not a participant.</p>

      <dl style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, margin: "20px 0 0" }}>
        <div><dt className="label">Planned</dt><dd className="bigtime" style={{ margin: "4px 0 0", fontSize: "1.9rem" }}>{block ? clockLabel(block.start) : "Not placed"}</dd></div>
        <div><dt className="label">Duration</dt><dd className="bigtime" style={{ margin: "4px 0 0", fontSize: "1.9rem" }}>{durationLabel(v.durationMins)}</dd></div>
      </dl>
      {activity.recoveryMins > 0 && recEnd != null && (
        <p className="small muted" style={{ marginTop: 8 }}>Followed by your {activity.recoveryMins}-minute recovery block, until {clockLabel(recEnd)}.</p>
      )}

      <section style={{ marginTop: 24 }}>
        <h3 className="h3">Version</h3>
        <div className="seg" role="group" aria-label="Choose version" style={{ marginTop: 8 }}>
          {activity.variants.map((x) => (
            <button key={x.id} type="button" aria-pressed={x.id === v.id} onClick={() => onSwitchVariant(x.id)}>
              {x.label} · {durationLabel(x.durationMins)}
            </button>
          ))}
        </div>
        {activity.variants.length === 1 && <p className="hint" style={{ marginTop: 6 }}>No alternatives set up. Add one in the editor to give the planner a fallback.</p>}
      </section>

      <section style={{ marginTop: 24 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><h3 className="h3">Why it fits here</h3><Prov kind="plan" /></div>
        <p className="small" style={{ marginTop: 8, color: "var(--ivory-2)" }}>
          {change?.explanation ?? (block ? `You placed this at ${clockLabel(block.start)}. It does not overlap fixed events, buffers, your wind-down block or your sleep opportunity.` : "It is not on the timeline yet. Run the planner to find a slot.")}
        </p>
        {consequence && <p className="small" style={{ marginTop: 8, color: "var(--ivory)" }}>{consequence}</p>}
      </section>

      <section style={{ marginTop: 24 }}>
        <h3 className="h3">Measured context</h3>
        <ul style={{ listStyle: "none", padding: 0, margin: "8px 0 0", display: "grid", gap: 10 }}>
          {[{ k: "recoveryScore" as const, r: rec }, { k: "hrv" as const, r: hrv }].map(({ k, r }) => (
            <li key={k} className="small">
              <Prov kind="measured">{METRIC_META[k].short}</Prov>{" "}
              {r ? (
                <>
                  <strong className="num">{Math.round(r.value)}{METRIC_META[k].unit.startsWith("/") ? "" : ` ${METRIC_META[k].unit}`}</strong> <span className="muted">on {r.date}.</span>{" "}
                  <span className="muted">{comparisonText(r.comparison, METRIC_META[k].unit) ?? "Not enough recent history for a personal comparison."}</span>
                </>
              ) : (
                <span className="muted">Not available.</span>
              )}
            </li>
          ))}
          <li className="small">
            <Prov kind="compare">Sleep vs your target</Prov>{" "}
            {short.totalShortfallMins != null ? (
              <span className="muted">Estimated {durationLabel(short.totalShortfallMins)} below the {durationLabel(settings.sleepTargetMins)} sleep we suggest across {short.nightsWithData} measured nights this week{short.nightsMissing ? ` (${short.nightsMissing} nights without data not counted)` : ""}. An estimate, not a measure of biological sleep debt.</span>
            ) : (
              <span className="muted">No sleep data this week.</span>
            )}
          </li>
        </ul>
        <p className="hint" style={{ marginTop: 10 }}>These numbers describe recent measurements. They do not establish whether this session is safe or how you will recover.</p>
      </section>

      <section style={{ marginTop: 24 }}>
        <h3 className="h3">Next steps</h3>
        <ul className="small" style={{ margin: "8px 0 0", paddingLeft: 18, color: "var(--ivory-2)", display: "grid", gap: 6 }}>
          {plan && <li>Wind-down starts at {clockLabel(plan.windDownStart)}; in-bed target {clockLabel(plan.inBedTarget)}.</li>}
          {v.intensity === "vigorous" && settings.vigorousClearanceMins > 0 && <li>Your preference keeps vigorous sessions at least {settings.vigorousClearanceMins} minutes clear of wind-down.</li>}
          {activity.variants.length > 1 && <li>If it stops fitting, the planner will offer your {activity.variants.slice(1).map((x) => `“${x.label}”`).join(" or ")} first.</li>}
          <li>After today, log whether it happened in the evening check-out.</li>
        </ul>
      </section>

      <div className="row" style={{ marginTop: 28 }}>
        <button className="btn" onClick={onEdit}>Edit activity</button>
      </div>
    </Drawer>
  );
}
