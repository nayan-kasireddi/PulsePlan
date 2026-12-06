/**
 * Pulse Plan internal data model.
 * See docs/DATA_MODEL.md for definitions, units and provenance rules.
 *
 * Conventions
 * - Absent measurements are `null`, never 0. A null is "not measured / not available".
 * - Every measured value carries provenance via the record's `source`.
 * - Local calendar dates are "YYYY-MM-DD" strings in the user's time zone.
 * - Instants are epoch milliseconds (UTC) plus the tz offset reported by the source.
 */

export type DataSource =
  | "sensorbio_api" // fetched live from api.sensorbio.com
  | "import_csv" // imported from a Sensor Bio export file
  | "import_json"
  | "synthetic_demo"; // generated demo data, never a real person

export const SOURCE_LABEL: Record<DataSource, string> = {
  sensorbio_api: "Sensor Bio · API",
  import_csv: "Sensor Bio · imported export",
  import_json: "Sensor Bio · imported file",
  synthetic_demo: "Synthetic demo data",
};

/** One local calendar day of platform measurements for one participant. */
export interface DailyMetrics {
  profileId: string;
  date: string; // local date YYYY-MM-DD the platform attributes the values to
  source: DataSource;
  /** Sensor Bio Recovery score, 0–100 (platform-computed; not a Pulse Plan score). */
  recoveryScore: number | null;
  /** Sensor Bio Sleep score, 0–100. This is a SCORE, not a duration. */
  sleepScore: number | null;
  /** Sensor Bio Activity score, 0–100. */
  activityScore: number | null;
  /** Resting heart rate, beats per minute (from main sleep biometrics). */
  restingHr: number | null;
  /** Heart-rate variability, rMSSD in milliseconds (from main sleep biometrics). */
  hrv: number | null;
  /** Respiratory rate, breaths per minute, where reported. */
  respRate: number | null;
  /** Step count for the local day. */
  steps: number | null;
  /** When the device last synced, if known. Does NOT prove each metric is fresh. */
  lastSyncAt: number | null;
  /** Free-form per-field notes, e.g. "zero RHR discarded as implausible". */
  qualityNotes: string[];
}

/** One sleep session (main sleep or nap). */
export interface SleepSession {
  profileId: string;
  id: string;
  source: DataSource;
  /** Local date the session is attributed to (the date the person woke up). */
  wakeDate: string;
  /** Start of recording / time in bed (epoch ms UTC). */
  inBedStart: number;
  /** End of recording / out of bed (epoch ms UTC). */
  inBedEnd: number;
  /** First sleep onset, if reported. */
  sleepOnset: number | null;
  /** Final wake-up, if reported. */
  wakeTime: number | null;
  /** Minutes actually asleep (light + deep + REM). null when stages unavailable. */
  asleepMins: number | null;
  /** Minutes in bed (inBedEnd - inBedStart). */
  inBedMins: number;
  tzOffsetMins: number; // offset reported by the source, e.g. -360 for CST
  isMainSleep: boolean;
}

export interface Profile {
  id: string; // pseudonymous, e.g. "p07" or "demo"
  label: string; // display label, never a real name
  source: DataSource;
  timeZone: string; // IANA zone
}

/* ----------------------------- user settings ----------------------------- */

export type ActivityKind =
  | "strength"
  | "running"
  | "walking"
  | "cycling"
  | "mobility"
  | "focus"
  | "relax"
  | "other";

export type Intensity = "vigorous" | "moderate" | "light";

export interface TimeWindow {
  /** minutes after local midnight, 0–1439 */
  start: number;
  end: number;
}

export interface NotificationPrefs {
  windDownReminder: boolean;
  inBedReminder: boolean;
  windDownLeadMins: number; // how long before in-bed target the wind-down starts
  snoozeMins: number;
}

export interface UserSettings {
  onboarded: boolean;
  timeZone: string;
  /** Required wake-up time, minutes after local midnight. */
  wakeTime: number;
  /**
   * "auto" (default): sleep duration and settle time are SUGGESTED from the wake time, the
   * adult guideline and the person's measured sleep (lib/sleep.ts suggestSleep), and the two
   * fields below are overwritten server-side. "manual": the person's own values are used.
   */
  sleepMode?: "auto" | "manual";
  /** Sleep duration used for planning, minutes asleep (suggested in auto mode). */
  sleepTargetMins: number;
  /** Time in bed before/while not asleep, minutes (measured or default in auto mode). */
  fallAsleepMins: number;
  preferredWorkoutWindows: TimeWindow[];
  preferredActivities: ActivityKind[];
  typicalDurations: Partial<Record<ActivityKind, number>>;
  /** Planning preference: keep vigorous sessions this many minutes clear of wind-down. */
  vigorousClearanceMins: number;
  notifications: NotificationPrefs;
}

/* -------------------------------- planner -------------------------------- */

export interface FixedEvent {
  id: string;
  title: string;
  category: "class" | "work" | "meeting" | "appointment" | "other";
  /** minutes after local midnight of the plan date; end may exceed 1440 (crosses midnight) */
  start: number;
  end: number;
  bufferBefore: number;
  bufferAfter: number;
}

export interface ActivityVariant {
  id: string;
  label: string; // e.g. "Full session", "Shorter session", "Easy walk instead"
  durationMins: number;
  intensity: Intensity;
}

export interface FlexibleActivity {
  id: string;
  title: string;
  kind: ActivityKind;
  priority: 1 | 2 | 3; // 3 = must try, 1 = nice to have
  /** variants[0] is the primary version; the rest are user-configured alternatives */
  variants: ActivityVariant[];
  /** optional preferred window for this activity (overrides profile workout windows) */
  window: TimeWindow | null;
  /** user-selected recovery/cool-down block after the activity */
  recoveryMins: number;
  /** where the user placed it themselves (current plan), minutes after midnight */
  placedStart: number | null;
  /** which variant the user currently has */
  currentVariantId: string;
}

export interface PlanInput {
  date: string; // local plan date
  timeZone: string;
  dayStart: number; // first plannable minute (e.g. today's wake time)
  /** tomorrow's required wake time, minutes after local midnight of the NEXT day */
  wakeTomorrow: number;
  fixed: FixedEvent[];
  flexible: FlexibleActivity[];
}

export type BlockKind = "fixed" | "buffer" | "flexible" | "recovery" | "winddown" | "sleep";

export interface ScheduledBlock {
  id: string;
  refId: string | null; // the fixed/flexible id this block belongs to
  kind: BlockKind;
  title: string;
  start: number; // minutes from plan-date midnight (can exceed 1440)
  end: number;
  activityKind?: ActivityKind;
  variantId?: string;
  intensity?: Intensity;
}

export type ChangeType = "placed" | "moved" | "lighter_alternative" | "unscheduled" | "conflict" | "consider_alternative";

export interface PlanChange {
  id: string;
  activityId: string;
  type: ChangeType;
  title: string;
  from: { start: number | null; variantId: string } | null;
  to: { start: number | null; variantId: string } | null;
  /** Grounded explanation built from transparent rules (no LLM). */
  explanation: string;
  /** Rule identifiers that produced this change, see docs/PLANNING_RULES.md */
  rules: string[];
}

export interface PlanResult {
  date: string;
  inBedTarget: number; // minutes from plan-date midnight
  windDownStart: number;
  sleepWindow: { start: number; end: number };
  blocks: ScheduledBlock[];
  changes: PlanChange[];
  conflicts: string[];
  notes: string[];
}

export interface AcceptedPlan {
  date: string;
  acceptedAt: number;
  blocks: ScheduledBlock[];
  inBedTargetUtc: number; // epoch ms
  windDownUtc: number; // epoch ms
  timeZone: string;
}

/* ------------------------------ self-report ------------------------------ */

export interface CheckIn {
  date: string;
  createdAt: number;
  exerciseReadiness: number; // 0–10, user-reported
  sleepiness: number;
  soreness: number;
  stress: number;
  note: string;
  /** "participant" = the linked person themself; "admin" = an admin viewing them (exclude from training); "demo". */
  writtenBy?: "participant" | "admin" | "demo";
}

export interface EveningFeedback {
  date: string;
  createdAt: number;
  activities: { activityId: string; title: string; happened: boolean | null; actualMins: number | null; followedSuggestion: boolean | null }[];
  manageability: number; // 0–10
  energy: number; // 0–10
  note: string;
  writtenBy?: "participant" | "admin" | "demo";
}

/* --------------------------------- model --------------------------------- */

export type ModelStatus = "model_pending" | "available" | "error" | "insufficient_data";

export interface ReadinessPrediction {
  schema_version: string;
  status: ModelStatus;
  predicted_readiness: number | null; // 0–10, predicted SELF-REPORTED exercise readiness
  model_version: string | null;
  prediction_target: string;
  assessed_at: string;
  is_fixture: boolean; // true only for the clearly labelled synthetic fixture
  evaluation: Record<string, unknown> | null;
  message: string;
  /** schema 0.2: how personal the prediction is. starter = prior only; learning = 1–4 check-ins; personal = 5+. */
  stage?: "starter" | "learning" | "personal" | null;
  /** How many of the person's own morning check-ins the model learned from. */
  labels_used?: number;
  label_source?: "participant" | "synthetic" | "demo" | null;
  /** Biggest contributions to today's prediction (points on the 0–10 scale). */
  drivers?: { feature: string; label: string; effect: number }[];
}

/* ------------------------------ activity advice ------------------------------ */

export type ConditionStatus = "rested" | "recovered" | "somewhat" | "not_rested" | "not_recovered" | "unknown";
export interface Condition {
  status: ConditionStatus;
  /** The measured facts behind the status, e.g. "Slept 6 h 40 min vs your 8 h 00 min target." */
  text: string;
  /** Short phrase for "why / why not" lists, e.g. "Short on sleep: 4 h 05 min of 9 h 15 min". */
  short?: string | null;
}

/** One measured number, laid out for scanning: label, value, what it's compared with. */
export interface ConditionFact {
  label: string;
  value: string;
  detail: string | null;
  tone: "good" | "warn" | "bad" | "neutral";
  /** 0–1 for a small meter (sleep vs target), else null. */
  meter?: number | null;
}
export interface ConditionDetails {
  rested: { facts: ConditionFact[]; note: string | null };
  recovered: { facts: ConditionFact[]; note: string | null; meaning: string | null };
}

/** Today's rested / recovered read-out (Green Light rules over band data + check-ins). */
export interface TodayCondition {
  rested: Condition;
  recovered: Condition;
  details?: ConditionDetails;
}

/**
 * Should I do this activity? Verdict from fixed rules on Arjun's Green Light service (rested,
 * recovered, readiness, intensity, length, timing); Gemini only writes the explanation.
 */
export interface ActivityAdvice {
  status: "available" | "error" | "not_configured";
  verdict: "yes" | "caution" | "no" | null;
  label: string | null;
  rested: Condition | null;
  recovered: Condition | null;
  readiness: { value: number | null; source: "check-in" | "model" | null } | null;
  reasons: { text: string; short: string | null; tone: "good" | "warn" | "bad" | "neutral"; source: string }[];
  adjustment: { intensity: Intensity; duration_minutes: number; text: string } | null;
  explanation: string | null;
  model: string | null;
  /** Tonight's suggested bedtime if this activity is added (rule S5), minutes from local midnight. */
  bedtime: {
    inBed: number;
    windDown: number;
    asleepMins: number;
    extraMins: number;
    reason: string | null;
    /** The same night without this activity, so the change is visible. */
    baseInBed: number;
    baseAsleepMins: number;
  } | null;
  message: string;
  disclaimer: string;
}

