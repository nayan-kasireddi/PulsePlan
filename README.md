# Pulse Plan

Plan your day around your commitments, recent Sensor Bio measurements, how you feel, and the
sleep target you choose. Built for the Sensor Bio × Silicon Hills biometric hackathon.

> Pulse Plan is a planning aid, not a medical device. No score in it establishes whether exercise,
> driving or any other activity is safe.

## Quick start

Requires Node ≥ 22.5 (uses the built-in `node:sqlite`).

```bash
npm install
cp .env.example .env.local      # then fill in values (see below)
npm run dev                     # http://localhost:3000
```

Production-style: `npm run build && npm start`. Tests: `npm test`. Types: `npm run typecheck`.

The app opens on a **synthetic demo profile** (clearly labelled) so it works with no credentials.

## Credentials (`.env.local`, git-ignored, server-only)

| variable | purpose |
|---|---|
| `SENSORBIO_API_KEY` | Sensor Bio **Organization API Key** (`sbak_…`) for server-side API calls |
| `SENSORBIO_SDK_KEY` | Not used by this web app (mobile SDK only); safe to leave set |
| `PULSEPLAN_ADMIN_PASSCODE` | Unlocks real participant data in **Settings → Data source** |
| `READINESS_MODEL_*` | Teammate model integration, see `docs/MODEL_CONTRACT.md` |
| `VAPID_*` | Optional closed-app Web Push (`npx web-push generate-vapid-keys`) |

None use `NEXT_PUBLIC_`; they never reach the browser.

## Using real data
1. Set `SENSORBIO_API_KEY` and `PULSEPLAN_ADMIN_PASSCODE`, restart.
2. Settings → Data source → enter passcode → **Refresh roster** (assigns pseudonyms p01… and loads each
   participant's name from Sensor Bio, shown only to admins; search by name or ID).
3. **Sync 14 days** for a participant, then **Use**. Or import a summary CSV export.

Identity mappings and the database live in `.data/` (git-ignored). Visitors without the passcode
can only see the synthetic demo.

## Accounts: each participant sees only their own data
1. Admin: Settings → Data source → unlock → **Refresh roster** → **Band code** next to a participant.
   A one-time code (e.g. `UXP3-TWR9`, valid 30 days) is shown once; give it to that person privately.
2. Participant: opens the site → **Create account** (email, password, band code).
   From then on, signing in shows only their own band data, synced automatically (at most every 3 h).
3. No code yet? They can create an account (demo data) and add the code later in Settings,
   or choose **Explore with demo data**.
4. Setup runs once per account. After that, signing in (and the first open each day) only asks
   **"When do you want to wake up tomorrow?"** on a Welcome back screen.
5. **Sign out** (Settings) ends the session and any admin access, and plays the intro again.
   A guest's demo setup is wiped on sign-out so the next person starts fresh.

Passwords are stored as salted scrypt hashes; codes as SHA-256 hashes; sessions are signed
httpOnly cookies signed with `PULSEPLAN_SESSION_SECRET` (≥ 32 chars) or, if unset, a random key the
server generates once and stores privately. Keys are never derived from the admin passcode. Admin
unlock is tied to the session that entered the passcode and ends at sign-out.

## Structure
```
src/lib/          pure domain logic (scheduler, sleep math, time zones, baselines) — unit tested
src/server/       server-only: storage (Supabase or local SQLite), Sensor Bio HTTP/2 adapter, imports, model adapter, push, access
src/app/          Next.js pages (Today, Planner, Trends, Settings, Welcome, Evening) and /api routes
src/components/   UI, GSAP motion helpers, reminders engine, charts
docs/             MODEL_CONTRACT, SENSORBIO, DATA_MODEL, PLANNING_RULES, PROGRESS
```

## Notifications
In-app reminders (while open) and browser notifications (after you click *Enable notifications*)
work out of the box. A downloadable `.ics` is available for each saved plan. Closed-app Web Push
needs VAPID keys; its scheduling is in-process and not yet verified end to end.

## Docs
- `docs/MODEL_CONTRACT.md`: readiness model request/response contract for the ML teammate
- `docs/SENSORBIO.md`: verified API usage and mapping decisions
- `docs/PLANNING_RULES.md`: every scheduling and suggestion rule
- `docs/DATA_MODEL.md`: internal representation, units, provenance
