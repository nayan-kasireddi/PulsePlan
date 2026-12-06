"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, useApp } from "@/components/AppState";
import { Icon, PulseMark } from "@/components/Icon";
import { Ambient, BandShowcase, Tagline } from "@/components/fx";
import { gsap, useGSAP } from "@/components/motion";
import { DemoReel } from "@/components/Demo";

type Mode = "signin" | "signup";

export default function LoginPage() {
  const { reload, data } = useApp();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  // The intro plays first on a fresh visit and after every sign-out (sign-out clears "pp.demo").
  const [intro, setIntro] = useState(false);
  useEffect(() => { try { if (!sessionStorage.getItem("pp.demo")) setIntro(true); } catch {} }, []);
  // Already signed in (or exploring)? Skip the form.
  useEffect(() => {
    if (data && (data.account || data.guest) && !busy) router.replace("/home");
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.from("[data-in]", { opacity: 0, y: 26, stagger: 0.07, duration: 0.8, ease: "expo.out", clearProps: "opacity,transform" });
      gsap.from(".login-title .w", { yPercent: 115, duration: 1, stagger: 0.07, ease: "expo.out" });
    });
    return () => mm.revert();
  }, { scope: root, dependencies: [mode, intro] });

  // New accounts (and guests) get the one-time setup; returning accounts only confirm tomorrow's wake-up.
  const enter = async () => {
    const d = await reload();
    router.replace(d?.account && d.settings.onboarded ? "/welcome-back" : d?.settings.onboarded ? "/home" : "/welcome");
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setBusy("submit");
    try {
      if (mode === "signup") await api("/api/auth/signup", { method: "POST", body: JSON.stringify({ email, password, code: code || undefined }) });
      else await api("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
      await enter();
    } catch (e2) {
      setErr((e2 as Error).message);
      setBusy(null);
    }
  };

  const demo = async () => {
    setBusy("demo");
    try { await api("/api/auth/guest", { method: "POST" }); await enter(); } catch (e2) { setErr((e2 as Error).message); setBusy(null); }
  };

  const disabled = data ? !data.access.accountsEnabled : false;
  if (intro) return <main className="welcome"><Ambient /><DemoReel cta="Get started" onDone={() => setIntro(false)} /></main>;

  return (
    <main className="welcome login" ref={root}>
      <Ambient />
      <div className="welcome-main">
        <div className="wordmark" data-in><PulseMark size={34} /><span className="display">Pulse <span style={{ color: "var(--orange)" }}>Plan</span></span></div>
        <div className="welcome-step login-step">
          <div data-in><Tagline size="lg" /></div>
          <h1 className="welcome-h login-title">
            {(mode === "signin" ? "Welcome back." : "Create your account.").split(" ").map((w, i) => <span key={w + i}>{i > 0 && " "}<span className="mask"><span className="w">{w}</span></span></span>)}
          </h1>

          <div className="seg login-seg" role="tablist" aria-label="Sign in or create an account" data-in>
            <button role="tab" aria-selected={mode === "signin"} onClick={() => { setMode("signin"); setErr(null); }}>Sign in</button>
            <button role="tab" aria-selected={mode === "signup"} onClick={() => { setMode("signup"); setErr(null); }}>Create account</button>
          </div>

          {disabled ? (
            <p className="small muted">Accounts aren’t set up on this server yet. You can still explore the demo.</p>
          ) : (
            <form className="login-form" onSubmit={submit} data-in noValidate>
              <div className="field">
                <label htmlFor="lg-email">Email</label>
                <input id="lg-email" className="input input-lg" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
              </div>
              <div className="field">
                <label htmlFor="lg-pass">Password</label>
                <div className="pw">
                  <input id="lg-pass" className="input input-lg" type={show ? "text" : "password"} autoComplete={mode === "signup" ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={mode === "signup" ? 8 : 1} aria-describedby={mode === "signup" ? "pw-hint" : undefined} />
                  <button type="button" className="btn btn-ghost btn-sm pw-toggle" onClick={() => setShow(!show)} aria-pressed={show}>{show ? "Hide" : "Show"}</button>
                </div>
                {mode === "signup" && <span id="pw-hint" className="hint">At least 8 characters.</span>}
              </div>
              {mode === "signup" && (
                <div className="field">
                  <label htmlFor="lg-code">Band code <span className="muted">(from your study team)</span></label>
                  <input id="lg-code" className="input input-lg num code-input" autoComplete="one-time-code" placeholder="ABCD-EFGH" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={12} aria-describedby="code-hint" />
                  <span id="code-hint" className="hint">Links your Sensor Bio band so you see your own data. No code yet? Add it later in Settings.</span>
                </div>
              )}
              {err && <p className="error-text" role="alert">{err}</p>}
              <button className="btn btn-primary btn-xl btn-block magnetic" disabled={!!busy || !email || !password}>
                {busy === "submit" ? "One moment…" : mode === "signin" ? "Sign in" : "Create account"} <Icon name="arrowRight" />
              </button>
            </form>
          )}

          <div className="login-or" data-in><span>or</span></div>
          <button className="btn btn-block btn-lg" onClick={demo} disabled={!!busy} data-in>
            <Icon name="play" size={16} /> {busy === "demo" ? "Opening…" : "Explore with demo data"}
          </button>
          <p className="tiny muted" data-in>Demo data is made up. Your band data is only shown after you sign in with your own code.</p>
        </div>
      </div>
      <div className="welcome-art" aria-hidden>
        <BandShowcase size={250} className="welcome-band" />
      </div>
    </main>
  );
}
