-- Pulse Plan: initial schema for Supabase (Postgres). Mirrors the local SQLite store in src/server/db.ts.
--
-- Written as ONE statement (a DO block) so it runs in SQL editors that allow a single query.
--
-- Access model: ONLY the Pulse Plan server (secret / service_role key) may touch these tables.
-- Row Level Security is enabled with NO policies and anon/authenticated grants are revoked,
-- so the publishable key and the browser can read or write nothing here.
-- Only pseudonymous participant ids (p01, p02, demo, ...) are stored. The identity map
-- (pseudonym -> Sensor Bio user id) is NOT stored in Supabase; it stays server-local.
-- Safe to run more than once.

do $migration$
begin
  create table if not exists public.profiles (
    id          text primary key,              -- pseudonymous id only
    label       text not null,
    source      text not null,                 -- sensorbio | import | synthetic
    time_zone   text not null,
    created_at  timestamptz not null default now()
  );

  create table if not exists public.daily_metrics (
    profile_id  text not null references public.profiles(id) on delete cascade,
    date        date not null,                 -- participant-local date
    data        jsonb not null,                -- DailyMetrics; missing values are null, never 0
    updated_at  timestamptz not null default now(),
    primary key (profile_id, date)
  );

  create table if not exists public.sleep_sessions (
    profile_id  text not null references public.profiles(id) on delete cascade,
    id          text not null,
    wake_date   date not null,
    data        jsonb not null,                -- SleepSession
    primary key (profile_id, id)
  );
  create index if not exists sleep_sessions_wake_idx on public.sleep_sessions (profile_id, wake_date);

  -- Per-visitor documents: settings, planner docs, accepted plans, check-ins, evening feedback,
  -- push subscriptions. user_key is the anonymous pp_uid cookie value, not a person's identity.
  create table if not exists public.user_docs (
    user_key    text not null,
    profile_id  text not null,
    kind        text not null,
    key         text not null default '_',
    data        jsonb not null,
    updated_at  timestamptz not null default now(),
    primary key (user_key, profile_id, kind, key)
  );
  create index if not exists user_docs_kind_idx on public.user_docs (profile_id, kind);

  create table if not exists public.sync_log (
    id          bigint generated always as identity primary key,
    profile_id  text not null,
    at          timestamptz not null default now(),
    status      text not null,
    message     text not null                  -- never contains keys or raw API errors
  );
  create index if not exists sync_log_profile_idx on public.sync_log (profile_id, at desc);

  -- Lock everything down: RLS on, no policies, no grants for client roles.
  alter table public.profiles        enable row level security;
  alter table public.daily_metrics   enable row level security;
  alter table public.sleep_sessions  enable row level security;
  alter table public.user_docs       enable row level security;
  alter table public.sync_log        enable row level security;

  revoke all on public.profiles, public.daily_metrics, public.sleep_sessions, public.user_docs, public.sync_log from anon, authenticated;
  revoke all on sequence public.sync_log_id_seq from anon, authenticated;

  grant all on public.profiles, public.daily_metrics, public.sleep_sessions, public.user_docs, public.sync_log to service_role;
  grant usage, select on sequence public.sync_log_id_seq to service_role;
end
$migration$;
