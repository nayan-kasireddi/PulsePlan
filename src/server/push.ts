import "server-only";
import * as webpush from "web-push";
import { putDoc, listDocs } from "./db";
import type { AcceptedPlan } from "@/lib/types";

/**
 * OPTIONAL closed-app reminders via Web Push.
 * Requires VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT in .env.local.
 * Scheduling here is in-process (timers live while the Node server runs). For production,
 * move scheduling to a durable job queue. Until configured, the app reports "setup required".
 */
type Sub = { endpoint: string; keys: { p256dh: string; auth: string } };
const timers = new Map<string, NodeJS.Timeout[]>();

export function pushStatus() {
  const configured = Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT);
  return {
    configured,
    publicKey: configured ? process.env.VAPID_PUBLIC_KEY : null,
    durability: configured ? "in-process timers (lost on server restart)" : null,
    verified: false, // set true only after an end-to-end test on a real device
  };
}

/** Drop any in-process reminder timers for this browser key (used by "Start over"). */
export function cancelScheduled(uid: string) {
  for (const [k, list] of timers) if (k.startsWith(`${uid}:`)) { list.forEach(clearTimeout); timers.delete(k); }
}

export async function saveSubscription(uid: string, profileId: string, sub: Sub) {
  await putDoc(uid, profileId, "push_sub", sub.endpoint.slice(-64), sub);
}

export async function scheduleFromAccepted(uid: string, profileId: string, plan: AcceptedPlan) {
  const s = pushStatus();
  if (!s.configured) return;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT!, process.env.VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  const key = `${uid}:${profileId}`;
  for (const t of timers.get(key) ?? []) clearTimeout(t); // replace outdated reminders
  const subs = (await listDocs<Sub>(uid, profileId, "push_sub")).map((d) => d.value);
  const items = [
    { at: plan.windDownUtc, title: "Time to start winding down", body: "Your wind-down block has started." },
    { at: plan.inBedTargetUtc, title: "In-bed target", body: "This is the in-bed time you planned." },
  ];
  const list: NodeJS.Timeout[] = [];
  for (const it of items) {
    const delay = it.at - Date.now();
    if (delay <= 0 || delay > 36 * 3600 * 1000) continue;
    list.push(setTimeout(() => {
      for (const sub of subs) webpush.sendNotification(sub, JSON.stringify({ title: it.title, body: it.body, tag: `pp-${plan.date}` })).catch(() => {});
    }, delay));
  }
  timers.set(key, list);
}
