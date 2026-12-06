"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useApp } from "./AppState";
import { Icon } from "./Icon";
import { ActivityImage } from "./ui";
import { gsap, prefersReducedMotion } from "./motion";
import { ACTIVITIES } from "@/lib/activities";
import { emptyDoc } from "@/lib/plannerDoc";
import { parseActivity, recommendSlot, type ParsedActivity, type Recommendation } from "@/lib/quickAdd";
import { Advice } from "./Advice";
import type { Intensity } from "@/lib/types";
import { clockLabel, durationLabel, localMinutes, todayIn } from "@/lib/time";

const EXAMPLES = ["45 min run after class", "gym for an hour", "study 2 hours tonight", "30 min walk at lunch", "20 min yoga"];
const CHIPS = [
  { label: "Run", text: "run" },
  { label: "Gym", text: "gym" },
  { label: "Study", text: "study" },
  { label: "Walk", text: "walk" },
  { label: "Yoga", text: "yoga" },
];

/** Typewriter placeholder cycling through examples (static text when reduced motion is on). */
function useTypewriter(active: boolean) {
  const [text, setText] = useState(EXAMPLES[0]);
  useEffect(() => {
    if (!active || prefersReducedMotion()) return;
    let i = 0, c = 0, del = false;
    let t: ReturnType<typeof setTimeout>;
    const step = () => {
      const word = EXAMPLES[i];
      c += del ? -1 : 1;
      setText(word.slice(0, c));
      if (!del && c === word.length) { del = true; t = setTimeout(step, 1600); return; }
      if (del && c === 0) { del = false; i = (i + 1) % EXAMPLES.length; }
      t = setTimeout(step, del ? 28 : 62);
    };
    t = setTimeout(step, 900);
    return () => clearTimeout(t);
  }, [active]);
  return text;
}

export function QuickAdd({ onPlanner = false }: { onPlanner?: boolean }) {
  const { data, acceptPlan, toast } = useApp();
  const d = data!;
  const s = d.settings;
  const [text, setText] = useState("");
  const [focused, setFocused] = useState(false);
  const [rec, setRec] = useState<Recommendation | null>(null);
  const [parsed, setParsed] = useState<ParsedActivity | null>(null);
  const [verdict, setVerdict] = useState<"yes" | "caution" | "no" | null>(null);
  const [saving, setSaving] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  const placeholder = useTypewriter(!focused && !text);
  const doc = d.planner && d.planner.date === d.date ? d.planner : emptyDoc(d.date, s);
  const nowMin = d.date === todayIn(s.timeZone) ? localMinutes(Date.now(), s.timeZone) : null;

  const run = (value: string) => {
    const p = parseActivity(value, s);
    if (!p) return;
    setParsed(p);
    setRec(recommendSlot(doc, s, p, { checkIn: d.checkIn }, nowMin));
  };

  /** Swap in the easier version the advice suggested and find a time for that instead. */
  const applyEasier = (intensity: Intensity, durationMins: number) => {
    if (!parsed) return;
    const p = { ...parsed, intensity, durationMins };
    setParsed(p);
    setRec(recommendSlot(doc, s, p, { checkIn: d.checkIn }, nowMin));
  };

  useEffect(() => {
    if (!rec || !card.current || prefersReducedMotion()) return;
    const tl = gsap.timeline();
    tl.fromTo(card.current, { opacity: 0, y: 24, scale: 0.98 }, { opacity: 1, y: 0, scale: 1, duration: 0.55, ease: "expo.out" })
      .from(card.current.querySelectorAll("[data-pop]"), { opacity: 0, y: 10, stagger: 0.06, duration: 0.4 }, "-=0.35");
    return () => { tl.kill(); };
  }, [rec?.activity.title]); // animate a new suggestion, not each easier-version swap

  const add = async () => {
    if (!rec?.block) return;
    setSaving(true);
    const next = { ...doc, flexible: [...doc.flexible, rec.activity] };
    const ok = await acceptPlan(next);
    setSaving(false);
    if (ok) {
      toast({ title: `${rec.activity.title} added`, body: `${clockLabel(rec.block.start)} – ${clockLabel(rec.block.end)}` });
      setRec(null);
      setText("");
    }
  };

  const meta = rec ? ACTIVITIES[rec.activity.kind] : null;
  return (
    <section className="qa card" aria-labelledby="qa-h">
      <div className="qa-glow" aria-hidden />
      <h2 id="qa-h" className="qa-title">{onPlanner ? "Type it. We’ll find the time." : "What do you want to do today?"}</h2>
      <form className="qa-form" onSubmit={(e) => { e.preventDefault(); run(text); }}>
        <label htmlFor="qa-input" className="sr-only">Describe an activity, for example “45 min run after class”</label>
        <input
          id="qa-input"
          className="qa-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={placeholder}
          autoComplete="off"
          maxLength={80}
        />
        <button className="btn btn-primary qa-go magnetic" disabled={!text.trim()} aria-label="Find a time">
          <span className="hide-mobile">Find a time</span> <Icon name="arrowRight" />
        </button>
      </form>
      <div className="qa-chips" role="group" aria-label="Quick picks">
        {CHIPS.map((c) => (
          <button key={c.label} type="button" className="chip" onClick={() => { setText(c.text); run(c.text); }}>{c.label}</button>
        ))}
      </div>

      {rec && meta && (
        <div ref={card} className="qa-result" aria-live="polite">
          <ActivityImage name={meta.image} alt={meta.alt} ratio="4 / 3" className="qa-img" />
          <div className="qa-body">
            <span className="eyebrow" data-pop>{meta.label} · {durationLabel(rec.activity.variants[0].durationMins)} · {rec.activity.variants[0].intensity}</span>
            <h3 className="qa-act" data-pop>{rec.activity.title}</h3>
            {rec.block ? (
              <>
                <div className="qa-time" data-pop>
                  <span className="tiny muted">Best time</span>
                  <strong>{clockLabel(rec.block.start)} – {clockLabel(rec.block.end)}</strong>
                </div>
                <p className="small" data-pop>{rec.reason}</p>
                <Advice
                  req={{ title: rec.activity.title, kind: rec.activity.kind, intensity: rec.activity.variants[0].intensity, durationMins: rec.activity.variants[0].durationMins, start: rec.block.start }}
                  onUseEasier={applyEasier}
                  onVerdict={setVerdict}
                />
                <div className="row" data-pop style={{ marginTop: 4 }}>
                  <button className={verdict === "no" ? "btn btn-ghost" : "btn btn-primary"} onClick={add} disabled={saving}><Icon name="plus" /> {saving ? "Adding…" : verdict === "no" ? "Add anyway" : "Add to my day"}</button>
                  {!onPlanner && <Link className="btn btn-ghost" href="/planner">Pick another time</Link>}
                </div>
              </>
            ) : (
              <>
                <p className="small" data-pop>{rec.reason}</p>
                <Advice req={{ title: rec.activity.title, kind: rec.activity.kind, intensity: rec.activity.variants[0].intensity, durationMins: rec.activity.variants[0].durationMins, start: null }} onUseEasier={applyEasier} />
                {!onPlanner && <div className="row" data-pop><Link className="btn" href="/planner">Open the planner</Link></div>}
              </>
            )}
          </div>
          <button className="btn btn-ghost icon-btn qa-close" onClick={() => { setRec(null); setParsed(null); }} aria-label="Dismiss suggestion"><Icon name="close" size={18} /></button>
        </div>
      )}
    </section>
  );
}
