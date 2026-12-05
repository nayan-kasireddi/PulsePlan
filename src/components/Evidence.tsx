"use client";
import { useApp } from "./AppState";
import { Drawer, Prov } from "./ui";
import { useReadinessModel } from "./useModel";
import { coverage } from "@/lib/derive";
import { SOURCE_LABEL } from "@/lib/types";
import { BASELINE_MIN_OBS, BASELINE_WINDOW_DAYS } from "@/lib/baseline";

export function EvidenceDrawer() {
  const { data, evidenceOpen, setEvidenceOpen } = useApp();
  const { prediction } = useReadinessModel(evidenceOpen ? "open" : "closed");
  if (!data) return null;
  const cov = coverage(data.metrics, data.date);
  return (
    <Drawer open={evidenceOpen} onClose={() => setEvidenceOpen(false)} title={<h2 className="h2">Data & evidence</h2>}>
      <div className="prose" style={{ display: "grid", gap: 28 }}>
        <section>
          <h3 className="h3">How to read the labels</h3>
          <ul style={{ listStyle: "none", padding: 0, margin: "12px 0 0", display: "grid", gap: 10 }}>
            <li><Prov kind="measured" /> <span className="small muted">— recorded by the Sensor Bio wearable or platform.</span></li>
            <li><Prov kind="self" /> <span className="small muted">— your own check-ins and settings.</span></li>
            <li><Prov kind="compare" /> <span className="small muted">— your value against your previous {BASELINE_WINDOW_DAYS} days (needs ≥{BASELINE_MIN_OBS} measured days; the assessed day is excluded).</span></li>
            <li><Prov kind="model" /> <span className="small muted">— the teammate&apos;s readiness model, when it is connected.</span></li>
            <li><Prov kind="plan" /> <span className="small muted">— a scheduling suggestion from transparent planning rules.</span></li>
            <li><Prov kind="synthetic" /> <span className="small muted">— generated demo data, not a real person.</span></li>
          </ul>
        </section>
        <section>
          <h3 className="h3">This profile</h3>
          <p className="small muted" style={{ marginTop: 8 }}>
            {data.profile.label} · {SOURCE_LABEL[data.profile.source]} · {cov.withAny} of the last {cov.days} days have at least one measurement.
            {data.lastSync && <> Last sync attempt {new Date(data.lastSync.at).toLocaleString()} ({data.lastSync.status}).</>}
          </p>
          <p className="small muted" style={{ marginTop: 8 }}>A recent device sync does not mean every metric is fresh; each value shows its own measurement date. Missing values are shown as missing, never as zero.</p>
        </section>
        <section>
          <h3 className="h3">Readiness model</h3>
          <p className="small muted" style={{ marginTop: 8 }}>
            Status: <strong style={{ color: "var(--ivory)" }}>{prediction?.status ?? "checking…"}</strong>
            {prediction?.model_version && <> · version {prediction.model_version}</>}.
            {" "}Target: {prediction?.prediction_target ?? "predicted self-reported exercise readiness (0–10)"}.
          </p>
          {prediction?.is_fixture && <p className="small" style={{ color: "var(--warn)", marginTop: 8 }}>Showing a synthetic fixture response for UI testing. It is not a trained model.</p>}
          {prediction?.evaluation ? (
            <pre className="small" style={{ whiteSpace: "pre-wrap", background: "var(--ink-3)", padding: 12, borderRadius: 6, marginTop: 8 }}>{JSON.stringify(prediction.evaluation, null, 2)}</pre>
          ) : (
            <p className="small muted" style={{ marginTop: 8 }}>No evaluation results have been supplied yet, so none are shown. Pulse Plan does not display accuracy or confidence figures it has not received.</p>
          )}
          <p className="small muted" style={{ marginTop: 8 }}>Integration contract: <code>docs/MODEL_CONTRACT.md</code> in the repository.</p>
        </section>
        <section>
          <h3 className="h3">How suggestions are made</h3>
          <p className="small muted" style={{ marginTop: 8 }}>
            The planner is deterministic and works without any AI model. It places fixed events and their buffers, reserves your sleep opportunity
            (wake time − sleep target − time to fall asleep), then fits flexible activities by priority into your preferred windows. If something cannot fit
            it offers the shorter or lighter alternative you set up, or tells you why. It never moves fixed events, deletes activities, or shortens your sleep target.
          </p>
          <p className="small muted" style={{ marginTop: 8 }}>
            Context prompts (rules C1–C2) only <em>suggest considering</em> your own lighter option when you report high soreness or low readiness, or when
            the Sensor Bio recovery score is below your recent range. These are prototype rules, not validated thresholds, and no score here establishes
            whether exercise, driving or any other activity is safe. Full rules: <code>docs/PLANNING_RULES.md</code>.
          </p>
        </section>
        <section>
          <h3 className="h3">Imagery</h3>
          <p className="small muted" style={{ marginTop: 8 }}>Activity photos are licensed stock images (Unsplash License), colour-graded for consistency. They are illustrations, never participant photos or evidence of outcomes.</p>
        </section>
      </div>
    </Drawer>
  );
}
