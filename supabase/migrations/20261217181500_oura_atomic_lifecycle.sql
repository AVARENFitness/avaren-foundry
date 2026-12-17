-- Complete authorization / disconnect atomically so a late callback cannot
-- recreate a credential record after the athlete disconnects.
-- Functions callable only by service_role Edge Functions; never expose tokens
-- to browser roles. Explicit narrow argument types and empty search path.
create or replace function public.oura_complete_authorization(
  p_state_digest text, p_access_cipher text, p_refresh_cipher text,
  p_token_expires_at timestamptz
) returns boolean language plpgsql security definer set search_path = ''
as $$
declare v_user uuid;
begin
  if p_state_digest is null or p_access_cipher is null or
     p_refresh_cipher is null or p_token_expires_at <= now() then
    return false;
  end if;
  select s.user_id into v_user from public.oura_oauth_states as s
    where s.state_digest = p_state_digest
      and s.consumed_at is not null and s.expires_at > now()
    for update;
  if v_user is null then return false; end if;

  insert into public.oura_connections (
    user_id, access_cipher, refresh_cipher, token_expires_at,
    scope, refresh_status, refresh_lease_id, refresh_lease_until,
    connected_at, updated_at
  ) values (
    v_user, p_access_cipher, p_refresh_cipher, p_token_expires_at,
    'daily', 'active', null, null, now(), now()
  ) on conflict (user_id) do update set
    access_cipher = excluded.access_cipher,
    refresh_cipher = excluded.refresh_cipher,
    token_expires_at = excluded.token_expires_at,
    scope = 'daily',
    refresh_status = 'active',
    refresh_lease_id = null,
    refresh_lease_until = null,
    token_version = public.oura_connections.token_version + 1,
    updated_at = now();

  delete from public.oura_oauth_states where state_digest = p_state_digest;
  return true;
end;
$$;

create or replace function public.oura_disconnect_authorization(p_user_id uuid)
returns text language plpgsql security definer set search_path = ''
as $$
declare v_cipher text;
begin
  -- Lock outstanding auth states first, matching the callback lock order.
  perform s.state_digest from public.oura_oauth_states as s
    where s.user_id = p_user_id for update;
  select c.access_cipher into v_cipher from public.oura_connections as c
    where c.user_id = p_user_id for update;
  delete from public.oura_oauth_states where user_id = p_user_id;
  delete from public.oura_connections where user_id = p_user_id;
  return v_cipher;
end;
$$;

revoke all on function public.oura_complete_authorization(text,text,text,timestamptz)
  from public, anon, authenticated;
revoke all on function public.oura_disconnect_authorization(uuid)
  from public, anon, authenticated;
grant execute on function public.oura_complete_authorization(text,text,text,timestamptz)
  to service_role;
grant execute on function public.oura_disconnect_authorization(uuid)
  to service_role;
