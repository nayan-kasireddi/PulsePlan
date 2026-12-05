/** Minimal iCalendar builder for sleep reminders (wind-down + in-bed), with VALARM. */
function stamp(ms: number) {
  return new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}
function esc(s: string) {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}
export function buildIcs(p: { date: string; windDownUtc: number; inBedUtc: number; acceptedAt: number }) {
  const ev = (uid: string, title: string, start: number, mins: number, desc: string) => [
    "BEGIN:VEVENT",
    `UID:${uid}@pulseplan.local`,
    `DTSTAMP:${stamp(p.acceptedAt)}`,
    // SEQUENCE increases with each accepted plan so calendar apps replace outdated reminders.
    `SEQUENCE:${Math.floor(p.acceptedAt / 1000)}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(start + mins * 60000)}`,
    `SUMMARY:${esc(title)}`,
    `DESCRIPTION:${esc(desc)}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${esc(title)}`,
    "TRIGGER:PT0M",
    "END:VALARM",
    "END:VEVENT",
  ];
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Pulse Plan//Sleep reminders//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    ...ev(`winddown-${p.date}`, "Pulse Plan · Start winding down", p.windDownUtc, Math.max(5, Math.round((p.inBedUtc - p.windDownUtc) / 60000)), "Your wind-down block before the in-bed target you selected."),
    ...ev(`inbed-${p.date}`, "Pulse Plan · In-bed target", p.inBedUtc, 5, "In-bed target = wake time − selected sleep target − time to fall asleep."),
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}
