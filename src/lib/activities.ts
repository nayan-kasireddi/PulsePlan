import type { ActivityKind, Intensity } from "./types";

export interface ActivityMeta {
  kind: ActivityKind;
  label: string;
  image: string; // base name under /images/activities
  alt: string;
  defaultIntensity: Intensity;
  defaultMins: number;
  exercise: boolean;
}

/**
 * Imagery: Unsplash License stock photography, colour-graded for consistency.
 * These are illustrative only; they are never participant photos or evidence of outcomes.
 * See public/images/CREDITS.md.
 */
export const ACTIVITIES: Record<ActivityKind, ActivityMeta> = {
  strength: { kind: "strength", label: "Strength training", image: "strength", alt: "Athlete lifting a loaded barbell on a dark gym floor", defaultIntensity: "vigorous", defaultMins: 60, exercise: true },
  running: { kind: "running", label: "Running", image: "running", alt: "Three runners silhouetted on a road at dusk", defaultIntensity: "vigorous", defaultMins: 40, exercise: true },
  walking: { kind: "walking", label: "Walking", image: "walking", alt: "Two hikers walking a trail toward snow-capped mountains", defaultIntensity: "light", defaultMins: 30, exercise: true },
  cycling: { kind: "cycling", label: "Cycling", image: "cycling", alt: "Two cyclists riding road bikes along a coastal road", defaultIntensity: "moderate", defaultMins: 45, exercise: true },
  mobility: { kind: "mobility", label: "Mobility & core", image: "mobility", alt: "Person doing a core exercise on a mat by a bright window", defaultIntensity: "light", defaultMins: 20, exercise: true },
  focus: { kind: "focus", label: "Study / focused work", image: "focus", alt: "Hand writing notes beside a cup of coffee", defaultIntensity: "light", defaultMins: 90, exercise: false },
  relax: { kind: "relax", label: "Relaxation", image: "relax", alt: "Silhouette stretching on a pier at sunset", defaultIntensity: "light", defaultMins: 20, exercise: false },
  other: { kind: "other", label: "Other", image: "recovery", alt: "Silhouette with arms open toward a low sun", defaultIntensity: "moderate", defaultMins: 30, exercise: false },
};

export const SLEEP_IMAGE = { image: "sleep", alt: "A cat asleep under a white duvet" };
export const RECOVERY_IMAGE = { image: "recovery", alt: "Silhouette with arms open toward a low sun" };

export const ACTIVITY_KINDS = Object.keys(ACTIVITIES) as ActivityKind[];

export function imageSrc(name: string, size: "sm" | "lg" = "lg") {
  return `/images/activities/${name}${size === "sm" ? "-sm" : ""}.webp`;
}
