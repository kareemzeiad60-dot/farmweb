# Load test kit

Fake users, farms and records to see how Fieldwise behaves when it is big. **Run it only against a scratch PostgreSQL
you can throw away, never against your real Supabase project**: it creates thousands of users and millions of rows.

Results and what they led to are in the main README, section *Load test*.

## Database (PostgreSQL 15+ with `psql` and `pgbench`)

```
createdb load
psql -d load -f 00-supabase-shim.sql                 # roles and an auth schema like Supabase's
for f in ../../supabase/migrations/00*.sql; do psql -d load -v ON_ERROR_STOP=1 -f $f; done
psql -d load -f 01-seed-users-and-farms.sql          # 5,000 users, their farms, memberships, ~2 million records (30 s)
psql -d load -f 02-seed-heavy-farms.sql              # 30 heavy farms, payments, cloud backups -> ~4 million rows, ~1 GB
psql -d load -f 03-bench-functions.sql               # grows one farm to ~280,000 records and adds bench_load()
psql -d load -f 04-bench-keyset.sql                  # bench_keyset() for comparing paging styles
pgbench -n -c 50 -j 1 -T 20 -f open_farm.pgb load    # 50 people opening their farm at once (needs bench_users, see below)
./check-visibility.sh                                # row security shows exactly what membership says (80 users, 6 tables)
```

`open_farm.pgb` needs `create table bench_users as select row_number() over (order by email)::int n, id from auth.users;`
and a unique index on `n`. `check-visibility.sh` and the timing loops expect `psql` to reach the database as `postgres`
(edit the `Q=` line otherwise). To time one farm yourself, as a person would see it:

```
psql -d load -c "set role authenticated; set request.jwt.claim.sub='<user id>'; set request.jwt.claim.role='authenticated'; select * from public.bench_load('financial_records', '<farm id>')"
```

## Browser

`browser_load.py` (Playwright for Python) fills the free plan's browser storage with 1,000 to 40,000 records and times
the list, search, Excel export and backup copy, finds how many records fit, and then tries 220,000 records in memory
(a paid farm). Serve the app with `src/config/supabase-config.js` replaced by `window.FIELDWISE_SUPABASE_CONFIG = {};`
(local mode) on `http://localhost:8124`.
