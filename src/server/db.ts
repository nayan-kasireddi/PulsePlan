import "server-only";
import type { DailyMetrics, Profile, SleepSession } from "@/lib/types";
import * as lite from "./store/sqlite";
import * as supa from "./store/supabase";

/**
 * Storage facade. Uses Supabase when SUPABASE_URL and SUPABASE_SECRET_KEY are set (server-only),
 * otherwise the local SQLite file in .data/ (git-ignored). Set PULSEPLAN_STORAGE=sqlite to force the local store.
 * All functions are async so callers do not care which backend is active.
 */
export type StorageBackend = "supabase" | "sqlite";

export function storageBackend(): StorageBackend {
  const forced = process.env.PULSEPLAN_STORAGE;
  if (forced === "sqlite") return "sqlite";
  return supa.supabaseConfigured() ? "supabase" : "sqlite";
}
const useSupa = () => storageBackend() === "supabase";

export const listRealProfiles = async (): Promise<Profile[]> => (useSupa() ? supa.listRealProfiles() : lite.listRealProfiles());
export const upsertProfile = async (p: Profile) => (useSupa() ? supa.upsertProfile(p) : lite.upsertProfile(p));
export const getProfileRow = async (id: string): Promise<Profile | null> => (useSupa() ? supa.getProfileRow(id) : lite.getProfileRow(id));
export const saveDailyMetrics = async (rows: DailyMetrics[]) => (useSupa() ? supa.saveDailyMetrics(rows) : lite.saveDailyMetrics(rows));
export const loadDailyMetrics = async (profileId: string): Promise<DailyMetrics[]> => (useSupa() ? supa.loadDailyMetrics(profileId) : lite.loadDailyMetrics(profileId));
export const saveSleepSessions = async (rows: SleepSession[]) => (useSupa() ? supa.saveSleepSessions(rows) : lite.saveSleepSessions(rows));
export const loadSleepSessions = async (profileId: string): Promise<SleepSession[]> => (useSupa() ? supa.loadSleepSessions(profileId) : lite.loadSleepSessions(profileId));
export const logSync = async (profileId: string, status: string, message: string) => (useSupa() ? supa.logSync(profileId, status, message) : lite.logSync(profileId, status, message));
export const lastSync = async (profileId: string): Promise<{ at: number; status: string; message: string } | null> => (useSupa() ? supa.lastSync(profileId) : lite.lastSync(profileId));

export async function getDoc<T>(userKey: string, profileId: string, kind: string, key = "_"): Promise<T | null> {
  return useSupa() ? supa.getDoc<T>(userKey, profileId, kind, key) : lite.getDoc<T>(userKey, profileId, kind, key);
}
export async function putDoc(userKey: string, profileId: string, kind: string, key: string, value: unknown) {
  return useSupa() ? supa.putDoc(userKey, profileId, kind, key, value) : lite.putDoc(userKey, profileId, kind, key, value);
}
export async function listDocs<T>(userKey: string, profileId: string, kind: string): Promise<{ key: string; value: T }[]> {
  return useSupa() ? supa.listDocs<T>(userKey, profileId, kind) : lite.listDocs<T>(userKey, profileId, kind);
}
