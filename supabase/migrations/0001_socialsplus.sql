-- Socials Assist Plus: plan and publish social media posts. Everything lives in schema "socialsplus".
-- One person can belong to many workspaces (one per brand or client). Row-level security keeps each workspace private.
create schema if not exists socialsplus;
grant usage on schema socialsplus to anon, authenticated, service_role;

create table socialsplus.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 80),
  timezone text not null default 'Africa/Accra',
  color text not null default '#7c3aed',
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table socialsplus.workspace_secrets (
  workspace_id uuid primary key references socialsplus.workspaces (id) on delete cascade,
  invite_code text not null unique
);

-- owner: everything. manager: accounts, approvals, team (not owners). staff: writes posts; may need approval.
create table socialsplus.members (
  workspace_id uuid not null references socialsplus.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'staff' check (role in ('owner', 'manager', 'staff')),
  name text not null default '',
  email text not null default '',
  needs_approval boolean not null default true,
  status text not null default 'active' check (status in ('active', 'disabled')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index members_user on socialsplus.members (user_id);

-- ------------------------------------------------------------------ helpers
create or replace function socialsplus.role_in(ws uuid) returns text
language sql stable security definer set search_path = socialsplus, pg_temp as $$
  select role from socialsplus.members where workspace_id = ws and user_id = auth.uid() and status = 'active';
$$;
create or replace function socialsplus.is_member(ws uuid) returns boolean
language sql stable security definer set search_path = socialsplus, pg_temp as $$
  select socialsplus.role_in(ws) is not null;
$$;
create or replace function socialsplus.is_manager(ws uuid) returns boolean
language sql stable security definer set search_path = socialsplus, pg_temp as $$
  select coalesce(socialsplus.role_in(ws) in ('owner', 'manager'), false);
$$;
/** True inside server jobs (publisher, retry) that may set publishing states. Only security-definer functions set it. */
create or replace function socialsplus.server_mode() returns boolean
language sql stable as $$ select coalesce(current_setting('socialsplus.server', true), '') = '1' $$;

create or replace function socialsplus.touch() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
create trigger workspaces_touch before update on socialsplus.workspaces for each row execute function socialsplus.touch();

-- ------------------------------------------------------------------ connected social accounts
-- mode 'test' = practice account: posts are marked published but nothing is sent to the platform.
create table socialsplus.accounts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references socialsplus.workspaces (id) on delete cascade,
  platform text not null check (platform in ('facebook', 'instagram', 'tiktok', 'youtube', 'x', 'linkedin', 'threads', 'pinterest', 'gbp')),
  name text not null check (length(trim(name)) between 1 and 120),
  handle text not null default '',
  avatar text,
  mode text not null default 'test' check (mode in ('test', 'live')),
  status text not null default 'ok' check (status in ('ok', 'expired', 'error')),
  external_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index accounts_ws on socialsplus.accounts (workspace_id);
create trigger accounts_touch before update on socialsplus.accounts for each row execute function socialsplus.touch();

-- Platform access tokens. No policies: only the server (service role) can read them.
create table socialsplus.account_tokens (
  account_id uuid primary key references socialsplus.accounts (id) on delete cascade,
  access_token text,
  refresh_token text,
  expires_at timestamptz,
  extra jsonb not null default '{}'
);

-- ------------------------------------------------------------------ media library
create table socialsplus.media (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references socialsplus.workspaces (id) on delete cascade,
  kind text not null check (kind in ('image', 'video')),
  url text not null,
  path text,
  name text not null default '',
  size bigint not null default 0,
  width int,
  height int,
  duration numeric,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index media_ws on socialsplus.media (workspace_id, created_at desc);

-- ------------------------------------------------------------------ posts
-- status: draft → (pending →) scheduled → publishing → published | partial | failed. rejected goes back to the writer.
create table socialsplus.posts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references socialsplus.workspaces (id) on delete cascade,
  caption text not null default '',
  overrides jsonb not null default '{}',          -- per-platform text: {"x": {"caption": "..."}, "youtube": {"title": "..."}}
  media_ids uuid[] not null default '{}',
  account_ids uuid[] not null default '{}',
  scheduled_at timestamptz,
  status text not null default 'draft' check (status in ('draft', 'pending', 'rejected', 'scheduled', 'publishing', 'published', 'partial', 'failed')),
  review_note text not null default '',
  created_by uuid default auth.uid(),
  approved_by uuid,
  approved_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index posts_ws on socialsplus.posts (workspace_id, scheduled_at);
create index posts_due on socialsplus.posts (scheduled_at) where status = 'scheduled';
create trigger posts_touch before update on socialsplus.posts for each row execute function socialsplus.touch();

-- One row per account a post went to: what happened there.
create table socialsplus.post_results (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references socialsplus.posts (id) on delete cascade,
  workspace_id uuid not null references socialsplus.workspaces (id) on delete cascade,
  account_id uuid references socialsplus.accounts (id) on delete set null,
  platform text not null,
  status text not null check (status in ('published', 'failed', 'test')),
  external_id text,
  url text,
  error text,
  at timestamptz not null default now(),
  unique (post_id, account_id)
);
create index post_results_ws on socialsplus.post_results (workspace_id);

/**
 * Rules for posts, checked on the server whatever the app sends:
 * - staff who need approval can't schedule directly: "scheduled" becomes "pending";
 * - only owners/managers may approve, reject, or edit someone else's post;
 * - published posts can't be changed; publishing states are set only by the publisher.
 */
create or replace function socialsplus.post_rules() returns trigger
language plpgsql security definer set search_path = socialsplus, pg_temp as $$
declare
  r text;
  appr boolean;
begin
  if auth.uid() is null or socialsplus.server_mode() then return new; end if;   -- server jobs (publisher) are trusted
  r := socialsplus.role_in(new.workspace_id);
  if r is null then raise exception 'You are not in this workspace'; end if;
  select needs_approval into appr from socialsplus.members where workspace_id = new.workspace_id and user_id = auth.uid();

  if tg_op = 'UPDATE' then
    if old.workspace_id <> new.workspace_id then raise exception 'A post can''t move to another workspace'; end if;
    if old.status in ('publishing', 'published', 'partial') then raise exception 'This post has already gone out and can''t be changed'; end if;
    if r = 'staff' and old.created_by is distinct from auth.uid() then raise exception 'You can only change your own posts'; end if;
    new.created_by := old.created_by;
  else
    new.created_by := auth.uid();
  end if;

  if new.status in ('publishing', 'published', 'partial', 'failed') and (tg_op = 'INSERT' or new.status is distinct from old.status) then
    raise exception 'Only the publisher can set that status';
  end if;
  if new.status = 'rejected' and r = 'staff' then raise exception 'Only a manager can reject posts'; end if;

  if new.status in ('scheduled', 'pending') then
    if new.scheduled_at is null then raise exception 'Pick a date and time first'; end if;
    if coalesce(array_length(new.account_ids, 1), 0) = 0 then raise exception 'Pick at least one account'; end if;
    if r = 'staff' and appr then
      new.status := 'pending';
      new.approved_by := null; new.approved_at := null;
    elsif new.status = 'scheduled' and (tg_op = 'INSERT' or old.status is distinct from 'scheduled') then
      new.approved_by := auth.uid(); new.approved_at := now();
    end if;
  end if;
  new.published_at := case when tg_op = 'UPDATE' then old.published_at else null end;
  return new;
end $$;
create trigger posts_rules before insert or update on socialsplus.posts for each row execute function socialsplus.post_rules();

-- Accounts used in a post must belong to the same workspace.
create or replace function socialsplus.post_accounts_ok() returns trigger
language plpgsql security definer set search_path = socialsplus, pg_temp as $$
begin
  -- Only ids added now are checked, so posts that used a since-deleted account can still be edited.
  if exists (select 1 from unnest(new.account_ids) a where (tg_op = 'INSERT' or not a = any (old.account_ids)) and not exists (select 1 from socialsplus.accounts x where x.id = a and x.workspace_id = new.workspace_id))
    then raise exception 'One of the chosen accounts is not in this workspace'; end if;
  if exists (select 1 from unnest(new.media_ids) m where (tg_op = 'INSERT' or not m = any (old.media_ids)) and not exists (select 1 from socialsplus.media x where x.id = m and x.workspace_id = new.workspace_id))
    then raise exception 'One of the chosen files is not in this workspace'; end if;
  return new;
end $$;
create trigger posts_accounts_ok before insert or update on socialsplus.posts for each row execute function socialsplus.post_accounts_ok();

-- Member rules: owners can't be demoted or removed by managers; the last owner stays.
create or replace function socialsplus.member_rules() returns trigger
language plpgsql security definer set search_path = socialsplus, pg_temp as $$
declare r text;
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  if tg_op = 'DELETE' and not exists (select 1 from socialsplus.workspaces where id = old.workspace_id) then return old; end if;   -- whole workspace deleted
  r := socialsplus.role_in(coalesce(new.workspace_id, old.workspace_id));
  if tg_op = 'DELETE' then
    if old.user_id = auth.uid() and old.role <> 'owner' then return old; end if;   -- leaving is always allowed
    if r is null or r = 'staff' then raise exception 'Only a manager can remove people'; end if;
    if old.role = 'owner' then raise exception 'An owner can''t be removed'; end if;
    return old;
  end if;
  if r is null or r = 'staff' then raise exception 'Only a manager can change the team'; end if;
  if old.role = 'owner' and r <> 'owner' then raise exception 'Only an owner can change an owner'; end if;
  if new.role = 'owner' and r <> 'owner' then raise exception 'Only an owner can make someone an owner'; end if;
  if old.role = 'owner' and (new.role <> 'owner' or new.status <> 'active')
     and not exists (select 1 from socialsplus.members where workspace_id = old.workspace_id and role = 'owner' and status = 'active' and user_id <> old.user_id)
    then raise exception 'The workspace needs at least one owner'; end if;
  new.workspace_id := old.workspace_id; new.user_id := old.user_id;
  return new;
end $$;
create trigger members_rules before update or delete on socialsplus.members for each row execute function socialsplus.member_rules();

-- ------------------------------------------------------------------ row-level security
alter table socialsplus.workspaces enable row level security;
alter table socialsplus.workspace_secrets enable row level security;
alter table socialsplus.members enable row level security;
alter table socialsplus.accounts enable row level security;
alter table socialsplus.account_tokens enable row level security;
alter table socialsplus.media enable row level security;
alter table socialsplus.posts enable row level security;
alter table socialsplus.post_results enable row level security;

create policy ws_read on socialsplus.workspaces for select using (socialsplus.is_member(id));
create policy ws_edit on socialsplus.workspaces for update using (socialsplus.is_manager(id)) with check (socialsplus.is_manager(id));
create policy ws_delete on socialsplus.workspaces for delete using (socialsplus.role_in(id) = 'owner');

create policy secret_read on socialsplus.workspace_secrets for select using (socialsplus.is_manager(workspace_id));
create policy secret_edit on socialsplus.workspace_secrets for update using (socialsplus.is_manager(workspace_id)) with check (socialsplus.is_manager(workspace_id));

create policy mem_read on socialsplus.members for select using (socialsplus.is_member(workspace_id) or user_id = auth.uid());
create policy mem_edit on socialsplus.members for update using (socialsplus.is_manager(workspace_id)) with check (socialsplus.is_manager(workspace_id));
create policy mem_delete on socialsplus.members for delete using (socialsplus.is_manager(workspace_id) or user_id = auth.uid());

create policy acc_read on socialsplus.accounts for select using (socialsplus.is_member(workspace_id));
create policy acc_write on socialsplus.accounts for insert with check (socialsplus.is_manager(workspace_id));
create policy acc_edit on socialsplus.accounts for update using (socialsplus.is_manager(workspace_id)) with check (socialsplus.is_manager(workspace_id));
create policy acc_delete on socialsplus.accounts for delete using (socialsplus.is_manager(workspace_id));

create policy media_read on socialsplus.media for select using (socialsplus.is_member(workspace_id));
create policy media_add on socialsplus.media for insert with check (socialsplus.is_member(workspace_id));
create policy media_edit on socialsplus.media for update using (socialsplus.is_manager(workspace_id) or created_by = auth.uid()) with check (socialsplus.is_member(workspace_id));
create policy media_delete on socialsplus.media for delete using (socialsplus.is_manager(workspace_id) or created_by = auth.uid());

create policy post_read on socialsplus.posts for select using (socialsplus.is_member(workspace_id));
create policy post_add on socialsplus.posts for insert with check (socialsplus.is_member(workspace_id));
create policy post_edit on socialsplus.posts for update using (socialsplus.is_member(workspace_id)) with check (socialsplus.is_member(workspace_id));
create policy post_delete on socialsplus.posts for delete using (
  socialsplus.is_manager(workspace_id) or (created_by = auth.uid() and status not in ('publishing', 'published', 'partial'))
);

create policy result_read on socialsplus.post_results for select using (socialsplus.is_member(workspace_id));

grant select, insert, update, delete on all tables in schema socialsplus to authenticated;
revoke all on socialsplus.account_tokens from authenticated, anon;
grant all on all tables in schema socialsplus to service_role;

-- ------------------------------------------------------------------ sign-up helpers
create or replace function socialsplus.new_code() returns text language sql volatile as $$
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '') from generate_series(1, 6);
$$;

/** Creates a workspace with the caller as owner. Returns the workspace id. */
create or replace function socialsplus.create_workspace(p_name text, p_my_name text, p_timezone text default 'Africa/Accra')
returns uuid language plpgsql security definer set search_path = socialsplus, pg_temp as $$
declare ws uuid; code text;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if (select count(*) from socialsplus.members where user_id = auth.uid() and role = 'owner') >= 50 then raise exception 'Too many workspaces'; end if;
  insert into socialsplus.workspaces (name, timezone, created_by) values (trim(p_name), coalesce(nullif(p_timezone, ''), 'Africa/Accra'), auth.uid()) returning id into ws;
  loop
    code := socialsplus.new_code();
    exit when not exists (select 1 from socialsplus.workspace_secrets where invite_code = code);
  end loop;
  insert into socialsplus.workspace_secrets values (ws, code);
  insert into socialsplus.members (workspace_id, user_id, role, name, email, needs_approval)
    values (ws, auth.uid(), 'owner', trim(p_my_name), coalesce((select email from auth.users where id = auth.uid()), ''), false);
  return ws;
end $$;

/** Joins a workspace with its invite code (as staff who need approval). Returns the workspace id. */
create or replace function socialsplus.join_workspace(p_code text, p_my_name text)
returns uuid language plpgsql security definer set search_path = socialsplus, pg_temp as $$
declare ws uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select workspace_id into ws from socialsplus.workspace_secrets where invite_code = upper(trim(p_code));
  if ws is null then raise exception 'That invite code is not right'; end if;
  insert into socialsplus.members (workspace_id, user_id, role, name, email, needs_approval)
    values (ws, auth.uid(), 'staff', trim(p_my_name), coalesce((select email from auth.users where id = auth.uid()), ''), true)
    on conflict (workspace_id, user_id) do nothing;
  return ws;
end $$;

/** Approve (→ scheduled) or send back (→ rejected, with a note). Owners and managers only. */
create or replace function socialsplus.review_post(p_id uuid, p_ok boolean, p_note text default '')
returns void language plpgsql security definer set search_path = socialsplus, pg_temp as $$
declare p socialsplus.posts;
begin
  select * into p from socialsplus.posts where id = p_id;
  if p.id is null or not socialsplus.is_manager(p.workspace_id) then raise exception 'Only a manager can review posts'; end if;
  if p.status <> 'pending' then raise exception 'This post is not waiting for approval'; end if;
  if p_ok then
    update socialsplus.posts set status = 'scheduled', review_note = '', approved_by = auth.uid(), approved_at = now() where id = p_id;
  else
    update socialsplus.posts set status = 'rejected', review_note = coalesce(p_note, '') where id = p_id;
  end if;
end $$;

/** Tries a failed post again (whole post, at the next run). */
create or replace function socialsplus.retry_post(p_id uuid)
returns void language plpgsql security definer set search_path = socialsplus, pg_temp as $$
declare p socialsplus.posts;
begin
  select * into p from socialsplus.posts where id = p_id;
  if p.id is null or not socialsplus.is_manager(p.workspace_id) then raise exception 'Only a manager can retry posts'; end if;
  if p.status not in ('failed', 'partial') then raise exception 'Only failed posts can be retried'; end if;
  delete from socialsplus.post_results where post_id = p_id and status = 'failed';
  perform set_config('socialsplus.server', '1', true);   -- lets a partly-published post go round again
  update socialsplus.posts set status = 'scheduled', scheduled_at = greatest(coalesce(scheduled_at, now()), now()) where id = p_id;
  perform set_config('socialsplus.server', '', true);
end $$;

grant execute on all functions in schema socialsplus to authenticated;

-- ------------------------------------------------------------------ publisher
/**
 * Runs every minute (pg_cron). Picks up posts whose time has come and publishes them.
 * Test-mode accounts: recorded as published in test mode, nothing is sent.
 * Live accounts: not connected yet (stage 4 hands them to the publishing Edge Function); recorded as failed for now.
 */
create or replace function socialsplus.run_due()
returns int language plpgsql security definer set search_path = socialsplus, pg_temp as $$
declare
  p socialsplus.posts;
  a socialsplus.accounts;
  n int := 0;
  ok int; bad int;
begin
  perform set_config('socialsplus.server', '1', true);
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
      else
        insert into socialsplus.post_results (post_id, workspace_id, account_id, platform, status, error)
          values (p.id, p.workspace_id, a.id, a.platform, 'failed', 'Live publishing is not switched on yet')
          on conflict (post_id, account_id) do update set status = 'failed', error = excluded.error, at = now();
      end if;
    end loop;
    select count(*) filter (where status in ('published', 'test')), count(*) filter (where status = 'failed')
      into ok, bad from socialsplus.post_results where post_id = p.id;
    update socialsplus.posts
      set status = case when bad = 0 and ok > 0 then 'published' when ok > 0 then 'partial' else 'failed' end,
          published_at = case when ok > 0 then now() else null end
      where id = p.id;
    n := n + 1;
  end loop;
  perform set_config('socialsplus.server', '', true);
  return n;
end $$;
revoke execute on function socialsplus.run_due() from authenticated, anon, public;

-- ------------------------------------------------------------------ STORAGE (Supabase only) (public files: platforms must be able to fetch them)
insert into storage.buckets (id, name, public, file_size_limit)
values ('socialsplus', 'socialsplus', true, 52428800)
on conflict (id) do nothing;

create policy "socialsplus upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'socialsplus' and socialsplus.is_member(((storage.foldername(name))[1])::uuid));
create policy "socialsplus delete" on storage.objects for delete to authenticated
  using (bucket_id = 'socialsplus' and socialsplus.is_member(((storage.foldername(name))[1])::uuid));

-- Publisher: every minute.
select cron.schedule('socialsplus-publish', '* * * * *', 'select socialsplus.run_due()');
