# Readiness model integration contract (PROPOSED, schema `0.1-proposed`)

Status: **proposal for the ML teammate to review.** Nothing here assumes your final feature list.
Pulse Plan works fully without the model; until one is connected, the app shows
"Readiness model coming soon" and never fabricates a prediction.

## What Pulse Plan needs from the model

| Field | Meaning |
|---|---|
| Prediction target | The participant's **self-reported exercise readiness (0–10)** from the morning check-in on the assessment date. |
| Output | `predicted_readiness` in [0, 10], or `null` when the model cannot predict. |
| Never | Clinical claims, safety judgements, combined "super-scores", or invented confidence. |

Pulse Plan displays the prediction in its own lane, separate from the Sensor Bio recovery score
(measured) and the user's own check-in (self-reported). It does **not** feed the scheduler.

## Transport

Server-to-server only (the browser never calls the model).

```
POST $READINESS_MODEL_URL
Content-Type: application/json
Authorization: Bearer $READINESS_MODEL_TOKEN      (optional)
```

Configure in `.env.local`:

```
READINESS_MODEL_MODE=remote          # pending (default) | remote | fixture
READINESS_MODEL_URL=http://localhost:8000/predict
READINESS_MODEL_TOKEN=
```

Timeout: 8 s for the whole exchange (including reading the reply). Any error or invalid output becomes
`status: "error"` in the UI. No retries, no fallback numbers.

The URL must be `https://` (plain `http://` is accepted only for `localhost` / `127.0.0.1`), so the
token and participant features are never sent unencrypted. A number is displayed only when
`status` is `"available"` and `predicted_readiness` is a number in 0–10 (rounded to one decimal);
in every other case Pulse Plan shows no number. A 401/403 reply shows "Model service rejected the token".
The morning check-in (the training label) is never sent to the model.

A local in-process adapter is also possible: replace `predictReadiness()` in
`src/server/model/adapter.ts` (same input/output types).

## Request

See [`model-contract/example-request.json`](model-contract/example-request.json).

- `schema_version`: `"0.1-proposed"`
- `assessed_at`: ISO timestamp when the request was built (UTC)
- `assessment_date`: the participant's **local** date (YYYY-MM-DD) being assessed
- `time_zone`: IANA zone used for local dates
- `participant_id`: **pseudonymous** id only (`p07`, `demo`). No names, emails or Sensor Bio ids.
- `prediction_target`: human-readable target description (above)
- `features[]`: `{ name, value, unit, lookback, missing }`
  - `value` is `null` whenever `missing` is `true`. **Nothing is imputed by Pulse Plan.**
  - Current proposed features (replaceable, built in `buildFeatures()`):

| name | unit | lookback |
|---|---|---|
| `sensorbio_recovery_score` | score 0–100 | assessment date |
| `sensorbio_sleep_score` | score 0–100 (a score, not a duration) | night ending on assessment date |
| `hrv_rmssd` | ms | main sleep ending on assessment date |
| `hrv_rmssd_prior7_mean` | ms | previous 7 days excl. assessment date, ≥ 4 observations else missing |
| `resting_hr` | bpm | main sleep ending on assessment date |
| `resting_hr_prior7_mean` | bpm | previous 7 days excl. assessment date, ≥ 4 observations else missing |
| `asleep_minutes` | min (light+deep+REM) | main sleep ending on assessment date |
| `steps_prev_day` | steps | previous local day |

Tell us which features you actually need; we will change `buildFeatures()` and bump `schema_version`.

## Response

See [`model-contract/example-response.json`](model-contract/example-response.json).

| field | type | notes |
|---|---|---|
| `schema_version` | string | echo the version you implement |
| `status` | `"available" \| "insufficient_data" \| "error" \| "model_pending"` | reply `model_pending` while the service runs but no trained model is deployed; Pulse Plan then shows "coming soon" |
| `predicted_readiness` | number 0–10 or null | null unless `status = available` |
| `model_version` | string | shown in the evidence drawer |
| `message` | string | optional, short, user-safe |
| `evaluation` | object or null | **only** metrics you actually computed, e.g. `{ "metric": "MAE", "value": 1.4, "n_participants": 18, "validation": "leave-one-participant-out", "dataset_dates": "2026-11-21..2026-12-04" }`. Shown verbatim; Pulse Plan never invents accuracy. |

## Fixture (for UI testing only)

`READINESS_MODEL_MODE=fixture` returns a fixed value **for the synthetic demo profile only**,
flagged `is_fixture: true` and labelled "Synthetic fixture: not a trained model". Real
participants always get `model_pending` in fixture mode.

## Evaluation data from Pulse Plan

New check-ins (`/api/checkin`) and evening feedback (`/api/feedback`) are stored with timestamps in
table `user_docs` (kinds `checkin` / `feedback`): Supabase when configured, otherwise the local
SQLite DB (`.data/pulseplan.db`). The morning check-in's `exerciseReadiness` (0–10) is the label.
No historical survey responses exist before the demo, and none are fabricated.

Each doc carries `writtenBy`: use only `"participant"` (the linked person's own account) as labels.
`"admin"` means an admin entered it while viewing that participant (testing) and `"demo"` is the
synthetic profile; exclude both. Docs saved before this field existed have no `writtenBy`: treat a
check-in as the participant's only when its `user_key` is `acct:<id>` of the account linked to that
`profile_id`.
