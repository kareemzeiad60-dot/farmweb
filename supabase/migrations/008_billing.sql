-- 008 - Billing: paid periods, the payments table and the function the payment webhook calls.
-- Run after 001-007. Safe to run more than once.
--
-- A farm is paid while farms.plan = 'pro' and plan_expires_at is in the future. A 'pro' farm with no
-- plan_expires_at (set by hand in the SQL editor) never ends. Paying adds one month or one year, counted from
-- the later of now and the current end date. When the end date passes the farm is free again: the app keeps
-- working in the browser, and the records it last saved are still in the account.
--
-- People using the app can not change plan, plan_expires_at or any payment. Payments are written only by the
-- Edge Functions (service role): create-checkout starts one, paymob-webhook marks it paid.

alter table public.farms add column if not exists plan_expires_at timestamptz;

create table if not exists public.farm_payments (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.farms (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  period text not null check (period in ('monthly', 'yearly')),
  amount_cents integer not null check (amount_cents > 0),
  currency text not null default 'EGP',
  provider text not null default 'paymob',
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed')),
  provider_txn_id text,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index if not exists farm_payments_farm_created_idx on public.farm_payments (farm_id, created_at desc);
create unique index if not exists farm_payments_txn_idx on public.farm_payments (provider, provider_txn_id) where provider_txn_id is not null;

alter table public.farm_payments enable row level security;
revoke all on public.farm_payments from anon, authenticated, public;
grant select on public.farm_payments to authenticated;

drop policy if exists "Farm managers can view payments" on public.farm_payments;
create policy "Farm managers can view payments"
  on public.farm_payments for select to authenticated
  using (public.is_farm_manager(farm_id));

-- Is this farm on a paid plan right now?
create or replace function public.farm_has_paid_plan(p_farm uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.farms f
    where f.id = p_farm and f.plan = 'pro' and (f.plan_expires_at is null or f.plan_expires_at > now())
  );
$$;
revoke all on function public.farm_has_paid_plan(uuid) from public, anon;
grant execute on function public.farm_has_paid_plan(uuid) to authenticated, service_role;

-- Mark a payment paid and extend the farm. Safe to call again for the same payment: it does nothing the second time.
create or replace function public.apply_farm_payment(p_payment uuid, p_txn text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  pay public.farm_payments;
begin
  select * into pay from public.farm_payments where id = p_payment for update;
  if not found then
    raise exception 'Payment % not found', p_payment using errcode = 'P0002';
  end if;
  if pay.status = 'paid' then
    return;
  end if;

  update public.farm_payments set status = 'paid', paid_at = now(), provider_txn_id = p_txn where id = pay.id;
  update public.farms
     set plan = 'pro',
         plan_expires_at = greatest(coalesce(plan_expires_at, now()), now())
                           + case pay.period when 'yearly' then interval '1 year' else interval '1 month' end
   where id = pay.farm_id;
end;
$$;
revoke all on function public.apply_farm_payment(uuid, text) from public, anon, authenticated;
grant execute on function public.apply_farm_payment(uuid, text) to service_role;

-- The plan and its end date can only be changed from the SQL editor or with the service role.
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
      new.plan_expires_at := null;
    elsif new.plan is distinct from old.plan or new.plan_expires_at is distinct from old.plan_expires_at then
      raise exception 'The plan of a farm can not be changed from the app.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.protect_farm_plan() from public, anon, authenticated;

-- Cloud backups need a paid farm whose period has not ended.
do $$
begin
  if to_regclass('public.farm_backups') is not null then
    drop policy if exists "Farm editors can save backups" on public.farm_backups;
    create policy "Farm editors can save backups"
      on public.farm_backups for insert to authenticated
      with check (
        public.can_write_farm(farm_id)
        and created_by is not distinct from (select auth.uid())
        and public.farm_has_paid_plan(farm_id)
      );
  end if;
end $$;
