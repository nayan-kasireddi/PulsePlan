import { cookies } from "next/headers";
import { GUEST_COOKIE, SESSION_COOKIE, setAccountAdmin } from "@/server/accounts";
import { ADMIN_COOKIE, PROFILE_COOKIE, UID_COOKIE, getSession } from "@/server/access";
import { deleteUserDocs } from "@/server/db";
import { cancelScheduled } from "@/server/push";
import { json } from "@/server/http";
import { isBrowserId } from "@/server/secret";

/**
 * Sign out (also "start over" for guests). Always ends admin access and any profile override.
 * - Account: the session ends; the account's setup, plans and check-ins stay with the account.
 *   Admin access stored on the account ends on every device.
 * - Guest / anonymous: this browser's demo setup, plans and check-ins are deleted and the browser
 *   gets a fresh anonymous id, so the next visitor starts clean. Measurements are never touched.
 */
export async function POST() {
  const { uid, account } = await getSession();
  const jar = await cookies();
  if (account) await setAccountAdmin(account, null);
  if (!account && isBrowserId(uid)) { // only a server-issued browser UUID, never system or account keys
    cancelScheduled(uid);
    await deleteUserDocs(uid);
    jar.delete(UID_COOKIE);
  }
  jar.delete(SESSION_COOKIE);
  jar.delete(GUEST_COOKIE);
  jar.delete(PROFILE_COOKIE);
  jar.delete(ADMIN_COOKIE);
  return json({ ok: true });
}
