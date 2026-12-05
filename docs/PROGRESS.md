# Progress checklist

- [x] Repo inspected; existing remote/history preserved; `.gitignore` for secrets/data/builds
- [x] Sensor Bio docs read (OpenAPI); adapter over HTTP/2; one real profile synced end to end
- [x] Deterministic scheduler + tests (fixed events, buffers, sleep reservation, alternatives, midnight/DST)
- [x] Today, Planner (timeline, compare, accept/reject, drag + keyboard), Trends, Settings, onboarding, evening check-out
- [x] Check-ins and evening feedback with timestamps
- [x] Reminders: in-app, browser notifications (opt-in), snooze, replacement, missed state, .ics; Web Push setup-required state
- [x] Readiness model adapter (model_pending), contract + examples
- [x] CSV/JSON import, synthetic demo, admin passcode boundary, pseudonymous ids
- [x] Browser-tested desktop/mobile, reduced motion, denied permission, image fallback
- [ ] Closed-app push verified on a real device (needs VAPID keys)
- [ ] Teammate model connected
- [ ] Platform scores: empty for all participants checked on 2026-12-05 (verify with Sensor Bio)

## Notes
- 2026-12-05: Org roster has 50 user ids; ~19 had data in the last 2 days. `/v1/scores` returned empty objects for the synced participants.
