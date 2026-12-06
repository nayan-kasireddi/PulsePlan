import "server-only";
import crypto from "node:crypto";
import { promisify } from "node:util";
import { getDoc, listDocs, putDoc } from "./db";
import { appSecret, safeEqual } from "./secret";

/**
 * Pulse Plan accounts (email + password) and one-time invite codes that link an account to one
 * pseudonymous Sensor Bio participant. Stored server-side in `user_docs` under a reserved system key
 * (RLS-locked in Supabase, git-ignored SQLite locally), so no extra migration is needed.
 *   - Passwords: scrypt with a per-account random salt. Never logged, never returned.
 *   - Invite codes: only a SHA-256 hash is stored; the plain code is shown to the admin once.
 *   - The account ↔ participant link is re-identification data: it never reaches other browsers.
 */
const SYS = "__system__";
const SYS_PROFILE = "_";
const scrypt = promisify(crypto.scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

export interface Account {
  id: string;
  email: string;
  hash: string; // scrypt$<salt b64>$<key b64>
  profileId: string | null; // linked pseudonymous participant, e.g. "p06"
  createdAt: number;
  linkedAt: number | null;
  /** Admin unlock for this account (epoch ms), shared by every device signed in to it. */
  adminUntil?: number | null;
}
interface Invite {
  profileId: string;
  createdAt: number;
  expiresAt: number;
  usedAt: number | null;
  usedBy: string | null;
}

export class AuthError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export const normalizeEmail = (e: string) => e.trim().toLowerCase();

async function hashPassword(pw: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(pw, salt, 64);
  return `scrypt$${salt.toString("base64")}$${key.toString("base64")}`;
}

async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [alg, s, k] = stored.split("$");
  if (alg !== "scrypt" || !s || !k) return false;
  const expected = Buffer.from(k, "base64");
  const got = await scrypt(pw, Buffer.from(s, "base64"), expected.length);
  return got.length === expected.length && crypto.timingSafeEqual(got, expected);
}

/* --------------------------------- invites --------------------------------- */

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I/L
const INVITE_DAYS = 30;
export const normalizeCode = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, "");
const codeKey = (c: string) => crypto.createHash("sha256").update(`invite:${normalizeCode(c)}`).digest("hex");

/** Create a single-use invite for one participant. Returns the plain code (shown once). */
export async function createInvite(profileId: string): Promise<{ code: string; expiresAt: number }> {
  const bytes = crypto.randomBytes(8);
  const raw = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
  const code = `${raw.slice(0, 4)}-${raw.slice(4)}`;
  const now = Date.now();
  const inv: Invite = { profileId, createdAt: now, expiresAt: now + INVITE_DAYS * 86400000, usedAt: null, usedBy: null };
  await putDoc(SYS, SYS_PROFILE, "invite", codeKey(code), inv);
  return { code, expiresAt: inv.expiresAt };
}

async function redeemInvite(code: string, accountId: string): Promise<string> {
  const key = codeKey(code);
  const inv = await getDoc<Invite>(SYS, SYS_PROFILE, "invite", key);
  if (!inv || inv.usedAt || inv.expiresAt < Date.now()) throw new AuthError("That code is not valid. Ask your study team for a new one.");
  await putDoc(SYS, SYS_PROFILE, "invite", key, { ...inv, usedAt: Date.now(), usedBy: accountId });
  return inv.profileId;
}

/* --------------------------------- accounts --------------------------------- */

export async function getAccount(email: string): Promise<Account | null> {
  return getDoc<Account>(SYS, SYS_PROFILE, "account", normalizeEmail(email));
}

export async function createAccount(emailIn: string, password: string, code?: string): Promise<Account> {
  const email = normalizeEmail(emailIn);
  if (await getAccount(email)) throw new AuthError("An account with this email already exists. Sign in instead.", 409);
  const acc: Account = { id: crypto.randomUUID(), email, hash: await hashPassword(password), profileId: null, createdAt: Date.now(), linkedAt: null };
  if (code && normalizeCode(code)) {
    acc.profileId = await redeemInvite(code, acc.id);
    acc.linkedAt = Date.now();
  }
  await putDoc(SYS, SYS_PROFILE, "account", email, acc);
  return acc;
}

export async function checkLogin(email: string, password: string): Promise<Account | null> {
  const acc = await getAccount(email);
  if (!acc) {
    await hashPassword(password); // similar timing whether or not the account exists
    return null;
  }
  return (await verifyPassword(password, acc.hash)) ? acc : null;
}

export async function linkAccount(acc: Account, code: string): Promise<Account> {
  const profileId = await redeemInvite(code, acc.id);
  const next = { ...acc, profileId, linkedAt: Date.now() };
  await putDoc(SYS, SYS_PROFILE, "account", acc.email, next);
  return next;
}

/** Admin linking their own signed-in account to a participant directly (no code needed). */
export async function linkAccountToProfile(acc: Account, profileId: string): Promise<Account> {
  const cur = (await getAccount(acc.email)) ?? acc;
  if (cur.id !== acc.id) throw new AuthError("Sign in again and retry.", 401);
  const next = { ...cur, profileId, linkedAt: Date.now() };
  await putDoc(SYS, SYS_PROFILE, "account", acc.email, next);
  return next;
}

/**
 * Store (or clear, with `until = null`) the admin unlock on the account itself, so it follows the
 * person to every device signed in to that account. Re-reads first so a concurrent link isn't lost.
 */
export async function setAccountAdmin(acc: { email: string; id: string }, until: number | null): Promise<void> {
  const cur = await getAccount(acc.email);
  if (!cur || cur.id !== acc.id) return;
  if ((cur.adminUntil ?? null) === until) return;
  await putDoc(SYS, SYS_PROFILE, "account", cur.email, { ...cur, adminUntil: until });
}

/** Pseudonyms that have at least one linked account (admin roster badge; no emails). */
export async function linkedProfiles(): Promise<Set<string>> {
  const all = await listDocs<Account>(SYS, SYS_PROFILE, "account");
  return new Set(all.map((a) => a.value.profileId).filter((p): p is string => !!p));
}

/* --------------------------------- session --------------------------------- */

export const SESSION_COOKIE = "pp_session";
export const GUEST_COOKIE = "pp_guest";
const SESSION_DAYS = 30;

/** Accounts only need server storage; signing keys come from `appSecret()` (never the passcode). */
export const accountsEnabled = () => true;

const b64u = (s: string) => Buffer.from(s).toString("base64url");
const mac = async (payload: string) => crypto.createHmac("sha256", await appSecret()).update(`session.${payload}`).digest("base64url");

/** Session cookie: email + account id + expiry, HMAC-signed. */
export async function signSession(acc: { email: string; id: string }): Promise<{ value: string; maxAge: number }> {
  const exp = Date.now() + SESSION_DAYS * 86400000;
  const payload = `${b64u(normalizeEmail(acc.email))}.${b64u(acc.id)}.${exp}`;
  return { value: `${payload}.${await mac(payload)}`, maxAge: SESSION_DAYS * 86400 };
}

/** Returns the signed-in { email, id }, or null for a missing / expired / forged cookie. */
export async function verifySession(token: string | undefined): Promise<{ email: string; id: string } | null> {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 4) return null;
  const [e, i, expS, m] = parts;
  if (!(Number(expS) > Date.now())) return null;
  if (!safeEqual(m, await mac(`${e}.${i}.${expS}`))) return null;
  try { return { email: Buffer.from(e, "base64url").toString("utf8"), id: Buffer.from(i, "base64url").toString("utf8") }; } catch { return null; }
}
