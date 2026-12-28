#!/bin/bash
# Puts the copy from 2-export.sh into the new database, then compares the row count of every table.
# Usage: sudo bash 3-import.sh <old project address>     e.g. https://abcd.supabase.co
set -euo pipefail
OLD=${1:?old project address, e.g. https://abcd.supabase.co}; OLD=${OLD%/}
DIR=${AAP_BASE:-/opt}/aap; IN=${AAP_IN:-$DIR/old}; cd "$DIR"
NEW=$(grep '^SUPABASE_PUBLIC_URL=' .env | cut -d= -f2-)
db() { docker exec -i supabase-db "$@"; }
q() { db psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -Xq "$@"; }
[ -s "$IN/count.old" ] || { echo "ยังไม่มีข้อมูลจาก 2-export.sh"; exit 1; }
[ "$(echo "select count(*) from pg_tables where schemaname='public'" | q -At)" = 0 ] || { echo "ฐานข้อมูลใหม่มีตารางอยู่แล้ว หยุดไว้ก่อน ไม่เขียนทับ"; exit 1; }

echo "1/4 ตารางและข้อมูล"
q < "$IN/before.sql"
# The dump recreates the public schema's objects, not the schema itself.
db bash -c 'cat > /tmp/public.dump' < "$IN/public.dump"
db bash -c "pg_restore -l /tmp/public.dump | grep -vE ' (SCHEMA|COMMENT) - (public|SCHEMA public) | DEFAULT ACL .* supabase_admin$' > /tmp/public.list"
q <<'S'
set role postgres;
S
db pg_restore -U postgres -d postgres --no-owner --exit-on-error --single-transaction --section=pre-data -L /tmp/public.list /tmp/public.dump
echo "2/4 บัญชีผู้ใช้ (รหัสผ่านเดิมใช้ได้)"
# Sign-in rows first: other tables point at them. Triggers are off so new accounts do not create second profiles.
for f in "$IN"/*.cols; do t=$(basename "$f" .cols)
  want=$(cat "$IN/$t.cols")
  have=$(echo "select string_agg(quote_ident(column_name), ',') from information_schema.columns where table_schema||'.'||table_name='$t' and is_generated='NEVER'" | q -At)
  use=$(comm -12 <(tr , '\n' <<<"$want" | sort) <(tr , '\n' <<<"$have" | sort) | paste -sd,)
  {
    echo "set session_replication_role=replica; create temp table t as select * from $t with no data; alter table t add column if not exists _x int;"
    # A column only the old side has is read into a throw-away text column.
    for c in ${want//,/ }; do [[ ",$use," == *",$c,"* ]] || echo "alter table t add column $c text;"; done
    echo "copy t ($want) from stdin;"; cat "$IN/$t.tsv"; echo '\.'
    echo "insert into $t ($use) select $use from t on conflict do nothing;"
  } | q
done
db pg_restore -U supabase_admin -d postgres --no-owner --disable-triggers --exit-on-error --single-transaction --section=data -L /tmp/public.list /tmp/public.dump
db pg_restore -U postgres -d postgres --no-owner --exit-on-error --single-transaction --section=post-data -L /tmp/public.list /tmp/public.dump
q < "$IN/after.sql"
echo "3/4 เปลี่ยนที่อยู่รูปจากเครื่องเก่าเป็นเครื่องใหม่"
q -v old="$OLD/storage/" -v new="$NEW/storage/" <<'S'
select set_config('aap.old', :'old', false), set_config('aap.new', :'new', false) \g /dev/null
set session_replication_role = replica;
do $$ declare r record; o text := current_setting('aap.old'); n text := current_setting('aap.new'); begin
  for r in select c.table_name t, c.column_name col, format_type(a.atttypid, a.atttypmod) ty from information_schema.columns c
    join pg_class k on k.relname=c.table_name and k.relnamespace='public'::regnamespace and k.relkind='r'
    join pg_attribute a on a.attrelid=k.oid and a.attname=c.column_name
    where c.table_schema='public' and c.is_generated='NEVER' and c.data_type in ('text','character varying','json','jsonb','ARRAY') and (c.data_type<>'ARRAY' or c.udt_name in ('_text','_varchar')) loop
    execute format('update public.%I set %I = replace(%I::text, $1, $2)::%s where strpos(%I::text, $1) > 0', r.t, r.col, r.col, r.ty, r.col) using o, n;
  end loop; end $$;
notify pgrst, 'reload schema';
analyze;
S
echo "4/4 เทียบจำนวนแถว"
q -At < "$IN/count.sql" > "$IN/count.new"
if diff "$IN/count.old" "$IN/count.new"; then echo "ตรงกันทุกตาราง ($(wc -l < "$IN/count.new") ตาราง)"; else echo "จำนวนไม่ตรงตามรายการด้านบน อย่าเพิ่งสลับเว็บ"; exit 1; fi
