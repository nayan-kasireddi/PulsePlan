import type { DailyMetrics, SleepSession } from "@/lib/types";
import { PLAUSIBLE } from "../sensorbio/mapper";

/** RFC-4180-ish CSV parser (quotes, escaped quotes, CRLF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((x) => x.trim() !== "")) rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== "")) rows.push(row);
  return rows;
}

function num(v: string | undefined): number | null {
  if (v == null) return null;
  const t = v.trim().replace(/,/g, "");
  if (t === "" || t === "-" || /^n\/?a$/i.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/**
 * Import the Sensor Bio daily SUMMARY export.
 * Verified-safe columns only: Recovery, Sleep (a 0–100 SCORE, not a duration), Activity,
 * Steps, HRV, RHR, Resp, Last Sync At.
 * Deliberately NOT imported until definitions are verified: Calories, *Average columns,
 * and all "Improvement vs Baseline" columns (units and sign convention unknown).
 * Name/Email are used only to build the private pseudonym map and are never stored with metrics.
 *
 * The summary export has no per-row measurement date, so the caller supplies `asOfDate`
 * (default: the local date of Last Sync At). Recent sync does not prove each metric is fresh.
 */
export function importSummaryCsv(
  text: string,
  opts: { asOfDate?: string; pseudonymFor: (identity: string) => string },
): { metrics: DailyMetrics[]; warnings: string[]; ignoredColumns: string[] } {
  const rows = parseCsv(text);
  if (rows.length < 2) return { metrics: [], warnings: ["File has no data rows."], ignoredColumns: [] };
  const header = rows[0].map((h) => h.trim());
  const idx = (name: string) => header.findIndex((h) => h.toLowerCase() === name.toLowerCase());
  const used = ["Name", "Email", "Last Sync At", "Recovery", "Sleep", "Activity", "Steps", "HRV", "RHR", "Resp"];
  const ignoredColumns = header.filter((h) => !used.some((u) => u.toLowerCase() === h.toLowerCase()));
  const warnings: string[] = [];
  const out: DailyMetrics[] = [];
  for (const r of rows.slice(1)) {
    const identity = (r[idx("Email")] || r[idx("Name")] || "").trim();
    if (!identity) {
      warnings.push("Skipped a row without Name/Email.");
      continue;
    }
    const pid = opts.pseudonymFor(identity);
    const syncRaw = r[idx("Last Sync At")]?.trim();
    const syncMs = syncRaw ? Date.parse(syncRaw) : NaN;
    const date = opts.asOfDate || (Number.isFinite(syncMs) ? new Date(syncMs).toISOString().slice(0, 10) : null);
    if (!date) {
      warnings.push(`${pid}: no measurement date (no Last Sync At and no as-of date); skipped.`);
      continue;
    }
    const notes: string[] = [];
    const ranged = (v: number | null, range: readonly [number, number], label: string) => {
      if (v == null) return null;
      if (v === 0 || v < range[0] || v > range[1]) {
        notes.push(`${label} ${v} implausible; treated as missing.`);
        return null;
      }
      return v;
    };
    const score = (v: number | null) => (v != null && v > 0 && v <= 100 ? v : null);
    out.push({
      profileId: pid,
      date,
      source: "import_csv",
      recoveryScore: score(num(r[idx("Recovery")])),
      sleepScore: score(num(r[idx("Sleep")])),
      activityScore: score(num(r[idx("Activity")])),
      steps: num(r[idx("Steps")]),
      hrv: ranged(num(r[idx("HRV")]), PLAUSIBLE.hrv, "HRV"),
      restingHr: ranged(num(r[idx("RHR")]), PLAUSIBLE.restingHr, "Resting HR"),
      respRate: ranged(num(r[idx("Resp")]), PLAUSIBLE.respRate, "Respiratory rate"),
      lastSyncAt: Number.isFinite(syncMs) ? syncMs : null,
      qualityNotes: notes,
    });
  }
  return { metrics: out, warnings, ignoredColumns };
}

/** JSON import in Pulse Plan's own documented format (docs/DATA_MODEL.md). */
export function importJson(text: string, profileId: string): { metrics: DailyMetrics[]; sleep: SleepSession[]; warnings: string[] } {
  const j = JSON.parse(text) as { daily?: Partial<DailyMetrics>[]; sleep?: Partial<SleepSession>[] };
  const warnings: string[] = [];
  const nn = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const metrics: DailyMetrics[] = (j.daily ?? [])
    .filter((d) => typeof d.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.date))
    .map((d) => ({
      profileId,
      date: d.date!,
      source: "import_json",
      recoveryScore: nn(d.recoveryScore),
      sleepScore: nn(d.sleepScore),
      activityScore: nn(d.activityScore),
      restingHr: nn(d.restingHr) || null,
      hrv: nn(d.hrv) || null,
      respRate: nn(d.respRate) || null,
      steps: nn(d.steps),
      lastSyncAt: nn(d.lastSyncAt),
      qualityNotes: [],
    }));
  const sleep: SleepSession[] = (j.sleep ?? [])
    .filter((s) => nn(s.inBedStart) && nn(s.inBedEnd))
    .map((s, i) => ({
      profileId,
      id: `${profileId}-imp-${s.inBedStart}-${i}`,
      source: "import_json",
      wakeDate: s.wakeDate ?? new Date(s.inBedEnd!).toISOString().slice(0, 10),
      inBedStart: s.inBedStart!,
      inBedEnd: s.inBedEnd!,
      sleepOnset: nn(s.sleepOnset),
      wakeTime: nn(s.wakeTime),
      asleepMins: nn(s.asleepMins),
      inBedMins: Math.round((s.inBedEnd! - s.inBedStart!) / 60000),
      tzOffsetMins: nn(s.tzOffsetMins) ?? 0,
      isMainSleep: false,
    }));
  if (!metrics.length && !sleep.length) warnings.push("No valid daily or sleep records found.");
  return { metrics, sleep, warnings };
}
