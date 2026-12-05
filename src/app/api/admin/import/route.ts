import { z } from "zod";
import { getSession } from "@/server/access";
import { loadIdentityMap, saveIdentityMap } from "@/server/identity";
import { saveDailyMetrics, saveSleepSessions, upsertProfile, logSync } from "@/server/db";
import { importJson, importSummaryCsv } from "@/server/import/csv";
import { dedupeSleepSessions } from "@/lib/sleep";
import { json, fail, parseBody } from "@/server/http";

async function pseudonymizer() {
  // Stored as { pseudonym: identity }; looked up by normalised identity.
  const byPseudonym = await loadIdentityMap("import");
  const byIdentity = new Map(Object.entries(byPseudonym).map(([p, id]) => [id, p]));
  return {
    get(identity: string) {
      const key = identity.trim().toLowerCase();
      let p = byIdentity.get(key);
      if (!p) {
        p = `i${String(byIdentity.size + 1).padStart(2, "0")}`;
        byIdentity.set(key, p);
        byPseudonym[p] = key;
      }
      return p;
    },
    save: () => saveIdentityMap("import", byPseudonym),
  };
}

/** Admin-only import of a Sensor Bio export (CSV summary) or Pulse Plan JSON. Identifiers are pseudonymised server-side. */
export async function POST(req: Request) {
  const { isAdmin } = await getSession();
  if (!isAdmin) return fail("Admin access required.", 403);
  const p = await parseBody(req, z.object({
    format: z.enum(["summary_csv", "json"]),
    text: z.string().min(1).max(5_000_000),
    asOfDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    profileId: z.string().regex(/^[a-z]\d{2,3}$/).optional(),
    timeZone: z.string().default("America/Chicago"),
  }));
  if (!p.ok) return p.res;
  try {
    if (p.data.format === "summary_csv") {
      const ps = await pseudonymizer();
      const r = importSummaryCsv(p.data.text, { asOfDate: p.data.asOfDate, pseudonymFor: (id) => ps.get(id) });
      await ps.save();
      for (const pid of new Set(r.metrics.map((m) => m.profileId))) await upsertProfile({ id: pid, label: `Imported ${pid.toUpperCase()}`, source: "import_csv", timeZone: p.data.timeZone });
      await saveDailyMetrics(r.metrics);
      return json({ ok: true, rows: r.metrics.length, participants: new Set(r.metrics.map((m) => m.profileId)).size, warnings: r.warnings, ignoredColumns: r.ignoredColumns });
    }
    const pid = p.data.profileId || "i99";
    const r = importJson(p.data.text, pid);
    await upsertProfile({ id: pid, label: `Imported ${pid.toUpperCase()}`, source: "import_json", timeZone: p.data.timeZone });
    await saveDailyMetrics(r.metrics);
    await saveSleepSessions(dedupeSleepSessions(r.sleep));
    await logSync(pid, "ok", `Imported ${r.metrics.length} days, ${r.sleep.length} sleep sessions.`);
    return json({ ok: true, rows: r.metrics.length, sleep: r.sleep.length, warnings: r.warnings });
  } catch (e) {
    return fail(`Could not read that file: ${(e as Error).message}`);
  }
}
