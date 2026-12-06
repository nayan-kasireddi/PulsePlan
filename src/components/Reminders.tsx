"use client";
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { useApp } from "./AppState";
import { clockLabel, localMinutes, todayIn } from "@/lib/time";
import { computeSleepTargets } from "@/lib/sleep";

/**
 * Sleep reminders.
 * Channels: (1) in-app while Pulse Plan is open; (2) browser Notification API while the tab is
 * open and only after the user clicks "Enable notifications"; (3) optional Web Push when the server
 * has VAPID keys (closed-app; setup required); (4) downloadable .ics as a calendar fallback.
 * Reminders are derived from the ACCEPTED plan (or, before anything is saved today, from today's
 * suggested bedtime, so reminders work straight after setup). When the plan changes, outdated timers are
 * cleared and replaced. Missed reminders (app closed at the time) are reported, not fired late.
 */
export interface ReminderItem {
  id: string; // stable per plan date + kind
  kind: "winddown" | "inbed";
  at: number; // epoch ms
  label: string;
}

type Status = {
  items: ReminderItem[];
  planVersion: number | null;
  fired: string[];
  missed: string[];
  snoozed: Record<string, number>;
  permission: NotificationPermission | "unsupported";
  replacedAt: number | null;
};

let state: Status = { items: [], planVersion: null, fired: [], missed: [], snoozed: {}, permission: "default", replacedAt: null };
const subs = new Set<() => void>();
function set(p: Partial<Status>) {
  state = { ...state, ...p };
  subs.forEach((f) => f());
}
export function useReminderStatus() {
  return useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => state,
    () => state,
  );
}

const KEY = "pp.reminders.v1";
function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify({ planVersion: state.planVersion, fired: state.fired, missed: state.missed, snoozed: state.snoozed, replacedAt: state.replacedAt }));
  } catch {}
}

export function notificationSupport(): NotificationPermission | "unsupported" {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  return Notification.permission;
}

/** Called only from an explicit user click. */
export async function enableBrowserNotifications(): Promise<NotificationPermission | "unsupported"> {
  if (notificationSupport() === "unsupported") {
    set({ permission: "unsupported" });
    return "unsupported";
  }
  try {
    const p = await Notification.requestPermission();
    set({ permission: p });
    return p;
  } catch {
    set({ permission: "denied" });
    return "denied";
  }
}

export function snooze(id: string, mins: number) {
  set({ snoozed: { ...state.snoozed, [id]: Date.now() + mins * 60000 }, fired: state.fired.filter((f) => f !== id) });
  persist();
}

const MISSED_AFTER = 30 * 60000; // if we only notice a reminder >30 min late, report it as missed

export function ReminderEngine() {
  const { data, toast } = useApp();
  const n = data?.settings.notifications;
  const tz = data?.settings.timeZone ?? "UTC";
  // No saved plan yet (e.g. right after setup): remind from today's suggested bedtime instead.
  const s = data?.settings;
  const fallbackKey = !data?.accepted && data && s && data.date === todayIn(tz) ? `${data.date}|${data.planner?.wakeTomorrow ?? s.wakeTime}|${s.sleepTargetMins}|${s.fallAsleepMins}|${s.notifications.windDownLeadMins}` : null;
  const fallback = useMemo(() => {
    if (!fallbackKey || !data || !s) return null;
    const t = computeSleepTargets({ planDate: data.date, timeZone: tz, wakeTomorrow: data.planner?.wakeTomorrow ?? s.wakeTime, sleepTargetMins: s.sleepTargetMins, fallAsleepMins: s.fallAsleepMins, windDownLeadMins: s.notifications.windDownLeadMins });
    return { date: data.date, windDownUtc: t.windDownUtc, inBedTargetUtc: t.inBedUtc, acceptedAt: -t.inBedUtc }; // negative version: never equals a real save
  }, [fallbackKey]);
  const accepted = data?.accepted ?? fallback;
  const toastRef = useRef(toast);
  toastRef.current = toast;

  // Restore persisted fired/missed state once.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || "null");
      if (saved) set({ planVersion: saved.planVersion, fired: saved.fired ?? [], missed: saved.missed ?? [], snoozed: saved.snoozed ?? {}, replacedAt: saved.replacedAt ?? null });
    } catch {}
    set({ permission: notificationSupport() });
  }, []);

  // Rebuild reminders whenever the accepted plan or preferences change (replaces outdated ones).
  useEffect(() => {
    if (!accepted || !n) {
      set({ items: [] });
      return;
    }
    const items: ReminderItem[] = [];
    if (n.windDownReminder) items.push({ id: `winddown-${accepted.date}`, kind: "winddown", at: accepted.windDownUtc, label: `Start winding down · in bed by ${clockLabel(localMinutes(accepted.inBedTargetUtc, tz))}` });
    if (n.inBedReminder) items.push({ id: `inbed-${accepted.date}`, kind: "inbed", at: accepted.inBedTargetUtc, label: "In-bed target" });
    const changed = state.planVersion !== null && state.planVersion !== accepted.acceptedAt;
    if (changed) {
      // The plan changed: forget fired/missed/snoozed for this date so new times apply.
      const ids = new Set(items.map((i) => i.id));
      set({ fired: state.fired.filter((f) => !ids.has(f)), missed: state.missed.filter((f) => !ids.has(f)), snoozed: Object.fromEntries(Object.entries(state.snoozed).filter(([k]) => !ids.has(k))), replacedAt: Date.now() });
    }
    set({ items, planVersion: accepted.acceptedAt });
    persist();
  }, [accepted, n, tz]);

  // Tick: fire due reminders while open.
  useEffect(() => {
    const tick = () => {
      const now = Date.now();
      for (const it of state.items) {
        const due = state.snoozed[it.id] ?? it.at;
        if (now < due || state.fired.includes(it.id) || state.missed.includes(it.id)) continue;
        if (now - due > MISSED_AFTER && !state.snoozed[it.id]) {
          set({ missed: [...state.missed, it.id] });
          persist();
          continue;
        }
        set({ fired: [...state.fired, it.id] });
        persist();
        const title = it.kind === "winddown" ? "Time to start winding down" : "In-bed target";
        toastRef.current({
          title,
          body: it.label,
          timeout: 0,
          actions: [{ label: `Snooze ${n?.snoozeMins ?? 10} min`, onClick: () => snooze(it.id, n?.snoozeMins ?? 10) }],
        });
        if (notificationSupport() === "granted") {
          try {
            new Notification(`Pulse Plan · ${title}`, { body: it.label, tag: it.id, silent: true });
          } catch {
            /* some browsers only allow notifications from a service worker; in-app toast already shown */
          }
        }
      }
    };
    tick();
    const t = setInterval(tick, 15000);
    const vis = () => document.visibilityState === "visible" && tick();
    document.addEventListener("visibilitychange", vis);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [n?.snoozeMins]);

  return null;
}
