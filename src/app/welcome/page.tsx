"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/components/AppState";
import { Icon, PulseMark } from "@/components/Icon";
import { ActivityImage } from "@/components/ui";
import { Ambient, BandShowcase, CountUp, Tagline, useLogoDraw } from "@/components/fx";
import { DemoReel } from "@/components/Demo";
import { gsap, useGSAP } from "@/components/motion";
import { zoneOptions } from "@/components/SettingsForm";
import { ACTIVITIES, ACTIVITY_KINDS } from "@/lib/activities";
import { clockLabel, durationLabel } from "@/lib/time";
import type { TimeWindow, UserSettings } from "@/lib/types";

const STEPS = ["Wake-up", "Activities", "Reminders"] as const;
const SLOTS: { id: string; label: string; w: TimeWindow }[] = [
  { id: "morning", label: "Morning", w: { start: 6 * 60 + 30, end: 9 * 60 } },
  { id: "midday", label: "Midday", w: { start: 11 * 60 + 30, end: 13 * 60 + 30 } },
  { id: "evening", label: "Evening", w: { start: 17 * 60, end: 19 * 60 + 30 } },
];
const QUICK_WAKE = [6 * 60, 6 * 60 + 30, 7 * 60, 7 * 60 + 30, 8 * 60, 9 * 60];

function WakePicker({ value, onChange }: { value: number; onChange: (m: number) => void }) {
  const bump = (d: number) => onChange((value + d + 1440) % 1440);
  const l = clockLabel(value);
  const v = `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
  return (
    <div className="wake">
      <div className="wake-row">
        <button type="button" className="wake-step" onClick={() => bump(-15)} aria-label="15 minutes earlier"><Icon name="down" /></button>
        <div className="wake-time num" aria-live="polite">{l.replace(/ (am|pm)/, "")}<small>{l.slice(-2)}</small></div>
        <button type="button" className="wake-step" onClick={() => bump(15)} aria-label="15 minutes later"><Icon name="up" /></button>
      </div>
      <div className="qa-chips" role="group" aria-label="Common wake-up times">
        {QUICK_WAKE.map((m) => <button key={m} type="button" className="chip" aria-pressed={m === value} onClick={() => onChange(m)}>{clockLabel(m)}</button>)}
      </div>
      <label className="tiny muted wake-exact">Exact time <input type="time" className="input num" value={v} step={300} onChange={(e) => { const [h, mm] = e.target.value.split(":").map(Number); if (Number.isFinite(h) && Number.isFinite(mm)) onChange(h * 60 + mm); }} /></label>
    </div>
  );
}

function Toggle({ on, set, title, sub }: { on: boolean; set: (v: boolean) => void; title: string; sub: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="toggle-row" onClick={() => set(!on)}>
      <span><span className="h3">{title}</span><span className="tiny muted" style={{ display: "block" }}>{sub}</span></span>
      <span className="switch" aria-hidden><i /></span>
    </button>
  );
}

function HeroArt({ bedtime }: { bedtime: string }) {
  const logo = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  useLogoDraw(logo);
  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.from(".float-chip", { opacity: 0, scale: 0.8, y: 20, stagger: 0.15, duration: 0.8, ease: "back.out(1.6)", delay: 0.9 });
      gsap.utils.toArray<HTMLElement>(".float-chip").forEach((c, i) => gsap.to(c, { y: i % 2 ? 10 : -10, duration: 2.6 + i * 0.4, ease: "sine.inOut", repeat: -1, yoyo: true, delay: 1.6 }));
    });
    return () => mm.revert();
  }, { scope: root });
  return (
    <div className="welcome-art" ref={root} aria-hidden>
      <div className="halo" />
      <div className="orbit big"><i /><i /><i /></div>
      <div ref={logo} className="welcome-logo"><PulseMark size={132} /></div>
      <BandShowcase size={240} className="welcome-band" />
      <span className="float-chip c1"><Icon name="moon" size={16} /> Bed {bedtime}</span>
      <span className="float-chip c2"><Icon name="pulse" size={16} /> HRV 58 ms</span>
      <span className="float-chip c3"><Icon name="clock" size={16} /> Run 5:15 pm</span>
    </div>
  );
}

export default function Welcome() {
  const { data, saveSettings } = useApp();
  const router = useRouter();
  const [s, setS] = useState<UserSettings | null>(null);
  const [step, setStep] = useState(0); // 0 intro, 1–3 steps, 4 result
  const [tzOpen, setTzOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [demo, setDemo] = useState(false);
  useEffect(() => {
    try { if (!sessionStorage.getItem("pp.demo")) setDemo(true); } catch {}
  }, []);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!data) return;
    const local = Intl.DateTimeFormat().resolvedOptions().timeZone;
    setS((cur) => cur ?? (!data.settings.onboarded && local ? { ...data.settings, timeZone: local } : data.settings));
  }, [data]);
  useGSAP(() => {
    if (!panel.current) return;
    const el = panel.current;
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.from(el.querySelectorAll("[data-in]"), { opacity: 0, y: 22, stagger: 0.07, duration: 0.6, ease: "expo.out", clearProps: "opacity,transform" });
    });
    return () => mm.revert();
  }, { dependencies: [step, !!s, demo], scope: panel });
  if (!data || !s) return <main className="welcome"><Ambient /><div className="skeleton" style={{ height: 300, margin: 48 }} /></main>;

  const sug = data.sleepSuggestion;
  const inBed = (s.wakeTime - sug.inBedMins + 2880) % 1440;
  const slotOn = (w: TimeWindow) => s.preferredWorkoutWindows.some((x) => x.start === w.start && x.end === w.end);
  const toggleSlot = (w: TimeWindow) => setS({ ...s, preferredWorkoutWindows: slotOn(w) ? s.preferredWorkoutWindows.filter((x) => !(x.start === w.start && x.end === w.end)) : [...s.preferredWorkoutWindows, w].sort((a, b) => a.start - b.start) });
  const toggleAct = (k: (typeof ACTIVITY_KINDS)[number]) => setS({ ...s, preferredActivities: s.preferredActivities.includes(k) ? s.preferredActivities.filter((x) => x !== k) : [...s.preferredActivities, k] });
  const n = s.notifications;
  const finish = async () => {
    setSaving(true);
    const ok = await saveSettings({ ...s, sleepMode: "auto", onboarded: true });
    setSaving(false);
    if (ok) router.replace("/home");
  };

  if (demo && step === 0) return <main className="welcome"><Ambient /><DemoReel onDone={() => setDemo(false)} /></main>;

  return (
    <main className="welcome">
      <Ambient />
      <div className="welcome-main" ref={panel}>
        <div className="wordmark" data-in><PulseMark size={34} /><span className="display">Pulse <span style={{ color: "var(--orange)" }}>Plan</span></span></div>

        {step === 0 && (
          <div className="welcome-step">
            <span className="eyebrow" data-in>Initial setup</span>
            <h1 className="welcome-h" data-in>Your day, planned around your sleep.</h1>
            <div data-in><Tagline size="lg" /></div>
            <p className="lede" data-in>Answer 3 quick questions. We’ll suggest a bedtime from your band data and fit your plans around it.</p>
            <ol className="setup-list" data-in>
              <li><span><Icon name="sun" /></span>When you wake up</li>
              <li><span><Icon name="pulse" /></span>What you like to do</li>
              <li><span><Icon name="bell" /></span>Your reminders</li>
            </ol>
            <button className="btn btn-primary btn-xl" data-in onClick={() => setStep(1)}>Let’s set up <Icon name="arrowRight" /></button>
            <p className="tiny muted" data-in>About 1 minute · change anything later in Settings · <button type="button" className="linklike" onClick={() => setDemo(true)}><Icon name="play" size={12} /> Watch the intro again</button></p>
          </div>
        )}

        {step >= 1 && step <= 3 && (
          <div className="welcome-step">
            <div className="setup-progress" data-in>
              <span className="tiny">Initial setup · Step {step} of 3</span>
              <div className="bar"><div style={{ transform: `scaleX(${step / 3})` }} /></div>
            </div>

            {step === 1 && (
              <>
                <h1 className="welcome-h" data-in>When do you need to wake up?</h1>
                <div data-in><WakePicker value={s.wakeTime} onChange={(m) => setS({ ...s, wakeTime: m })} /></div>
                <p className="tiny muted" data-in>
                  Time zone: {s.timeZone.replace(/_/g, " ")} · <button type="button" className="linklike" onClick={() => setTzOpen(!tzOpen)}>{tzOpen ? "done" : "change"}</button>
                </p>
                {tzOpen && (
                  <select aria-label="Time zone" className="select" style={{ maxWidth: 320 }} value={s.timeZone} onChange={(e) => setS({ ...s, timeZone: e.target.value })}>
                    {zoneOptions(s.timeZone).map((z) => <option key={z} value={z}>{z.replace(/_/g, " ")}</option>)}
                  </select>
                )}
              </>
            )}

            {step === 2 && (
              <>
                <h1 className="welcome-h" data-in>What do you like to do?</h1>
                <div className="picker" data-in role="group" aria-label="Activities you like">
                  {ACTIVITY_KINDS.filter((k) => k !== "other").map((k) => (
                    <button key={k} type="button" className="pick" role="checkbox" aria-checked={s.preferredActivities.includes(k)} onClick={() => toggleAct(k)}>
                      <ActivityImage name={ACTIVITIES[k].image} alt="" ratio="4 / 3" />
                      <span>{ACTIVITIES[k].label}</span>
                      {s.preferredActivities.includes(k) && <em className="pick-check"><Icon name="check" size={16} /></em>}
                    </button>
                  ))}
                </div>
                <div data-in>
                  <p className="label" style={{ marginBottom: 8 }}>Best time to work out</p>
                  <div className="qa-chips" role="group" aria-label="Best time to work out">
                    {SLOTS.map((x) => <button key={x.id} type="button" className="chip" aria-pressed={slotOn(x.w)} onClick={() => toggleSlot(x.w)}>{x.label}</button>)}
                  </div>
                </div>
              </>
            )}

            {step === 3 && (
              <>
                <h1 className="welcome-h" data-in>Want a nudge before bed?</h1>
                <div className="toggles" data-in>
                  <Toggle on={n.windDownReminder} set={(v) => setS({ ...s, notifications: { ...n, windDownReminder: v } })} title="Wind-down reminder" sub={`${n.windDownLeadMins} min before bed`} />
                  <Toggle on={n.inBedReminder} set={(v) => setS({ ...s, notifications: { ...n, inBedReminder: v } })} title="Bedtime reminder" sub="At your in-bed time" />
                </div>
                <p className="tiny muted" data-in>Shown in Pulse Plan. Phone-style notifications can be turned on in Settings.</p>
              </>
            )}

            <div className="row" data-in style={{ marginTop: 8 }}>
              <button className="btn btn-ghost" onClick={() => setStep(step - 1)}>Back</button>
              <button className="btn btn-primary btn-lg" onClick={() => setStep(step + 1)}>{step === 3 ? "See my bedtime" : "Next"} <Icon name="arrowRight" /></button>
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="welcome-step">
            <span className="eyebrow" data-in>Setup complete</span>
            <h1 className="welcome-h" data-in>Your suggested bedtime</h1>
            <div className="reveal-time num" data-in>
              <CountUp value={inBed} format={(v) => clockLabel(Math.round(v / 5) * 5)} />
            </div>
            <ul className="reveal-why" data-in>
              <li><Icon name="sun" size={18} /> Wake at {clockLabel(s.wakeTime)}</li>
              <li><Icon name="moon" size={18} /> {durationLabel(sug.asleepMins)} of sleep + {sug.settleMins} min to settle</li>
              <li><Icon name="pulse" size={18} /> {sug.nightsUsed >= 3 ? `Tuned to your last ${sug.nightsUsed} nights` : "Gets smarter as your band collects nights"}</li>
            </ul>
            <button className="btn btn-primary btn-xl" data-in onClick={finish} disabled={saving}>{saving ? "Saving…" : "Open my day"} <Icon name="arrowRight" /></button>
          </div>
        )}
      </div>
      <HeroArt bedtime={clockLabel(inBed)} />
    </main>
  );
}
