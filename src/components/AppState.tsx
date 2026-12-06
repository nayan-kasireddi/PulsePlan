"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { SleepSuggestion } from "@/lib/sleep";
import { todayIn } from "@/lib/time";
import type { AcceptedPlan, CheckIn, DailyMetrics, EveningFeedback, FixedEvent, FlexibleActivity, Profile, SleepSession, UserSettings } from "@/lib/types";

export interface PlannerDoc {
  date: string;
  wakeTomorrow: number;
  dayStart: number;
  fixed: FixedEvent[];
  flexible: FlexibleActivity[];
  rejected: string[];
}

export interface AppData {
  profile: Profile;
  /** Real name of the selected participant (admin-unlocked sessions or the participant's own account; else null). */
  profileName: string | null;
  /** Band link status for the selected profile (see components/BandStatus.tsx). */
  band: { state: "linked" | "admin" | "none" | "demo"; profileId: string | null; name: string | null };
  access: { isAdmin: boolean; adminConfigured: boolean; sensorBioConfigured: boolean; accountsEnabled: boolean };
  /** The signed-in person (own email only), or null for guests. */
  account: { email: string; linked: boolean } | null;
  /** Browsing the synthetic demo without an account. */
  guest: boolean;
  /** The linked band's data is older than 3 h: the client asks the server to refresh it. */
  syncDue: boolean;
  settings: UserSettings;
  /** Data-driven sleep suggestion for `date` (applied to settings unless sleepMode is "manual"). */
  sleepSuggestion: SleepSuggestion;
  date: string;
  metrics: DailyMetrics[];
  sleep: SleepSession[];
  lastSync: { at: number; status: string; message: string } | null;
  planner: PlannerDoc | null;
  accepted: AcceptedPlan | null;
  checkIn: CheckIn | null;
  feedback: EveningFeedback | null;
  push: { configured: boolean; publicKey: string | null };
}

export type Toast = { id: number; title: string; body?: string; tone?: "default" | "bad"; actions?: { label: string; onClick: () => void }[]; timeout?: number };

interface Ctx {
  data: AppData | null;
  error: string | null;
  loading: boolean;
  reload: () => Promise<AppData | null>;
  saveSettings: (s: UserSettings) => Promise<boolean>;
  savePlanner: (p: PlannerDoc) => void;
  acceptPlan: (p: PlannerDoc) => Promise<AcceptedPlan | null>;
  saveCheckIn: (c: Omit<CheckIn, "createdAt">) => Promise<boolean>;
  saveFeedback: (f: Omit<EveningFeedback, "createdAt">) => Promise<boolean>;
  toast: (t: Omit<Toast, "id">) => void;
  toasts: Toast[];
  dismiss: (id: number) => void;
  evidenceOpen: boolean;
  setEvidenceOpen: (v: boolean) => void;
  syncing: boolean;
}

const AppCtx = createContext<Ctx | null>(null);

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "content-type": "application/json", ...(init?.headers || {}) }, cache: "no-store" });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error || `Request failed (${res.status})`);
  return body as T;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<AppData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [evidenceOpen, setEvidenceOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const syncTried = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const toast = useCallback(
    (t: Omit<Toast, "id">) => {
      const id = Date.now() + Math.random();
      setToasts((list) => [...list.slice(-3), { ...t, id }]);
      if (t.timeout !== 0) setTimeout(() => dismiss(id), t.timeout ?? 4200);
    },
    [dismiss],
  );

  const reload = useCallback(async () => {
    try {
      setError(null);
      const d = await api<AppData>("/api/state");
      setData(d);
      return d;
    } catch (e) {
      setError((e as Error).message);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
    // Wake the model service early (it sleeps when idle) so advice is quick when someone asks.
    fetch("/api/model/warm", { cache: "no-store" }).catch(() => {});
  }, [reload]);

  // A tab left open overnight: when it comes back into view on a new local day, load today's
  // plan and check-in instead of saving onto yesterday's.
  const dayRef = useRef<{ date: string; tz: string } | null>(null);
  dayRef.current = data ? { date: data.date, tz: data.settings.timeZone } : null;
  useEffect(() => {
    const check = () => {
      const d = dayRef.current;
      if (document.visibilityState !== "visible" || !d) return;
      let today: string;
      try { today = todayIn(d.tz); } catch { return; }
      if (today !== d.date) reload();
    };
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    const t = setInterval(check, 60_000);
    return () => { document.removeEventListener("visibilitychange", check); window.removeEventListener("focus", check); clearInterval(t); };
  }, [reload]);

  // Signed-in, linked accounts: refresh their own band data in the background when it is stale
  // (once per signed-in account per page load).
  const syncFor = data?.account?.email ?? null;
  useEffect(() => { syncTried.current = false; }, [syncFor]);
  useEffect(() => {
    if (!data?.syncDue || syncTried.current) return;
    syncTried.current = true;
    setSyncing(true);
    api<{ ok: boolean; withData?: number }>("/api/me/sync", { method: "POST" })
      .then(async (r) => { if (r.withData != null) { await reload(); } })
      .catch(() => toast({ title: "Couldn’t sync your band", body: "Showing your last synced data.", tone: "bad" }))
      .finally(() => setSyncing(false));
  }, [data?.syncDue, reload]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveSettings = useCallback(
    async (s: UserSettings) => {
      try {
        await api("/api/settings", { method: "PUT", body: JSON.stringify(s) });
        setData((d) => (d ? { ...d, settings: s } : d));
        await reload(); // recompute the sleep suggestion / effective settings server-side
        return true;
      } catch (e) {
        toast({ title: "Settings not saved", body: (e as Error).message, tone: "bad" });
        return false;
      }
    },
    [toast, reload],
  );

  const savePlanner = useCallback(
    (p: PlannerDoc) => {
      setData((d) => (d ? { ...d, planner: p } : d));
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        api("/api/planner", { method: "PUT", body: JSON.stringify(p) }).catch((e) => toast({ title: "Planner not saved", body: (e as Error).message, tone: "bad" }));
      }, 400);
    },
    [toast],
  );

  const acceptPlan = useCallback(
    async (p: PlannerDoc) => {
      try {
        if (saveTimer.current) clearTimeout(saveTimer.current);
        const r = await api<{ accepted: AcceptedPlan }>("/api/plan/accept", { method: "POST", body: JSON.stringify(p) });
        setData((d) => (d ? { ...d, planner: p, accepted: r.accepted } : d));
        // Quietly refresh settings too: a hard workout changes tonight's suggested sleep (rule S5).
        api<AppData>("/api/state").then((fresh) => setData((d) => (d && fresh.date === d.date ? fresh : d))).catch(() => {});
        return r.accepted;
      } catch (e) {
        toast({ title: "Plan not saved", body: (e as Error).message, tone: "bad" });
        return null;
      }
    },
    [toast],
  );

  const saveCheckIn = useCallback(
    async (c: Omit<CheckIn, "createdAt">) => {
      try {
        const r = await api<{ checkIn: CheckIn }>("/api/checkin", { method: "PUT", body: JSON.stringify(c) });
        setData((d) => (d ? { ...d, checkIn: r.checkIn } : d));
        return true;
      } catch (e) {
        toast({ title: "Check-in not saved", body: (e as Error).message, tone: "bad" });
        return false;
      }
    },
    [toast],
  );

  const saveFeedback = useCallback(
    async (f: Omit<EveningFeedback, "createdAt">) => {
      try {
        const r = await api<{ feedback: EveningFeedback }>("/api/feedback", { method: "PUT", body: JSON.stringify(f) });
        setData((d) => (d ? { ...d, feedback: r.feedback } : d));
        return true;
      } catch (e) {
        toast({ title: "Feedback not saved", body: (e as Error).message, tone: "bad" });
        return false;
      }
    },
    [toast],
  );

  const value = useMemo(
    () => ({ data, error, loading, reload, saveSettings, savePlanner, acceptPlan, saveCheckIn, saveFeedback, toast, toasts, dismiss, evidenceOpen, setEvidenceOpen, syncing }),
    [data, error, loading, reload, saveSettings, savePlanner, acceptPlan, saveCheckIn, saveFeedback, toast, toasts, dismiss, evidenceOpen, syncing],
  );
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export function useApp() {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp outside AppProvider");
  return c;
}

export { api };
