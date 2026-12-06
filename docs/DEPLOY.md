# Deploying Pulse Plan to Vercel

Vercel runs the Next.js app; **Supabase stores all data** (local SQLite is not used on Vercel).

## Before the first deploy
1. Run both migrations once in Supabase → **SQL Editor** (not Logs Explorer):
   `supabase/migrations/0001_init.sql`, then `supabase/migrations/0002_identity_map.sql`.
2. Make sure local data was copied: `npm run db:copy-to-supabase`.

## Import the project
1. https://vercel.com/new → **Import Git Repository** → `nayan-kasireddi/PulsePlan`
   (grant Vercel's GitHub app access to this private repo if asked).
2. Framework preset: **Next.js** (auto-detected). Build command, output and install: defaults.
3. **Environment Variables** (Production + Preview). Never prefix any of these with `NEXT_PUBLIC_`:

| Name | Value |
|---|---|
| `SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `SUPABASE_SECRET_KEY` | `sb_secret_…` (Supabase → Project Settings → API Keys) |
| `SENSORBIO_API_KEY` | Sensor Bio org API key |
| `PULSEPLAN_ADMIN_PASSCODE` | long random passcode (unlocks real participant data) |
| `PULSEPLAN_SESSION_SECRET` | long random string, e.g. `openssl rand -hex 32` (signs login and admin cookies; at least 32 characters. If unset, the server generates a random key once and stores it in Supabase. Never derived from the passcode) |
| `READINESS_MODEL_MODE` | `remote` (see below; `pending` turns the model off) |

Readiness model (Arjun's Green Light service on Render): `READINESS_MODEL_MODE=remote`,
`READINESS_MODEL_URL=https://green-light-api.onrender.com/predict`, and `READINESS_MODEL_TOKEN` set to the
same value as `READINESS_MODEL_TOKEN` on Render. Until a trained model is deployed there, `/predict`
replies `model_pending` and the app shows "Readiness model coming soon". Render's free plan sleeps
after ~15 min idle and Pulse Plan waits 8 s, so the first request after a quiet spell can show
"model unavailable".

Green Light activity check (Plan → open an activity → "Check with Green Light") uses the same
service and token automatically (`{origin of READINESS_MODEL_URL}/readiness/interpret`); set
`GREEN_LIGHT_URL` only to point it elsewhere. Each new answer spends Gemini credit on Arjun's Google
project; answers are cached per day and capped at 20 per person per day.

Optional: `VAPID_*`.
Not needed on Vercel: `SENSORBIO_SDK_KEY`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_DB_*`.

4. **Deploy.**

## Recommended: keep it private
Vercel → Project → Settings → **Deployment Protection** → enable **Vercel Authentication** for
Production as well as Preview, so only logged-in members of your Vercel team can open the site.
Without it, anyone with the URL sees the synthetic demo; real data still needs the admin passcode.

## Behaviour differences on Vercel
- **Closed-app Web Push** does not fire: it uses in-process timers and Vercel functions are short-lived.
  In-app reminders, browser notifications (tab open) and `.ics` downloads work.
- The admin-passcode retry limit is per server instance (in memory), so use a long passcode.
- Sensor Bio calls use HTTP/2 directly (no proxy on Vercel).

## Accounts
People sign in at `/login`. Give each participant a one-time **Band code** (Settings → Data source,
admin only) so their account shows their own data. Their band syncs automatically when they open the
app (at most every 3 hours). Guests can still choose "Explore with demo data".
