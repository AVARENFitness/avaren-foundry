-- Deletion is durable until the athlete explicitly opts into syncing again.
-- An in-flight sync is invalidated by incrementing daily_sync_version.
create or replace function public.oura_delete_daily_summaries(p_user_id uuid)
returns boolean language plpgsql security definer set search_path=''
as $$
begin
 perform 1 from public.oura_connections where user_id=p_user_id for update;
 update public.oura_connections
   set daily_sync_version=daily_sync_version+1,
       auto_sync_enabled=false,
       last_daily_sync_at=null,
       last_daily_sync_error=null
   where user_id=p_user_id;
 delete from public.oura_daily_summaries where user_id=p_user_id;
 return true;
end;
$$;
revoke all on function public.oura_delete_daily_summaries(uuid) from public,anon,authenticated;
grant execute on function public.oura_delete_daily_summaries(uuid) to service_role;
