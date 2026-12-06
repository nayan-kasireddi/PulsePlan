import "server-only";
import { http2Get } from "./http2";
import { mapDaily, mapSleepSession, type RawSleep } from "./mapper";
import { dedupeSleepSessions } from "@/lib/sleep";
import { addDays, todayIn } from "@/lib/time";
import { getProfileRow, loadDailyMetrics, logSync, saveDailyMetrics, saveSleepSessions, upsertProfile } from "../db";
import { loadIdentityMap, saveIdentityMap } from "../identity";
import { namesForPseudonyms, saveParticipantNames, type OrgUser } from "../participantNames";
import type { DailyMetrics } from "@/lib/types";

/**
 * Server-side Sensor Bio adapter. Auth: `Authorization: APIKey <SENSORBIO_API_KEY>`
 * (Organization API Key, backend-only per the official docs). The SDK key is NOT used:
 * the docs define it only for minting single-use tokens for the native mobile SDK.
 */
const BASE = process.env.SENSORBIO_API_BASE || "https://api.sensorbio.com";

export class SensorBioError extends Error {
  constructor(message: string, public status?: number) {
    super(message);
  }
}

export function sensorBioConfigured() {
  return Boolean(process.env.SENSORBIO_API_KEY);
}

async function get<T>(pathAndQuery: string, attempt = 0): Promise<{ status: number; data: T | null }> {
  const key = process.env.SENSORBIO_API_KEY;
  if (!key) throw new SensorBioError("Sensor Bio API key is not configured.");
  let res;
  try {
    res = await http2Get(BASE + pathAndQuery, { authorization: `APIKey ${key}` });
  } catch (e) {
    if (attempt < 2) {
      await new Promise((r) => setTimeout(r, 600 * 2 ** attempt));
      return get<T>(pathAndQuery, attempt + 1);
    }
    throw new SensorBioError(`Network error contacting Sensor Bio (${(e as Error).message}).`);
  }
  if ((res.status === 429 || res.status >= 500) && attempt < 3) {
    await new Promise((r) => setTimeout(r, 800 * 2 ** attempt));
    return get<T>(pathAndQuery, attempt + 1);
  }
  if (res.status === 204) return { status: 204, data: null };
  if (res.status === 401 || res.status === 403) throw new SensorBioError("Sensor Bio rejected the API key or this user is outside the organization.", res.status);
  if (res.status === 464) throw new SensorBioError("Sensor Bio requires HTTP/2 (got 464).", 464);
  if (res.status >= 400) throw new SensorBioError(`Sensor Bio returned HTTP ${res.status}.`, res.status);
  try {
    return { status: res.status, data: res.body ? (JSON.parse(res.body) as T) : null };
  } catch {
    throw new SensorBioError("Sensor Bio returned an unreadable response.");
  }
}

/* ---------------------- pseudonymous identity mapping ---------------------- */
// Private mapping file (git-ignored under .data/private). Never sent to the browser.
/** Fetch org user ids and assign stable pseudonyms (p01, p02, ...). Returns pseudonyms only. */
export async function refreshRoster(timeZone: string): Promise<string[]> {
  const { data } = await get<{ user_ids: string[] }>("/v1/organizations/users/ids");
  const ids = data?.user_ids ?? [];
  const map = await loadIdentityMap("sensorbio");
  const known = new Set(Object.values(map));
  let n = Object.keys(map).length;
  for (const id of [...ids].sort()) {
    if (known.has(id)) continue;
    n++;
    map[`p${String(n).padStart(2, "0")}`] = id;
  }
  await saveIdentityMap("sensorbio", map);
  // New participants start in the admin's time zone; existing ones keep theirs.
  for (const pid of Object.keys(map)) if (!(await getProfileRow(pid))) await upsertProfile({ id: pid, label: `Participant ${pid.toUpperCase()}`, source: "sensorbio_api", timeZone });
  await refreshParticipantNames(map).catch(() => {}); // names are a convenience for admins; never block the roster
  return Object.keys(map);
}

/**
 * Admin-only convenience: pull participants' names from `GET /v1/organizations/users` and store
 * them server-side by pseudonym. Only `id` and `name` are read from each user; nothing else is kept.
 */
export async function refreshParticipantNames(idMap?: Record<string, string>): Promise<Record<string, string>> {
  const map = idMap ?? (await loadIdentityMap("sensorbio"));
  const users: OrgUser[] = [];
  for (let page = 1, pages = 1; page <= pages && page <= 20; page++) {
    const { data } = await get<{ users?: OrgUser[]; pagination?: { available_pages?: number; availabe_pages?: number } }>(`/v1/organizations/users?page=${page}&items_per_page=100`);
    users.push(...(data?.users ?? []));
    pages = data?.pagination?.available_pages ?? data?.pagination?.availabe_pages ?? 1;
  }
  const names = namesForPseudonyms(map, users);
  await saveParticipantNames(names);
  return names;
}

/** Sync the last `days` local dates for one pseudonymous participant into storage. */
export async function syncParticipant(pseudonym: string, timeZone: string, days = 14) {
  const map = await loadIdentityMap("sensorbio");
  const uid = map[pseudonym];
  if (!uid) throw new SensorBioError("Unknown participant.");
  const q = (extra: string) => `user_id=${encodeURIComponent(uid)}&${extra}`;
  const today = todayIn(timeZone);
  const dates = Array.from({ length: days }, (_, i) => addDays(today, -(days - 1) + i));

  // Steps: one call returns a 30-day daily series ending on `date`.
  const stepsByDate = new Map<string, number | null>();
  const notesByDate = new Map<string, string[]>();
  let stepsOk = true;
  try {
    const { data } = await get<{ metrics?: { type: string; timeseries?: { date: string; value: number }[] }[] }>(`/v1/step/details?${q(`date=${today}&granularity=month`)}`);
    for (const p of data?.metrics?.find((m) => m.type === "Steps")?.timeseries ?? []) {
      // A 0 in this aggregate is indistinguishable from "not worn"; keep it missing and note it.
      if (p.value === 0) {
        stepsByDate.set(p.date, null);
        notesByDate.set(p.date, ["Steps reported as 0; shown as not recorded (could be device not worn)."]);
      } else stepsByDate.set(p.date, p.value);
    }
  } catch (e) {
    stepsOk = false;
    await logSync(pseudonym, "warning", `Steps unavailable: ${(e as Error).message}`);
  }
  // A failed call must never overwrite stored measurements with blanks: keep what we already have.
  const existing = new Map((await loadDailyMetrics(pseudonym)).map((r) => [r.date, r]));
  let firstError: Error | null = null;
  const failed = (e: unknown) => { firstError ??= e as Error; return null; };

  const rows: DailyMetrics[] = [];
  const sessions = [];
  for (const date of dates) {
    const [sc, sl] = await Promise.all([
      get<{ data?: { recovery?: unknown; sleep?: unknown; activity?: unknown } }>(`/v1/scores?${q(`date=${date}`)}`).catch(failed),
      get<{ data?: RawSleep[] }>(`/v1/sleep?${q(`date=${date}`)}`).catch(failed),
    ]);
    if (!sc || !sl) continue; // this date failed: leave its stored row and sleep sessions untouched
    const raw = sl.data?.data ?? [];
    const mapped = raw.map((s) => mapSleepSession(pseudonym, s, "sensorbio_api")).filter(Boolean) as ReturnType<typeof mapSleepSession>[];
    sessions.push(...(mapped as NonNullable<(typeof mapped)[number]>[]));
    const main = raw.slice().sort((a, b) => (b.end_timestamp ?? 0) - (b.start_timestamp ?? 0) - ((a.end_timestamp ?? 0) - (a.start_timestamp ?? 0)))[0] ?? null;
    const steps = stepsOk ? (stepsByDate.get(date) ?? null) : (existing.get(date)?.steps ?? null);
    const row = mapDaily({ profileId: pseudonym, date, scores: sc.data?.data ?? null, mainSleep: main, steps });
    row.qualityNotes.push(...(notesByDate.get(date) ?? []));
    rows.push(row);
  }
  if (!rows.length) {
    throw (firstError as Error | null) ?? new SensorBioError("Sync failed: Sensor Bio returned no data."); // callers log it
  }
  const deduped = dedupeSleepSessions(sessions);
  await saveDailyMetrics(rows);
  await saveSleepSessions(deduped);
  const withData = rows.filter((r) => r.recoveryScore != null || r.hrv != null || r.steps != null).length;
  const skipped = days - rows.length;
  await logSync(pseudonym, skipped || !stepsOk ? "warning" : "ok", `Synced ${rows.length} of ${days} days (${withData} with measurements, ${deduped.length} sleep sessions)${skipped ? `; ${skipped} days failed and kept their previous data` : ""}${stepsOk ? "" : "; steps unavailable, kept previous values"}.`);
  return { days, withData, sessions: deduped.length };
}
