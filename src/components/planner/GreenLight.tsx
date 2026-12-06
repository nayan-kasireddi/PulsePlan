"use client";
import { Fragment, useState } from "react";
import type { GreenLightResult } from "@/lib/types";
import { useApp } from "../AppState";
import { Icon } from "../Icon";

const VERDICT: Record<"GO" | "MODIFY" | "WAIT", { label: string; note: string }> = {
  GO: { label: "Go", note: "Close to your usual" },
  MODIFY: { label: "Go easier", note: "Some numbers are off your usual" },
  WAIT: { label: "Wait", note: "Several numbers are off your usual" },
};

const listOf = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** **bold** inside a line → <strong>; everything else stays plain text (no HTML is ever injected). */
function inline(text: string) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : <Fragment key={i}>{part}</Fragment>,
  );
}

/** Render the AI text's simple structure (### headings, * bullets, paragraphs) as React elements. */
function Explanation({ text }: { text: string }) {
  const out: React.ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length) out.push(<ul key={`ul${out.length}`}>{list.map((l, i) => <li key={i}>{inline(l)}</li>)}</ul>);
    list = [];
  };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) { flush(); continue; }
    const bullet = /^[*-]\s+(.*)$/.exec(line);
    if (bullet) { list.push(bullet[1]); continue; }
    flush();
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (heading) out.push(<h4 key={out.length}>{inline(heading[1].replace(/\*\*/g, ""))}</h4>);
    else if (/^\*?\(?disclaimer/i.test(line)) continue; // shown once below in our own words
    else out.push(<p key={out.length}>{inline(line)}</p>);
  }
  flush();
  return <div className="gl-text">{out}</div>;
}

/**
 * Experimental Green Light check for one activity. Runs only when asked (each new answer spends
 * Gemini credit), for signed-in accounts and admins. Kept visibly apart from the band's recovery
 * score and the person's own check-in.
 */
export function GreenLight({ activity, durationMins }: { activity: string; durationMins: number }) {
  const { data } = useApp();
  const [result, setResult] = useState<GreenLightResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const allowed = Boolean(data?.account || data?.access.isAdmin);

  const run = async (refresh = false) => {
    setBusy(true); setErr(null);
    try {
      const res = await fetch("/api/greenlight", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ activity, durationMins, refresh }), cache: "no-store" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((body as { error?: string }).error || `Request failed (${res.status})`);
      setResult((body as { result: GreenLightResult }).result);
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy(false);
  };

  const v = result?.status === "available" && result.verdict ? result.verdict : null;
  return (
    <section className="gl" aria-labelledby="gl-h" aria-busy={busy}>
      <h3 id="gl-h" className="ad-h">Green Light check <span className="prov prov-model">Experimental · AI-written</span></h3>
      {!allowed ? (
        <p className="small muted">Sign in to ask Green Light whether today’s numbers suit this activity.</p>
      ) : !result ? (
        <>
          <p className="small muted">Compares today’s resting heart rate, HRV and breathing rate with your past week, then explains it. Separate from your band’s recovery score.</p>
          <button className="btn btn-sm" onClick={() => run()} disabled={busy} style={{ marginTop: 10 }}>
            <Icon name="pulse" size={16} /> {busy ? "Checking… (a few seconds)" : "Check with Green Light"}
          </button>
        </>
      ) : v ? (
        <>
          <div className={`gl-verdict gl-${v.toLowerCase()}`} role="status">
            <b>{VERDICT[v].label}</b>
            <span>{VERDICT[v].note}{result.score != null && <> · prototype score <span className="num">{result.score}</span>/100</>}</span>
          </div>
          {result.reason && <p className="small" style={{ marginTop: 8 }}>{result.reason}</p>}
          {result.explanation && <Explanation text={result.explanation} />}
          <p className="ad-foot">
            Compared {listOf(result.metricsUsed.map((m) => (m === "HRV" ? m : m.toLowerCase())))} with your previous 7 days. {result.disclaimer}
            {result.model && <> Explanation by {result.model}.</>}
          </p>
        </>
      ) : (
        <>
          <p className="small" role="status">{result.message}</p>
          {result.status === "error" && <button className="btn btn-sm btn-ghost" onClick={() => run(true)} disabled={busy} style={{ marginTop: 8 }}>{busy ? "Trying…" : "Try again"}</button>}
        </>
      )}
      {err && <p className="error-text" role="alert" style={{ marginTop: 8 }}>{err}</p>}
    </section>
  );
}
