# Internal data model

Types: `src/lib/types.ts`. Storage: **Supabase** (Postgres, schema in `supabase/migrations/0001_init.sql`) when `SUPABASE_URL` and `SUPABASE_SECRET_KEY` are set; otherwise SQLite at `.data/pulseplan.db` (git-ignored). Facade: `src/server/db.ts`. Supabase tables have RLS on with no policies and no grants for `anon`/`authenticated`, so only the server's secret key can read them; only pseudonymous ids are stored and the identity map stays in `.data/private/`. Copy existing local data with `npm run db:copy-to-supabase`.

## DailyMetrics (one per profile per local date)
| field | unit | definition |
|---|---|---|
| recoveryScore | 0–100 | Sensor Bio platform score. Not a Pulse Plan score. |
| sleepScore | 0–100 | Sensor Bio sleep **score** (quality), not duration |
| activityScore | 0–100 | Sensor Bio activity score |
| restingHr | bpm | main-sleep resting HR |
| hrv | ms (rMSSD) | main-sleep HRV |
| respRate | breaths/min | main-sleep respiratory rate |
| steps | steps | local-day step count |
| lastSyncAt | epoch ms | device sync time; does not prove freshness of each metric |
| source | enum | `sensorbio_api` / `import_csv` / `import_json` / `synthetic_demo` |
| qualityNotes | string[] | e.g. "Resting HR reported as 0; treated as missing" |

**Missing is `null`, never 0.** Missing data is never interpreted as fatigue.

## SleepSession
`inBedStart/inBedEnd` (ms UTC), `sleepOnset`, `wakeTime`, `asleepMins` (light+deep+REM),
`inBedMins`, `tzOffsetMins` (as reported), `wakeDate` (local), `isMainSleep`.

## JSON import format
```json
{ "daily": [{ "date": "2026-12-01", "recoveryScore": 70, "hrv": 60, "restingHr": 54, "steps": 8000 }],
  "sleep": [{ "inBedStart": 1764800000000, "inBedEnd": 1764828000000, "asleepMins": 420, "tzOffsetMins": -360 }] }
```

## Accounts and band codes
Stored in `user_docs` under the reserved key `__system__` (RLS-locked; never sent to browsers):
- kind `account`, key = lower-case email: `{ id, email, hash (scrypt), profileId | null, createdAt, linkedAt }`.
  The email ↔ pseudonym link is re-identification data, like `identity_map`.
- kind `invite`, key = SHA-256 of the code: `{ profileId, createdAt, expiresAt, usedAt, usedBy }`. Single use.
- kind `participant_names`, key `sensorbio`: `{ p01: "Name", … }` from `GET /v1/organizations/users`
  (only `name` is kept). Re-identification data: sent only to admin-unlocked sessions
  (`/api/admin/roster`, and `profileName` in `/api/state`).

## User documents (`user_docs`)
Scoped to the signed-in account (`acct:<id>`) or, for guests, an anonymous browser id, plus profile: `settings`, `planner` (per date), `accepted` (per
date: blocks + in-bed/wind-down instants), `checkin` (per date), `feedback` (per date), `push_sub`.
