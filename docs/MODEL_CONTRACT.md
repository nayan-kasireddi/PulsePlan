# Readiness model integration contract (schema `0.2`)

Status: **implemented** by the Green Light service (Arjun, `feature/green-light-backend`,
`backend/ml_model.py`, model `green-light-bayes-ridge-0.2`). Schema `0.2` adds `history`: the
person's own morning check-ins, so the model learns from them. The service still accepts
`0.1-proposed` (no history → starter estimate). Pulse Plan works without the model; when it
can't answer, the prediction tile is simply hidden and nothing is fabricated.

### How the model learns (Green Light `ml_model.py`)
Bayesian linear regression (ridge with an informative prior): before any check-ins it uses
starter weights (recovery, sleep score, HRV and resting HR vs the person's 7-day usual, hours
asleep, last night's evening energy, yesterday's hard minutes). Each morning check-in is a
training example; the weights move toward what fits that person
(`w = (XᵀX + Λ)⁻¹ (Xᵀy + Λw₀)`). Stages: `starter` (0 check-ins), `learning` (1–4), `personal` (5+).
With 5+ check-ins it reports leave-one-out MAE next to a "guess your average" baseline.

## What Pulse Plan needs from the model

| Field | Meaning |
|---|---|
| Prediction target | The participant's **self-reported exercise readiness (0–10)** from the morning check-in on the assessment date. |
| Output | `predicted_readiness` in [0, 10], or `null` when the model cannot predict. |
| Never | Clinical claims, safety judgements, combined "super-scores", or invented confidence. |

Pulse Plan displays the prediction in its own lane, separate from the Sensor Bio recovery score
(measured) and the user's own check-in (self-reported). It does **not** move anything in the
schedule; it is one input to the activity advice (used only when there is no check-in today).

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

- `schema_version`: `"0.2"`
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
| `evening_energy_prev` | self-report 0–10 | evening check-in on the previous day |
| `vigorous_minutes_prev` | min | vigorous planned activities marked done in the previous evening check-in |

- `history[]` (0.2): `{ date, features[], label, label_source }` for each earlier day with a morning
  check-in (`label` = "ready to exercise" 0–10). Built by `loadModelInputs()` in
  `src/server/model/history.ts`. Today's own check-in is never included (it is what's predicted);
  check-ins an admin typed while viewing someone (`writtenBy: "admin"`) are never used. The synthetic
  demo profile gets deterministic synthetic labels with `label_source: "synthetic"`, shown as
  "synthetic demo check-ins" in the app.

## Response

See [`model-contract/example-response.json`](model-contract/example-response.json).

| field | type | notes |
|---|---|---|
| `schema_version` | string | echo the version you implement |
| `status` | `"available" \| "insufficient_data" \| "error" \| "model_pending"` | reply `model_pending` while the service runs but no trained model is deployed; Pulse Plan then shows "coming soon" |
| `predicted_readiness` | number 0–10 or null | null unless `status = available` |
| `model_version` | string | shown in the evidence drawer |
| `message` | string | optional, short, user-safe |
| `stage` | `"starter" \| "learning" \| "personal"` | 0.2: how personal the prediction is |
| `labels_used` | integer | 0.2: check-ins learned from |
| `label_source` | `"participant" \| "synthetic" \| "demo"` or null | 0.2 |
| `drivers` | `[{ feature, label, effect }]` | 0.2: biggest contributions to today's prediction, in points |
| `evaluation` | object or null | **only** metrics you actually computed, e.g. `{ "metric": "MAE", "value": 1.4, "n_participants": 18, "validation": "leave-one-participant-out", "dataset_dates": "2026-11-21..2026-12-04" }`. Shown verbatim; Pulse Plan never invents accuracy. |

## Fixture (for UI testing only)

`READINESS_MODEL_MODE=fixture` returns a fixed value **for the synthetic demo profile only**,
flagged `is_fixture: true` and labelled "Synthetic fixture: not a trained model". Real
participants always get `model_pending` in fixture mode.

## Evaluation data from Pulse Plan

New check-ins (`/api/checkin`) and evening feedback (`/api/feedback`) are stored with timestamps in
table `user_docs` (kinds `checkin` / `feedback`): Supabase when configured, otherwise the local
SQLite DB (`.data/pulseplan.db`). The morning check-in's `exerciseReadiness` (0–10) is the label.
No historical survey responses exist before the demo. Real participants' predictions use only their
own check-ins; the synthetic demo uses labelled synthetic ones.

## Activity advice (Green Light `POST /activity/advise`)

Pulse Plan's `/api/advise` sends the activity (title, kind, intensity, minutes, start, minutes
before wind-down), band facts (last night's sleep vs suggested sleep, recovery, HRV / resting HR
and their 7-day usual), today's check-in, last night's evening energy, the model's prediction and
tonight's sleep plan. Green Light answers with `verdict` (`yes` / `caution` / `no`), `rested` and
`recovered` (`{status, text}`), `reasons[]`, an `adjustment` (the first easier version that would
get a yes) and, when `explain` is true, a Gemini `explanation`. The verdict is fixed rules
(`backend/advisor.py`); Gemini only explains it. Session length counts on its own: vigorous over
1 h 30 → at least a caution, over 2 h 30 → **Not recommended** (moderate 2 h 30 / 4 h; light 4 h / 6 h),
with the same workout at a sensible length (60 / 90 / 120 min) offered first. When last night or
today isn't synced yet, Pulse Plan sends the latest synced night / day (yesterday) with
`sleep_note` / `recovery_note`, and the text says so. Home's rested / recovered tiles use the same
endpoint with `explain: false` (no Gemini cost). Per-person (25/day) and global (600/day) caps
on AI explanations; identical requests on the same day are served from cache.

**Heart rate.** Sensor Bio gives Pulse Plan one resting heart rate per night (no live heart rate),
so heart rate counts in two ways: resting HR vs the person's own 7-day usual (≥ +5 % is listed as
a reason, ≥ +10 % also counts as a warning sign on top of "recovered"), and `earlier_today[]`:
workouts in today's plan that end before this one starts
(`{title, intensity, duration_minutes, exercise, minutes_before_start}`). A moderate or vigorous
workout ending under 2 h before another hard one adds a warning ("heart rate still up from your
run"); a second vigorous session the same day adds a smaller one. Light activities are never
held back by it.

**Reasons for and against.** Every reason has `text` (full) and `short` (a phrase with the key
number), plus `tone` (`good` / `warn` / `bad` / `neutral`) and `source` (`band`, `heart`, `model`,
`check-in`, `plan`). The app lists them as "Why you can" / "Why not". Thresholds (weak signals):
light activity is a caution only at ≥ 4; moderate is a caution at ≥ 1 and a no at ≥ 4; vigorous is
a caution at ≥ 0.5 and a no at ≥ 2.

Each doc carries `writtenBy`: use only `"participant"` (the linked person's own account) as labels.
`"admin"` means an admin entered it while viewing that participant (testing) and `"demo"` is the
synthetic profile; exclude both. Docs saved before this field existed have no `writtenBy`: treat a
check-in as the participant's only when its `user_key` is `acct:<id>` of the account linked to that
`profile_id`.
