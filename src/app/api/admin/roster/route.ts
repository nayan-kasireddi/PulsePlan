import { isValidTimeZone } from "@/lib/time";
import { getSession } from "@/server/access";
import { listRealProfiles, lastSync } from "@/server/db";
import { refreshParticipantNames, refreshRoster, sensorBioConfigured } from "@/server/sensorbio/client";
import { loadParticipantNames } from "@/server/participantNames";
import { json, fail } from "@/server/http";
import { linkedProfiles } from "@/server/accounts";

export const dynamic = "force-dynamic";

/**
 * Admin-only: list participants with their real names (from Sensor Bio) next to the pseudonym.
 * Names never leave this route for anyone without the admin passcode; emails are never sent.
 */
export async function GET() {
  const { isAdmin } = await getSession();
  if (!isAdmin) return fail("Admin access required.", 403);
  const profiles = await listRealProfiles();
  const linked = await linkedProfiles();
  let names = await loadParticipantNames();
  if (!names && sensorBioConfigured() && profiles.some((p) => p.source === "sensorbio_api")) names = await refreshParticipantNames().catch(() => null);
  return json({ profiles: await Promise.all(profiles.map(async (p) => ({ ...p, name: names?.[p.id] ?? null, linked: linked.has(p.id), lastSync: await lastSync(p.id) }))) });
}

/** Admin-only: refresh the roster from Sensor Bio (assigns pseudonyms). */
export async function POST(req: Request) {
  const { isAdmin } = await getSession();
  if (!isAdmin) return fail("Admin access required.", 403);
  if (!sensorBioConfigured()) return fail("SENSORBIO_API_KEY is not set in .env.local.", 503);
  const asked = new URL(req.url).searchParams.get("tz");
  const tz = asked && isValidTimeZone(asked) ? asked : "America/Chicago";
  try {
    const ids = await refreshRoster(tz);
    return json({ ok: true, count: ids.length });
  } catch (e) {
    return fail((e as Error).message, 502);
  }
}
