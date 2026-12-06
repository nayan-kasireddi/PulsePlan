"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon, PulseMark } from "./Icon";
import { useApp } from "./AppState";
import { ReminderEngine } from "./Reminders";
import { EvidenceDrawer } from "./Evidence";
import { Prov } from "./ui";
import { gsap, prefersReducedMotion } from "./motion";
import { Ambient, Tagline, usePointerFx } from "./fx";
import { BandStatusLine } from "./BandStatus";
import { SOURCE_LABEL } from "@/lib/types";

const NAV = [
  { href: "/home", label: "Home", icon: "home" },
  { href: "/planner", label: "Plan", icon: "planner" },
  { href: "/trends", label: "Trends", icon: "trends" },
  { href: "/settings", label: "Settings", icon: "settings" },
] as const;

function BrandIntro() {
  const [show, setShow] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (sessionStorage.getItem("pp.intro") || prefersReducedMotion()) return;
    sessionStorage.setItem("pp.intro", "1");
    setShow(true);
  }, []);
  useEffect(() => {
    if (!show || !root.current) return;
    const r = root.current;
    const path = r.querySelector<SVGPathElement>(".pulse-path");
    const len = path?.getTotalLength() ?? 60;
    const tl = gsap.timeline({ onComplete: () => setShow(false) });
    if (path) tl.fromTo(path, { strokeDasharray: len, strokeDashoffset: len }, { strokeDashoffset: 0, duration: 0.6, ease: "power2.inOut" });
    tl.from(r.querySelectorAll(".intro-word span"), { yPercent: 110, duration: 0.5, stagger: 0.06, ease: "expo.out" }, 0.15)
      .to(r, { opacity: 0, duration: 0.35, ease: "power1.out" }, "+=0.15");
    return () => { tl.kill(); };
  }, [show]);
  if (!show) return null;
  return (
    <div className="intro" ref={root} aria-hidden>
      <div className="intro-mark">
        <PulseMark size={64} />
        <div className="intro-word display"><span>Pulse</span>&nbsp;<span style={{ color: "var(--orange)" }}>Plan</span></div>
      </div>
    </div>
  );
}

function Toasts() {
  const { toasts, dismiss } = useApp();
  const ref = useRef<HTMLDivElement>(null);
  const count = useRef(0);
  useEffect(() => {
    if (toasts.length > count.current && ref.current && !prefersReducedMotion()) {
      const last = ref.current.lastElementChild;
      if (last) gsap.from(last, { y: 18, opacity: 0, duration: 0.35 });
    }
    count.current = toasts.length;
  }, [toasts]);
  return (
    <div className="toasts" ref={ref} role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className="toast" style={t.tone === "bad" ? { background: "#ffd9d2" } : undefined}>
          <Icon name={t.tone === "bad" ? "alert" : "bell"} />
          <div style={{ flex: 1 }}>
            <div className="toast-title">{t.title}</div>
            {t.body && <div className="small">{t.body}</div>}
            {t.actions && (
              <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
                {t.actions.map((a) => (
                  <button key={a.label} className="btn btn-sm" onClick={() => { a.onClick(); dismiss(t.id); }}>{a.label}</button>
                ))}
              </div>
            )}
          </div>
          <button className="btn btn-ghost btn-sm" style={{ color: "var(--paper-ink)" }} onClick={() => dismiss(t.id)} aria-label="Dismiss">
            <Icon name="close" size={16} />
          </button>
        </div>
      ))}
    </div>
  );
}

/** The daily "Welcome back" wake-up question is asked at most once per day per browser tab session. */
export const WAKE_ASKED_KEY = "pp.wakeAsked";
function wakeAskedToday(date: string): boolean {
  try { return sessionStorage.getItem(WAKE_ASKED_KEY) === date; } catch { return false; }
}

function SourceBadge() {
  const { data } = useApp();
  if (!data) return null;
  return data.profile.source === "synthetic_demo" ? <Prov kind="synthetic">Synthetic demo data</Prov> : <Prov kind="measured">{SOURCE_LABEL[data.profile.source]}</Prov>;
}

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const { data, error, loading, reload, setEvidenceOpen } = useApp();
  const active = (href: string) => (path === href || path.startsWith(href + "/") ? "page" : undefined);
  const here = NAV.find((n) => active(n.href));
  usePointerFx();

  // Start: sign in (or choose the demo) → first-time setup once → then each day, a returning
  // account is asked only for tomorrow's wake-up time ("Welcome back"), then the app.
  const needsLogin = Boolean(data && data.access.accountsEnabled && !data.account && !data.guest);
  useEffect(() => {
    if (!data) return;
    if (needsLogin) { if (path !== "/login") router.replace("/login"); return; }
    if (path === "/login") return; // the login page moves on by itself after sign-in
    if (!data.settings.onboarded) { if (path !== "/welcome") router.replace("/welcome"); return; }
    if (data.account && !data.planner && path !== "/welcome-back" && path !== "/welcome" && !wakeAskedToday(data.date)) router.replace("/welcome-back");
  }, [data, needsLogin, path, router]);

  if (path === "/welcome" || path === "/login" || path === "/welcome-back") return <>{children}<Toasts /></>;

  return (
    <>
    <Ambient />
    <div className="shell">
      <a href="#main" className="sr-only">Skip to content</a>
      <BrandIntro />
      <aside className="rail">
        <Link href="/home" className="wordmark" aria-label="Pulse Plan home">
          <PulseMark size={34} />
          <span className="display">Pulse <span style={{ color: "var(--orange)" }}>Plan</span></span>
        </Link>
        <Tagline size="sm" className="rail-tag" />
        <nav className="nav" aria-label="Main">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} aria-current={active(n.href)}>
              <Icon name={n.icon} />
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="rail-foot">
          <button className="btn btn-ghost btn-sm" style={{ justifyContent: "flex-start", paddingLeft: 12 }} onClick={() => setEvidenceOpen(true)}>
            <Icon name="info" size={16} /> About your data
          </button>
          {data && (
            <div className="small rail-who" style={{ padding: "0 12px" }}>
              <BandStatusLine d={data} className="rail-band" />
              <div className="tiny muted rail-email">{data.account ? data.account.email : "Guest"}</div>
              <SourceBadge />
            </div>
          )}
        </div>
      </aside>
      <main id="main" className="main">
        <div className="mobile-head">
          <Link href="/home" className="wordmark" aria-label="Pulse Plan home">
            <PulseMark size={26} />
            <span className="display" style={{ fontSize: "1.4rem" }}>Pulse <span style={{ color: "var(--orange)" }}>Plan</span></span>
          </Link>
          <button className="btn btn-ghost btn-sm" onClick={() => setEvidenceOpen(true)}>
            <Icon name="info" size={18} /> About data
          </button>
        </div>
        {error ? (
          <div className="panel" role="alert" style={{ maxWidth: 560 }}>
            <h1 className="h2">Pulse Plan could not load</h1>
            <p className="muted" style={{ margin: "8px 0 16px" }}>{error}</p>
            <button className="btn btn-primary" onClick={reload}><Icon name="refresh" /> Try again</button>
          </div>
        ) : loading || !data ? (
          <div aria-busy="true" aria-label="Loading">
            <div className="skeleton" style={{ height: 56, width: "50%", marginBottom: 24 }} />
            <div className="skeleton" style={{ height: 180, marginBottom: 16 }} />
            <div className="skeleton" style={{ height: 120 }} />
          </div>
        ) : (
          <>
            {here?.href !== "/home" && (
              <nav className="crumb" aria-label="Breadcrumb">
                <Link href="/home" className="back-home magnetic"><Icon name="back" size={18} /> Home</Link>
                {here && <span className="crumb-here" aria-current="page">{here.label}</span>}
              </nav>
            )}
            {children}
          </>
        )}
      </main>
      <nav className="tabbar" aria-label="Main">
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} aria-current={active(n.href)}>
            <Icon name={n.icon} />
            {n.label}
          </Link>
        ))}
      </nav>
      {data && <ReminderEngine />}
      <EvidenceDrawer />
      <Toasts />
    </div>
    </>
  );
}
