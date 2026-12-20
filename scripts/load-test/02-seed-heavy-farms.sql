\timing off
\set ON_ERROR_STOP on
-- 30 heavy farms (60,000 records each) and one mega farm (250,000 records)
create temp table heavy as select id, row_number() over (order by id) rn from public.farms where name like 'Farm 1%' order by id limit 31;
create temp table mega as select id from heavy where rn = 1;
create temp table big as select id, case when rn = 1 then 5 else 1 end weight from heavy;
insert into public.financial_records (farm_id, type, category, date, amount) select b.id, (array['Income','Expense'])[1 + (g % 2)], 'Category ' || (g % 20), date '2024-01-01' + (g % 1000), (g * 37) % 9000 from big b, generate_series(1, 25000) g where g <= 25000 * b.weight;
insert into public.tasks (farm_id, title, status) select b.id, 'Task ' || g, (array['Not started','In progress','Complete'])[1 + (g % 3)] from big b, generate_series(1, 12000) g where g <= 12000 * b.weight;
insert into public.animals (farm_id, name, tag, type, health) select b.id, 'Animal ' || g, 'T' || g, 'Cattle', 'Healthy' from big b, generate_series(1, 10000) g where g <= 10000 * b.weight;
insert into public.crops (farm_id, name, type, status, planted_date) select b.id, 'Crop ' || g, 'Vegetable', 'Growing', date '2025-01-01' + (g % 300) from big b, generate_series(1, 8000) g where g <= 8000 * b.weight;
insert into public.crop_fields (farm_id, name, size, unit) select b.id, 'Field ' || g, 1 + (g % 20), 'Acres' from big b, generate_series(1, 2000) g where g <= 2000 * b.weight;
insert into public.equipment (farm_id, name, category, status) select b.id, 'Machine ' || g, 'Tractor', 'Active' from big b, generate_series(1, 1000) g where g <= 1000 * b.weight;
insert into public.equipment_services (farm_id, equipment_id, service_type, status, service_date) select e.farm_id, e.id, 'Routine service', 'Completed', date '2026-01-01' + (random() * 300)::int from public.equipment e, generate_series(1, 3) where e.farm_id in (select id from big);
insert into public.farm_workers (farm_id, name) select b.id, 'Worker ' || g from big b, generate_series(1, 1500) g where g <= 1500 * b.weight;
-- payments and cloud backups (the trigger keeps only the newest 10 per farm)
insert into public.farm_payments (farm_id, user_id, period, amount_cents, status, paid_at) select f.id, f.created_by, (array['monthly','yearly'])[1 + (g % 2)], 19900, 'paid', now() - (g || ' days')::interval from (select * from public.farms limit 5000) f, generate_series(1, 4) g;
insert into public.farm_backups (farm_id, reason, total, digest, payload)
  select f.id, 'auto', 100, 'd' || g, jsonb_build_object('format','fieldwise-workspace','version',1,'records', jsonb_build_object('crops', (select jsonb_agg(jsonb_build_object('id', gen_random_uuid(), 'name', 'Crop ' || x, 'status', 'Growing')) from generate_series(1, 300) x)))
  from (select * from public.farms limit 400) f, generate_series(1, 14) g;
analyze;
select pg_size_pretty(pg_database_size('load')) size;
select 'rows' k, to_char(sum(n_live_tup), 'FM999,999,999') v from pg_stat_user_tables
union all select 'mega farm records', to_char((select count(*) from public.financial_records where farm_id=(select id from mega)) + (select count(*) from public.tasks where farm_id=(select id from mega)) + (select count(*) from public.animals where farm_id=(select id from mega)) + (select count(*) from public.crops where farm_id=(select id from mega)) + (select count(*) from public.farm_workers where farm_id=(select id from mega)), 'FM999,999,999')
union all select 'backups kept per farm (max)', (select max(c)::text from (select count(*) c from public.farm_backups group by farm_id) x);
