-- Generate a server-to-server cron credential inside Vault without ever
-- returning its value to application code, GitHub or an assistant.
do $$
begin
 if not exists (select 1 from vault.secrets where name='avaren_oura_cron_auth') then
   perform vault.create_secret(
     encode(extensions.gen_random_bytes(32),'hex'),
     'avaren_oura_cron_auth',
     'AVAREN Oura scheduled sync signature'
   );
 end if;
end $$;

-- Only service-role functions can verify the presented credential.
create or replace function public.avaren_verify_oura_cron(p_candidate text)
returns boolean language sql stable security definer set search_path=''
as $$
 select coalesce(length(p_candidate)=64 and exists(
  select 1 from vault.decrypted_secrets
  where name='avaren_oura_cron_auth'
    and decrypted_secret=p_candidate
 ),false);
$$;
revoke all on function public.avaren_verify_oura_cron(text)
 from public,anon,authenticated;
grant execute on function public.avaren_verify_oura_cron(text) to service_role;

-- Call the scheduled Edge Function every three hours. No user credentials
-- are embedded in SQL or source code. The secret travels in an HTTPS header.
select cron.schedule(
 'avaren-oura-background-sync',
 '0 */3 * * *',
 $job$
 select net.http_post(
  url:='https://mrvxhyzmbaolurxiklgo.supabase.co/functions/v1/oura-auto-sync',
  headers:=jsonb_build_object(
    'Content-Type','application/json',
    'x-avaren-cron-secret',
    (select decrypted_secret from vault.decrypted_secrets where name='avaren_oura_cron_auth')
  ),
  body:='{}'::jsonb,
  timeout_milliseconds:=30000
 );
 $job$
);
