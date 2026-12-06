import "server-only";
import crypto from "node:crypto";
import { getDoc, putDoc } from "./db";

/**
 * Key for signing session and admin cookies. Never derived from the admin passcode: a cookie
 * signed with a passcode-derived key would let anyone with an account guess the passcode offline.
 *   1. PULSEPLAN_SESSION_SECRET when it is at least 32 characters (recommended in production).
 *   2. Otherwise a random 256-bit key generated once and kept server-side in `user_docs`
 *      (reserved `__system__` key; RLS-locked in Supabase, git-ignored SQLite locally).
 */
const SYS = "__system__";
let cached: Promise<string> | null = null;
let warned = false;

export function appSecret(): Promise<string> {
  const env = process.env.PULSEPLAN_SESSION_SECRET;
  if (env && env.length >= 32) return Promise.resolve(env);
  if (env && !warned) {
    warned = true;
    console.warn("PULSEPLAN_SESSION_SECRET is shorter than 32 characters and is ignored; using a stored random key.");
  }
  cached ??= (async () => {
    const stored = await getDoc<{ value: string }>(SYS, "_", "secret", "session");
    if (stored?.value) return stored.value;
    await putDoc(SYS, "_", "secret", "session", { value: crypto.randomBytes(32).toString("base64url"), createdAt: Date.now() });
    // Re-read so concurrent first starts settle on whichever key was saved last.
    return (await getDoc<{ value: string }>(SYS, "_", "secret", "session"))!.value;
  })().catch((e) => {
    cached = null;
    throw e;
  });
  return cached;
}

/** Constant-time string compare that never throws (byte lengths may differ for non-ASCII input). */
export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

/** Browser ids are server-issued UUIDs; anything else (e.g. "__system__", "acct:…") is rejected. */
export const isBrowserId = (v: string | undefined | null): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
