"use client";
import { useCallback, useEffect, useState } from "react";
import type { ActivityAdvice, ActivityKind, Condition, Intensity } from "@/lib/types";
import { clockLabel, durationLabel } from "@/lib/time";
import { Icon } from "./Icon";

export interface AdviceRequest {
  title: string;
  kind: ActivityKind;
  intensity: Intensity;
  durationMins: number;
  start: number | null;
  activityId?: string;
}

const VERDICT = {
  yes: { icon: "check", cls: "adv-yes" },
  caution: { icon: "info", cls: "adv-caution" },
  no: { icon: "close", cls: "adv-no" },
} as const;

const COND_LABEL: Record<string, string> = {
  rested: "Rested",
  recovered: "Recovered",
  somewhat: "Partly",
  not_rested: "Not rested",
  not_recovered: "Not recovered",
  unknown: "No data",
};
export const condTone = (c: Condition) => (c.status === "rested" || c.status === "recovered" ? "good" : c.status === "somewhat" ? "warn" : c.status === "unknown" ? "neutral" : "bad");
export const condLabel = (c: Condition, what: "rested" | "recovered") => (c.status === "somewhat" ? (what === "rested" ? "Partly rested" : "Partly recovered") : COND_LABEL[c.status]);

export function ConditionChip({ what, c }: { what: "rested" | "recovered"; c: Condition }) {
  return (
    <div className="adv-cond" data-tone={condTone(c)}>
      <span className="adv-cond-cap">{what === "rested" ? "Rested?" : "Recovered?"}</span>
      <b>{condLabel(c, what)}</b>
      <span className="adv-cond-txt">{c.text}</span>
    </div>
  );
}

/** What this activity changes about tonight: bedtime before vs after, extra sleep, and why. */
function RecoveryPlan({ b, title, notAdvised }: { b: NonNullable<ActivityAdvice["bedtime"]>; title: string; notAdvised: boolean }) {
  const earlier = Math.round(((b.baseInBed - b.inBed) % 1440 + 1440) % 1440);
  const moved = b.extraMins > 0 && earlier > 0 && earlier < 240;
  return (
    <div className="adv-plan" data-pop>
      <span className="adv-plan-cap">{notAdvised ? "If you still do it, your recovery plan" : "Your recovery plan if you do this"}</span>
      <ul>
        <li>
          <Icon name="moon" size={18} />
          {moved ? (
            <span>In bed by <b>{clockLabel(b.inBed)}</b> tonight: <b>{durationLabel(earlier)} earlier</b> than without {title.toLowerCase()} ({clockLabel(b.baseInBed)}).</span>
          ) : (
            <span>In bed by <b>{clockLabel(b.inBed)}</b> tonight, same as usual: this doesn’t need extra recovery sleep.</span>
          )}
        </li>
        <li>
          <Icon name="clock" size={18} />
          <span><b>{durationLabel(b.asleepMins)}</b> of sleep{moved ? <> instead of {durationLabel(b.baseAsleepMins)}, so your body can repair and refuel.</> : "."}</span>
        </li>
        <li>
          <Icon name="sun" size={18} />
          <span>Wind down from <b>{clockLabel(b.windDown)}</b>. Tomorrow’s morning check-in tells us if you’ve recovered before your next hard session.</span>
        </li>
      </ul>
      {b.reason && <span className="adv-plan-why">Why: {b.reason}</span>}
    </div>
  );
}

/**
 * "Should I do this today?" Fetches the verdict for one activity (cached on the server per day and
 * per set of numbers) and shows why, an easier version if needed, and tonight's bedtime with it.
 */
export function Advice({ req, onUseEasier, onVerdict }: { req: AdviceRequest; onUseEasier?: (intensity: Intensity, durationMins: number) => void; onVerdict?: (v: ActivityAdvice["verdict"]) => void }) {
  const [advice, setAdvice] = useState<ActivityAdvice | null>(null);
  const [busy, setBusy] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const reqKey = JSON.stringify(req); // refetch only when the activity actually changes
  const run = useCallback(async (refresh = false) => {
    setBusy(true); setErr(null);
    try {
      const res = await fetch("/api/advise", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...JSON.parse(reqKey), refresh }), cache: "no-store" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((body as { error?: string }).error || `Request failed (${res.status})`);
      setAdvice((body as { advice: ActivityAdvice }).advice);
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy(false);
  }, [reqKey]);

  useEffect(() => { run(); }, [run]);
  const verdict = advice?.status === "available" ? advice.verdict : null;
  useEffect(() => { onVerdict?.(verdict); }, [verdict, onVerdict]);

  if (busy && !advice) {
    return (
      <div className="adv adv-loading" aria-busy="true" role="status">
        <span className="adv-spin" aria-hidden /> Checking your sleep, recovery and readiness…
      </div>
    );
  }
  if (err || !advice || advice.status !== "available" || !advice.verdict) {
    return (
      <div className="adv" role="status">
        <p className="small">{err ?? advice?.message ?? "Couldn’t get advice right now."}</p>
        <button className="btn btn-sm btn-ghost" onClick={() => run(true)} disabled={busy} style={{ marginTop: 6 }}>{busy ? "Trying…" : "Try again"}</button>
      </div>
    );
  }

  const v = VERDICT[advice.verdict];
  const others = advice.reasons.filter((r) => r.source !== "band");
  const b = advice.bedtime;
  return (
    <div className="adv" aria-live="polite">
      <div className={`adv-verdict ${v.cls}`} data-pop>
        <span className="adv-ic"><Icon name={v.icon} size={20} /></span>
        <b>{advice.label}</b>
        <span className="adv-sub">Should you do it today?</span>
      </div>

      {(advice.rested || advice.recovered) && (
        <div className="adv-conds" data-pop>
          {advice.rested && <ConditionChip what="rested" c={advice.rested} />}
          {advice.recovered && <ConditionChip what="recovered" c={advice.recovered} />}
        </div>
      )}

      {others.length > 0 && (
        <ul className="adv-reasons" data-pop>
          {others.map((r) => (
            <li key={r.text} data-tone={r.tone}>
              <span className="adv-src">{r.source === "model" ? "Model" : r.source === "check-in" ? "Check-in" : r.text.includes("wind-down") ? "Timing" : "Length"}</span>
              {r.text}
            </li>
          ))}
        </ul>
      )}

      {advice.adjustment && (
        <div className="adv-adjust" data-pop>
          <div>
            <b>{advice.verdict === "no" ? "Do this instead" : "Easier version"}: {advice.adjustment.intensity} · {durationLabel(advice.adjustment.duration_minutes)}</b>
            <span className="small muted">{advice.adjustment.text}</span>
          </div>
          {onUseEasier && <button className="btn btn-sm" onClick={() => onUseEasier(advice.adjustment!.intensity, advice.adjustment!.duration_minutes)}>Use this</button>}
        </div>
      )}

      {b && <RecoveryPlan b={b} title={req.title} notAdvised={advice.verdict === "no"} />}

      {advice.explanation && (
        <div className="adv-ai" data-pop>
          <span className="adv-ai-cap"><Icon name="pulse" size={14} /> In plain words · written by AI{advice.model ? ` (${advice.model})` : ""}</span>
          <p>{advice.explanation}</p>
        </div>
      )}
      <p className="ad-foot">The verdict comes from fixed rules on your numbers; the AI only explains it. {advice.disclaimer}</p>
    </div>
  );
}
