# PulsePlan

## Git & repository workflow (standing instructions)
- Project name: **PulsePlan** (product: "Pulse Plan"). Remote: https://github.com/nayan-kasireddi/PulsePlan (private), branch `main`. The brief also calls it "pulsepatch"; this connected remote is the existing repository — never create a replacement.
- Inspect existing Git configuration before changing it; preserve any existing work.
- Keep `.gitignore` current *before* staging. Never commit: API keys, `.env` files, participant biometric data, participant exports, identity mappings, downloaded datasets, local databases (`.data/`), private logs, dependencies, or build output.
- Inspect staged changes before committing (`git diff --cached --name-only`; scan for keys).
- Commit and push each completed milestone with a clear, descriptive message.
- **Never force-push** or rewrite pushed history.
- If authentication is needed, guide the user through browser login (e.g. `gh auth login --web`).
- Do not incur charges or publicly deploy private biometric data without explicit authorization.

## Project conventions
- Stack: Next.js 15 (App Router) + TypeScript 5.9 (Next 15 cannot load TS 7), plain CSS tokens in `src/app/globals.css`, GSAP (+ @gsap/react, Flip), d3-scale/d3-shape, zod. Storage via `src/server/db.ts` facade: Supabase (`src/server/store/supabase.ts`, server-only secret key, RLS-locked tables in `supabase/migrations/`) when `SUPABASE_URL` + `SUPABASE_SECRET_KEY` are set, else Node built-in `node:sqlite` (`.data/`). Never use `NEXT_PUBLIC_SUPABASE_*` or a browser Supabase client.
- Run: `npm run dev` / `npm run build && npm start` (port 3000). Tests: `npm test`. Types: `npm run typecheck`.
- Secrets are server-only env vars (no `NEXT_PUBLIC_`). Sensor Bio calls only from `src/server/sensorbio/*` via HTTP/2 with `Authorization: APIKey …`. The SDK key is for the mobile SDK and is unused.
- Missing data is `null`, never 0, and never interpreted as fatigue. Keep provenance labels: measured / self-reported / personal comparison / model / planning suggestion / synthetic.
- Keep Sensor Bio recovery, model-predicted readiness and self-reported readiness visibly separate; never combine into a score.
- Scheduler (`src/lib/scheduler.ts`) is deterministic: never move fixed events, delete activities or reduce the sleep target. Document rule changes in `docs/PLANNING_RULES.md` and add tests.
- Model integration: `src/server/model/adapter.ts`, contract `docs/MODEL_CONTRACT.md`. Default status `model_pending` with null prediction; fixtures only for the synthetic demo and labelled.
- Real participant data requires the admin passcode. Participant names (from Sensor Bio, stored server-side only) are shown only in admin-unlocked sessions (Settings → Data source); participants and visitors only ever get pseudonymous ids. Never send emails or other Sensor Bio profile fields to the browser.
- Motion: GSAP via `useGSAP`/`gsap.matchMedia`, respect `prefers-reduced-motion`, transform/opacity, clean up on unmount.
- Imagery: Unsplash License stock (see `public/images/CREDITS.md`), never presented as participants. The Sensor Bio band render in `public/images/brand/` is Sensor Bio's; confirm permission before public use.
- Sleep length is suggested, not asked (`suggestSleep()` rules S1–S4 in `docs/PLANNING_RULES.md`); `sleepMode: "manual"` is the opt-out in Settings.
- Home tab is `/home` (`/today` redirects). The tagline "Planner backed by your biometrics" appears word for word (rail, Home hero, marquee, welcome, demo). Settings → "Start over" calls `POST /api/reset`, which deletes only this browser's `user_docs` (never measurements or profiles) and reruns the intro demo + setup.
- Accounts: `/login` (email + password, `src/server/accounts.ts`). A one-time admin-issued band code links an account to ONE pseudonymous participant; `getSession()` then serves only that profile (admins may still switch explicitly). Account docs use uid `acct:<id>`. Guests ("Explore with demo data") get the synthetic demo. Linked accounts auto-sync their own data via `POST /api/me/sync` (≤ every 3 h).
