-- 006 - Cloud backups: copies of a farm's records kept in the database.
-- Run after 001-005. Safe to run more than once.
-- Until this is run the app still works; choosing "browser and cloud" on the Backups page then says
-- that this file is missing.
--
-- Each row is one full copy (the same JSON as "Download a backup") of one farm.
-- Who can do what: any member reads, people who can edit the farm save, owners and managers delete.
-- The newest 10 copies of each farm are kept; older ones are removed when a new one is saved.

create table if not exists public.farm_backups (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.farms (id) on delete cascade,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  reason text not null check (reason in ('auto', 'opening', 'manual', 'before-restore')),
  total integer not null default 0 check (total >= 0),
  digest text not null default '',
  payload jsonb not null check (jsonb_typeof(payload) = 'object')
);
create index if not exists farm_backups_farm_created_idx on public.farm_backups (farm_id, created_at desc);

alter table public.farm_backups enable row level security;
revoke all on public.farm_backups from anon, public;
grant select, insert, delete on public.farm_backups to authenticated;

drop policy if exists "Farm members can view backups" on public.farm_backups;
create policy "Farm members can view backups"
  on public.farm_backups for select to authenticated
  using (public.is_farm_member(farm_id));

drop policy if exists "Farm editors can save backups" on public.farm_backups;
create policy "Farm editors can save backups"
  on public.farm_backups for insert to authenticated
  with check (public.can_write_farm(farm_id) and created_by is not distinct from (select auth.uid()));

drop policy if exists "Farm managers can delete backups" on public.farm_backups;
create policy "Farm managers can delete backups"
  on public.farm_backups for delete to authenticated
  using (public.is_farm_manager(farm_id));

-- Keep the newest 10 copies per farm. It runs with the table owner's rights so that a worker, who may
-- save a copy but not delete one, still triggers the clean-up.
create or replace function public.prune_farm_backups()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from public.farm_backups
  where farm_id = new.farm_id
    and id not in (
      select id from public.farm_backups
      where farm_id = new.farm_id
      order by created_at desc, id desc
      limit 10
    );
  return null;
end;
$$;
revoke all on function public.prune_farm_backups() from public, anon, authenticated;

drop trigger if exists prune_farm_backups on public.farm_backups;
create trigger prune_farm_backups after insert on public.farm_backups
  for each row execute function public.prune_farm_backups();
