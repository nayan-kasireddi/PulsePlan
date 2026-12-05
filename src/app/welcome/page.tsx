"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/components/AppState";
import { PulseMark } from "@/components/Icon";
import { ActivityFields, NotificationPrefFields, SleepFields, settingsValid } from "@/components/SettingsForm";
import { ActivityImage } from "@/components/ui";
import { gsap, prefersReducedMotion, useGSAP } from "@/components/motion";
import { clockLabel, durationLabel } from "@/lib/time";
import type { UserSettings } from "@/lib/types";

const STEPS = ["Sleep", "Activities", "Reminders"] as const;

export default function Welcome() {
  const { data, saveSettings } = useApp();
  const router = useRouter();
  const [s, setS] = useState<UserSettings | null>(data?.settings ?? null);
  const [step, setStep] = useState(0);
  const panel = useRef<HTMLDivElement>(null);
  // Default the time zone to the browser's on first run.
  // Initialise from loaded settings (also when /welcome is opened directly); default the time zone to the browser's.
  useEffect(() => {
    if (!data) return;
    const local = Intl.DateTimeFormat().resolvedOptions().timeZone;
    setS((cur) => cur ?? (!data.settings.onboarded && local ? { ...data.settings, timeZone: local } : data.settings));
  }, [data]);
  useGSAP(() => {
    if (!panel.current || prefersReducedMotion()) return;
    gsap.from(panel.current.children, { opacity: 0, y: 12, stagger: 0.05, duration: 0.45, clearProps: "all" });
  }, { dependencies: [step], scope: panel });
  if (!data || !s) return <main className="main"><div className="skeleton" style={{ height: 300 }} /></main>;
  const inBed = s.wakeTime + 1440 - s.sleepTargetMins - s.fallAsleepMins;

  return (
    <main style={{ minHeight: "100dvh", display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 0.8fr)" }} className="welcome">
      <div style={{ padding: "clamp(24px, 5vw, 64px)", maxWidth: 760 }}>
        <div className="wordmark"><PulseMark /><span className="display" style={{ fontSize: "1.6rem" }}>Pulse <span style={{ color: "var(--orange)" }}>Plan</span></span></div>
        <h1 className="h1" style={{ marginTop: 40 }}>Plan the day around<br />how you’re doing.</h1>
        <p className="lede">Three quick steps. Pulse Plan uses these to protect your sleep and fit what you want to do around what you have to do.</p>
        <ol style={{ display: "flex", gap: 20, listStyle: "none", padding: 0, margin: "32px 0 24px" }} aria-label="Progress">
          {STEPS.map((n, i) => (
            <li key={n} aria-current={i === step ? "step" : undefined} className="small" style={{ color: i === step ? "var(--ivory)" : "var(--ivory-3)", fontWeight: i === step ? 700 : 500, borderBottom: `2px solid ${i <= step ? "var(--orange)" : "var(--line)"}`, paddingBottom: 6 }}>
              {i + 1}. {n}
            </li>
          ))}
        </ol>
        <div ref={panel} style={{ display: "grid", gap: 20 }}>
          {step === 0 && (
            <>
              <SleepFields s={s} set={setS} />
              <p className="small" style={{ color: "var(--ivory-2)" }}>With these settings your in-bed target is <strong>{clockLabel(inBed)}</strong> ({clockLabel(s.wakeTime)} − {durationLabel(s.sleepTargetMins)} − {s.fallAsleepMins} min).</p>
            </>
          )}
          {step === 1 && <ActivityFields s={s} set={setS} />}
          {step === 2 && (
            <>
              <NotificationPrefFields s={s} set={setS} />
              <p className="small muted">Reminders appear inside Pulse Plan while it is open. You can turn on browser notifications later in Settings; Pulse Plan never asks for permission on its own.</p>
            </>
          )}
          <div className="row" style={{ marginTop: 8 }}>
            {step > 0 && <button className="btn btn-ghost" onClick={() => setStep(step - 1)}>Back</button>}
            {step < STEPS.length - 1 ? (
              <button className="btn btn-primary" onClick={() => setStep(step + 1)} disabled={step === 1 && !settingsValid(s)}>Continue</button>
            ) : (
              <button className="btn btn-primary btn-lg" onClick={async () => { if (await saveSettings({ ...s, onboarded: true })) router.replace("/today"); }}>Start planning</button>
            )}
          </div>
        </div>
      </div>
      <div className="welcome-art" style={{ position: "sticky", top: 0, height: "100dvh", padding: 16 }}>
        <ActivityImage name={["sleep", "running", "relax"][step]} alt={["A cat asleep under a white duvet", "Runners silhouetted on a road at dusk", "Silhouette stretching on a pier at sunset"][step]} ratio="auto" className="welcome-img" priority />
      </div>
      <style>{`.welcome-img{height:100%}@media(max-width:900px){.welcome{grid-template-columns:1fr!important}.welcome-art{display:none}}`}</style>
    </main>
  );
}
