-- Stage 3: AI caption writer. Brand voice per workspace, a monthly limit, and a usage log.
alter table socialsplus.workspaces add column if not exists brand_voice text not null default '' check (length(brand_voice) <= 1500);
alter table socialsplus.workspaces add column if not exists ai_monthly_limit int not null default 300 check (ai_monthly_limit >= 0);

-- Only the server (or SQL) may change the AI limit; managers can still edit everything else.
create or replace function socialsplus.ws_guard() returns trigger language plpgsql as $$
begin
  if new.ai_monthly_limit is distinct from old.ai_monthly_limit and current_user in ('authenticated', 'anon') then
    new.ai_monthly_limit := old.ai_monthly_limit;
  end if;
  return new;
end $$;
drop trigger if exists ws_guard on socialsplus.workspaces;
create trigger ws_guard before update on socialsplus.workspaces for each row execute function socialsplus.ws_guard();

create table if not exists socialsplus.ai_usage (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references socialsplus.workspaces(id) on delete cascade,
  user_id uuid,
  kind text not null,
  model text,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists ai_usage_ws on socialsplus.ai_usage (workspace_id, created_at);
alter table socialsplus.ai_usage enable row level security;
drop policy if exists ai_read on socialsplus.ai_usage;
create policy ai_read on socialsplus.ai_usage for select using (socialsplus.is_member(workspace_id));
grant select on socialsplus.ai_usage to authenticated;
revoke insert, update, delete on socialsplus.ai_usage from authenticated, anon;
grant all on socialsplus.ai_usage to service_role;

-- How many AI requests this workspace made this month (in its own time zone).
create or replace function socialsplus.ai_used(ws uuid) returns int language sql stable security definer set search_path = socialsplus, public as $$
  select count(*)::int from socialsplus.ai_usage u join socialsplus.workspaces w on w.id = u.workspace_id
  where u.workspace_id = ws and (socialsplus.is_member(ws) or coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'role', '') = 'service_role')
    and u.created_at >= (date_trunc('month', now() at time zone w.timezone) at time zone w.timezone);
$$;
grant execute on function socialsplus.ai_used(uuid) to authenticated;
