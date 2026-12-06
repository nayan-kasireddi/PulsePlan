"use client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import { useApp } from "./AppState";
import { enableBrowserNotifications, notificationSupport } from "./Reminders";
import { gsap, prefersReducedMotion } from "./motion";

/** Remembers the person's choice on this browser; cleared by Settings → Start over. */
export const NOTIFY_PICK_KEY = "pp.notifPrompt.v1";

/**
 * Home banner asking a new user to turn on notifications. It stays until they enable
 * notifications or close it with ×, and never comes back after either choice.
 * Hidden when notifications are already on, blocked, or unsupported.
 */
export function NotifyPrompt() {
  const { toast } = useApp();
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let pick: string | null = null;
    try { pick = localStorage.getItem(NOTIFY_PICK_KEY); } catch {}
    setShow(!pick && notificationSupport() === "default");
  }, []);

  useEffect(() => {
    if (show && ref.current && !prefersReducedMotion()) gsap.from(ref.current, { y: -16, opacity: 0, scale: 0.98, duration: 0.7, ease: "expo.out", delay: 0.4 });
  }, [show]);

  const close = (pick: "enabled" | "dismissed" | "blocked") => {
    try { localStorage.setItem(NOTIFY_PICK_KEY, pick); } catch {}
    const el = ref.current;
    if (!el || prefersReducedMotion()) return setShow(false);
    gsap.to(el, { height: 0, opacity: 0, marginBottom: -20, paddingTop: 0, paddingBottom: 0, duration: 0.45, ease: "power2.in", onComplete: () => setShow(false) });
  };

  const enable = async () => {
    setBusy(true);
    const p = await enableBrowserNotifications();
    setBusy(false);
    if (p === "granted") {
      toast({ title: "Notifications on", body: "We’ll nudge you when it’s time to wind down and go to bed." });
      close("enabled");
    } else if (p === "denied") {
      toast({ title: "Notifications are blocked", body: "Allow them for this site in your browser settings. In-app reminders still work.", tone: "bad" });
      close("blocked");
    }
    // "default" = the browser prompt was dismissed: keep the banner so they can try again.
  };

  if (!show) return null;
  return (
    <div ref={ref} className="notify" role="region" aria-label="Turn on notifications">
      <span className="notify-ic" aria-hidden><Icon name="bell" size={24} /></span>
      <div className="notify-text">
        <strong>Turn on bedtime reminders</strong>
        <span>Get a nudge when it’s time to wind down and go to bed.</span>
      </div>
      <button className="btn btn-primary magnetic" onClick={enable} disabled={busy}>{busy ? "Asking…" : "Enable notifications"}</button>
      <button className="btn btn-ghost icon-btn notify-x" onClick={() => close("dismissed")} aria-label="Not now, hide this"><Icon name="close" size={18} /></button>
    </div>
  );
}
