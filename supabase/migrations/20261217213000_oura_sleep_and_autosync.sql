-- Oura nightly sleep metrics and sync freshness; additive, server-only.
alter table public.oura_daily_summaries
 add column if not exists sleep_duration_minutes integer,
 add column if not exists average_hrv_ms numeric(6,2),
 add column if not exists lowest_sleep_hr_bpm numeric(6,2),
 add column if not exists sleep_detail_source_id text;
alter table public.oura_daily_summaries
 add constraint oura_sleep_duration_range check (sleep_duration_minutes is null or sleep_duration_minutes between 0 and 1440),
 add constraint oura_sleep_hrv_range check (average_hrv_ms is null or average_hrv_ms between 0 and 500),
 add constraint oura_sleep_hr_range check (lowest_sleep_hr_bpm is null or lowest_sleep_hr_bpm between 20 and 250);
alter table public.oura_connections
 add column if not exists last_daily_sync_at timestamptz,
 add column if not exists auto_sync_enabled boolean not null default false,
 add column if not exists last_daily_sync_error text;
-- Existing and future connections remain opt-in, not silently enabled.
