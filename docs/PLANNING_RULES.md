# Planning rules (prototype, deterministic, no ML/LLM)

Implementation: `src/lib/scheduler.ts`. Tests: `tests/scheduler.test.ts`.

**Sleep:** in-bed target = required wake time − selected sleep target − estimated time to fall asleep.
Wind-down starts `windDownLeadMins` before that. Computed with real instants in the user's IANA
time zone (midnight crossings and DST handled). The sleep target is **never reduced**.

| id | rule |
|---|---|
| F | Fixed events (+ prep/travel buffers) are placed first and never moved, shortened or removed. Overlaps between fixed events, or with the sleep opportunity, are reported, not resolved. |
| R1 | A flexible activity the user already placed keeps its time if it fits. |
| R2 | Otherwise: earliest 15-minute slot in its own window, else (exercise) preferred workout windows, else (non-exercise) time outside workout windows. |
| R3 | If none of those fit, earliest slot anywhere before wind-down (explained). |
| R4 | If the full version cannot fit, try the user's **own** shorter/lighter alternatives in order. |
| R5 | If nothing fits, the activity stays on the list as **unscheduled**, with the largest open gap explained. Nothing is deleted. |
| P | Activities are ordered by priority (must try → nice to have), then user-placed first, then longer first. |
| V | Vigorous sessions end at least `vigorousClearanceMins` before wind-down (a **user preference**, not physiology). |
| C1 | If today's check-in has soreness ≥ 7 or exercise readiness ≤ 3, suggest **considering** the user's lighter alternative for vigorous sessions. Never applied automatically. |
| C2 | If the Sensor Bio recovery score is below the user's range over the previous 7 days (≥ 4 obs), same suggestion. |
| N1 | Note when the last activity leaves < 45 min before wind-down. |
| B1 | Personal comparisons use the previous 7 calendar days excluding the assessed day, requiring ≥ 4 valid observations. Prototype design choice. |

Thresholds in C1/C2 are **prototype prompts, not validated cut-offs**. No score is used to judge
whether exercise, driving or any other activity is safe, and no numeric recovery forecast is shown.

Sleep shortfall: sum of max(0, target − asleep) over measured nights in the last 7 days; nights
without data are counted separately and excluded. Labelled as an estimate, not biological sleep debt.

## Suggested sleep (S1–S5) — `suggestSleep()` in `src/lib/sleep.ts`

People are **not** asked how much sleep they want. In the default `sleepMode: "auto"` Pulse Plan
suggests it from their required wake-up time, the adult guideline and their own measured sleep.
The result is labelled a *planning suggestion*; it is not medical advice.

| Rule | What it does |
|---|---|
| S1 | Start from 8 h asleep, the middle of the 7–9 h adult recommendation. |
| S2 | If ≥ 3 measured main sleeps in the previous 7 nights (plus last night) average ≥ 20 min under 8 h, add half the average nightly shortfall, rounded to 15 min, at most +1 h. Missing nights are ignored, never counted as zero. |
| S3 | Bounds: never below 7 h, never above 9 h 30 asleep. |
| S4 | Settle time (in bed but not asleep) = median of *time in bed − time asleep* on those nights, clamped to 10–60 min; 15 min default until 3 nights exist. |

| S5 | Activity load (`activitySleepExtra()`): placed exercise of moderate/vigorous intensity counts (vigorous minutes ×1, moderate ×½). Load ≥ 30 → +15 min asleep, ≥ 75 → +30 min. S3's 9 h 30 cap still applies. Light activity and non-exercise never change sleep. Applied when the plan is loaded and accepted, and shown in the activity advice ("Tonight: in bed by …"). |

In-bed target = wake time − (suggested asleep + settle). The scheduler still never moves the
sleep block or shortens it. `sleepMode: "manual"` (Settings → Sleep → "Set my own") uses the
person's own values instead. "Rested?" in the activity advice compares last night's sleep with the
S1–S4 value (not the S5 extra). Tests: `tests/sleep.test.ts`, `tests/advice.test.ts`.

## UI note: one version per activity (2026-12)
To keep planning simple, the app no longer lets people set up shorter/lighter alternatives, and the
example day has none. Rules R4 and C1 still exist in the engine but only act on activities that carry
alternatives (e.g. data saved before this change); new and edited activities are saved with one version.
