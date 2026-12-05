import { z } from "zod";
import fs from "node:fs";
import path from "node:path";
import { getSession } from "@/server/access";
import { saveDailyMetrics, saveSleepSessions, upsertProfile, logSync } from "@/server/db";
import { importJson, importSummaryCsv } from "@/server/import/csv";
import { dedupeSleepSessions } from "@/lib/sleep";
import { json, fail, parseBody } from "@/server/http";

const MAP_FILE = path.join(process.env.PULSEPLAN_DATA_DIR || path.join(process.cwd(), ".data"), "private", "import-identity-map.json");

function pseudonymizer() {
  let map: Record<string, string> = {};
  try { map = JSON.parse(fs.readFileSync(MAP_FILE, "utf8")); } catch {}
  return {
    get(identity: string) {
      const key = identity.trim().toLowerCase();
      if (!map[key]) map[key] = `i${String(Object.keys(map).length + 1).padStart(2, "0")}`;
      return map[key];
    },
    save() {
      fs.mkdirSync(path.dirname(MAP_FILE), { recursive: true });
      fs.writeFileSync(MAP_FILE, JSON.stringify(map, null, 2), { mode: 0o600 });
    },
  };
}

/** Admin-only import of a Sensor Bio export (CSV summary) or Pulse Plan JSON. Stored locally only. */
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
      const ps = pseudonymizer();
      const r = importSummaryCsv(p.data.text, { asOfDate: p.data.asOfDate, pseudonymFor: (id) => ps.get(id) });
      ps.save();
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
