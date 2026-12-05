# Internal data model

Types: `src/lib/types.ts`. Storage: SQLite at `.data/pulseplan.db` (git-ignored).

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

## User documents (`user_docs`)
Scoped to an anonymous browser id + profile: `settings`, `planner` (per date), `accepted` (per
date: blocks + in-bed/wind-down instants), `checkin` (per date), `feedback` (per date), `push_sub`.
