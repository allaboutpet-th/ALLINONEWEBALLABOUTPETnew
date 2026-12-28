#!/bin/bash
# Copies everything out of the old Supabase project into /opt/aap/old (reads only, changes nothing there).
# Usage: sudo bash 2-export.sh     (asks for the old database's connection string: Supabase → Connect → Session pooler)
set -euo pipefail
DIR=${AAP_BASE:-/opt}/aap; OUT=${AAP_OUT:-$DIR/old}
if [ -z "${OLD_DB_URL:-}" ]; then read -rsp "วาง connection string ของฐานข้อมูลเก่า (จะไม่แสดงบนจอ): " OLD_DB_URL; echo; fi
export OLD_DB_URL; umask 077; mkdir -p "$OUT"
in_db() { docker exec -i -e OLD_DB_URL supabase-db bash -c "$1"; }
q() { in_db 'psql "$OLD_DB_URL" -v ON_ERROR_STOP=1 -XAtq' ; }

echo "select 1" | q >/dev/null || { echo "ต่อฐานข้อมูลเก่าไม่ได้"; exit 1; }
echo "1/4 ตารางและข้อมูล"
in_db 'pg_dump "$OLD_DB_URL" --schema=public --no-owner -Fc' > "$OUT/public.dump"
echo "2/4 บัญชีผู้ใช้"
# Columns by name: the two sides can be on different versions of the sign-in service.
for t in auth.users auth.identities storage.buckets ${AAP_EXTRA:-}; do
  cols=$(echo "select string_agg(quote_ident(column_name), ',' order by ordinal_position) from information_schema.columns where table_schema||'.'||table_name='$t' and is_generated='NEVER'" | q)
  echo "$cols" > "$OUT/$t.cols"
  echo "copy (select $cols from $t) to stdout" | q > "$OUT/$t.tsv"
done
echo "3/4 สิทธิ์และตัวเชื่อมนอกตารางหลัก"
{
  echo "select 'create extension if not exists '||quote_ident(e.extname)||' with schema '||quote_ident(n.nspname)||';' from pg_extension e join pg_namespace n on n.oid=e.extnamespace where n.nspname in ('public','extensions')" | q
} > "$OUT/before.sql"
{
  echo "select pg_get_triggerdef(t.oid)||';' from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace join pg_proc p on p.oid=t.tgfoid join pg_namespace pn on pn.oid=p.pronamespace where not t.tgisinternal and n.nspname in ('auth','storage') and pn.nspname='public'" | q
  echo "select format('create policy %I on %I.%I as %s for %s to %s%s%s;', policyname, schemaname, tablename, permissive, cmd, (select string_agg(quote_ident(r), ',') from unnest(roles) r), ' using ('||qual||')', ' with check ('||with_check||')') from (select policyname, schemaname, tablename, permissive, cmd, roles, qual, with_check from pg_policies where schemaname='storage') p where qual is not null and with_check is not null
        union all select format('create policy %I on %I.%I as %s for %s to %s using (%s);', policyname, schemaname, tablename, permissive, cmd, (select string_agg(quote_ident(r), ',') from unnest(roles) r), qual) from pg_policies where schemaname='storage' and with_check is null
        union all select format('create policy %I on %I.%I as %s for %s to %s with check (%s);', policyname, schemaname, tablename, permissive, cmd, (select string_agg(quote_ident(r), ',') from unnest(roles) r), with_check) from pg_policies where schemaname='storage' and qual is null" | q
  echo "select format('alter publication supabase_realtime add table %I.%I;', schemaname, tablename) from pg_publication_tables where pubname='supabase_realtime' and schemaname='public'" | q
} > "$OUT/after.sql"
echo "select bucket_id||E'\t'||name||E'\t'||coalesce(metadata->>'mimetype','application/octet-stream') from storage.objects order by 1" | q > "$OUT/files.tsv"
echo "4/4 นับแถวไว้เทียบ"
echo "select format('select %L, count(*) from %I.%I;', schemaname||'.'||tablename, schemaname, tablename) from pg_tables where schemaname='public' or schemaname||'.'||tablename in ('auth.users','auth.identities') order by 1" | q > "$OUT/count.sql"
q < "$OUT/count.sql" > "$OUT/count.old"
echo "เสร็จ: $(wc -l < "$OUT/count.old") ตาราง, $(awk -F'|' '{s+=$2} END{print s}' "$OUT/count.old") แถว, $(wc -l < "$OUT/files.tsv") ไฟล์รูป"
if echo "select 1 from pg_extension where extname='pg_cron'" | q | grep -q 1; then
  echo "select jobname, schedule, command from cron.job" | q > "$OUT/cron-jobs.txt" || true
  echo "มีงานตั้งเวลาในฐานข้อมูลเก่า ดู $OUT/cron-jobs.txt"
fi
