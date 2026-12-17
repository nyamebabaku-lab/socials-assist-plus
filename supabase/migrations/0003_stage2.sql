-- Stage 2: bulk import batches, alerts (notifications), review many posts at once.
alter table socialsplus.workspaces alter column color set default '#0f766e';

-- Posts made by one spreadsheet import share an import_batch (so the import can be undone).
alter table socialsplus.posts add column if not exists import_batch uuid;
alter table socialsplus.posts add column if not exists label text not null default '';
create index if not exists posts_batch on socialsplus.posts (import_batch) where import_batch is not null;

-- ------------------------------------------------------------------ alerts
create table socialsplus.notifications (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references socialsplus.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('pending', 'approved', 'rejected', 'failed', 'import')),
  post_id uuid references socialsplus.posts (id) on delete cascade,
  title text not null,
  body text not null default '',
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user on socialsplus.notifications (user_id, workspace_id, created_at desc);
alter table socialsplus.notifications enable row level security;
create policy note_read on socialsplus.notifications for select using (user_id = auth.uid() and socialsplus.is_member(workspace_id));
create policy note_edit on socialsplus.notifications for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy note_delete on socialsplus.notifications for delete using (user_id = auth.uid());
grant select, update, delete on socialsplus.notifications to authenticated;
grant all on socialsplus.notifications to service_role;

create or replace function socialsplus.short(t text) returns text language sql immutable as $$
  select case when length(t) > 80 then left(t, 77) || '…' else coalesce(nullif(t, ''), '(no text)') end;
$$;

/** Sends an alert to everyone who manages the workspace, except one person. */
create or replace function socialsplus.notify_managers(ws uuid, skip uuid, k text, pid uuid, ttl text, bdy text)
returns void language sql security definer set search_path = socialsplus, pg_temp as $$
  insert into socialsplus.notifications (workspace_id, user_id, kind, post_id, title, body)
  select ws, m.user_id, k, pid, ttl, bdy from socialsplus.members m
  where m.workspace_id = ws and m.status = 'active' and m.role in ('owner', 'manager') and m.user_id is distinct from skip;
$$;

/** Alerts when a post needs approval, is approved or sent back, or doesn't go out. Imports send one summary instead (notify_import). */
create or replace function socialsplus.post_alerts() returns trigger
language plpgsql security definer set search_path = socialsplus, pg_temp as $$
declare
  who text;
  actor uuid := auth.uid();
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then return new; end if;
  select name into who from socialsplus.members where workspace_id = new.workspace_id and user_id = new.created_by;
  if new.status = 'pending' and new.import_batch is null then
    perform socialsplus.notify_managers(new.workspace_id, new.created_by, 'pending', new.id,
      coalesce(who, 'Someone') || ' sent a post for approval', socialsplus.short(new.caption));
  elsif tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'scheduled' and new.created_by is distinct from actor then
    insert into socialsplus.notifications (workspace_id, user_id, kind, post_id, title, body)
    values (new.workspace_id, new.created_by, 'approved', new.id, 'Your post was approved', socialsplus.short(new.caption));
  elsif tg_op = 'UPDATE' and new.status = 'rejected' and new.created_by is distinct from actor then
    insert into socialsplus.notifications (workspace_id, user_id, kind, post_id, title, body)
    values (new.workspace_id, new.created_by, 'rejected', new.id, 'Your post was sent back',
      coalesce(nullif(new.review_note, ''), socialsplus.short(new.caption)));
  elsif new.status in ('failed', 'partial') then
    perform socialsplus.notify_managers(new.workspace_id, new.created_by, 'failed', new.id,
      case when new.status = 'failed' then 'A post didn''t go out' else 'A post only partly went out' end, socialsplus.short(new.caption));
    insert into socialsplus.notifications (workspace_id, user_id, kind, post_id, title, body)
    select new.workspace_id, new.created_by, 'failed', new.id,
      case when new.status = 'failed' then 'Your post didn''t go out' else 'Your post only partly went out' end, socialsplus.short(new.caption)
    where new.created_by is not null;
  end if;
  return new;
end $$;
create trigger posts_alerts after insert or update of status on socialsplus.posts for each row execute function socialsplus.post_alerts();

/** One summary alert after a spreadsheet import (instead of one per post). */
create or replace function socialsplus.notify_import(p_batch uuid)
returns void language plpgsql security definer set search_path = socialsplus, pg_temp as $$
declare ws uuid; n int; pend int; who text;
begin
  select workspace_id, count(*), count(*) filter (where status = 'pending') into ws, n, pend
  from socialsplus.posts where import_batch = p_batch and created_by = auth.uid() group by workspace_id;
  if ws is null then return; end if;
  select name into who from socialsplus.members where workspace_id = ws and user_id = auth.uid();
  if pend > 0 then
    perform socialsplus.notify_managers(ws, auth.uid(), 'import', null, coalesce(who, 'Someone') || ' imported ' || pend || ' posts for approval', 'Open Posts → Need approval to check them.');
  end if;
end $$;

/** Approve or send back many posts in one go (managers). Returns how many changed. */
create or replace function socialsplus.review_many(p_ids uuid[], p_ok boolean, p_note text default '')
returns int language plpgsql security definer set search_path = socialsplus, pg_temp as $$
declare p uuid; n int := 0;
begin
  foreach p in array p_ids loop
    if exists (select 1 from socialsplus.posts where id = p and status = 'pending') then
      perform socialsplus.review_post(p, p_ok, p_note);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

grant execute on function socialsplus.notify_import(uuid), socialsplus.review_many(uuid[], boolean, text) to authenticated;
revoke execute on function socialsplus.notify_managers(uuid, uuid, text, uuid, text, text) from authenticated, anon, public;
