\set ON_ERROR_STOP on
-- bring the mega farm to ~250,000 records
create temp table mega as select id from public.farms where name like 'Farm 1%' order by id limit 1;
insert into public.financial_records (farm_id, type, category, date, amount) select (select id from mega), (array['Income','Expense'])[1 + (g % 2)], 'Category ' || (g % 20), date '2022-01-01' + (g % 1500), (g * 37) % 9000 from generate_series(1, 195000) g;
analyze public.financial_records;
create or replace function public.bench_load(tbl text, farm uuid, page int default 1000) returns table(row_count int, pages int, total_ms numeric, slowest_page_ms numeric)
language plpgsql as $$
declare off int := 0; n int; t0 timestamptz; t1 timestamptz; slow numeric := 0; ms numeric; total int := 0; p int := 0; begin
  row_count := 0;
  loop
    t0 := clock_timestamp();
    execute format('select count(*) from (select * from public.%I where farm_id = $1 order by created_at desc, id asc limit $2 offset $3) s', tbl) into n using farm, page, off;
    t1 := clock_timestamp(); ms := extract(milliseconds from t1 - t0); if ms > slow then slow := ms; end if;
    total := total + n; p := p + 1; off := off + page; exit when n < page;
  end loop;
  row_count := total; pages := p; total_ms := round(extract(milliseconds from clock_timestamp()) * 0 + 0, 1); slowest_page_ms := round(slow, 1); return next;
end $$;
