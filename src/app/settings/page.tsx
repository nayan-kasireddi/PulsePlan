"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BandStatusLine, bandStatus } from "@/components/BandStatus";
import { WAKE_ASKED_KEY } from "@/components/Shell";
import { api, useApp } from "@/components/AppState";
import { Icon } from "@/components/Icon";
import { Notice, Prov } from "@/components/ui";
import { ActivityFields, NotificationPrefFields, SleepFields, settingsValid } from "@/components/SettingsForm";
import { enableBrowserNotifications, useReminderStatus } from "@/components/Reminders";
import { clockLabel, localMinutes } from "@/lib/time";
import { SOURCE_LABEL, type UserSettings } from "@/lib/types";

function ChannelRow({ name, state, detail }: { name: string; state: "on" | "off" | "setup" | "blocked"; detail: React.ReactNode }) {
  const color = state === "on" ? "var(--good)" : state === "blocked" ? "var(--bad)" : state === "setup" ? "var(--warn)" : "var(--ivory-3)";
  const word = state === "on" ? "Working" : state === "blocked" ? "Blocked" : state === "setup" ? "Setup required" : "Off";
  return (
    <div className="item" style={{ gridTemplateColumns: "1fr auto" }}>
      <div><div className="item-title">{name}</div><div className="item-meta">{detail}</div></div>
      <span className="small" style={{ color, fontWeight: 650, display: "inline-flex", gap: 6, alignItems: "center" }}>
        <Icon name={state === "on" ? "check" : state === "blocked" ? "x" : "alert"} size={16} /> {word}
      </span>
    </div>
  );
}

function Notifications() {
  const { data } = useApp();
  const st = useReminderStatus();
  const [pushMsg, setPushMsg] = useState<string | null>(null);
  const perm = st.permission;
  const tz = data!.settings.timeZone;
  const askPush = async () => {
    try {
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) return setPushMsg("This browser does not support Web Push.");
      if (Notification.permission !== "granted" && (await enableBrowserNotifications()) !== "granted") return setPushMsg("Notification permission was not granted.");
      const reg = await navigator.serviceWorker.register("/sw.js");
      const key = data!.push.publicKey!;
      const pad = "=".repeat((4 - (key.length % 4)) % 4);
      const raw = atob((key + pad).replace(/-/g, "+").replace(/_/g, "/"));
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, (c) => c.charCodeAt(0)) });
      await api("/api/push/subscribe", { method: "POST", body: JSON.stringify({ subscription: sub.toJSON(), date: data!.date }) });
      setPushMsg("Subscribed. Delivery depends on this server staying up (in-process scheduling) and has not been verified end to end.");
    } catch (e) {
      setPushMsg(`Could not subscribe: ${(e as Error).message}`);
    }
  };
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <ul className="item-list">
        <ChannelRow name="In-app reminders" state="on" detail="Shown as a banner while Pulse Plan is open in a tab. Missed reminders are reported, not shown late." />
        <ChannelRow
          name="Browser notifications"
          state={perm === "granted" ? "on" : perm === "denied" ? "blocked" : perm === "unsupported" ? "setup" : "off"}
          detail={perm === "denied" ? "Permission was denied. Allow notifications for this site in your browser settings to turn this on. In-app reminders keep working." : perm === "unsupported" ? "This browser does not support notifications." : "Works while a Pulse Plan tab is open (even in the background)."}
        />
        <ChannelRow name="Closed-app push" state={data!.push.configured ? "off" : "setup"} detail={data!.push.configured ? "Server has VAPID keys. Subscribe below; not yet verified end to end." : "Needs VAPID keys on the server (see README). Until then, reminders only arrive while the app is open."} />
        <ChannelRow name="Calendar file" state={data!.accepted ? "on" : "off"} detail={data!.accepted ? <a href={`/api/reminders/ics?date=${data!.date}`}>Download tonight’s reminders (.ics)</a> : "Save a plan to create a calendar file."} />
      </ul>
      <div className="row">
        {perm !== "granted" && perm !== "unsupported" && (
          <button className="btn btn-primary" onClick={() => enableBrowserNotifications()} disabled={perm === "denied"}><Icon name="bell" /> Enable notifications</button>
        )}
        {data!.push.configured && <button className="btn" onClick={askPush}>Subscribe to closed-app push</button>}
      </div>
      {pushMsg && <Notice>{pushMsg}</Notice>}
      <div>
        <h3 className="h3">Scheduled reminders</h3>
        {st.items.length === 0 ? (
          <p className="small muted" style={{ marginTop: 6 }}>None. Accept or save a plan in the Planner to schedule tonight’s reminders.</p>
        ) : (
          <ul className="small" style={{ margin: "6px 0 0", paddingLeft: 18, display: "grid", gap: 4 }}>
            {st.items.map((i) => (
              <li key={i.id}>
                {i.kind === "winddown" ? "Wind-down" : "In-bed"} at {clockLabel(localMinutes(st.snoozed[i.id] ?? i.at, tz))}
                {st.fired.includes(i.id) ? " · shown" : st.missed.includes(i.id) ? " · missed (app was closed)" : st.snoozed[i.id] ? " · snoozed" : " · pending"}
              </li>
            ))}
          </ul>
        )}
        {st.replacedAt && <p className="hint" style={{ marginTop: 6 }}>Outdated reminders were replaced when the plan changed at {new Date(st.replacedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.</p>}
      </div>
    </div>
  );
}

const DEMO_PERSONAS = [
  { id: "demo", name: "Well rested", blurb: "About 8 h a night, steady HRV and resting heart rate, recovery 86/100." },
  { id: "demo-tired", name: "Short on sleep", blurb: "4 h last night after a short week. HRV down, resting heart rate up, recovery 34/100." },
];

function DataSource() {
  const { data, reload, toast } = useApp();
  const d = data!;
  const [pass, setPass] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [profiles, setProfiles] = useState<{ id: string; label: string; name: string | null; source: string; linked?: boolean; lastSync: { at: number; status: string; message: string } | null }[]>([]);
  const [invites, setInvites] = useState<Record<string, string>>({});
  const [q, setQ] = useState("");
  const who = (p: { id: string; label: string; name: string | null }) => p.name ?? p.label;
  const shown = q.trim() ? profiles.filter((p) => `${p.name ?? ""} ${p.id} ${p.label}`.toLowerCase().includes(q.trim().toLowerCase())) : profiles;
  const invite = async (id: string) => {
    setBusy(`inv-${id}`);
    try { const r = await api<{ code: string }>("/api/admin/invite", { method: "POST", body: JSON.stringify({ profileId: id }) }); setInvites((m) => ({ ...m, [id]: r.code })); }
    catch (e) { toast({ title: "Could not create a code", body: (e as Error).message, tone: "bad" }); }
    setBusy(null);
  };
  const [csv, setCsv] = useState<{ name: string; text: string } | null>(null);
  const [asOf, setAsOf] = useState("");

  const loadProfiles = async () => {
    try { setProfiles((await api<{ profiles: typeof profiles }>("/api/admin/roster")).profiles); } catch {}
  };
  useEffect(() => { if (d.access.isAdmin) loadProfiles(); }, [d.access.isAdmin]); // eslint-disable-line react-hooks/exhaustive-deps

  const select = async (id: string) => {
    setBusy(`sel-${id}`);
    try { await api("/api/profile", { method: "POST", body: JSON.stringify({ profileId: id }) }); await reload(); const p = profiles.find((x) => x.id === id); const persona = DEMO_PERSONAS.find((x) => x.id === id); toast({ title: `Switched to ${persona ? `the ${persona.name.toLowerCase()} demo person` : id === "mine" ? "your band" : p ? who(p) : id.toUpperCase()}` }); }
    catch (e) { toast({ title: "Could not switch profile", body: (e as Error).message, tone: "bad" }); }
    setBusy(null);
  };

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <div className="row" style={{ gap: 12 }}>
        <BandStatusLine d={d} />
        {d.profile.source === "synthetic_demo" ? <Prov kind="synthetic">Synthetic demo data</Prov> : <Prov kind="measured">{SOURCE_LABEL[d.profile.source]}</Prov>}
      </div>
      <div className="persona-pick" role="group" aria-labelledby="persona-h">
        <div>
          <h3 id="persona-h" className="h3">Demo people</h3>
          <p className="small muted">Made-up (synthetic) data for showing how Pulse Plan reacts. Not real people.</p>
        </div>
        <div className="persona-grid">
          {DEMO_PERSONAS.map((p) => {
            const on = d.profile.id === p.id;
            return (
              <button key={p.id} className="persona" aria-pressed={on} disabled={busy === `sel-${p.id}`} onClick={() => !on && select(p.id)}>
                <span className="persona-name">{p.name}{on && <span className="persona-on">In use</span>}</span>
                <span className="small muted">{p.blurb}</span>
              </button>
            );
          })}
          {d.account?.linked && d.profile.source === "synthetic_demo" && (
            <button className="persona" onClick={() => select("mine")} disabled={busy === "sel-mine"}>
              <span className="persona-name">My band</span>
              <span className="small muted">Go back to your own Sensor Bio data.</span>
            </button>
          )}
        </div>
      </div>
      {!d.access.isAdmin ? (
        <>
          <p className="small muted">Real participant data is kept behind a local admin passcode.</p>
          {d.access.adminConfigured ? (
            <form className="row" onSubmit={async (e) => {
              e.preventDefault(); setErr(null); setBusy("unlock");
              try { await api("/api/access", { method: "POST", body: JSON.stringify({ passcode: pass }) }); setPass(""); await reload(); toast({ title: "Real-data access unlocked for 12 hours", body: d.account ? "On every device signed in to this account." : undefined }); }
              catch (e2) { setErr((e2 as Error).message); }
              setBusy(null);
            }}>
              <div className="field" style={{ flex: 1, minWidth: 220 }}>
                <label htmlFor="pass">Admin passcode</label>
                <input id="pass" type="password" autoComplete="current-password" className="input" value={pass} onChange={(e) => setPass(e.target.value)} aria-invalid={!!err} aria-describedby={err ? "pass-err" : undefined} />
              </div>
              <button className="btn" disabled={!pass || busy === "unlock"}><Icon name="lock" /> Unlock</button>
              {err && <p id="pass-err" className="error-text" role="alert" style={{ width: "100%" }}>{err}</p>}
            </form>
          ) : (
            <Notice tone="warn">Real-data access is not set up. Add <code>PULSEPLAN_ADMIN_PASSCODE</code> to <code>.env.local</code> and restart the server.</Notice>
          )}
        </>
      ) : (
        <>
          <div className="row">
            <button className="btn btn-sm" disabled={!d.access.sensorBioConfigured || busy === "roster"} onClick={async () => {
              setBusy("roster");
              try { const r = await api<{ count: number }>(`/api/admin/roster?tz=${encodeURIComponent(d.settings.timeZone)}`, { method: "POST" }); toast({ title: `Roster refreshed: ${r.count} participants` }); await loadProfiles(); }
              catch (e) { toast({ title: "Roster refresh failed", body: (e as Error).message, tone: "bad" }); }
              setBusy(null);
            }}><Icon name="refresh" size={16} /> {busy === "roster" ? "Refreshing…" : "Refresh roster from Sensor Bio"}</button>
            <button className="btn btn-sm btn-ghost" title={d.account ? "Locks admin access on every device signed in to this account" : undefined} onClick={async () => { await api("/api/access", { method: "DELETE" }); await reload(); }}>Lock</button>
          </div>
          {!d.access.sensorBioConfigured && <Notice tone="warn">Sensor Bio is not connected. Add <code>SENSORBIO_API_KEY</code> to <code>.env.local</code> and restart. CSV import below still works.</Notice>}
          {profiles.length > 0 && (
            <div className="field">
              <label htmlFor="roster-q">Find a participant</label>
              <input id="roster-q" type="search" className="input" placeholder="Name or ID, e.g. P06" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
              <span className="hint">Names come from Sensor Bio and are only shown while admin access is unlocked. Participants never see each other’s names.</span>
            </div>
          )}
          {profiles.length > 0 && shown.length === 0 && <p className="small muted">No participant matches “{q}”.</p>}
          {shown.length > 0 && (
            <div style={{ maxHeight: 420, overflowY: "auto", border: "1px solid var(--line)", borderRadius: 10, padding: "0 12px" }}>
              <ul className="item-list">
                {shown.map((p) => (
                  <li key={p.id} className="item">
                    <div>
                      <div className="item-title">{who(p)}{p.name && <span className="small muted num"> · {p.id.toUpperCase()}</span>}{d.profile.id === p.id && <span className="small" style={{ color: "var(--orange-hi)" }}> · active</span>}{p.linked && <span className="small muted"> · account linked</span>}</div>
                      {invites[p.id] && (
                        <div className="invite-code" role="status">
                          <span className="tiny muted">One-time band code (valid 30 days, shown once):</span>
                          <code className="num">{invites[p.id]}</code>
                          <button type="button" className="btn btn-sm" onClick={() => navigator.clipboard?.writeText(invites[p.id]).then(() => toast({ title: "Code copied" }))}>Copy</button>
                        </div>
                      )}
                      <div className="item-meta">{p.lastSync ? `${p.lastSync.status}: ${p.lastSync.message} (${new Date(p.lastSync.at).toLocaleString()})` : "Not synced yet"}</div>
                    </div>
                    <div className="item-actions">
                      {p.source === "sensorbio_api" && (
                        <button className="btn btn-sm" disabled={busy === `sync-${p.id}`} onClick={async () => {
                          setBusy(`sync-${p.id}`);
                          try { const r = await api<{ withData: number; sessions: number }>("/api/admin/sync", { method: "POST", body: JSON.stringify({ profileId: p.id, days: 14 }) }); toast({ title: `Synced ${who(p)}`, body: `${r.withData} of 14 days with measurements, ${r.sessions} sleep sessions.` }); await loadProfiles(); if (d.profile.id === p.id) await reload(); }
                          catch (e) { toast({ title: "Sync failed", body: `${(e as Error).message} You can retry.`, tone: "bad" }); }
                          setBusy(null);
                        }}>{busy === `sync-${p.id}` ? "Syncing…" : "Sync 14 days"}</button>
                      )}
                      <button className="btn btn-sm" disabled={!!busy} onClick={() => invite(p.id)}>{busy === `inv-${p.id}` ? "…" : "Band code"}</button>
                      <button className="btn btn-sm btn-primary" disabled={d.profile.id === p.id || !!busy} onClick={() => select(p.id)}>Use</button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="panel" style={{ display: "grid", gap: 12 }}>
            <h3 className="h3">Import a Sensor Bio export</h3>
            <p className="small muted">Daily summary CSV. Names and emails are replaced with private pseudonyms on this server. Calories, averages and “vs baseline” columns are not imported until their definitions are verified.</p>
            <input type="file" accept=".csv,text/csv" className="input" aria-label="Choose CSV export" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setCsv({ name: f.name, text: await f.text() }); }} />
            <div className="field" style={{ maxWidth: 260 }}>
              <label htmlFor="asof">Measurement date for this summary</label>
              <input id="asof" type="date" className="input" value={asOf} onChange={(e) => setAsOf(e.target.value)} />
              <span className="hint">The summary has no per-row date. Leave empty to use each row’s Last Sync date.</span>
            </div>
            <button className="btn" style={{ justifySelf: "start" }} disabled={!csv || busy === "import"} onClick={async () => {
              setBusy("import");
              try { const r = await api<{ rows: number; participants: number; warnings: string[]; ignoredColumns: string[] }>("/api/admin/import", { method: "POST", body: JSON.stringify({ format: "summary_csv", text: csv!.text, asOfDate: asOf || undefined, timeZone: d.settings.timeZone }) }); toast({ title: `Imported ${r.rows} rows for ${r.participants} participants`, body: r.warnings.length ? `${r.warnings.length} warnings.` : `Ignored columns: ${r.ignoredColumns.join(", ") || "none"}.` }); await loadProfiles(); }
              catch (e) { toast({ title: "Import failed", body: (e as Error).message, tone: "bad" }); }
              setBusy(null);
            }}>{busy === "import" ? "Importing…" : `Import ${csv?.name ?? "file"}`}</button>
          </div>
        </>
      )}
    </div>
  );
}

/** Who is signed in, whether their band is linked, link with a code, sign out. */
/**
 * Account + band status, and the one way out: "Sign out". It ends the session and any admin
 * access, forgets this browser's local reminders and prompts, and plays the intro again.
 * Accounts keep their setup and plans; a guest's demo setup is wiped so the next person starts fresh.
 */
function AccountCard() {
  const { data, reload, toast } = useApp();
  const router = useRouter();
  const d = data!;
  const [code, setCode] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const signOut = async () => {
    setBusy("out");
    try {
      await api("/api/auth/logout", { method: "POST" });
      try {
        ["pp.reminders.v1", "pp.notifPrompt.v1"].forEach((k) => localStorage.removeItem(k));
        ["pp.intro", "pp.demo", WAKE_ASKED_KEY].forEach((k) => sessionStorage.removeItem(k));
      } catch {}
      await reload();
      router.replace("/login");
    } catch (e) {
      toast({ title: "Could not sign out", body: (e as Error).message, tone: "bad" });
      setBusy(null);
    }
  };
  const link = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null); setBusy("link");
    try {
      await api("/api/auth/link", { method: "POST", body: JSON.stringify({ code }) });
      setCode("");
      await reload();
      toast({ title: "Band linked", body: "Loading your own data now." });
    } catch (e2) { setErr((e2 as Error).message); }
    setBusy(null);
  };
  // Admin viewing a participant while signed in to an unlinked account: save that band on the
  // account so it shows on every device (the "Use" switch only applies to this device).
  const linkViewed = async () => {
    setErr(null); setBusy("link-viewed");
    try {
      await api("/api/auth/link", { method: "POST", body: JSON.stringify({ profileId: d.profile.id }) });
      await reload();
      toast({ title: "Band linked to your account", body: "It now shows on every device you sign in on." });
    } catch (e2) { setErr((e2 as Error).message); }
    setBusy(null);
  };
  const st = bandStatus(d);
  const canLinkViewed = Boolean(d.account && !d.account.linked && st.state === "admin" && d.band.profileId);
  return (
    <div className="acct card">
      <span className={`acct-ic ${st.linked ? "is-linked" : ""}`} aria-hidden><Icon name={st.linked ? "pulse" : "lock"} size={24} /></span>
      <div className="acct-body">
        <h3 className="h3">{d.account ? d.account.email : st.state === "admin" ? "Admin · not signed in" : "You’re exploring the demo"}</h3>
        <BandStatusLine d={d} />
        {canLinkViewed && (
          <div style={{ marginTop: 12 }}>
            <p className="small muted">You’re viewing {st.who} as admin on this device only. Link it to your account to see it everywhere you sign in.</p>
            <button className="btn btn-primary btn-sm" style={{ marginTop: 8 }} onClick={linkViewed} disabled={!!busy}>{busy === "link-viewed" ? "Linking…" : `Link ${st.who} to my account`}</button>
            {err && <p className="error-text" role="alert">{err}</p>}
          </div>
        )}
        {d.account && !d.account.linked && !canLinkViewed && (
          <form className="row" onSubmit={link} style={{ marginTop: 12 }}>
            <label htmlFor="link-code" className="sr-only">Band code</label>
            <input id="link-code" className="input num code-input" placeholder="ABCD-EFGH" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={12} aria-invalid={!!err} />
            <button className="btn btn-primary" disabled={!!busy || code.length < 4}>{busy === "link" ? "Linking…" : "Link my band"}</button>
            {err && <p className="error-text" role="alert" style={{ width: "100%" }}>{err}</p>}
          </form>
        )}
        <p className="tiny muted acct-out-note">
          {d.account
            ? "Signing out ends admin access on every device. Your setup, plans and linked band stay with your account; the intro plays again."
            : "Leaving clears this demo’s setup and plans, then the intro plays again so you can sign in."}
        </p>
      </div>
      <button className={`btn ${d.account ? "" : "btn-primary"}`} onClick={signOut} disabled={!!busy}>
        <Icon name="back" size={18} /> {busy === "out" ? "Signing out…" : d.account ? "Sign out" : "Sign in or create account"}
      </button>
    </div>
  );
}

export default function SettingsPage() {
  const { data, saveSettings, toast } = useApp();
  const [s, setS] = useState<UserSettings>(data!.settings);
  // Follow server-side changes (switching participant, linking a band, a new sleep suggestion)
  // unless the person has unsaved edits of their own.
  const serverJson = JSON.stringify(data!.settings);
  const [base, setBase] = useState(serverJson);
  useEffect(() => {
    if (serverJson === base) return;
    setS((cur) => (JSON.stringify(cur) === base ? (JSON.parse(serverJson) as UserSettings) : cur));
    setBase(serverJson);
  }, [serverJson]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = JSON.stringify(s) !== serverJson;
  const save = async () => {
    if (!settingsValid(s)) return toast({ title: "Check your workout windows", body: "Each window must end after it starts.", tone: "bad" });
    if (await saveSettings(s)) toast({ title: "Settings saved", body: "Open the planner to recalculate today with the new values." });
  };
  return (
    <div style={{ maxWidth: 820 }}>
      <h1 className="h1">Settings</h1>
      <div style={{ marginTop: 28 }}><AccountCard /></div>

      <section className="section" style={{ marginTop: 36 }} aria-labelledby="sleep-h">
        <h2 id="sleep-h" className="h2" style={{ marginBottom: 16 }}>Sleep</h2>
        <SleepFields s={s} set={setS} />
      </section>
      <section className="section" aria-labelledby="act-h">
        <h2 id="act-h" className="h2" style={{ marginBottom: 16 }}>Activities</h2>
        <ActivityFields s={s} set={setS} />
      </section>
      <section className="section" aria-labelledby="notif-h">
        <h2 id="notif-h" className="h2" style={{ marginBottom: 16 }}>Sleep reminders</h2>
        <NotificationPrefFields s={s} set={setS} />
        <div style={{ marginTop: 20 }}><Notifications /></div>
      </section>
      {dirty && (
        <div style={{ position: "sticky", bottom: 16, marginTop: 24, display: "flex", gap: 12, alignItems: "center", padding: 12, borderRadius: 12, background: dirty ? "var(--ink-3)" : "transparent", border: dirty ? "1px solid var(--line-strong)" : "1px solid transparent", zIndex: 5 }}>
        <button className="btn btn-primary" onClick={save} disabled={!dirty}>Save settings</button>
        {dirty && <button className="btn btn-ghost" onClick={() => setS(data!.settings)}>Discard changes</button>}
        {dirty && <span className="small muted">Unsaved changes</span>}
        </div>
      )}
      <section className="section" aria-labelledby="data-h">
        <h2 id="data-h" className="h2" style={{ marginBottom: 16 }}>Data source</h2>
        <DataSource />
      </section>
    </div>
  );
}
