# Pulse Plan: handoff (2026-12-06)

"Planner backed by your biometrics." A day planner that fits workouts, study and plans around
sleep, using each participant's Sensor Bio band data. Everything is built and tested; the
**machine-learning readiness model is the one part still to plug in** (see section 9).

Repo: `nayan-kasireddi/PulsePlan` (private), branch `main`. Last commits: `90950b2` login,
`db30c4f` admin names, `1f96f83` sign-in flow and security hardening.

## 1. Run it
```bash
npm install
npm run dev            # or: npm run build && npm start   (port 3000)
npm test               # 53 unit tests (vitest)
npm run typecheck
```
Stack: Next.js 15 (App Router), React 19, TypeScript 5.9, GSAP, d3-scale/shape, zod, Supabase
(or Node's built-in SQLite when Supabase isn't configured).

## 2. Environment variables (server-only, never `NEXT_PUBLIC_`)
| Variable | Purpose |
|---|---|
| `SENSORBIO_API_KEY` | Organization API key (reads all participants). Backend only. |
| `SENSORBIO_SDK_KEY` | Mobile SDK only. **Unused** by this web app. |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY` | Storage. Without them the app uses local SQLite in `.data/`. |
| `PULSEPLAN_ADMIN_PASSCODE` | Unlocks admin mode (real data, names, band codes). Use 20+ random chars. |
| `PULSEPLAN_SESSION_SECRET` | Signs login/admin cookies, ≥ 32 chars (`openssl rand -hex 32`). Optional: if unset, a random key is generated once and stored in Supabase. |
| `READINESS_MODEL_MODE/URL/TOKEN` | ML model hookup (default `pending`). |
| `VAPID_*` | Optional web push for reminders when the app is closed. |

Local values live in `.env.local` (git-ignored). For hosting (e.g. Vercel), add them in the
project's Environment Variables and redeploy. See `docs/DEPLOY.md`.

## 3. How people use it
1. **First visit** → intro reel (4 scenes) → `/login`.
2. **Create account**: email, password (≥ 8 chars) and optional **band code** from the study team.
   The code links the account to one participant (e.g. P06), so they see only their own data.
3. **Setup once** (`/welcome`): wake-up time, activities, reminders → suggested bedtime → Home.
4. **Returning**: sign-in (and the first open each day) shows **Welcome back** asking only
   "When do you want to wake up tomorrow?". It is saved on that day's plan.
5. **Data refresh**: linked accounts auto-sync their own band data when it is over 3 h old.
6. **Sign out** (Settings): ends the session and admin access, and plays the intro again.
   Accounts keep their setup; a guest's demo setup is wiped.
7. **Explore with demo data**: guests see a clearly labelled synthetic (made-up) profile.
8. **Band status** reads the same everywhere: "Band linked" + name (ID), "Viewing as admin",
   "No band linked yet", or "Demo data".

## 4. Admin guide
Settings → **Data source** → enter the admin passcode (12 h). When signed in, the unlock is saved on your account, so every device signed in to it is unlocked; **Lock** or **Sign out** on any device ends it everywhere. Viewing a participant with **Use** is per device; to keep your own band on every device, use **Link … to my account** on the Settings account card (or a band code).
- **Refresh roster from Sensor Bio**: loads participants (P01…P50) and their names.
- **Find a participant**: search by name or ID. **Sync 14 days**, **Use** (view their data).
- **Band code**: one-time code (e.g. `ABCD-EFGH`), valid 30 days, shown once. Give it privately.
  The "account linked" badge shows who has signed up.
- **Lock** ends admin mode. Signing out also ends it.
- Forgotten password: there is no email service. Delete the account record and issue a new code.

## 5. Where data lives (Supabase, all tables RLS-locked, server key only)
| Table | Contents |
|---|---|
| `profiles` | Pseudonymous participants (`p01`…), source, time zone. No names. |
| `daily_metrics` | Per-day RHR, HRV, steps, scores. Missing = `null`, never 0. |
| `sleep_sessions` | Sleep sessions per participant. |
| `sync_log` | Sync results (no keys or raw API errors). |
| `identity_map` | Pseudonym ↔ Sensor Bio user id (re-identification data). |
| `user_docs` | Settings, plans, check-ins per user, plus system docs under `__system__`: `account` (scrypt hashes), `invite` (SHA-256 of codes), `participant_names`, `secret` (cookie signing key). |

Each account's docs use the key `acct:<id>`, and guests use a random browser UUID. Health check
(from 2026-12-06): 50 profiles, 172 daily rows, 57 sleep sessions, no stored zeros, no test
accounts left.

## 6. Security and privacy measures
**Secrets**
- All keys are server-only env vars. Never `NEXT_PUBLIC_`, never in the browser bundle, logs, errors or Git.
- `.gitignore` covers `.env*`, `.data/`, `private/`, exports, datasets and builds. Staged files are scanned before every commit.
- Sensor Bio is called only from `src/server/sensorbio/*` over HTTP/2 with `Authorization: APIKey …`.
- Supabase uses only the secret key, server-side. There is no browser Supabase client.

**Participant privacy**
- Only pseudonymous ids (P01…) are stored with measurements. Real ids are kept in the locked `identity_map`.
- Names come from Sensor Bio (`id` and `name` only; email, birthday etc. are ignored). They are shown only to admin-unlocked sessions, and to a participant's own account (their own name).
- A participant can only load their own linked profile. Every admin API route returns 403 without admin access (verified).
- No roster or biometric history is shipped in static or client bundles.
- Provenance labels everywhere: measured / self-reported / personal comparison / model / planning suggestion / synthetic.
- Recovery, model prediction and self-report are kept separate, never combined into one score.
- Stock photos are never presented as participants.

**Accounts and sessions**
- Passwords: scrypt with a random salt per account. Login timing is the same whether or not the email exists.
- Band codes: random 8 characters, single use, 30-day expiry. Only their SHA-256 hash is stored.
- Session cookie: HMAC-signed (email + account id + expiry), httpOnly, SameSite=Lax, Secure in production, 30 days.
- The signing key is never derived from the admin passcode (this was a fixed vulnerability).
- Admin unlock: HMAC token bound to the exact session that entered the passcode, 12 h, SameSite=Strict. It is cleared on sign-in, guest entry and sign-out.
- The browser id (`pp_uid`) must be a server-issued UUID. Forged values like `__system__` or `acct:…` are replaced. This fixed a vulnerability where sign-out could wipe every account.
- Rate limits:
  - login: 8 failures per IP+email and 20 per email;
  - signup and band codes: 8 per IP;
  - admin passcode: 5 per IP, plus a global cap of 30 per 10 min that holds even with spoofed IPs.
- Constant-time compares that can't crash on malformed cookies.
- The scheduler is deterministic: it never moves fixed events, deletes activities or reduces sleep.

**Verified**
- Unit tests cover hashing, codes, cookie tampering, admin binding, browser ids and the signing key.
- Browser end-to-end runs cover every flow.
- Attack checks on an isolated server: forged ids, malformed cookies, passcode guessing.

## 7. Known gaps (low risk, not fixed)
- Two sign-ups using the same band code at the same instant could both link. Only the code holder can do this.
- Sign-out doesn't revoke a stolen cookie on the server (it expires after 30 days).
- Signup reveals whether an email already has an account (409).
- No password-reset email.
- After 30 wrong passcode guesses, admin unlock is locked for 10 minutes, for everyone.
- Rate limits are per server instance (in memory).

## 8. Things only you can do
1. Use a longer admin passcode (20+ random chars). It now unlocks names.
2. Set `PULSEPLAN_SESSION_SECRET` (≥ 32 chars) where the app is hosted.
3. Check from your own computer that Supabase is locked. This session's network adds the secret key automatically, so it couldn't test this:
   `curl "https://<project>.supabase.co/rest/v1/profiles?select=id" -H "apikey: <publishable key>"`
   should return an error or `[]`, never participant rows.
4. Confirm that participants seeing their own Sensor Bio name is OK under your study's consent/IRB rules.
5. Get Sensor Bio's permission before using their band image (`public/images/brand/`) publicly.
6. Don't deploy publicly with real biometric data, or incur charges, without the study team's OK.

## 9. Machine-learning next step
- Code: `src/server/model/adapter.ts`. Contract: `docs/MODEL_CONTRACT.md` (schema `0.2`: sends check-in history; Green Light learns from it). Activity advice: `/api/advise`.
- Run the model as a small HTTP service:
  1. Set `READINESS_MODEL_MODE=remote`, `READINESS_MODEL_URL=http://…/predict` and optionally `READINESS_MODEL_TOKEN`.
  2. Pulse Plan POSTs the participant's recent pseudonymous features (8 s timeout, no retries).
  3. The service replies `{ status: "available" | "insufficient_data" | "error", predicted_readiness: 0–10 | null, … }`.
- Until then, the app shows `model_pending` with no number. Fixture mode (`fixture`) is for the synthetic demo only.
- Training labels: morning check-ins (self-reported readiness) are stored in `user_docs` (kind `checkin`). Keep the prediction visibly separate from Sensor Bio recovery and from self-report.

## 10. Key files
- `src/server/`: `access.ts` (getSession, admin), `accounts.ts`, `secret.ts`, `authRoute.ts`, `db.ts` + `store/`, `sensorbio/`, `participantNames.ts`, `model/`
- `src/app/`: `login`, `welcome`, `welcome-back`, `home`, `planner`, `trends`, `settings`, `api/*`
- `src/components/`: `Shell.tsx` (routing/gating), `AppState.tsx`, `BandStatus.tsx`, `Demo.tsx`, `Vitals.tsx`
- `src/lib/scheduler.ts` + `docs/PLANNING_RULES.md` (sleep rules S1–S4)
- `CLAUDE.md`: standing project rules. Never force-push; keep `.gitignore` current.
