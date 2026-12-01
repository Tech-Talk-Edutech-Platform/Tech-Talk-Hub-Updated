-- Wakes the API server every minute so it sends due WhatsApp, email and SMS
-- messages, trial invites and class reminders, and closes classrooms left
-- open.
--
-- On Vercel the server only runs when called, and Vercel's own cron runs at
-- most daily on the free plan, so the database (pg_cron + pg_net) calls
-- POST <server>/api/cron/reminders with the cron secret instead. The call
-- is skipped until both settings are in the Supabase Vault:
--
--   select vault.create_secret('https://www.techtalk-hub.com', 'tth_server_url');
--   select vault.create_secret('<the server''s CRON_SECRET>', 'tth_cron_secret');
--
-- (To change one later: select vault.update_secret(id, 'new value') with
-- the id from vault.secrets.) The secret never leaves the database and the
-- server environment.

create extension if not exists pg_net;

create or replace function public.notification_ping_server()
returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'tth_server_url' limit 1;
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'tth_cron_secret' limit 1;
  if nullif(btrim(coalesce(v_url, '')), '') is null or nullif(btrim(coalesce(v_secret, '')), '') is null then
    return null;
  end if;
  return net.http_post(
    url := rtrim(btrim(v_url), '/') || '/api/cron/reminders',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || btrim(v_secret),
      'Content-Type', 'application/json'
    ),
    body := jsonb_build_object('source', 'pg_cron'),
    timeout_milliseconds := 55000
  );
end;
$$;

revoke all on function public.notification_ping_server() from public, anon, authenticated;
grant execute on function public.notification_ping_server() to service_role;

select cron.schedule('tth-server-tick', '* * * * *', 'select public.notification_ping_server()');
