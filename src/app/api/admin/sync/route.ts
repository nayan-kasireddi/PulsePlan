import { z } from "zod";
import { getSession } from "@/server/access";
import { getProfileRow, logSync } from "@/server/db";
import { syncParticipant, sensorBioConfigured } from "@/server/sensorbio/client";
import { json, fail, parseBody } from "@/server/http";

export const maxDuration = 120;

/** Admin-only: pull the last 14 days for one pseudonymous participant. */
export async function POST(req: Request) {
  const { isAdmin } = await getSession();
  if (!isAdmin) return fail("Admin access required.", 403);
  if (!sensorBioConfigured()) return fail("SENSORBIO_API_KEY is not set in .env.local.", 503);
  const p = await parseBody(req, z.object({ profileId: z.string().regex(/^p\d{2,3}$/), days: z.number().int().min(1).max(30).default(14) }));
  if (!p.ok) return p.res;
  const prof = await getProfileRow(p.data.profileId);
  if (!prof) return fail("Unknown profile.", 404);
  try {
    const r = await syncParticipant(prof.id, prof.timeZone, p.data.days);
    return json({ ok: true, ...r });
  } catch (e) {
    await logSync(prof.id, "error", (e as Error).message);
    return fail((e as Error).message, 502);
  }
}
