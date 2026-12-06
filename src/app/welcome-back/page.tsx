"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, useApp } from "@/components/AppState";
import { Icon, PulseMark } from "@/components/Icon";
import { Ambient, BandShowcase, Tagline } from "@/components/fx";
import { BandStatusLine } from "@/components/BandStatus";
import { WakePicker } from "@/components/WakePicker";
import { WAKE_ASKED_KEY } from "@/components/Shell";
import { gsap, useGSAP } from "@/components/motion";
import { emptyDoc } from "@/lib/plannerDoc";
import { clockLabel, durationLabel } from "@/lib/time";

/** First word of a real-looking name ("Sai Pavan K." → "Sai"); app usernames are not used as greetings. */
function firstName(name: string | null): string | null {
  const w = name?.trim().split(/\s+/)[0] ?? "";
  return /^[A-Z][a-z'’-]{1,20}$/.test(w) && name!.trim().includes(" ") ? w : null;
}

/**
 * Returning accounts skip the setup: the only daily question is tomorrow's wake-up time
 * (saved on today's plan, so the bedtime suggestion follows it). Everything else stays in Settings.
 */
export default function WelcomeBack() {
  const { data, reload } = useApp();
  const router = useRouter();
  const [wake, setWake] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!data) return;
    if (!data.account || !data.settings.onboarded) { router.replace("/home"); return; }
    setWake((w) => w ?? data.planner?.wakeTomorrow ?? data.settings.wakeTime);
  }, [data, router]);

  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.from("[data-in]", { opacity: 0, y: 24, stagger: 0.07, duration: 0.8, ease: "expo.out", clearProps: "opacity,transform" });
      gsap.from(".wb-title .w", { yPercent: 115, duration: 1, stagger: 0.08, ease: "expo.out" });
    });
    return () => mm.revert();
  }, { scope: root, dependencies: [wake == null] });

  if (!data || wake == null) return <main className="welcome"><Ambient /><div className="skeleton" style={{ height: 300, margin: 48 }} /></main>;

  const first = firstName(data.profileName);
  const words = ["Welcome", first ? "back," : "back.", ...(first ? [`${first}.`] : [])];
  const sug = data.sleepSuggestion;
  const inBed = (wake - sug.inBedMins + 2880) % 1440;
  const day = new Date(`${data.date}T12:00:00`).toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });

  const go = async () => {
    setBusy(true); setErr(null);
    try {
      const base = data.planner && data.planner.date === data.date ? data.planner : emptyDoc(data.date, data.settings);
      await api("/api/planner", { method: "PUT", body: JSON.stringify({ ...base, wakeTomorrow: wake }) });
      try { sessionStorage.setItem(WAKE_ASKED_KEY, data.date); } catch {}
      await reload();
      router.replace("/home");
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <main className="welcome wb" ref={root}>
      <Ambient />
      <div className="welcome-main">
        <div className="wordmark" data-in><PulseMark size={34} /><span className="display">Pulse <span style={{ color: "var(--orange)" }}>Plan</span></span></div>
        <div className="welcome-step">
          <span className="eyebrow" data-in>{day}</span>
          <h1 className="welcome-h wb-title" aria-label={words.join(" ")}>
            {words.map((w, i) => <span key={w + i} aria-hidden>{i > 0 && " "}<span className="mask"><span className="w">{w}</span></span></span>)}
          </h1>
          <div data-in><BandStatusLine d={data} /></div>
          <h2 className="h2 wb-q" data-in>When do you want to wake up tomorrow?</h2>
          <div data-in><WakePicker value={wake} onChange={setWake} /></div>
          <p className="wb-bed" data-in>
            <Icon name="moon" size={18} /> Suggested bedtime <b className="num">{clockLabel(inBed)}</b>
            <span className="muted"> · {durationLabel(sug.asleepMins)} of sleep + {sug.settleMins} min to settle</span>
          </p>
          {err && <p className="error-text" role="alert">{err}</p>}
          <button className="btn btn-primary btn-xl magnetic" data-in onClick={go} disabled={busy}>{busy ? "One moment…" : "Plan my day"} <Icon name="arrowRight" /></button>
          <p className="tiny muted" data-in>Your setup is saved. Change activities, reminders or your usual wake-up time any time in Settings.</p>
        </div>
      </div>
      <div className="welcome-art" aria-hidden>
        <BandShowcase size={250} className="welcome-band" />
        <div className="wb-tag"><Tagline size="lg" /></div>
      </div>
    </main>
  );
}
