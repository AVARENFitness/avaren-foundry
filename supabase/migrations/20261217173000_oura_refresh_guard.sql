-- Oura refresh tokens are single-use. A lease/compare-and-swap prevents
-- concurrent server requests from consuming one refresh token twice.
alter table public.oura_connections
  add column if not exists token_version bigint not null default 0,
  add column if not exists refresh_status text not null default 'active',
  add column if not exists refresh_lease_id uuid,
  add column if not exists refresh_lease_until timestamptz;
alter table public.oura_connections
  add constraint oura_refresh_status_allowed
  check (refresh_status in ('active', 'refreshing', 'reconnect_required'));
alter table public.oura_connections
  add constraint oura_refresh_lease_consistency
  check ((refresh_status = 'refreshing') =
    (refresh_lease_id is not null and refresh_lease_until is not null));
-- Keep the existing no-client-access grants and forced RLS intact.
