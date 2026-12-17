-- Stage 4: real publishing. Live accounts are queued per (post, account) and the Edge Function
-- socialsplus-publish sends them; pg_cron wakes it only when there is work.

-- ------------------------------------------------------------------ results become a small queue
alter table socialsplus.post_results drop constraint if exists post_results_status_check;
alter table socialsplus.post_results add constraint post_results_status_check check (status in ('queued', 'processing', 'published', 'failed', 'test'));
alter table socialsplus.post_results add column if not exists extra jsonb not null default '{}';
alter table socialsplus.post_results add column if not exists tries int not null default 0;
alter table socialsplus.post_results add column if not exists locked_until timestamptz;
create index if not exists post_results_work on socialsplus.post_results (status) where status in ('queued', 'processing');

-- ------------------------------------------------------------------ server-only tables (no client access)
create table if not exists socialsplus.server_config (key text primary key, value text not null);
create table if not exists socialsplus.oauth_states (
  state text primary key,
  workspace_id uuid not null references socialsplus.workspaces (id) on delete cascade,
  user_id uuid not null,
  platform text not null,
  return_to text not null,
  created_at timestamptz not null default now()
);
create table if not exists socialsplus.oauth_pending (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references socialsplus.workspaces (id) on delete cascade,
  user_id uuid not null,
  platform text not null,
  items jsonb not null default '[]',
  created_at timestamptz not null default now()
);
alter table socialsplus.server_config enable row level security;
alter table socialsplus.oauth_states enable row level security;
alter table socialsplus.oauth_pending enable row level security;
revoke all on socialsplus.server_config, socialsplus.oauth_states, socialsplus.oauth_pending from anon, authenticated;
grant all on socialsplus.server_config, socialsplus.oauth_states, socialsplus.oauth_pending to service_role;
-- tokens: never readable by the app
revoke all on socialsplus.account_tokens from anon, authenticated;
grant all on socialsplus.account_tokens to service_role;

-- ------------------------------------------------------------------ publisher
/**
 * Every minute (pg_cron): picks up posts whose time has come.
 * Test accounts: marked published in test mode. Live accounts: queued for the Edge Function
 * (or failed straight away if never connected). The post stays 'publishing' until every account is done.
 */
create or replace function socialsplus.run_due()
returns int language plpgsql security definer set search_path = socialsplus, pg_temp as $$
declare
  p socialsplus.posts;
  a socialsplus.accounts;
  n int := 0;
begin
  for p in
    update socialsplus.posts set status = 'publishing'
    where id in (select id from socialsplus.posts where status = 'scheduled' and scheduled_at <= now() order by scheduled_at limit 200 for update skip locked)
    returning *
  loop
    for a in select * from socialsplus.accounts where id = any (p.account_ids) loop
      if exists (select 1 from socialsplus.post_results where post_id = p.id and account_id = a.id and status in ('published', 'test')) then continue; end if;
      if a.mode = 'test' then
        insert into socialsplus.post_results (post_id, workspace_id, account_id, platform, status)
          values (p.id, p.workspace_id, a.id, a.platform, 'test')
          on conflict (post_id, account_id) do update set status = 'test', error = null, at = now();
      elsif not exists (select 1 from socialsplus.account_tokens t where t.account_id = a.id and t.access_token is not null) then
        insert into socialsplus.post_results (post_id, workspace_id, account_id, platform, status, error)
          values (p.id, p.workspace_id, a.id, a.platform, 'failed', 'This account is not connected. Connect it again in Accounts.')
          on conflict (post_id, account_id) do update set status = 'failed', error = excluded.error, at = now();
      else
        insert into socialsplus.post_results (post_id, workspace_id, account_id, platform, status, error, extra, tries, locked_until)
          values (p.id, p.workspace_id, a.id, a.platform, 'queued', null, '{}', 0, null)
          on conflict (post_id, account_id) do update set status = 'queued', error = null, extra = '{}', tries = 0, locked_until = null, at = now();
      end if;
    end loop;
    perform socialsplus.finish_post(p.id);
    n := n + 1;
  end loop;
  return n;
end $$;

/** Sets the post's final status once no account is still queued or processing. */
create or replace function socialsplus.finish_post(p_id uuid)
returns text language plpgsql security definer set search_path = socialsplus, pg_temp as $$
declare ok int; bad int; busy int; st text;
begin
  select count(*) filter (where status in ('published', 'test')), count(*) filter (where status = 'failed'), count(*) filter (where status in ('queued', 'processing'))
    into ok, bad, busy from socialsplus.post_results where post_id = p_id;
  if busy > 0 then return 'publishing'; end if;
  st := case when bad = 0 and ok > 0 then 'published' when ok > 0 then 'partial' else 'failed' end;
  perform set_config('socialsplus.server', '1', true);
  update socialsplus.posts set status = st, published_at = case when ok > 0 then coalesce(published_at, now()) else null end
    where id = p_id and status = 'publishing';
  perform set_config('socialsplus.server', '', true);
  return st;
end $$;

/** Hands up to n queued/processing results to one publisher run (locked for 3 minutes). */
create or replace function socialsplus.claim_work(n int default 20)
returns setof socialsplus.post_results language sql security definer set search_path = socialsplus, pg_temp as $$
  update socialsplus.post_results set locked_until = now() + interval '3 minutes', tries = tries + 1
  where id in (
    select id from socialsplus.post_results
    where status in ('queued', 'processing') and coalesce(locked_until, '-infinity') < now()
    order by at limit n for update skip locked)
  returning *;
$$;

/** Wakes the publishing Edge Function when there is live work (called by cron after run_due). */
create or replace function socialsplus.kick_publisher()
returns bigint language plpgsql security definer set search_path = socialsplus, pg_temp as $$
declare u text; s text;
begin
  if not exists (select 1 from socialsplus.post_results where status in ('queued', 'processing') and coalesce(locked_until, '-infinity') < now()) then return null; end if;
  select value into u from socialsplus.server_config where key = 'publish_url';
  select value into s from socialsplus.server_config where key = 'cron_secret';
  if u is null or s is null then return null; end if;
  return net.http_post(url := u, headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', s), body := '{}'::jsonb, timeout_milliseconds := 5000);
end $$;

revoke execute on function socialsplus.run_due(), socialsplus.finish_post(uuid), socialsplus.claim_work(int), socialsplus.kick_publisher() from public, anon, authenticated;
grant execute on function socialsplus.finish_post(uuid), socialsplus.claim_work(int) to service_role;

-- Retry: also lets failed live accounts go round again (unchanged rule: only failed/partial posts).
create or replace function socialsplus.retry_post(p_id uuid)
returns void language plpgsql security definer set search_path = socialsplus, pg_temp as $$
declare p socialsplus.posts;
begin
  select * into p from socialsplus.posts where id = p_id;
  if p.id is null or not socialsplus.is_manager(p.workspace_id) then raise exception 'Only a manager can retry posts'; end if;
  if p.status not in ('failed', 'partial') then raise exception 'Only failed posts can be retried'; end if;
  delete from socialsplus.post_results where post_id = p_id and status = 'failed';
  perform set_config('socialsplus.server', '1', true);
  update socialsplus.posts set status = 'scheduled', scheduled_at = greatest(coalesce(scheduled_at, now()), now()) where id = p_id;
  perform set_config('socialsplus.server', '', true);
end $$;

-- ------------------------------------------------------------------ CRON (Supabase only)
select cron.unschedule('socialsplus-publish');
select cron.schedule('socialsplus-publish', '* * * * *', 'select socialsplus.run_due(); select socialsplus.kick_publisher();');
