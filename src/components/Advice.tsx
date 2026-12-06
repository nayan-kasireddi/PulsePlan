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

/**
 * "Should I do this today?" Fetches the verdict for one activity (cached on the server per day and
 * per set of numbers) and shows why, an easier version if needed, and tonight's bedtime with it.
 */
export function Advice({ req, onUseEasier }: { req: AdviceRequest; onUseEasier?: (intensity: Intensity, durationMins: number) => void }) {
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
              <span className="adv-src">{r.source === "model" ? "Model" : r.source === "check-in" ? "You said" : "Plan"}</span>
              {r.text}
            </li>
          ))}
        </ul>
      )}

      {advice.adjustment && (
        <div className="adv-adjust" data-pop>
          <div>
            <b>{advice.verdict === "no" ? "Instead" : "Easier version"}: {advice.adjustment.intensity} · {durationLabel(advice.adjustment.duration_minutes)}</b>
            <span className="small muted">{advice.adjustment.text}</span>
          </div>
          {onUseEasier && <button className="btn btn-sm" onClick={() => onUseEasier(advice.adjustment!.intensity, advice.adjustment!.duration_minutes)}>Use this</button>}
        </div>
      )}

      {b && (
        <div className="adv-bed" data-pop>
          <Icon name="moon" size={18} />
          <span>Tonight: wind down <b>{clockLabel(b.windDown)}</b>, in bed by <b>{clockLabel(b.inBed)}</b> for {durationLabel(b.asleepMins)} of sleep.</span>
          {b.reason && <span className="adv-bed-why">{b.reason}</span>}
        </div>
      )}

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
