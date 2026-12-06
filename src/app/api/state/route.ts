import { getSession, adminConfigured } from "@/server/access";
import { getMeasurements, getSettings, plannedLoad, withSleepSuggestion } from "@/server/data";
import { getDoc } from "@/server/db";
import { accountsEnabled } from "@/server/accounts";
import { sensorBioConfigured } from "@/server/sensorbio/client";
import { loadParticipantNames } from "@/server/participantNames";
import { json } from "@/server/http";
import { todayIn, isValidTimeZone } from "@/lib/time";
import type { AcceptedPlan, CheckIn, EveningFeedback, FlexibleActivity } from "@/lib/types";

export const dynamic = "force-dynamic";

/** Bootstrap payload for the SELECTED profile only. */
export async function GET(req: Request) {
  const { uid, isAdmin, profile, account, guest } = await getSession();
  const saved = await getSettings(uid, profile);
  const tz = isValidTimeZone(saved.timeZone) ? saved.timeZone : profile.timeZone;
  const url = new URL(req.url);
  const date = url.searchParams.get("date") || todayIn(tz);
  const m = await getMeasurements(profile);
  const real = profile.source !== "synthetic_demo";
  const own = Boolean(account?.profileId && account.profileId === profile.id);
  // A participant's name goes only to an admin-unlocked session or to that participant's own account.
  const profileName = real && (isAdmin || own) ? ((await loadParticipantNames())?.[profile.id] ?? null) : null;
  const planner = await getDoc<{ flexible?: FlexibleActivity[] }>(uid, profile.id, "planner", date);
  const { settings, sleepSuggestion } = withSleepSuggestion(saved, m.sleep, date, plannedLoad(planner?.flexible));
  return json({
    profile,
    profileName,
    // One band status for every screen: own linked band, admin viewing a participant, not linked yet, or demo.
    band: {
      state: own ? "linked" : isAdmin && real ? "admin" : account && !account.profileId ? "none" : "demo",
      profileId: real ? profile.id : null,
      name: profileName,
    },
    access: { isAdmin, adminConfigured: adminConfigured(), sensorBioConfigured: sensorBioConfigured(), accountsEnabled: accountsEnabled() },
    // The signed-in person's own email and link status only (never other accounts).
    account: account ? { email: account.email, linked: Boolean(account.profileId) } : null,
    guest,
    syncDue: Boolean(account?.profileId && account.profileId === profile.id && profile.source === "sensorbio_api" && sensorBioConfigured() && (!m.lastSync || Date.now() - m.lastSync.at > (m.lastSync.status === "error" ? 15 * 60 * 1000 : 3 * 3600 * 1000))),
    settings,
    sleepSuggestion,
    date,
    metrics: m.metrics,
    sleep: m.sleep,
    lastSync: m.lastSync,
    planner,
    accepted: await getDoc<AcceptedPlan>(uid, profile.id, "accepted", date),
    checkIn: await getDoc<CheckIn>(uid, profile.id, "checkin", date),
    feedback: await getDoc<EveningFeedback>(uid, profile.id, "feedback", date),
    push: { configured: Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY), publicKey: process.env.VAPID_PUBLIC_KEY || null },
  });
}
