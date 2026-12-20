#!/bin/bash
# for 80 users: what row security shows in 6 tables must equal what the membership table says it should
Q="psql -h /tmp -p 5499 -U postgres -d load -q -t -A"
bad=0; n=0
for U in $($Q -c "select id from auth.users where email like 'user%' order by email limit 80"); do
  n=$((n+1))
  M="(select farm_id from public.farm_members where user_id='$U')"
  got=$($Q -c "set role authenticated; set request.jwt.claim.sub='$U'; set request.jwt.claim.role='authenticated'; select (select count(*) from public.crops), (select count(*) from public.tasks), (select count(*) from public.equipment_services), (select count(*) from public.farm_backups), (select count(*) from public.farm_workers), (select count(*) from public.financial_records)" | tail -1)
  want=$($Q -c "select (select count(*) from public.crops where farm_id in $M), (select count(*) from public.tasks where farm_id in $M), (select count(*) from public.equipment_services where farm_id in $M), (select count(*) from public.farm_backups where farm_id in $M), (select count(*) from public.farm_workers where farm_id in $M), (select count(*) from public.financial_records where farm_id in $M)")
  [ "$got" = "$want" ] || { bad=$((bad+1)); echo "DIFF $U got=$got want=$want"; }
done
echo "$n users x 6 tables checked, $bad differences"
