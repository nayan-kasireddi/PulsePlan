<div align="center">

# Pulse Plan

### Planner backed by your biometrics

**Type what you want to do today. Pulse Plan tells you whether to do it, when to do it, and when to go to bed after it, using your own Sensor Bio data.**

![Next.js 15](https://img.shields.io/badge/Next.js-15-black?logo=nextdotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178c6?logo=typescript&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-Green%20Light-009688?logo=fastapi&logoColor=white)
![Gemini](https://img.shields.io/badge/Gemini-explanations-8e75b2?logo=googlegemini&logoColor=white)
![Tests](https://img.shields.io/badge/tests-81%20web%20%2B%2010%20service-2ea44f)

Built for the **Sensor Bio × Silicon Hills biometric hackathon**

[What it does](#what-it-does) · [How a decision is made](#how-a-decision-is-made) · [Architecture](#architecture) · [Run it](#run-it) · [Demo script](docs/DEMO.md)

</div>

---

## The problem

Wearables show you plenty of numbers: sleep, HRV, resting heart rate, a recovery score. What they rarely
do is answer the question you actually have at 3 pm: *"Should I go for that run tonight, and if I do,
when should I go to bed?"* Pulse Plan turns those numbers into that answer and keeps your schedule
around your real commitments.

## What it does

![2 h of heavy lifting after 4 h of sleep: Not today, why not, what to do instead, and the recovery plan](docs/screenshots/not-today.jpg)

**Should I do it?** Type an activity, for example *"2 hours heavy lifting"*. You get **Yes, go for it** /
**Maybe, with caution** / **Not today** (or **Not recommended** for sessions far past a healthy length), with a
**Why not** list and an **In your favour** list. Each reason is a short phrase with its number, tagged Sleep, Body,
Heart, Model, Check-in, Length or Timing.

**Do this instead.** If it isn't a yes, you get the first alternative that would be (for example *light, 30 min*).
One tap swaps it in.

**When, and when to sleep.** It finds the best free time around your classes and work, keeps hard sessions away from
wind-down, and shows your recovery plan: tonight's bedtime moves earlier and your sleep target goes up after a hard
workout (rule S5).

**Heart rate counts.** A resting heart rate well above your usual counts against hard training, and a hard session
within 2 hours of another gets *"heart rate still up from your run"*.

**Learns from you.** Every morning check-in trains a small personal model. It starts from sensible defaults, becomes
*your* model after 5 check-ins, and shows its measured accuracy against guessing your average.

**Also:** a day plan where fixed events never move, a suggested sleep length from your own nights, wind-down and
bedtime reminders, trends (metrics with no data are hidden), and accounts so each participant sees only their own band.

### How you're doing today
Home shows four views side by side, never blended into one score:

![Rested? and Recovered? from the band, vs your own usual](docs/screenshots/rested-recovered.jpg)

| | Comes from | Example |
|---|---|---|
| **Rested?** | Last night's sleep vs the sleep you need, plus morning sleepiness | *Not rested: sleep 4 h 5 min of 8 h 45 min, sleepiness 8/10* |
| **Recovered?** | Sensor Bio recovery score, HRV and resting HR vs your own 7-day usual, soreness | *Not recovered: HRV −21%, resting HR +15%: "your body is still under strain"* |
| **Predicted readiness** | The personal model (Green Light) | *5.4/10, learned from 12 check-ins, off by ±0.4 on average vs ±0.9 guessing your average* |
| **You said** | Your morning check-in | *7/10 ready to exercise* |

Missing data says **"no data"**. It is never treated as zero and never read as being tired. If last night hasn't
synced yet, the latest synced night is used and labelled.

## How a decision is made

```mermaid
flowchart LR
  B[Sensor Bio band<br/>sleep · HRV · resting HR · recovery] --> F[Pulse Plan<br/>facts vs your 7-day usual]
  S[Check-ins<br/>morning readiness · soreness · stress<br/>evening energy · what you did] --> F
  S -->|each morning check-in is a label| M[Green Light model<br/>Bayesian ridge, learns per person]
  F --> M
  M -->|predicted readiness| R[Verdict rules<br/>yes · caution · no]
  F --> R
  A[Your activity<br/>kind · intensity · minutes · time] --> R
  R --> G[Gemini<br/>plain-language explanation only]
  R --> P[Planner<br/>best time · do this instead · bedtime S1–S5]
```

1. **Facts.** Pulse Plan compares today's sleep, HRV and resting heart rate with *your own* previous 7 days
   (at least 4 days needed, otherwise "no usual yet").
2. **Prediction.** The Green Light model predicts how ready you'll say you feel (0–10). It is a Bayesian
   linear model: before any check-ins it uses starter weights; each morning check-in moves the weights toward
   what fits you (`w = (XᵀX + Λ)⁻¹(Xᵀy + Λw₀)`). Accuracy is measured with leave-one-out on your own check-ins
   and shown next to a "guess your average" baseline. Nothing is invented.
3. **Verdict.** Fixed, readable rules add up weak signals (not rested, not recovered, low readiness, high
   stress, low energy last night, resting heart rate clearly above your usual, a hard workout that ended
   less than 2 h ago). Harder and longer activities need fewer of them to get a caution or a no.
   Hard sessions that end close to wind-down get a caution, and very long sessions (e.g. 5 h of gym) are
   **Not recommended** whoever you are, with a sensible alternative.
4. **Plan.** The scheduler finds the best free slot without moving fixed events or cutting sleep. Rule **S5**
   adds 15–30 min of sleep after hard sessions, so bedtime moves earlier.
5. **Explanation.** Gemini writes two or three plain sentences. It never changes the verdict.

Every rule is written down in [`docs/PLANNING_RULES.md`](docs/PLANNING_RULES.md) and unit tested.

## Architecture

```mermaid
flowchart TB
  subgraph Browser
    UI[Next.js app<br/>Home · Plan · Trends · Settings]
  end
  subgraph Vercel["Pulse Plan server (Next.js on Vercel)"]
    API["/api/* routes<br/>advise · model · plan · checkin · state"]
    SB[Sensor Bio adapter<br/>HTTP/2, server-only key]
    DB[(Supabase / SQLite<br/>RLS-locked)]
  end
  subgraph Render["Green Light service (FastAPI on Render)"]
    ML["/predict<br/>personal readiness model"]
    ADV["/activity/advise<br/>verdict rules"]
    GEM[Gemini]
  end
  UI --> API
  API --> SB --> SensorBio[(Sensor Bio API)]
  API --> DB
  API -->|pseudonymous numbers only| ML
  API --> ADV --> GEM
```

| Part | Where | Notes |
|---|---|---|
| Web app + API | `src/` (Next.js 15, TypeScript 5.9, GSAP, d3) | Deterministic scheduler and sleep rules in `src/lib/`, server-only code in `src/server/` |
| Model + advice service | `backend/` (FastAPI on Render, deployed from branch `feature/green-light-backend`) | `ml_model.py` (learning), `advisor.py` (verdict rules), Gemini for explanations; `python backend/test_ml.py` (10 tests) |
| Storage | Supabase (production) or Node's built-in SQLite (local) | Check-ins, plans and settings per person; measurements per pseudonymous participant |

## Privacy and honesty, by design

- **Pseudonymous.** Participants are `p01`, `p02`… Names stay server-side and are shown only to admins. The model
  service gets numbers and a pseudonymous id, never names, emails or Sensor Bio ids.
- **One person, one band.** A one-time band code links an account to exactly one participant.
- **Provenance labels everywhere:** measured, self-reported, your history, model, planning suggestion, synthetic.
- **No fabricated data.** The demo profile is clearly marked synthetic, including its synthetic check-ins.
- **Not a medical device.** Pulse Plan is a planning aid. Nothing in it decides whether exercise is safe.
- **Bounded AI spend.** Explanations are cached and capped (25 per person and 600 in total per day).

## Run it

Requires Node ≥ 22.5 (uses the built-in `node:sqlite`).

```bash
npm install
cp .env.example .env.local   # fill in values (see below)
npm run dev                  # http://localhost:3000
```

`npm test` (81 tests) · `npm run typecheck` · `npm run build && npm start`

The app works with no credentials: choose **Explore with demo data**, then pick a synthetic person in
**Settings → Data source**: **Well rested** (about 8 h a night, recovered) or **Short on sleep** (4 h last
night, HRV down, resting heart rate up). Both are clearly labelled synthetic.

<details>
<summary><b>Environment variables</b> (server-only, never <code>NEXT_PUBLIC_</code>)</summary>

| variable | purpose |
|---|---|
| `SENSORBIO_API_KEY` | Sensor Bio Organization API key (`sbak_…`) |
| `PULSEPLAN_ADMIN_PASSCODE` | Unlocks real participant data in Settings → Data source |
| `PULSEPLAN_SESSION_SECRET` | ≥ 32 chars; signs session cookies (set it when running more than one server) |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY` | Production storage (otherwise local SQLite in `.data/`) |
| `READINESS_MODEL_MODE=remote`, `READINESS_MODEL_URL`, `READINESS_MODEL_TOKEN` | Green Light model + advice service ([contract](docs/MODEL_CONTRACT.md)) |
| `VAPID_*` | Optional closed-app Web Push |

The Green Light service needs `READINESS_MODEL_TOKEN` (the same value) and `GEMINI_API_KEY` on Render.
See [`docs/DEPLOY.md`](docs/DEPLOY.md).
</details>

<details>
<summary><b>Using real Sensor Bio data and accounts</b></summary>

1. Admin: Settings → Data source → enter passcode → **Refresh roster** (assigns pseudonyms) → **Sync 14 days**.
2. Admin: **Band code** next to a participant gives a one-time code (valid 30 days). Hand it over privately.
3. Participant: **Create account** with email, password and band code. From then on they see only their own band
   data, synced automatically (at most every 3 h), on any device.
4. Passwords are salted scrypt hashes, codes are SHA-256 hashes, and sessions are signed httpOnly cookies.
   Admin access is tied to the signed-in account and ends at sign-out.
</details>

<details>
<summary><b>Project structure</b></summary>

```
src/lib/          pure domain logic: scheduler, sleep rules S1–S5, quick-add parsing, time zones (unit tested)
src/server/       server-only: storage, Sensor Bio adapter, model adapter + training history, advice, accounts,
                  demo/synthetic.ts (the two synthetic demo people)
src/app/          pages (Home, Plan, Trends, Settings, Welcome) and /api routes
src/components/   UI: Advice card, Quick Add, check-ins, charts, GSAP motion
backend/          Green Light FastAPI: ml_model.py (model), advisor.py (verdict rules), app.py
docs/             DEMO, MODEL_CONTRACT, PLANNING_RULES, SENSORBIO, DATA_MODEL, DEPLOY
```
</details>

## Docs

| | |
|---|---|
| [`docs/DEMO.md`](docs/DEMO.md) | 2–3 minute live demo script with the two demo people |
| [`docs/MODEL_CONTRACT.md`](docs/MODEL_CONTRACT.md) | Model and advice API: features, history, response fields |
| [`docs/PLANNING_RULES.md`](docs/PLANNING_RULES.md) | Every scheduling and sleep rule (S1–S5) |
| [`docs/SENSORBIO.md`](docs/SENSORBIO.md) | Verified Sensor Bio API usage and mapping |
| [`docs/DATA_MODEL.md`](docs/DATA_MODEL.md) | Internal data, units and provenance |
| [`docs/DEPLOY.md`](docs/DEPLOY.md) | Vercel + Render + Supabase setup |

<div align="center">
<sub>Pulse Plan is a planning aid, not a medical device. Activity photos are Unsplash stock, not participants. Screenshots use the synthetic demo people.</sub>
</div>
