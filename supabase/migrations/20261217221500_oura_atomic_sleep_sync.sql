-- Extend the existing locked Oura write transaction with nightly sleep
-- details and record the last successful import atomically.
create or replace function public.oura_store_daily_summaries(
 p_user_id uuid,p_token_version bigint,p_sync_version bigint,p_days jsonb
) returns boolean language plpgsql security definer set search_path=''
as $$
declare v_token_version bigint; v_sync_version bigint; v_state text;
begin
 if jsonb_typeof(p_days) is distinct from 'array' or jsonb_array_length(p_days)>15 then return false; end if;
 select token_version,daily_sync_version,refresh_status
 into v_token_version,v_sync_version,v_state
 from public.oura_connections where user_id=p_user_id for update;
 if not found or v_state<>'active'
    or v_token_version is distinct from p_token_version
    or v_sync_version is distinct from p_sync_version then return false; end if;

 insert into public.oura_daily_summaries (
  user_id,day,sleep_score,readiness_score,activity_score,steps,active_calories,
  sleep_source_id,readiness_source_id,activity_source_id,
  sleep_duration_minutes,average_hrv_ms,lowest_sleep_hr_bpm,sleep_detail_source_id,synced_at
 )
 select p_user_id,r.day,r.sleep_score,r.readiness_score,r.activity_score,
  r.steps,r.active_calories,r.sleep_source_id,r.readiness_source_id,
  r.activity_source_id,r.sleep_duration_minutes,r.average_hrv_ms,
  r.lowest_sleep_hr_bpm,r.sleep_detail_source_id,now()
 from jsonb_to_recordset(p_days) as r (
  day date,sleep_score smallint,readiness_score smallint,activity_score smallint,
  steps integer,active_calories integer,sleep_source_id text,
  readiness_source_id text,activity_source_id text,sleep_duration_minutes integer,
  average_hrv_ms numeric,lowest_sleep_hr_bpm numeric,sleep_detail_source_id text
 )
 where r.day between (current_date - interval '16 days')::date and (current_date + interval '1 day')::date
 on conflict (user_id,day) do update set
 sleep_score=coalesce(excluded.sleep_score,public.oura_daily_summaries.sleep_score),
 readiness_score=coalesce(excluded.readiness_score,public.oura_daily_summaries.readiness_score),
 activity_score=coalesce(excluded.activity_score,public.oura_daily_summaries.activity_score),
 steps=coalesce(excluded.steps,public.oura_daily_summaries.steps),
 active_calories=coalesce(excluded.active_calories,public.oura_daily_summaries.active_calories),
 sleep_source_id=coalesce(excluded.sleep_source_id,public.oura_daily_summaries.sleep_source_id),
 readiness_source_id=coalesce(excluded.readiness_source_id,public.oura_daily_summaries.readiness_source_id),
 activity_source_id=coalesce(excluded.activity_source_id,public.oura_daily_summaries.activity_source_id),
 sleep_duration_minutes=coalesce(excluded.sleep_duration_minutes,public.oura_daily_summaries.sleep_duration_minutes),
 average_hrv_ms=coalesce(excluded.average_hrv_ms,public.oura_daily_summaries.average_hrv_ms),
 lowest_sleep_hr_bpm=coalesce(excluded.lowest_sleep_hr_bpm,public.oura_daily_summaries.lowest_sleep_hr_bpm),
 sleep_detail_source_id=coalesce(excluded.sleep_detail_source_id,public.oura_daily_summaries.sleep_detail_source_id),
 synced_at=now();
 update public.oura_connections
   set last_daily_sync_at=now(), last_daily_sync_error=null
   where user_id=p_user_id;
 return true;
end;
$$;
revoke all on function public.oura_store_daily_summaries(uuid,bigint,bigint,jsonb)
 from public,anon,authenticated;
grant execute on function public.oura_store_daily_summaries(uuid,bigint,bigint,jsonb) to service_role;
