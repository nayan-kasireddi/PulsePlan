import { getSession } from "@/server/access";
import { listRealProfiles, lastSync } from "@/server/db";
import { refreshRoster, sensorBioConfigured } from "@/server/sensorbio/client";
import { json, fail } from "@/server/http";
import { linkedProfiles } from "@/server/accounts";

export const dynamic = "force-dynamic";

/** Admin-only: list pseudonymous profiles (never names/emails). */
export async function GET() {
  const { isAdmin } = await getSession();
  if (!isAdmin) return fail("Admin access required.", 403);
  const profiles = await listRealProfiles();
  const linked = await linkedProfiles();
  return json({ profiles: await Promise.all(profiles.map(async (p) => ({ ...p, linked: linked.has(p.id), lastSync: await lastSync(p.id) }))) });
}

/** Admin-only: refresh the roster from Sensor Bio (assigns pseudonyms). */
export async function POST(req: Request) {
  const { isAdmin } = await getSession();
  if (!isAdmin) return fail("Admin access required.", 403);
  if (!sensorBioConfigured()) return fail("SENSORBIO_API_KEY is not set in .env.local.", 503);
  const tz = new URL(req.url).searchParams.get("tz") || "America/Chicago";
  try {
    const ids = await refreshRoster(tz);
    return json({ ok: true, count: ids.length });
  } catch (e) {
    return fail((e as Error).message, 502);
  }
}
