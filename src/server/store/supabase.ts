import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { EnvHttpProxyAgent, fetch as undiciFetch } from "undici";
import type { DailyMetrics, Profile, SleepSession } from "@/lib/types";

/**
 * Supabase (Postgres over HTTPS) store. Server-only: uses the SECRET key, which bypasses RLS.
 * The tables are RLS-locked with no policies (supabase/migrations/0001_init.sql), so the
 * publishable key and the browser can read nothing. Only pseudonymous ids are stored.
 * Errors are re-thrown as generic messages so keys or raw responses never reach logs or clients.
 */
let client: SupabaseClient | null = null;

export function supabaseConfigured(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SECRET_KEY);
}

function sb(): SupabaseClient {
  if (client) return client;
  // Honour HTTPS_PROXY / NO_PROXY when present (direct connection otherwise).
  const dispatcher = new EnvHttpProxyAgent();
  const proxiedFetch = ((input: RequestInfo | URL, init?: RequestInit) =>
    undiciFetch(input as Parameters<typeof undiciFetch>[0], { ...(init as object), dispatcher } as Parameters<typeof undiciFetch>[1])) as unknown as typeof fetch;
  client = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: proxiedFetch },
  });
  return client;
}

function check<T>(res: { data: T; error: { message: string; code?: string } | null }, what: string): T {
  if (res.error) {
    console.error(`[supabase] ${what} failed (${res.error.code ?? "unknown"})`);
    throw new Error(`Storage error while ${what}.`);
  }
  return res.data;
}

/* ------------------------------- profiles ------------------------------- */

type ProfileRow = { id: string; label: string; source: string; time_zone: string };
const toProfile = (r: ProfileRow): Profile => ({ id: r.id, label: r.label, source: r.source as Profile["source"], timeZone: r.time_zone });

export async function listRealProfiles(): Promise<Profile[]> {
  const rows = check(await sb().from("profiles").select("id,label,source,time_zone").order("id"), "listing profiles") as ProfileRow[];
  return rows.map(toProfile);
}

export async function upsertProfile(p: Profile) {
  check(await sb().from("profiles").upsert({ id: p.id, label: p.label, source: p.source, time_zone: p.timeZone }, { onConflict: "id" }), "saving a profile");
}

export async function getProfileRow(id: string): Promise<Profile | null> {
  const r = check(await sb().from("profiles").select("id,label,source,time_zone").eq("id", id).maybeSingle(), "reading a profile") as ProfileRow | null;
  return r ? toProfile(r) : null;
}

/* -------------------------------- metrics ------------------------------- */

const CHUNK = 500;
async function upsertChunked(table: string, rows: object[], onConflict: string, what: string) {
  for (let i = 0; i < rows.length; i += CHUNK) check(await sb().from(table).upsert(rows.slice(i, i + CHUNK), { onConflict }), what);
}

export async function saveDailyMetrics(rows: DailyMetrics[]) {
  const now = new Date().toISOString();
  await upsertChunked("daily_metrics", rows.map((r) => ({ profile_id: r.profileId, date: r.date, data: r, updated_at: now })), "profile_id,date", "saving daily metrics");
}

export async function loadDailyMetrics(profileId: string): Promise<DailyMetrics[]> {
  const rows = check(await sb().from("daily_metrics").select("data").eq("profile_id", profileId).order("date"), "loading daily metrics") as { data: DailyMetrics }[];
  return rows.map((r) => r.data);
}

export async function saveSleepSessions(rows: SleepSession[]) {
  await upsertChunked("sleep_sessions", rows.map((r) => ({ profile_id: r.profileId, id: r.id, wake_date: r.wakeDate, data: r })), "profile_id,id", "saving sleep sessions");
}

export async function loadSleepSessions(profileId: string): Promise<SleepSession[]> {
  const rows = check(await sb().from("sleep_sessions").select("data").eq("profile_id", profileId).order("wake_date"), "loading sleep sessions") as { data: SleepSession }[];
  return rows.map((r) => r.data);
}

export async function logSync(profileId: string, status: string, message: string) {
  check(await sb().from("sync_log").insert({ profile_id: profileId, status, message }), "writing the sync log");
}

export async function lastSync(profileId: string): Promise<{ at: number; status: string; message: string } | null> {
  const r = check(await sb().from("sync_log").select("at,status,message").eq("profile_id", profileId).order("at", { ascending: false }).limit(1).maybeSingle(), "reading the sync log") as { at: string; status: string; message: string } | null;
  return r ? { at: Date.parse(r.at), status: r.status, message: r.message } : null;
}

/* ------------------------------ user documents ------------------------------ */

export async function getDoc<T>(userKey: string, profileId: string, kind: string, key = "_"): Promise<T | null> {
  const r = check(await sb().from("user_docs").select("data").eq("user_key", userKey).eq("profile_id", profileId).eq("kind", kind).eq("key", key).maybeSingle(), "reading saved data") as { data: T } | null;
  return r ? r.data : null;
}

export async function putDoc(userKey: string, profileId: string, kind: string, key: string, value: unknown) {
  check(await sb().from("user_docs").upsert({ user_key: userKey, profile_id: profileId, kind, key, data: value, updated_at: new Date().toISOString() }, { onConflict: "user_key,profile_id,kind,key" }), "saving data");
}

export async function listDocs<T>(userKey: string, profileId: string, kind: string): Promise<{ key: string; value: T }[]> {
  const rows = check(await sb().from("user_docs").select("key,data").eq("user_key", userKey).eq("profile_id", profileId).eq("kind", kind).order("key"), "listing saved data") as { key: string; data: T }[];
  return rows.map((r) => ({ key: r.key, value: r.data }));
}

/** Delete every saved document (settings, plans, check-ins, push subscriptions) for one browser key. */
export async function deleteUserDocs(userKey: string): Promise<number> {
  const rows = check(await sb().from("user_docs").delete().eq("user_key", userKey).select("key"), "deleting saved data") as { key: string }[] | null;
  return rows?.length ?? 0;
}

/* ------------------------------ identity map ------------------------------ */
// pseudonym -> external id (Sensor Bio user id, or the identity column of an import).
// Table is RLS-locked like the others; this is the only place real identifiers live.

export async function loadIdentityMap(kind: string): Promise<Record<string, string>> {
  const rows = check(await sb().from("identity_map").select("pseudonym,external_id").eq("kind", kind), "reading the identity map") as { pseudonym: string; external_id: string }[];
  return Object.fromEntries(rows.map((r) => [r.pseudonym, r.external_id]));
}

export async function saveIdentityMap(kind: string, map: Record<string, string>) {
  await upsertChunked("identity_map", Object.entries(map).map(([pseudonym, external_id]) => ({ kind, pseudonym, external_id })), "kind,pseudonym", "saving the identity map");
}
