"use client";
import { useCallback, useEffect, useState } from "react";
import type { ActivityAdvice, ActivityKind, Condition, ConditionDetails, Intensity } from "@/lib/types";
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

/** Rested? / Recovered? as a few labelled numbers and one plain sentence (Home). */
export function ConditionTile({ what, c, details, source }: { what: "rested" | "recovered"; c: Condition; details?: ConditionDetails; source: React.ReactNode }) {
  const d = details?.[what];
  const meaning = what === "recovered" ? details?.recovered.meaning : null;
  return (
    <div className="tile cond-tile" data-tone={condTone(c)}>
      <div className="tile-head"><span className="tile-label">{what === "rested" ? "Rested?" : "Recovered?"}</span>{source}</div>
      <div className="tile-word">{condLabel(c, what)}</div>
      {d && d.facts.length > 0 ? (
        <dl className="cond-facts">
          {d.facts.map((f) => (
            <div key={f.label} className="cond-fact" data-tone={f.tone}>
              <dt>{f.label}</dt>
              <dd>
                <b className="num">{f.value}</b>
                {f.meter != null && <span className="cond-meter" aria-hidden><i style={{ width: `${Math.round(f.meter * 100)}%` }} /></span>}
                {f.detail && <span className="cond-detail">{f.detail}</span>}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <span className="tiny muted">{c.text}</span>
      )}
      {meaning && <p className="cond-meaning">{meaning}</p>}
      {d?.note && <span className="tiny muted">{d.note}</span>}
    </div>
  );
}

type Reason = ActivityAdvice["reasons"][number];
const reasonTag = (r: Reason) =>
  r.source === "heart" ? "Heart" : r.source === "model" ? "Model" : r.source === "check-in" ? "Check-in"
  : r.source === "band" ? (/^(Slept|You rated|No sleep|Short on sleep|A little short|Feeling|Not feeling)/.test(r.short ?? r.text) ? "Sleep" : "Body")
  : r.text.includes("wind-down") ? "Timing" : r.tone === "good" ? "Activity" : "Length";

function WhyList({ title, items, kind, soft = false }: { title: string; items: Reason[]; kind: "for" | "against"; soft?: boolean }) {
  if (items.length === 0) return null;
  return (
    <div className="why-col" data-kind={soft ? "note" : kind}>
      <span className="why-cap">{title}</span>
      <ul>
        {items.map((r) => (
          <li key={r.text} data-tone={soft ? "warn" : r.tone}>
            <span className="why-ic" aria-hidden><Icon name={kind === "for" ? "check" : r.tone === "bad" && !soft ? "close" : "info"} size={14} /></span>
            <span className="why-txt">{r.short ?? r.text}</span>
            <span className="why-tag">{reasonTag(r)}</span>
          </li>
        ))}
      </ul>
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
  const pros = advice.reasons.filter((r) => r.tone === "good");
  const cons = advice.reasons.filter((r) => r.tone === "warn" || r.tone === "bad").sort((a, b) => (a.tone === b.tone ? 0 : a.tone === "bad" ? -1 : 1));
  const unknown = advice.reasons.filter((r) => r.tone === "neutral");
  const b = advice.bedtime;
  return (
    <div className="adv" aria-live="polite">
      <div className={`adv-verdict ${v.cls}`} data-pop>
        <span className="adv-ic"><Icon name={v.icon} size={20} /></span>
        <b>{advice.label}</b>
        <span className="adv-sub">Should you do it today?</span>
      </div>

      <div className="adv-why" data-pop>
        {advice.verdict === "yes" ? (
          <>
            <WhyList title="Why you can" items={pros} kind="for" />
            <WhyList title="Keep in mind" items={cons} kind="against" soft />
          </>
        ) : (
          <>
            <WhyList title={advice.verdict === "no" ? "Why not" : "Why to be careful"} items={cons} kind="against" />
            <WhyList title="In your favour" items={pros} kind="for" />
          </>
        )}
      </div>
      {unknown.length > 0 && <p className="tiny muted">Not known yet: {unknown.map((r) => (r.short ?? r.text).replace(/\.$/, "")).join(" · ")}. Missing data never counts against you.</p>}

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
