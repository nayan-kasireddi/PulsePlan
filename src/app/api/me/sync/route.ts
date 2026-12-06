import { getSession } from "@/server/access";
import { lastSync, logSync } from "@/server/db";
import { sensorBioConfigured, syncParticipant } from "@/server/sensorbio/client";
import { fail, json } from "@/server/http";

export const maxDuration = 120;
const SYNC_EVERY_MS = 3 * 3600 * 1000;
const RETRY_AFTER_ERROR_MS = 15 * 60 * 1000; // don't hammer Sensor Bio on every page load after a failure

/** A linked account refreshes ITS OWN band data (last 14 days), at most every 3 hours. */
export async function POST() {
  const { account, profile } = await getSession();
  if (!account?.profileId || profile.id !== account.profileId) return fail("No band is linked to this account.", 403);
  if (profile.source !== "sensorbio_api") return json({ ok: true, skipped: "not a Sensor Bio profile" });
  if (!sensorBioConfigured()) return fail("Band sync is not set up on this server.", 503);
  const last = await lastSync(profile.id);
  if (last && Date.now() - last.at < (last.status === "error" ? RETRY_AFTER_ERROR_MS : SYNC_EVERY_MS)) return json({ ok: true, skipped: "recent" });
  try {
    const r = await syncParticipant(profile.id, profile.timeZone, 14);
    return json({ ok: true, ...r });
  } catch (e) {
    await logSync(profile.id, "error", (e as Error).message);
    return fail("Could not reach Sensor Bio. Showing your last synced data.", 502);
  }
}
