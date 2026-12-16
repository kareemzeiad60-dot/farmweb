-- 007 - Farm plans: where a farm's records are kept follows from its plan.
-- Run after 001-006. Safe to run more than once.
--
--   free: the records stay in the browser (the app does not save them to the account).
--   pro:  the app saves the records to the account, shares them with a team and can keep cloud backups.
--
-- EVERY EXISTING FARM BECOMES "free" when this is run. The app copies the records of such a farm from the
-- account to each browser once (nothing is deleted here), and from then on they are no longer synced.
-- To keep a farm in the cloud, run before or after:
--     update public.farms set plan = 'pro' where id = '<farm id>';
-- Run it in the SQL editor: people using the app can not change a plan themselves.
-- Until this file is run the app keeps every farm in the cloud, as before.

alter table public.farms add column if not exists plan text not null default 'free';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'farms_plan_check') then
    alter table public.farms add constraint farms_plan_check check (plan in ('free', 'pro'));
  end if;
end $$;

-- A plan can only be set from the SQL editor or with the service role, never through the app's API.
create or replace function public.protect_farm_plan()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if coalesce(auth.role(), '') in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      new.plan := 'free';
    elsif new.plan is distinct from old.plan then
      raise exception 'The plan of a farm can not be changed from the app.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.protect_farm_plan() from public, anon, authenticated;

drop trigger if exists protect_farm_plan on public.farms;
create trigger protect_farm_plan before insert or update on public.farms
  for each row execute function public.protect_farm_plan();

-- Cloud backups (migration 006) belong to the paid plan: saving one needs a farm on "pro".
do $$
begin
  if to_regclass('public.farm_backups') is not null then
    drop policy if exists "Farm editors can save backups" on public.farm_backups;
    create policy "Farm editors can save backups"
      on public.farm_backups for insert to authenticated
      with check (
        public.can_write_farm(farm_id)
        and created_by is not distinct from (select auth.uid())
        and exists (select 1 from public.farms f where f.id = farm_id and f.plan = 'pro')
      );
  end if;
end $$;
