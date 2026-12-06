import "server-only";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import type { DailyMetrics, Profile, SleepSession } from "@/lib/types";

/**
 * Local SQLite store (Node built-in `node:sqlite`). File lives in .data/ which is git-ignored.
 * Real participant data never leaves this server except through access-checked API routes.
 */
const DATA_DIR = process.env.PULSEPLAN_DATA_DIR || path.join(process.cwd(), ".data");
let db: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (db) return db;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  db = new DatabaseSync(path.join(DATA_DIR, "pulseplan.db"));
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS profiles (id TEXT PRIMARY KEY, label TEXT NOT NULL, source TEXT NOT NULL, time_zone TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS daily_metrics (profile_id TEXT NOT NULL, date TEXT NOT NULL, json TEXT NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (profile_id, date));
    CREATE TABLE IF NOT EXISTS sleep_sessions (profile_id TEXT NOT NULL, id TEXT NOT NULL, wake_date TEXT NOT NULL, json TEXT NOT NULL, PRIMARY KEY (profile_id, id));
    CREATE TABLE IF NOT EXISTS user_docs (user_key TEXT NOT NULL, profile_id TEXT NOT NULL, kind TEXT NOT NULL, key TEXT NOT NULL, json TEXT NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (user_key, profile_id, kind, key));
    CREATE TABLE IF NOT EXISTS sync_log (profile_id TEXT NOT NULL, at INTEGER NOT NULL, status TEXT NOT NULL, message TEXT NOT NULL);
  `);
  return db;
}

/* ------------------------------- profiles ------------------------------- */

export function listRealProfiles(): Profile[] {
  const rows = getDb().prepare("SELECT id, label, source, time_zone FROM profiles ORDER BY id").all() as { id: string; label: string; source: string; time_zone: string }[];
  return rows.map((r) => ({ id: r.id, label: r.label, source: r.source as Profile["source"], timeZone: r.time_zone }));
}

export function upsertProfile(p: Profile) {
  getDb()
    .prepare("INSERT INTO profiles (id, label, source, time_zone, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET label=excluded.label, source=excluded.source, time_zone=excluded.time_zone")
    .run(p.id, p.label, p.source, p.timeZone, Date.now());
}

export function getProfileRow(id: string): Profile | null {
  return listRealProfiles().find((p) => p.id === id) ?? null;
}

/* -------------------------------- metrics ------------------------------- */

export function saveDailyMetrics(rows: DailyMetrics[]) {
  const st = getDb().prepare("INSERT INTO daily_metrics (profile_id, date, json, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(profile_id, date) DO UPDATE SET json=excluded.json, updated_at=excluded.updated_at");
  for (const r of rows) st.run(r.profileId, r.date, JSON.stringify(r), Date.now());
}

export function loadDailyMetrics(profileId: string): DailyMetrics[] {
  const rows = getDb().prepare("SELECT json FROM daily_metrics WHERE profile_id = ? ORDER BY date").all(profileId) as { json: string }[];
  return rows.map((r) => JSON.parse(r.json));
}

export function saveSleepSessions(rows: SleepSession[]) {
  const st = getDb().prepare("INSERT INTO sleep_sessions (profile_id, id, wake_date, json) VALUES (?, ?, ?, ?) ON CONFLICT(profile_id, id) DO UPDATE SET wake_date=excluded.wake_date, json=excluded.json");
  for (const r of rows) st.run(r.profileId, r.id, r.wakeDate, JSON.stringify(r));
}

export function loadSleepSessions(profileId: string): SleepSession[] {
  const rows = getDb().prepare("SELECT json FROM sleep_sessions WHERE profile_id = ? ORDER BY wake_date").all(profileId) as { json: string }[];
  return rows.map((r) => JSON.parse(r.json));
}

export function logSync(profileId: string, status: string, message: string) {
  getDb().prepare("INSERT INTO sync_log (profile_id, at, status, message) VALUES (?, ?, ?, ?)").run(profileId, Date.now(), status, message);
}

export function lastSync(profileId: string): { at: number; status: string; message: string } | null {
  const r = getDb().prepare("SELECT at, status, message FROM sync_log WHERE profile_id = ? ORDER BY at DESC LIMIT 1").get(profileId) as { at: number; status: string; message: string } | undefined;
  return r ?? null;
}

/* ------------------------------ user documents ------------------------------ */

export function getDoc<T>(userKey: string, profileId: string, kind: string, key = "_"): T | null {
  const r = getDb().prepare("SELECT json FROM user_docs WHERE user_key=? AND profile_id=? AND kind=? AND key=?").get(userKey, profileId, kind, key) as { json: string } | undefined;
  return r ? (JSON.parse(r.json) as T) : null;
}

export function putDoc(userKey: string, profileId: string, kind: string, key: string, value: unknown) {
  getDb()
    .prepare("INSERT INTO user_docs (user_key, profile_id, kind, key, json, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(user_key, profile_id, kind, key) DO UPDATE SET json=excluded.json, updated_at=excluded.updated_at")
    .run(userKey, profileId, kind, key, JSON.stringify(value), Date.now());
}

export function listDocs<T>(userKey: string, profileId: string, kind: string): { key: string; value: T }[] {
  const rows = getDb().prepare("SELECT key, json FROM user_docs WHERE user_key=? AND profile_id=? AND kind=? ORDER BY key").all(userKey, profileId, kind) as { key: string; json: string }[];
  return rows.map((r) => ({ key: r.key, value: JSON.parse(r.json) as T }));
}

/** Delete every saved document (settings, plans, check-ins, push subscriptions) for one browser key. */
export function deleteUserDocs(userKey: string): number {
  const r = getDb().prepare("DELETE FROM user_docs WHERE user_key=?").run(userKey);
  return Number(r.changes ?? 0);
}
