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
    { icon: "planner", tone: "plan", title: "Our suggestion", body: "Bedtime, activity times and the yes / caution / no verdict come from fixed rules you can check." },
    { icon: "pulse", tone: "model", title: "Learned from you", body: "A small model predicts how ready you’ll feel, and gets more personal with every morning check-in. AI only writes the plain-language explanation." },
  ];
  const facts = [
    "A blank value means no data. It is never counted as zero.",
    "Your classes and work never move, and your sleep is never cut.",
    "Rested, recovered, the prediction and your own check-in are always shown separately, never mixed into one score.",
    "Missing data is never read as being tired: it just says there’s no data.",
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
            <div><b className="num">{modelOn ? (prediction?.labels_used ?? 0) : "—"}</b><span>check-ins learned from</span></div>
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
            <p><strong>Rested?</strong> compares last night’s sleep with your suggested sleep (rested within 30 min of it, partly within 90 min) and your morning sleepiness. <strong>Recovered?</strong> uses Sensor Bio’s recovery score (67+ recovered, 50+ partly) and whether HRV or resting heart rate is well off your usual, plus soreness.</p>
            <p><strong>Readiness model:</strong> {prediction?.status === "available" ? `${prediction.model_version}. ${prediction.message}` : prediction?.status === "error" ? "the model service didn’t answer just now." : "checking…"} It is a Bayesian linear model that starts from sensible weights and moves toward what fits you as you check in; accuracy is measured by leaving out one of your check-ins at a time and comparing with simply guessing your average.</p>
            <p><strong>Should you do it?</strong> Weak signals (not rested, not recovered, low predicted or self-rated readiness, high stress, low energy last night) add up; harder and longer activities need fewer of them for “Maybe, with caution” or “Not today”. Hard sessions ending close to wind-down get a caution. The easier version shown is the first one that would get a “Yes”.</p>
            <p><strong>Bedtime after a workout</strong> (rule S5): a hard session adds 15 min of sleep (30 min for a big day), never past 9 h 30.</p>
            <p><strong>Lighter-option prompts</strong> only appear when you report high soreness or low readiness, or recovery is below your usual. These are prototype rules, not medical advice.</p>
            <p>Full rules: <code>docs/PLANNING_RULES.md</code> · model contract: <code>docs/MODEL_CONTRACT.md</code>.</p>
          </div>
        </details>
      </div>
    </Drawer>
  );
}
