"use client";
import type { AppData } from "./AppState";

export type BandState = "linked" | "admin" | "none" | "demo";

/**
 * One wording for the band link everywhere (account card, rail, Data source), so the same
 * situation never reads differently on two screens.
 *   linked: this account's own band       → "Band linked · Name (P06)"
 *   admin:  admin is viewing a participant → "Band linked · Name (P06)", "Viewing as admin"
 *   none:   signed in, no code entered yet → "No band linked yet"
 *   demo:   guest or demo profile          → "Demo data · no band linked"
 */
export function bandStatus(d: AppData): { state: BandState; linked: boolean; title: string; who: string | null; note: string } {
  const b = d.band;
  const id = b.profileId ? b.profileId.toUpperCase() : null;
  const who = b.name ? `${b.name}${id ? ` (${id})` : ""}` : id;
  const synced = d.lastSync ? `Synced ${new Date(d.lastSync.at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}` : "Not synced yet";
  if (b.state === "linked") return { state: "linked", linked: true, title: "Band linked", who, note: synced };
  if (b.state === "admin") return { state: "admin", linked: true, title: "Band linked", who, note: `Viewing as admin · ${synced}` };
  if (b.state === "none") return { state: "none", linked: false, title: "No band linked yet", who: null, note: "You’re seeing demo data until you enter your band code." };
  return { state: "demo", linked: false, title: "Demo data", who: null, note: "No band linked. These numbers are made up." };
}

/** "Band linked", then the name (P06) on its own line, then the note. */
export function BandStatusLine({ d, className }: { d: AppData; className?: string }) {
  const s = bandStatus(d);
  return (
    <div className={`band-status ${s.linked ? "is-linked" : ""} ${className ?? ""}`}>
      <span className="band-status-title"><i aria-hidden className="band-dot" />{s.title}{s.who && <span className="sr-only">:</span>}</span>
      {s.who && <b className="band-status-who">{s.who}</b>}
      <span className="band-status-note">{s.note}</span>
    </div>
  );
}
