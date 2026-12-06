import "server-only";
import { cookies } from "next/headers";
import crypto from "node:crypto";
import { getProfileRow } from "./db";
import { DEMO_PROFILE } from "./demo/synthetic";
import { GUEST_COOKIE, SESSION_COOKIE, getAccount, verifySession, type Account } from "./accounts";
import type { Profile } from "@/lib/types";

/**
 * Access boundary (hackathon-proportional):
 * - Anyone can use the explicitly labelled synthetic demo profile.
 * - Real participant data requires the local admin passcode (PULSEPLAN_ADMIN_PASSCODE).
 *   Unlocking sets an HMAC-signed httpOnly cookie. Without a configured passcode,
 *   real-data access is disabled entirely.
 * - Each browser gets an anonymous random key (pp_uid) that scopes its own settings/plans.
 */
export const UID_COOKIE = "pp_uid";
export const ADMIN_COOKIE = "pp_admin";
export const PROFILE_COOKIE = "pp_profile";

function secret() {
  const pass = process.env.PULSEPLAN_ADMIN_PASSCODE;
  const s = process.env.PULSEPLAN_SESSION_SECRET || (pass ? `pp:${pass}` : "");
  return s;
}

export function adminConfigured() {
  return Boolean(process.env.PULSEPLAN_ADMIN_PASSCODE);
}

export function signAdmin(): string {
  const exp = Date.now() + 12 * 3600 * 1000;
  const mac = crypto.createHmac("sha256", secret()).update(`admin.${exp}`).digest("hex");
  return `${exp}.${mac}`;
}

export function verifyAdminToken(token: string | undefined): boolean {
  if (!token || !adminConfigured()) return false;
  const [expS, mac] = token.split(".");
  const exp = Number(expS);
  if (!exp || exp < Date.now() || !mac) return false;
  const expected = crypto.createHmac("sha256", secret()).update(`admin.${exp}`).digest("hex");
  return mac.length === expected.length && crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected));
}

export function checkPasscode(input: string): boolean {
  const pass = process.env.PULSEPLAN_ADMIN_PASSCODE;
  if (!pass) return false;
  const a = crypto.createHash("sha256").update(input).digest();
  const b = crypto.createHash("sha256").update(pass).digest();
  return crypto.timingSafeEqual(a, b);
}

export async function getSession() {
  const jar = await cookies();
  const isAdmin = verifyAdminToken(jar.get(ADMIN_COOKIE)?.value);
  // Signed-in account: settings, plans and check-ins follow the account (not the browser),
  // and the profile is the participant the account was linked to with an invite code.
  const email = verifySession(jar.get(SESSION_COOKIE)?.value);
  const account: Account | null = email ? await getAccount(email) : null;
  const uid = account ? `acct:${account.id}` : jar.get(UID_COOKIE)?.value || "anonymous";
  const guest = !account && jar.get(GUEST_COOKIE)?.value === "1";
  let profile: Profile = DEMO_PROFILE;
  const requested = jar.get(PROFILE_COOKIE)?.value;
  if (isAdmin && requested) {
    // Admins may browse any pseudonymous participant (or the demo) explicitly.
    if (requested !== DEMO_PROFILE.id) profile = (await getProfileRow(requested)) ?? DEMO_PROFILE;
  } else if (account?.profileId) {
    profile = (await getProfileRow(account.profileId)) ?? DEMO_PROFILE;
  }
  return { uid, isAdmin, profile, account, guest };
}
