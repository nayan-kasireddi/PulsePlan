import { z } from "zod";
import { getSession } from "@/server/access";
import { json, fail, parseBody } from "@/server/http";
import { pushStatus, saveSubscription, scheduleFromAccepted } from "@/server/push";
import { getDoc } from "@/server/db";
import type { AcceptedPlan } from "@/lib/types";

/** Store a Web Push subscription (only when VAPID keys are configured). */
export async function POST(req: Request) {
  if (!pushStatus().configured) return fail("Web Push is not configured on this server (VAPID keys missing).", 503);
  const { uid, profile } = await getSession();
  const p = await parseBody(req, z.object({ subscription: z.object({ endpoint: z.string().url(), keys: z.object({ p256dh: z.string(), auth: z.string() }) }), date: z.string().optional() }));
  if (!p.ok) return p.res;
  await saveSubscription(uid, profile.id, p.data.subscription);
  if (p.data.date) {
    const plan = await getDoc<AcceptedPlan>(uid, profile.id, "accepted", p.data.date);
    if (plan) await scheduleFromAccepted(uid, profile.id, plan);
  }
  return json({ ok: true });
}
