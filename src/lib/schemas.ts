import { z } from "zod";

const minutes = z.number().int().min(0).max(1439);
const window = z.object({ start: minutes, end: z.number().int().min(1).max(1440) }).refine((w) => w.end > w.start, "window end must be after start");
const kind = z.enum(["strength", "running", "walking", "cycling", "mobility", "focus", "relax", "other"]);

export const settingsSchema = z.object({
  onboarded: z.boolean(),
  timeZone: z.string().min(1).max(64),
  wakeTime: minutes,
  sleepMode: z.enum(["auto", "manual"]).optional(),
  sleepTargetMins: z.number().int().min(240).max(720),
  fallAsleepMins: z.number().int().min(0).max(120),
  preferredWorkoutWindows: z.array(window).max(6),
  preferredActivities: z.array(kind).max(8),
  typicalDurations: z.record(z.string(), z.number().int().min(5).max(480)),
  vigorousClearanceMins: z.number().int().min(0).max(240),
  notifications: z.object({
    windDownReminder: z.boolean(),
    inBedReminder: z.boolean(),
    windDownLeadMins: z.number().int().min(0).max(180),
    snoozeMins: z.number().int().min(1).max(60),
  }),
});

const variant = z.object({ id: z.string().min(1).max(40), label: z.string().min(1).max(80), durationMins: z.number().int().min(5).max(480), intensity: z.enum(["vigorous", "moderate", "light"]) });

export const plannerSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  wakeTomorrow: minutes,
  dayStart: minutes,
  fixed: z.array(z.object({
    id: z.string().min(1).max(40),
    title: z.string().min(1).max(80),
    category: z.enum(["class", "work", "meeting", "appointment", "other"]),
    start: minutes,
    end: z.number().int().min(0).max(2880),
    bufferBefore: z.number().int().min(0).max(240),
    bufferAfter: z.number().int().min(0).max(240),
  })).max(30),
  flexible: z.array(z.object({
    id: z.string().min(1).max(40),
    title: z.string().min(1).max(80),
    kind,
    priority: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    variants: z.array(variant).min(1).max(4),
    window: window.nullable(),
    recoveryMins: z.number().int().min(0).max(120),
    placedStart: z.number().int().min(0).max(2880).nullable(),
    currentVariantId: z.string().min(1).max(40),
  })).max(20),
  rejected: z.array(z.string().max(120)).max(100).default([]),
});

export const checkInSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  exerciseReadiness: z.number().int().min(0).max(10),
  sleepiness: z.number().int().min(0).max(10),
  soreness: z.number().int().min(0).max(10),
  stress: z.number().int().min(0).max(10),
  note: z.string().max(500).default(""),
});

export const feedbackSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  activities: z.array(z.object({
    activityId: z.string().max(40),
    title: z.string().max(80),
    happened: z.boolean().nullable(),
    actualMins: z.number().int().min(0).max(600).nullable(),
    followedSuggestion: z.boolean().nullable(),
  })).max(20),
  manageability: z.number().int().min(0).max(10),
  energy: z.number().int().min(0).max(10),
  note: z.string().max(1000).default(""),
});
