import { getSession, adminConfigured } from "@/server/access";
import { getMeasurements, getSettings, withSleepSuggestion } from "@/server/data";
import { getDoc } from "@/server/db";
import { accountsEnabled } from "@/server/accounts";
import { sensorBioConfigured } from "@/server/sensorbio/client";
import { loadParticipantNames } from "@/server/participantNames";
import { json } from "@/server/http";
import { todayIn, isValidTimeZone } from "@/lib/time";
import type { AcceptedPlan, CheckIn, EveningFeedback } from "@/lib/types";

export const dynamic = "force-dynamic";

/** Bootstrap payload for the SELECTED profile only. */
export async function GET(req: Request) {
  const { uid, isAdmin, profile, account, guest } = await getSession();
  const saved = await getSettings(uid, profile);
  const tz = isValidTimeZone(saved.timeZone) ? saved.timeZone : profile.timeZone;
  const url = new URL(req.url);
  const date = url.searchParams.get("date") || todayIn(tz);
  const m = await getMeasurements(profile);
  const { settings, sleepSuggestion } = withSleepSuggestion(saved, m.sleep, date);
  return json({
    profile,
    // Real name of the selected participant: admin-unlocked sessions only.
    profileName: isAdmin && profile.source === "sensorbio_api" ? ((await loadParticipantNames())?.[profile.id] ?? null) : null,
    access: { isAdmin, adminConfigured: adminConfigured(), sensorBioConfigured: sensorBioConfigured(), accountsEnabled: accountsEnabled() },
    // The signed-in person's own email and link status only (never other accounts).
    account: account ? { email: account.email, linked: Boolean(account.profileId) } : null,
    guest,
    syncDue: Boolean(account?.profileId && account.profileId === profile.id && profile.source === "sensorbio_api" && sensorBioConfigured() && (!m.lastSync || m.lastSync.status === "error" || Date.now() - m.lastSync.at > 3 * 3600 * 1000)),
    settings,
    sleepSuggestion,
    date,
    metrics: m.metrics,
    sleep: m.sleep,
    lastSync: m.lastSync,
    planner: await getDoc(uid, profile.id, "planner", date),
    accepted: await getDoc<AcceptedPlan>(uid, profile.id, "accepted", date),
    checkIn: await getDoc<CheckIn>(uid, profile.id, "checkin", date),
    feedback: await getDoc<EveningFeedback>(uid, profile.id, "feedback", date),
    push: { configured: Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY), publicKey: process.env.VAPID_PUBLIC_KEY || null },
  });
}
