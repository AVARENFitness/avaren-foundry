-- AVAREN Oura OAuth: private-to-athlete records, server-only access.
-- This migration is intentionally not applied until OAuth implementation review.
-- No client role may read token ciphertext or authorize connections directly.
create table if not exists public.oura_oauth_states (
  state_digest text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  verifier_cipher text not null,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint oura_state_digest_format check (state_digest ~ '^[a-f0-9]{64}$')
);
create index if not exists oura_oauth_states_expires_idx
  on public.oura_oauth_states (expires_at);
create index if not exists oura_oauth_states_user_idx
  on public.oura_oauth_states (user_id);

create table if not exists public.oura_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  access_cipher text not null,
  refresh_cipher text not null,
  token_expires_at timestamptz not null,
  scope text not null default 'daily',
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.oura_oauth_states enable row level security;
alter table public.oura_connections enable row level security;
alter table public.oura_oauth_states force row level security;
alter table public.oura_connections force row level security;

revoke all on public.oura_oauth_states from public, anon, authenticated;
revoke all on public.oura_connections from public, anon, authenticated;
grant select, insert, update, delete on public.oura_oauth_states to service_role;
grant select, insert, update, delete on public.oura_connections to service_role;
-- Deliberately no policies for anon/authenticated: only trusted Edge Functions
-- using a service-role client can access stored ciphertext.
