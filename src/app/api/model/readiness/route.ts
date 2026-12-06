import { getSession } from "@/server/access";
import { getMeasurements, getSettings } from "@/server/data";
import { getDoc } from "@/server/db";
import { predictReadiness } from "@/server/model/adapter";
import { json } from "@/server/http";
import { todayIn } from "@/lib/time";
import type { CheckIn } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { uid, profile } = await getSession();
  const settings = await getSettings(uid, profile);
  const asked = new URL(req.url).searchParams.get("date");
  const date = asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : todayIn(settings.timeZone);
  const m = await getMeasurements(profile);
  const prediction = await predictReadiness({
    participantId: profile.id,
    date,
    metrics: m.metrics,
    sleep: m.sleep,
    checkIn: await getDoc<CheckIn>(uid, profile.id, "checkin", date),
    timeZone: settings.timeZone,
    isDemo: profile.id === "demo",
  });
  return json(prediction);
}
