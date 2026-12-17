-- Oura V2 daily summaries, separate from subjective readiness and sessions.
create table if not exists public.oura_daily_summaries (
 user_id uuid not null references auth.users(id) on delete cascade,
 day date not null,
 sleep_score smallint,
 readiness_score smallint,
 activity_score smallint,
 steps integer,
 active_calories integer,
 sleep_source_id text,
 readiness_source_id text,
 activity_source_id text,
 synced_at timestamptz not null default now(),
 primary key (user_id,day),
 constraint oura_daily_sleep_score check (sleep_score is null or sleep_score between 0 and 100),
 constraint oura_daily_readiness_score check (readiness_score is null or readiness_score between 0 and 100),
 constraint oura_daily_activity_score check (activity_score is null or activity_score between 0 and 100),
 constraint oura_daily_steps check (steps is null or steps between 0 and 500000),
 constraint oura_daily_active_calories check (active_calories is null or active_calories between 0 and 50000)
);
create index if not exists oura_daily_summaries_recent_idx on public.oura_daily_summaries(user_id,day desc);
alter table public.oura_daily_summaries enable row level security;
alter table public.oura_daily_summaries force row level security;
revoke all on public.oura_daily_summaries from public, anon, authenticated;
grant select,insert,update,delete on public.oura_daily_summaries to service_role;
-- No client role grants or RLS policies: server-mediated read-only athlete API.
