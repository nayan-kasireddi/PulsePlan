/**
 * Time-zone aware helpers. Plans are expressed in "minutes from local midnight of
 * the plan date" (values ≥ 1440 are on the following calendar day). These helpers
 * convert those wall-clock positions into real instants for a given IANA zone,
 * handling midnight crossings and DST transitions.
 */

const dtfCache = new Map<string, Intl.DateTimeFormat>();
function dtf(timeZone: string) {
  let f = dtfCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    dtfCache.set(timeZone, f);
  }
  return f;
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Wall-clock parts of an instant in a zone. */
export function zonedParts(epochMs: number, timeZone: string) {
  const parts = dtf(timeZone).formatToParts(new Date(epochMs));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return { year: get("year"), month: get("month"), day: get("day"), hour: get("hour"), minute: get("minute"), second: get("second") };
}

/** Offset (minutes) of a zone at an instant: local = utc + offset. */
export function tzOffsetMins(epochMs: number, timeZone: string): number {
  const p = zonedParts(epochMs, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(epochMs / 1000) * 1000) / 60000);
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return t.toISOString().slice(0, 10);
}

/**
 * Convert "plan date + minutes from local midnight" in a zone to epoch ms.
 * For nonexistent local times (spring-forward gap) the result moves forward;
 * for ambiguous times (fall-back) the earlier instant is used.
 */
export function zonedToUtc(date: string, minutes: number, timeZone: string): number {
  const dayOffset = Math.floor(minutes / 1440);
  const m = ((minutes % 1440) + 1440) % 1440;
  const d = addDays(date, dayOffset);
  const [y, mo, da] = d.split("-").map(Number);
  const naive = Date.UTC(y, mo - 1, da, Math.floor(m / 60), m % 60);
  // Two-pass offset resolution.
  let guess = naive - tzOffsetMins(naive, timeZone) * 60000;
  const off2 = tzOffsetMins(guess, timeZone);
  guess = naive - off2 * 60000;
  const off3 = tzOffsetMins(guess, timeZone);
  if (off3 !== off2) guess = naive - Math.max(off2, off3) * 60000;
  return guess;
}

/** Local date (YYYY-MM-DD) of an instant in a zone. */
export function localDate(epochMs: number, timeZone: string): string {
  const p = zonedParts(epochMs, timeZone);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** Minutes after local midnight for an instant, in a zone. */
export function localMinutes(epochMs: number, timeZone: string): number {
  const p = zonedParts(epochMs, timeZone);
  return p.hour * 60 + p.minute;
}

/** Local date/minute of an instant using a fixed source offset (e.g. Sensor Bio tz_offset). */
export function withOffset(epochMs: number, offsetMins: number) {
  const t = new Date(epochMs + offsetMins * 60000);
  return { date: t.toISOString().slice(0, 10), minutes: t.getUTCHours() * 60 + t.getUTCMinutes() };
}

export function todayIn(timeZone: string, now = Date.now()): string {
  return localDate(now, timeZone);
}

/** "07:30" ⇄ minutes */
export function parseHHMM(s: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h > 23 || mi > 59) return null;
  return h * 60 + mi;
}

export function toHHMM(minutes: number): string {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** Human clock label, e.g. "10:45 pm", with "(next day)" marker when ≥ 1440. */
export function clockLabel(minutes: number, opts: { markNextDay?: boolean } = {}): string {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  const mi = m % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  const base = `${h12}:${String(mi).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
  return opts.markNextDay && minutes >= 1440 ? `${base} (next day)` : base;
}

export function durationLabel(mins: number | null | undefined): string {
  if (mins == null || !Number.isFinite(mins)) return "—";
  const sign = mins < 0 ? "−" : "";
  const a = Math.abs(Math.round(mins));
  const h = Math.floor(a / 60);
  const m = a % 60;
  if (h === 0) return `${sign}${m} min`;
  if (m === 0) return `${sign}${h} h`;
  return `${sign}${h} h ${m} min`;
}

export function formatDate(date: string, opts: Intl.DateTimeFormatOptions = { weekday: "long", month: "long", day: "numeric" }): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { ...opts, timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d, 12)));
}

export function daysBetween(a: string, b: string): number {
  const ta = Date.parse(a + "T00:00:00Z");
  const tb = Date.parse(b + "T00:00:00Z");
  return Math.round((tb - ta) / 86400000);
}
