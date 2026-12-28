-- Sends a copy of everything to the new database on Cloudflare. It only reads here; nothing in this database is changed.
-- The activity log goes over for the last 30 days only; all of it stays here.
-- $URL and $CODE are filled in when this is handed over (running it again is safe until the copy is finished). Paste into Supabase → SQL Editor → Run.
create extension if not exists http with schema extensions;
set statement_timeout = '10min';
set search_path = public, extensions;
set timezone = 'UTC';
do $do$
declare
  t record; c record; counts jsonb := '[]'; k int; big bigint; total bigint;
  base text := '$URL/import/rows'; head http_header[] := array[http_header('Authorization', 'Bearer $CODE')]; r http_response;
begin
  perform http_set_curlopt('CURLOPT_TIMEOUT_MS', '60000');
  select sum(pg_table_size(relid)) into big from pg_stat_user_tables where schemaname = 'public' and relname not in ('audit_logs') and relname !~ '_backup_';
  if big > 250000000 then raise exception 'ข้อมูลใหญ่เกินที่ตั้งไว้: % (ยังไม่ได้ส่งอะไร)', pg_size_pretty(big); end if;
  for t in select 0 o, '_users' name, $q$select u.id, u.email, left(u.encrypted_password, 29) salt, encode(sha256(convert_to(u.encrypted_password, 'UTF8')), 'hex') pw, coalesce(u.raw_user_meta_data, '{}') meta, u.created_at
                  from auth.users u where u.email is not null and u.encrypted_password like '$2%'$q$ q
           union all select 0, '_seq', $q$select sequencename name, last_value n from pg_sequences where schemaname = 'public' and last_value is not null$q$
           union all select 1, tablename, format('select * from public.%I', tablename) || case when tablename = 'audit_logs' then ' where created_at > now() - interval ''30 days''' else '' end from pg_tables where schemaname = 'public' and tablename !~ '_backup_' and tablename <> all ('{$SKIP}'::text[]) order by 1, 2 loop
    k := 0; execute 'select count(*) from (' || t.q || ') x' into total;
    for c in execute 'select n, jsonb_agg(r) body from (select r, sum(octet_length(r::text)) over (order by i) / 900000 n from (select to_jsonb(x) r, row_number() over () i from (' || t.q || ') x) y) z group by n order by n' loop
      r := http(('POST', base || '?t=' || t.name || '&n=' || k, head, 'application/json', c.body::text)::http_request);
      if r.status <> 200 then raise exception 'ส่ง % ไม่สำเร็จ (%): %', t.name, r.status, left(r.content, 200); end if;
      k := k + 1;
    end loop;
    counts := counts || jsonb_build_object('t', t.name, 'n', total, 'chunks', k);
  end loop;
  r := http(('POST', base || '?t=_count&n=0', head, 'application/json', counts::text)::http_request);
  if r.status <> 200 then raise exception 'ส่งไม่สำเร็จ (%): %', r.status, left(r.content, 200); end if;
end $do$;
select 'ส่งข้อมูลครบแล้ว' as result;
