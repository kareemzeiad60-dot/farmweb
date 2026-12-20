create or replace function public.bench_keyset(tbl text, farm uuid, page int default 1000) returns table(row_count int, pages int, slowest_page_ms numeric)
language plpgsql as $$
declare last_c timestamptz; last_id uuid; n int; t0 timestamptz; ms numeric; slow numeric := 0; total int := 0; p int := 0; begin
  loop
    t0 := clock_timestamp();
    execute format('select count(*), (array_agg(created_at order by created_at desc, id asc))[greatest(count(*),1)], (array_agg(id order by created_at desc, id asc))[greatest(count(*),1)] from (select * from public.%I where farm_id = $1 and ($2::timestamptz is null or created_at < $2 or (created_at = $2 and id > $3)) order by created_at desc, id asc limit $4) s', tbl)
      into n, last_c, last_id using farm, last_c, last_id, page;
    ms := extract(milliseconds from clock_timestamp() - t0); if ms > slow then slow := ms; end if;
    total := total + n; p := p + 1; exit when n < page;
  end loop;
  row_count := total; pages := p; slowest_page_ms := round(slow, 1); return next;
end $$;
