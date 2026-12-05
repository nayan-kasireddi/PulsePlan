// One-off copy of the local SQLite store (.data/pulseplan.db) into Supabase.
// Usage:  node --env-file=.env.local scripts/sqlite-to-supabase.mjs
// Needs SUPABASE_URL and SUPABASE_SECRET_KEY (server-only). Idempotent (upserts).
// Also copies the pseudonym maps from .data/private/ into the RLS-locked identity_map table
// (needs supabase/migrations/0002_identity_map.sql).
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import fs from "node:fs";
import { EnvHttpProxyAgent, fetch } from "undici";

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
if (!url || !key) {
  console.error("Set SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local first.");
  process.exit(1);
}
const file = path.join(process.env.PULSEPLAN_DATA_DIR || path.join(process.cwd(), ".data"), "pulseplan.db");
if (!fs.existsSync(file)) {
  console.log("No local database found; nothing to copy.");
  process.exit(0);
}
const db = new DatabaseSync(file, { readOnly: true });
const dispatcher = new EnvHttpProxyAgent();

async function upsert(table, rows, onConflict) {
  for (let i = 0; i < rows.length; i += 500) {
    const res = await fetch(`${url}/rest/v1/${table}?on_conflict=${onConflict}`, {
      method: "POST",
      dispatcher,
      headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json", prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify(rows.slice(i, i + 500)),
    });
    if (!res.ok) throw new Error(`${table}: HTTP ${res.status}`);
  }
  console.log(`${table}: ${rows.length} rows`);
}
const iso = (ms) => new Date(Number(ms)).toISOString();

await upsert("profiles", db.prepare("SELECT * FROM profiles").all().map((r) => ({ id: r.id, label: r.label, source: r.source, time_zone: r.time_zone, created_at: iso(r.created_at) })), "id");
await upsert("daily_metrics", db.prepare("SELECT * FROM daily_metrics").all().map((r) => ({ profile_id: r.profile_id, date: r.date, data: JSON.parse(r.json), updated_at: iso(r.updated_at) })), "profile_id,date");
await upsert("sleep_sessions", db.prepare("SELECT * FROM sleep_sessions").all().map((r) => ({ profile_id: r.profile_id, id: r.id, wake_date: r.wake_date, data: JSON.parse(r.json) })), "profile_id,id");
await upsert("user_docs", db.prepare("SELECT * FROM user_docs").all().map((r) => ({ user_key: r.user_key, profile_id: r.profile_id, kind: r.kind, key: r.key, data: JSON.parse(r.json), updated_at: iso(r.updated_at) })), "user_key,profile_id,kind,key");
// sync_log has an identity id; insert plain rows (no conflict target).
const logs = db.prepare("SELECT * FROM sync_log").all().map((r) => ({ profile_id: r.profile_id, at: iso(r.at), status: r.status, message: r.message }));
if (logs.length) {
  const res = await fetch(`${url}/rest/v1/sync_log`, { method: "POST", dispatcher, headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json", prefer: "return=minimal" }, body: JSON.stringify(logs) });
  if (!res.ok) throw new Error(`sync_log: HTTP ${res.status}`);
}
console.log(`sync_log: ${logs.length} rows`);
const priv = path.join(path.dirname(file), "private");
const readJson = (n) => { try { return JSON.parse(fs.readFileSync(path.join(priv, n), "utf8")); } catch { return {}; } };
const sbMap = readJson("identity-map.json"); // { pseudonym: sensorbioId }
const imMap = readJson("import-identity-map.json"); // { identity: pseudonym }
await upsert("identity_map", [
  ...Object.entries(sbMap).map(([pseudonym, external_id]) => ({ kind: "sensorbio", pseudonym, external_id })),
  ...Object.entries(imMap).map(([external_id, pseudonym]) => ({ kind: "import", pseudonym, external_id })),
], "kind,pseudonym");
console.log("Done.");
