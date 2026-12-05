-- Pulse Plan: pseudonym -> real identifier map (re-identification data), stored server-side.
-- ONE statement (DO block) for the Supabase SQL Editor. Safe to run more than once.
-- Same lock-down as 0001: RLS on, no policies, no grants for anon/authenticated.
do $migration$
begin
  create table if not exists public.identity_map (
    kind         text not null,                -- 'sensorbio' | 'import'
    pseudonym    text not null,                -- p01, i01, ...
    external_id  text not null,                -- Sensor Bio user id / import identity (never sent to browsers)
    created_at   timestamptz not null default now(),
    primary key (kind, pseudonym),
    unique (kind, external_id)
  );
  alter table public.identity_map enable row level security;
  revoke all on public.identity_map from anon, authenticated;
  grant all on public.identity_map to service_role;
end
$migration$;
