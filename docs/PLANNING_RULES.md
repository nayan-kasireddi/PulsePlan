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
