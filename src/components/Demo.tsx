"use client";
import { useEffect, useRef, useState } from "react";
import { Icon, PulseMark } from "./Icon";
import { BandShowcase, TAGLINE } from "./fx";
import { gsap, prefersReducedMotion } from "./motion";

/**
 * First-run demo: four short auto-playing scenes that show what Pulse Plan does.
 * Values are illustrative examples (labelled), never a real person's data.
 * Auto-advance is off for reduced motion; every scene can be stepped by hand or skipped.
 */
const SCENES = [
  { key: "band", kicker: "1 · Measure", title: "Your band reads your night", body: "Sleep, heart rate and HRV, synced every morning." },
  { key: "bed", kicker: "2 · Suggest", title: "We pick your bedtime", body: "From your wake-up time and how you’ve been sleeping." },
  { key: "add", kicker: "3 · Plan", title: "Type it. We find the time.", body: "Workouts and study land where they won’t cost you sleep." },
  { key: "check", kicker: "4 · Check in", title: "Morning and night, 30 seconds", body: "Tell us how you feel. Your plan adapts." },
] as const;
const DUR = 4.6;

function SceneArt({ k }: { k: (typeof SCENES)[number]["key"] }) {
  if (k === "band")
    return (
      <div className="dm-art dm-band">
        <BandShowcase size={210} />
        <span className="dm-chip d1" data-fly><Icon name="moon" size={16} /> Slept 7h 12m</span>
        <span className="dm-chip d2" data-fly><Icon name="wave" size={16} /> HRV 58 ms</span>
        <span className="dm-chip d3" data-fly><Icon name="heart" size={16} /> Resting 54 bpm</span>
      </div>
    );
  if (k === "bed")
    return (
      <div className="dm-art dm-bed">
        <div className="dm-clock num" data-clock>10:45<small>pm</small></div>
        <div className="dm-eq">
          <span data-fly><Icon name="sun" size={16} /> Wake 7:00 am</span><i>−</i>
          <span data-fly><Icon name="moon" size={16} /> 8h sleep</span><i>−</i>
          <span data-fly>15 min to settle</span>
        </div>
      </div>
    );
  if (k === "add")
    return (
      <div className="dm-art dm-add">
        <div className="dm-input"><span data-type>45 min run after class</span><b className="dm-caret" /></div>
        <div className="dm-card" data-card>
          <span className="eyebrow">Running · 45 min</span>
          <strong className="num">5:15 – 6:00 pm</strong>
          <span className="small muted">Fits your evening and stays clear of wind-down.</span>
          <span className="btn btn-primary btn-sm" data-press><Icon name="plus" size={16} /> Add to my day</span>
        </div>
      </div>
    );
  return (
    <div className="dm-art dm-check">
      <div className="dm-ci" data-fly><span className="ci-badge ci-badge-morning"><Icon name="sun" size={26} /></span><b>Morning check-in</b><span className="tiny muted">How do you feel?</span></div>
      <div className="dm-ci" data-fly><span className="ci-badge ci-badge-evening"><Icon name="moon" size={26} /></span><b>Evening check-in</b><span className="tiny muted">How did today go?</span></div>
    </div>
  );
}

export function DemoReel({ onDone, cta = "Set up my plan" }: { onDone: () => void; cta?: string }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reduced] = useState(() => prefersReducedMotion());
  const root = useRef<HTMLDivElement>(null);
  const prog = useRef<gsap.core.Tween | null>(null);
  const scene = useRef<gsap.core.Timeline | null>(null);
  const last = i === SCENES.length - 1;

  // Scene choreography + progress bar per scene.
  useEffect(() => {
    const r = root.current;
    if (!r) return;
    const q = gsap.utils.selector(r);
    if (reduced) return;
    const tl = gsap.timeline();
    tl.fromTo(q(".dm-copy > *"), { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: 0.8, stagger: 0.08, ease: "expo.out" })
      .fromTo(q(".dm-art"), { scale: 0.9, opacity: 0, rotateX: 12 }, { scale: 1, opacity: 1, rotateX: 0, duration: 1, ease: "expo.out" }, 0.05)
      .fromTo(q("[data-fly]"), { y: 30, opacity: 0, scale: 0.8 }, { y: 0, opacity: 1, scale: 1, duration: 0.7, stagger: 0.22, ease: "back.out(1.8)" }, 0.5);
    const clock = q("[data-clock]")[0];
    if (clock) {
      const o = { m: 0 };
      tl.fromTo(clock, { scale: 0.7, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.8, ease: "expo.out" }, 0.2)
        .to(o, { m: 22 * 60 + 45, duration: 1.8, ease: "power3.out", onUpdate: () => {
          const m = Math.round(o.m / 5) * 5, h = Math.floor(m / 60) % 24, mm = m % 60;
          clock.innerHTML = `${((h + 11) % 12) + 1}:${String(mm).padStart(2, "0")}<small>${h < 12 ? "am" : "pm"}</small>`;
        } }, 0.3);
    }
    const typed = q("[data-type]")[0];
    if (typed) {
      const full = typed.textContent ?? "";
      const o = { n: 0 };
      typed.textContent = "";
      tl.to(o, { n: full.length, duration: 1.3, ease: "none", onUpdate: () => { typed.textContent = full.slice(0, Math.round(o.n)); } }, 0.5)
        .fromTo(q("[data-card]"), { y: 60, opacity: 0, scale: 0.9 }, { y: 0, opacity: 1, scale: 1, duration: 0.8, ease: "expo.out" }, 2)
        .to(q("[data-press]"), { scale: 0.92, duration: 0.12, yoyo: true, repeat: 1, ease: "power2.inOut" }, 3.2)
        .to(q("[data-press]"), { boxShadow: "0 0 0 14px rgba(255,106,19,0)", duration: 0.6, startAt: { boxShadow: "0 0 0 0 rgba(255,106,19,.6)" } }, 3.3);
    }
    scene.current = tl;
    q(".dm-bars i b").forEach((b, j) => { if (j > i) gsap.set(b, { scaleX: 0 }); else if (j < i) gsap.set(b, { scaleX: 1 }); });
    const bar = q(`.dm-bars i:nth-child(${i + 1}) b`)[0];
    prog.current = bar ? gsap.fromTo(bar, { scaleX: 0 }, { scaleX: 1, duration: DUR, ease: "none", onComplete: () => { if (!last) setI((x) => x + 1); } }) : null;
    return () => { tl.kill(); prog.current?.kill(); };
  }, [i, reduced, last]);

  useEffect(() => {
    if (paused) { prog.current?.pause(); scene.current?.pause(); } else { prog.current?.resume(); scene.current?.resume(); }
  }, [paused, i]);

  // Entrance and exit of the whole reel.
  useEffect(() => {
    if (!root.current || reduced) return;
    const t = gsap.fromTo(root.current, { clipPath: "circle(0% at 50% 50%)" }, { clipPath: "circle(150% at 50% 50%)", duration: 1.1, ease: "power3.inOut" });
    return () => { t.kill(); };
  }, [reduced]);
  const finish = () => {
    try { sessionStorage.setItem("pp.demo", "1"); } catch {}
    if (!root.current || reduced) return onDone();
    gsap.to(root.current, { opacity: 0, scale: 1.04, duration: 0.5, ease: "power2.in", onComplete: onDone });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
      if (e.key === "ArrowRight") setI((x) => Math.min(SCENES.length - 1, x + 1));
      if (e.key === "ArrowLeft") setI((x) => Math.max(0, x - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  const s = SCENES[i];
  return (
    <div className="demo" ref={root} role="dialog" aria-modal="true" aria-label="How Pulse Plan works">
      <div className="demo-top">
        <div className="wordmark"><PulseMark size={28} /><span className="display">Pulse <span style={{ color: "var(--orange)" }}>Plan</span></span></div>
        <div className="dm-bars" aria-hidden>
          {SCENES.map((x, j) => <i key={x.key} data-done={j < i}><b style={reduced && j <= i ? { transform: "scaleX(1)" } : undefined} /></i>)}
        </div>
        <div className="row">
          {!reduced && <button className="btn btn-ghost btn-sm" onClick={() => setPaused((p) => !p)} aria-label={paused ? "Play" : "Pause"}>{paused ? <Icon name="play" size={16} /> : <span className="pause-ic" aria-hidden />} {paused ? "Play" : "Pause"}</button>}
          <button className="btn btn-ghost btn-sm" onClick={finish}>Skip intro</button>
        </div>
      </div>

      <div className="demo-stage" key={s.key} aria-live="polite">
        <div className="dm-copy">
          <span className="dm-kicker">{s.kicker}</span>
          <h2 className="dm-title">{s.title}</h2>
          <p className="dm-body">{s.body}</p>
          <span className="dm-example">Example values</span>
        </div>
        <SceneArt k={s.key} />
      </div>

      <div className="demo-foot">
        <p className="dm-tag">{TAGLINE}</p>
        <div className="row">
          {i > 0 && <button className="btn btn-ghost" onClick={() => setI(i - 1)}>Back</button>}
          {last ? (
            <button className="btn btn-primary btn-lg magnetic" onClick={finish} autoFocus>{cta} <Icon name="arrowRight" /></button>
          ) : (
            <button className="btn btn-primary btn-lg" onClick={() => setI(i + 1)}>Next <Icon name="arrowRight" /></button>
          )}
        </div>
      </div>
    </div>
  );
}
