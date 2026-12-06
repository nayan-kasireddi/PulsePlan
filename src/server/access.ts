import "server-only";
import { cookies } from "next/headers";
import crypto from "node:crypto";
import { getProfileRow } from "./db";
import { DEMO_PROFILE, demoProfile } from "./demo/synthetic";
import { GUEST_COOKIE, SESSION_COOKIE, getAccount, verifySession, type Account } from "./accounts";
import { appSecret, isBrowserId, safeEqual } from "./secret";
import type { Profile } from "@/lib/types";

/**
 * Access boundary (hackathon-proportional):
 * - Anyone can use the explicitly labelled synthetic demo profile.
 * - Real participant data requires the local admin passcode (PULSEPLAN_ADMIN_PASSCODE).
 *   Signed-in account: the unlock (12 h) is stored server-side on the account, so every device
 *   signed in to it is unlocked; "Lock" or "Sign out" on any device ends it everywhere.
 *   Guest/browser: an HMAC-signed httpOnly cookie bound to this browser's id.
 *   Without a configured passcode, real-data access is disabled entirely.
 * - Each browser gets an anonymous random key (pp_uid) that scopes its own settings/plans.
 */
export const UID_COOKIE = "pp_uid";
export const ADMIN_COOKIE = "pp_admin";
export const PROFILE_COOKIE = "pp_profile";
export const ADMIN_HOURS = 12;

export function adminConfigured() {
  return Boolean(process.env.PULSEPLAN_ADMIN_PASSCODE);
}

const adminMac = async (exp: number, subject: string) => crypto.createHmac("sha256", await appSecret()).update(`admin.${exp}.${subject}`).digest("hex");

/** Admin unlock for 12 h, valid only for `subject` (the uid of the session that entered the passcode). */
export async function signAdmin(subject: string): Promise<string> {
  const exp = Date.now() + ADMIN_HOURS * 3600 * 1000;
  return `${exp}.${await adminMac(exp, subject)}`;
}

export async function verifyAdminToken(token: string | undefined, subject: string): Promise<boolean> {
  if (!token || !adminConfigured() || !subject || subject === "anonymous") return false;
  const [expS, mac] = token.split(".");
  const exp = Number(expS);
  if (!exp || exp < Date.now() || !mac) return false;
  return safeEqual(mac, await adminMac(exp, subject));
}

/** True while the admin unlock stored on this account is still valid. */
export const accountAdmin = (acc: Pick<Account, "adminUntil">) => adminConfigured() && typeof acc.adminUntil === "number" && acc.adminUntil > Date.now();

export function checkPasscode(input: string): boolean {
  const pass = process.env.PULSEPLAN_ADMIN_PASSCODE;
  if (!pass) return false;
  const a = crypto.createHash("sha256").update(input).digest();
  const b = crypto.createHash("sha256").update(pass).digest();
  return crypto.timingSafeEqual(a, b); // equal-length digests: never throws
}

export async function getSession() {
  const jar = await cookies();
  // Signed-in account: settings, plans and check-ins follow the account (not the browser),
  // and the profile is the participant the account was linked to with an invite code.
  const sess = await verifySession(jar.get(SESSION_COOKIE)?.value);
  const found = sess ? await getAccount(sess.email) : null;
  const account: Account | null = found && found.id === sess!.id ? found : null; // a re-created email never inherits old sessions
  const browser = jar.get(UID_COOKIE)?.value;
  const uid = account ? `acct:${account.id}` : isBrowserId(browser) ? browser : "anonymous";
  const guest = !account && jar.get(GUEST_COOKIE)?.value === "1";
  // Accounts: the unlock is stored on the account, so it shows on every device signed in to it.
  // Guests/browsers: the HMAC cookie bound to this browser's id.
  // (For accounts the cookie is ignored, so Lock / Sign out on one device ends access on all of them.)
  const isAdmin = account ? accountAdmin(account) : await verifyAdminToken(jar.get(ADMIN_COOKIE)?.value, uid);
  let profile: Profile = DEMO_PROFILE;
  const requested = jar.get(PROFILE_COOKIE)?.value;
  const demoPick = requested ? demoProfile(requested) : null;
  if (demoPick) {
    // Anyone may pick one of the synthetic demo personas (Settings → Data source).
    profile = demoPick;
  } else if (isAdmin && requested) {
    // Admins may browse any pseudonymous participant explicitly.
    profile = (await getProfileRow(requested)) ?? DEMO_PROFILE;
  } else if (account?.profileId) {
    profile = (await getProfileRow(account.profileId)) ?? DEMO_PROFILE;
  }
  return { uid, isAdmin, profile, account, guest };
}
