import { serviceBase } from "@/server/advice";
import { json } from "@/server/http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Wake the Green Light service (Render free instances sleep when idle). No data is sent. */
export async function GET() {
  const base = serviceBase();
  if (!base) return json({ ok: false });
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 55_000);
  try {
    const res = await fetch(`${base}/`, { cache: "no-store", signal: ctrl.signal });
    return json({ ok: res.ok });
  } catch {
    return json({ ok: false });
  } finally {
    clearTimeout(t);
  }
}
