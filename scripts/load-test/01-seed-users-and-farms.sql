\timing on
\set ON_ERROR_STOP on
-- 5,000 users, one farm each, two extra members per farm
insert into auth.users (id, email) select gen_random_uuid(), 'user' || g || '@load.test' from generate_series(1, 5000) g;
insert into public.farms (name, created_by)
  select 'Farm ' || rn, id from (select id, row_number() over (order by email) rn from auth.users) u;
insert into public.farm_members (farm_id, user_id, role)
  select f.id, f.created_by, 'owner' from public.farms f on conflict do nothing;
with numbered as (select id, row_number() over (order by id) rn from auth.users), farms_n as (select id, row_number() over (order by id) rn from public.farms)
insert into public.farm_members (farm_id, user_id, role)
  select f.id, u.id, (array['manager','worker','viewer'])[1 + (k % 3)]
  from farms_n f join generate_series(1, 2) k on true
  join numbered u on u.rn = ((f.rn + k * 977) % 5000) + 1
  on conflict do nothing;
select (select count(*) from auth.users) users, (select count(*) from public.farms) farms, (select count(*) from public.farm_members) members;

-- about 200 records per farm
insert into public.crop_fields (farm_id, name, size, unit) select f.id, 'Field ' || g, 1 + (g % 20), 'Acres' from public.farms f, generate_series(1, 10) g;
insert into public.crops (farm_id, name, type, status, planted_date) select f.id, 'Crop ' || g, 'Vegetable', 'Growing', date '2026-01-01' + (g % 300) from public.farms f, generate_series(1, 30) g;
insert into public.animals (farm_id, name, tag, type, health) select f.id, 'Animal ' || g, 'T' || g, 'Cattle', 'Healthy' from public.farms f, generate_series(1, 40) g;
insert into public.tasks (farm_id, title, status) select f.id, 'Task ' || g, (array['Not started','In progress','Complete'])[1 + (g % 3)] from public.farms f, generate_series(1, 40) g;
insert into public.financial_records (farm_id, type, category, date, amount) select f.id, (array['Income','Expense'])[1 + (g % 2)], 'Category ' || (g % 8), date '2025-01-01' + (g % 700), (g * 37) % 5000 from public.farms f, generate_series(1, 60) g;
insert into public.equipment (farm_id, name, category, status) select f.id, 'Machine ' || g, 'Tractor', 'Active' from public.farms f, generate_series(1, 5) g;
insert into public.equipment_services (farm_id, equipment_id, service_type, status, service_date) select e.farm_id, e.id, 'Routine service', 'Completed', date '2026-01-01' + (random() * 300)::int from public.equipment e, generate_series(1, 2);
insert into public.farm_workers (farm_id, name) select f.id, 'Worker ' || g from public.farms f, generate_series(1, 6) g;
insert into public.planting_seasons (farm_id, name, start_date, end_date) select f.id, 'Season ' || g, date '2026-01-01' + g * 60, date '2026-02-20' + g * 60 from public.farms f, generate_series(1, 4) g;
select pg_size_pretty(pg_database_size('load')) size, (select sum(n_live_tup) from pg_stat_user_tables) approx_rows;
