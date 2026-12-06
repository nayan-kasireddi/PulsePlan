import "server-only";
import { getDoc, putDoc } from "./db";

/**
 * Real names of Sensor Bio participants, keyed by pseudonym ({ p01: "Name", ... }).
 * Re-identification data: stored server-side only (Supabase `user_docs`, RLS-locked, or the
 * git-ignored local SQLite file) under the reserved system key, and sent to a browser only in
 * an admin-unlocked session (Settings → Data source). Participants and visitors never get them.
 * Only the name is kept; Sensor Bio's other profile fields (email, birthday, …) are dropped.
 */
const SYS = "__system__";
const SYS_PROFILE = "_";

export interface OrgUser {
  id?: unknown;
  name?: unknown;
}

/** Pure: map pseudonym → trimmed name using the pseudonym → Sensor Bio id map. Blank names are skipped. */
export function namesForPseudonyms(idMap: Record<string, string>, users: OrgUser[]): Record<string, string> {
  const byId = new Map<string, string>();
  for (const u of users) {
    if (typeof u.id !== "string" || typeof u.name !== "string") continue;
    const name = u.name.replace(/\s+/g, " ").trim().slice(0, 120);
    if (name) byId.set(u.id, name);
  }
  const out: Record<string, string> = {};
  for (const [pid, id] of Object.entries(idMap)) {
    const n = byId.get(id);
    if (n) out[pid] = n;
  }
  return out;
}

export async function loadParticipantNames(): Promise<Record<string, string> | null> {
  return getDoc<Record<string, string>>(SYS, SYS_PROFILE, "participant_names", "sensorbio");
}

export async function saveParticipantNames(names: Record<string, string>) {
  await putDoc(SYS, SYS_PROFILE, "participant_names", "sensorbio", names);
}
