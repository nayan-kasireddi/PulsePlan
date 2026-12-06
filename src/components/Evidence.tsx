"use client";
import { useApp } from "./AppState";
import { Drawer } from "./ui";
import { Icon } from "./Icon";
import { useReadinessModel } from "./useModel";
import { coverage } from "@/lib/derive";
import { SOURCE_LABEL } from "@/lib/types";

/** "About your data": a few large, plain statements. Details sit behind one disclosure. */
export function EvidenceDrawer() {
  const { data, evidenceOpen, setEvidenceOpen } = useApp();
  const { prediction } = useReadinessModel(evidenceOpen ? "open" : "closed");
  if (!data) return null;
  const cov = coverage(data.metrics, data.date);
  const demo = data.profile.source === "synthetic_demo";
  const modelOn = prediction?.status === "available";

  const sources = [
    { icon: "pulse", tone: "measured", title: "From your band", body: "Sleep, heart rate, HRV and steps measured by Sensor Bio." },
    { icon: "edit", tone: "self", title: "From you", body: "Your check-ins, wake-up time and plans." },
    { icon: "planner", tone: "plan", title: "Our suggestion", body: "Bedtime and activity times from simple, fixed rules. No AI." },
  ];
  const facts = [
    "A blank value means no data. It is never counted as zero.",
    "Your classes and work never move, and your sleep is never cut.",
    "Recovery, the prediction and your own check-in are always shown separately.",
    "Photos are stock images, not participants.",
  ];

  return (
    <Drawer open={evidenceOpen} onClose={() => setEvidenceOpen(false)} title={<h2 className="h2">About your data</h2>}>
      <div className="ev">
        {demo && (
          <div className="ev-demo">
            <Icon name="info" size={22} />
            <p>You are looking at <strong>made-up demo data</strong>, not a real person.</p>
          </div>
        )}

        <section>
          <h3 className="ev-h">Where numbers come from</h3>
          <ul className="ev-sources">
            {sources.map((x) => (
              <li key={x.title} data-tone={x.tone}>
                <span className="ev-ic"><Icon name={x.icon} size={22} /></span>
                <span><strong>{x.title}</strong><span>{x.body}</span></span>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h3 className="ev-h">This profile</h3>
          <div className="ev-stats">
            <div><b className="num">{cov.withAny}<small>/{cov.days}</small></b><span>days with data</span></div>
            <div><b>{data.lastSync ? new Date(data.lastSync.at).toLocaleDateString([], { month: "short", day: "numeric" }) : "—"}</b><span>last sync</span></div>
            <div><b>{modelOn ? "On" : "Soon"}</b><span>readiness model</span></div>
          </div>
          <p className="ev-note">{data.profileName ?? data.profile.label} · {SOURCE_LABEL[data.profile.source]}</p>
        </section>

        <section>
          <h3 className="ev-h">Good to know</h3>
          <ul className="ev-facts">
            {facts.map((f) => <li key={f}><Icon name="check" size={20} />{f}</li>)}
          </ul>
        </section>

        <details className="ev-more">
          <summary>More detail</summary>
          <div className="ev-more-body">
            <p><strong>Your usual</strong> is the average of the previous 7 days, shown once at least 4 of them have a measurement. The day being shown is left out.</p>
            <p><strong>Bedtime</strong> = wake-up − suggested sleep − time to settle. The suggestion starts at 8 hours and adds up to 1 hour if your recent nights were short (rules S1–S4).</p>
            <p><strong>Readiness model:</strong> {prediction?.status ?? "checking…"}{prediction?.model_version ? ` (${prediction.model_version})` : ""}. {prediction?.is_fixture ? "This is a synthetic test response, not a trained model. " : ""}No accuracy figures are shown until real evaluation results are supplied.</p>
            <p><strong>Lighter-option prompts</strong> only appear when you report high soreness or low readiness, or recovery is below your usual. These are prototype rules, not medical advice.</p>
            <p>Full rules: <code>docs/PLANNING_RULES.md</code> · model contract: <code>docs/MODEL_CONTRACT.md</code>.</p>
          </div>
        </details>
      </div>
    </Drawer>
  );
}
