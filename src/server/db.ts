import "server-only";
import type { DailyMetrics, Profile, SleepSession } from "@/lib/types";
// SQLite is imported lazily so hosts without node:sqlite (or a writable disk) never load it.
const lite = () => import("./store/sqlite");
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

export const listRealProfiles = async (): Promise<Profile[]> => (useSupa() ? supa.listRealProfiles() : (await lite()).listRealProfiles());
export const upsertProfile = async (p: Profile) => (useSupa() ? supa.upsertProfile(p) : (await lite()).upsertProfile(p));
export const getProfileRow = async (id: string): Promise<Profile | null> => (useSupa() ? supa.getProfileRow(id) : (await lite()).getProfileRow(id));
export const saveDailyMetrics = async (rows: DailyMetrics[]) => (useSupa() ? supa.saveDailyMetrics(rows) : (await lite()).saveDailyMetrics(rows));
export const loadDailyMetrics = async (profileId: string): Promise<DailyMetrics[]> => (useSupa() ? supa.loadDailyMetrics(profileId) : (await lite()).loadDailyMetrics(profileId));
export const saveSleepSessions = async (rows: SleepSession[]) => (useSupa() ? supa.saveSleepSessions(rows) : (await lite()).saveSleepSessions(rows));
export const loadSleepSessions = async (profileId: string): Promise<SleepSession[]> => (useSupa() ? supa.loadSleepSessions(profileId) : (await lite()).loadSleepSessions(profileId));
export const logSync = async (profileId: string, status: string, message: string) => (useSupa() ? supa.logSync(profileId, status, message) : (await lite()).logSync(profileId, status, message));
export const lastSync = async (profileId: string): Promise<{ at: number; status: string; message: string } | null> => (useSupa() ? supa.lastSync(profileId) : (await lite()).lastSync(profileId));

export async function getDoc<T>(userKey: string, profileId: string, kind: string, key = "_"): Promise<T | null> {
  return useSupa() ? supa.getDoc<T>(userKey, profileId, kind, key) : (await lite()).getDoc<T>(userKey, profileId, kind, key);
}
export async function putDoc(userKey: string, profileId: string, kind: string, key: string, value: unknown) {
  return useSupa() ? supa.putDoc(userKey, profileId, kind, key, value) : (await lite()).putDoc(userKey, profileId, kind, key, value);
}
export async function listDocs<T>(userKey: string, profileId: string, kind: string): Promise<{ key: string; value: T }[]> {
  return useSupa() ? supa.listDocs<T>(userKey, profileId, kind) : (await lite()).listDocs<T>(userKey, profileId, kind);
}
/** Removes only this browser's own documents; measurements and profiles are untouched. */
export const deleteUserDocs = async (userKey: string): Promise<number> => (useSupa() ? supa.deleteUserDocs(userKey) : (await lite()).deleteUserDocs(userKey));
