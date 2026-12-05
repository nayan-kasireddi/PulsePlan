import "server-only";
import fs from "node:fs";
import path from "node:path";
import { storageBackend } from "./db";
import * as supa from "./store/supabase";

/**
 * Pseudonym <-> real identifier maps (re-identification data; admin-only, never sent to the browser).
 *   - Supabase backend: table `identity_map` (RLS-locked, server secret key only).
 *   - Local backend: JSON files in .data/private/ (git-ignored).
 * Maps are always returned as { pseudonym: externalId }.
 */
export type IdentityKind = "sensorbio" | "import";

const DIR = path.join(process.env.PULSEPLAN_DATA_DIR || path.join(process.cwd(), ".data"), "private");
// The import file historically stored { identity: pseudonym }; it is inverted on read/write.
const FILE: Record<IdentityKind, { name: string; inverted: boolean }> = {
  sensorbio: { name: "identity-map.json", inverted: false },
  import: { name: "import-identity-map.json", inverted: true },
};
const invert = (m: Record<string, string>) => Object.fromEntries(Object.entries(m).map(([k, v]) => [v, k]));

export async function loadIdentityMap(kind: IdentityKind): Promise<Record<string, string>> {
  if (storageBackend() === "supabase") return supa.loadIdentityMap(kind);
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(DIR, FILE[kind].name), "utf8")) as Record<string, string>;
    return FILE[kind].inverted ? invert(raw) : raw;
  } catch {
    return {};
  }
}

export async function saveIdentityMap(kind: IdentityKind, map: Record<string, string>) {
  if (storageBackend() === "supabase") return supa.saveIdentityMap(kind, map);
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(path.join(DIR, FILE[kind].name), JSON.stringify(FILE[kind].inverted ? invert(map) : map, null, 2), { mode: 0o600 });
}
