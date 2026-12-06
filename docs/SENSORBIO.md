# Sensor Bio integration notes

Source of truth: the official OpenAPI spec at https://developers.sensorbio.com/swagger_3_0.json
(read 2026-12-05), plus response shapes inspected for one participant (field names/types only).

## Authentication & transport
- Base URL `https://api.sensorbio.com` (old `api.getsensr.io` retires 2026-09-30).
- **Organization API Key**: `Authorization: APIKey <SENSORBIO_API_KEY>`. Backend only.
- **HTTP/2 is required** (HTTP/1.x gets `464`). Node's `fetch` is HTTP/1.1, so the adapter uses
  `node:http2` (`src/server/sensorbio/http2.ts`), tunnelling through `HTTPS_PROXY` when set.
- The **SDK key** (`sbsk_…`) only mints single-use tokens for the native mobile SDK
  (`POST /sdk/v1/token`). This web app does not need it and does not use it.

## Endpoints used
| Endpoint | Used for |
|---|---|
| `GET /v1/organizations/users/ids` | roster (org key only) → pseudonyms `p01…` |
| `GET /v1/organizations/users?page&items_per_page` | participant **names** for the admin roster (only `id` + `name` are read; email, birthday etc. are ignored) |
| `GET /v1/scores?user_id&date` | Recovery / Sleep / Activity **scores** 0–100 (`data.{recovery,sleep,activity}.value`) |
| `GET /v1/sleep?user_id&date` | sleep sessions ending on local `date`; stage minutes, `start/end_timestamp` (ms UTC), `tz_offset` (minutes), `biometrics.{resting_bpm,resting_hrv,hrv,brpm}` |
| `GET /v1/step/details?user_id&date&granularity=month` | daily step series (`metrics[type=Steps].timeseries[{date,value}]`) |

## Mapping decisions (`src/server/sensorbio/mapper.ts`)
- Dates are the user's **local** dates as the API defines them (sleep attributed to the wake date).
- Scores: the docs say a score "may be absent or zero if not yet processed" → `0`, absent, or
  `processing: true` become **missing**. In the 2026-12-05 sync, score objects were empty for every
  active participant checked, so the UI shows "No recovery score available".
- Sleep score is a **score**, not duration. Duration = light + deep + REM minutes ("asleep"),
  distinct from time in bed (end − start).
- Resting HR / HRV / resp come from the main sleep's `biometrics`; `resting_hrv` preferred over `hrv`.
  0 or out-of-range values are dropped with a quality note (RHR 25–150 bpm, HRV 1–300 ms, resp 4–40).
- Steps `0` in the monthly aggregate is shown as "not recorded" (indistinguishable from not worn).
- Overlapping sleep sessions are deduplicated (keep the one with more asleep time); longest per wake date is the main sleep.
- Not used / not assumed: SpO2, temperature, arterial metrics, calories.

## Summary export (CSV)
Imported columns: Recovery, Sleep (score), Activity, Steps, HRV, RHR, Resp, Last Sync At.
Not imported until defined: Calories (not verified as total daily calories), *Average, and all
"Improvement vs Baseline" columns (units and sign convention unknown). The summary has no
per-row measurement date: the importer asks for one (or uses Last Sync date) and notes that a
recent sync does not prove each metric is fresh. Names/emails become private pseudonyms (`i01…`).

## Privacy
Identity maps live in `identity_map` (Supabase, RLS-locked) or `.data/private/` (git-ignored, mode 600).
Participant names are stored server-side (`user_docs`, kind `participant_names`) and sent to a browser
only while admin access is unlocked, so the study team can find people in Settings → Data source.
Participants and visitors only ever receive pseudonymous ids, and only their own linked data.
