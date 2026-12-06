import { useId } from "react";
/** Authored icon set: 24px grid, 1.75 stroke, round caps. Decorative by default (aria-hidden). */
const P: Record<string, string> = {
  today: "M4 7h16M4 7v12h16V7M8 3v4M16 3v4M8 12h3",
  home: "M3.5 11L12 4l8.5 7M6 9.5V20h4.5v-5.5h3V20H18V9.5",
  back: "M15 5l-7 7 7 7",
  heart: "M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.3 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z",
  wave: "M2 12c2.5-5 4.5-5 6 0s3.5 5 6 0 4.5-5 8 0",
  steps: "M7 3.5c2 0 2.8 2.4 2.5 5S8.2 12 7 12 4.4 10.7 4.4 8.3 5.2 3.5 7 3.5zM16.5 9c1.8 0 2.6 2.2 2.3 4.6s-1.3 3.4-2.4 3.4-2.4-1.2-2.4-3.4S14.8 9 16.5 9zM5 15h4M14.5 20.5h4",
  play: "M8 5.5v13l10.5-6.5z",
  reset: "M4 12a8 8 0 1 0 2.3-5.7M4 4v5h5",
  list: "M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01",
  planner: "M4 5h16M4 12h10M4 19h7M17 15l3 3-3 3",
  trends: "M3 17l5-6 4 3 5-8 4 5",
  settings: "M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1",
  info: "M12 11v6M12 7.5v.5M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z",
  close: "M6 6l12 12M18 6L6 18",
  plus: "M12 5v14M5 12h14",
  check: "M5 12.5l4.5 4.5L19 7",
  x: "M7 7l10 10M17 7L7 17",
  moon: "M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z",
  bell: "M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15zM10 20.5a2.2 2.2 0 0 0 4 0",
  edit: "M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4",
  trash: "M5 7h14M10 11v6M14 11v6M7 7l1 13h8l1-13M9 7V4h6v3",
  arrowRight: "M5 12h14M13 6l6 6-6 6",
  clock: "M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z",
  pulse: "M2 12h4l2.5-6 4 13 3-9 1.5 2H22",
  alert: "M12 9v4M12 16.5v.5M10.3 3.9L2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
  lock: "M6 11h12v10H6zM8.5 11V7.5a3.5 3.5 0 0 1 7 0V11",
  download: "M12 4v11M7 10l5 5 5-5M5 20h14",
  grip: "M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01",
  up: "M12 19V5M6 11l6-6 6 6",
  down: "M12 5v14M6 13l6 6 6-6",
  image: "M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9.5h.01",
  sun: "M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM12 1.5v2M12 20.5v2M3.5 12h-2M22.5 12h-2M5 5l1.4 1.4M17.6 17.6L19 19M5 19l1.4-1.4M17.6 6.4L19 5",
  refresh: "M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6",
};
export type IconName = keyof typeof P;
export function Icon({ name, size = 20, label, className }: { name: IconName | string; size?: number; label?: string; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden={label ? undefined : true} role={label ? "img" : undefined} aria-label={label}>
      <path d={P[name] ?? P.info} />
    </svg>
  );
}
/** Pulse Plan mark: a heartbeat line running into a crescent moon (pulse + sleep). */
export function PulseMark({ size = 28, className }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" className={className}>
      <defs>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffa057" />
          <stop offset=".55" stopColor="#ff6a13" />
          <stop offset="1" stopColor="#e2470a" />
        </linearGradient>
        <mask id={`m${id}`}>
          <rect width="48" height="48" fill="#fff" />
          <circle cx="37.5" cy="10.5" r="7.2" fill="#000" />
        </mask>
      </defs>
      <rect className="lg-tile" x="1" y="1" width="46" height="46" rx="13" fill={`url(#g${id})`} />
      <circle className="lg-moon" cx="32.5" cy="15" r="7.5" fill="#1a0b02" mask={`url(#m${id})`} />
      <path className="pulse-path" d="M6 31h8.5l3.2-7.5 5.3 14 4.6-12 2.4 5.5H42" fill="none" stroke="#1a0b02" strokeWidth={size < 32 ? 3.6 : 3.2} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
