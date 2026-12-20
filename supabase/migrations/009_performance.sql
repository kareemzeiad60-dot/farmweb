-- 009 - Speed for big farms. Run after 001-008. Safe to run more than once.
--
-- Measured on 4 million rows (see README, "Load test"): loading a farm of 220,000 records took 210 seconds.
-- Two causes, both fixed here without changing who can see or change what:
--   1. Row security called is_farm_member(farm_id) once per row (and the list of a person's farms read EVERY farm in the
--      database and called it on each). Read policies now ask "is this farm one of mine?"
--      against the list returned by my_farm_ids(), which Postgres works out once per query.
--   2. The app reads a farm in pages ordered by (created_at desc, id) but the index lacked id, so every page sorted all
--      the farm's rows. The index now matches the order.
-- Writing is unchanged: insert, update and delete policies keep their checks.
--
-- Creating an index locks writes to its table while it is built. On a big live database build them one at a time
-- with `create index concurrently` instead (the statement is the one in the loop below).

create or replace function public.my_farm_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select farm_id from public.farm_members where user_id = (select auth.uid());
$$;
revoke all on function public.my_farm_ids() from public, anon;
grant execute on function public.my_farm_ids() to authenticated, service_role;

-- Every read policy that was "is_farm_member(farm_id)"
do $$
declare
  p record;
begin
  for p in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public' and cmd = 'SELECT' and qual = 'is_farm_member(farm_id)'
  loop
    execute format('alter policy %I on %I.%I using (farm_id in (select public.my_farm_ids()))', p.policyname, p.schemaname, p.tablename);
  end loop;
end $$;

-- The list of my farms, and the members of a farm
alter policy "Farm members can view their farms" on public.farms using (id in (select public.my_farm_ids()));
alter policy "Farm members can view membership" on public.farm_members
  using (user_id = (select auth.uid()) or farm_id in (select public.my_farm_ids()));

-- An index in the order the app reads each table: newest first, then id
do $$
declare
  t record;
begin
  for t in
    select tablename, indexname from pg_indexes
    where schemaname = 'public' and indexname like '%\_farm\_created\_idx'
      and tablename not in ('farm_backups', 'farm_payments')
  loop
    execute format('create index if not exists %I on public.%I (farm_id, created_at desc, id)', replace(t.indexname, '_farm_created_idx', '_farm_created_id_idx'), t.tablename);
    execute format('drop index if exists public.%I', t.indexname);
  end loop;
end $$;
