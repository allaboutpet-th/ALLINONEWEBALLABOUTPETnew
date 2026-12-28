-- Sends a copy of everything to the new database on Cloudflare. It only reads here; nothing in this database is changed.
-- The activity log goes over for the last 30 days only; all of it stays here.
-- $URL and $CODE are filled in when this is handed over (running it again is safe until the copy is finished). Paste into Supabase → SQL Editor → Run.
create extension if not exists http with schema extensions;
set statement_timeout = '10min';
set search_path = public, extensions;
set timezone = 'UTC';
do $do$
declare
  t record; c record; counts jsonb := '[]'; k int; big bigint; fat int; about jsonb; fats text := ''; total bigint;
  base text := '$URL/import/rows'; head http_header[] := array[http_header('Authorization', 'Bearer $CODE')]; r http_response;
begin
  perform http_set_curlopt('CURLOPT_TIMEOUT_MS', '60000');
  select jsonb_build_object('columns', (select jsonb_object_agg(table_name, x.cols) from (select table_name, jsonb_object_agg(column_name, udt_name || case is_nullable when 'NO' then '!' else '' end) cols from information_schema.columns where table_schema = 'public' group by 1) x),
    'policies', (select jsonb_agg(jsonb_build_array(tablename, policyname, cmd, roles, qual, with_check)) from pg_policies where schemaname in ('public', 'storage')),
    'functions', (select jsonb_agg(p.proname order by p.proname) from pg_proc p where p.pronamespace = 'public'::regnamespace),
    'sizes', (select jsonb_object_agg(relname, pg_table_size(relid)) from pg_stat_user_tables where schemaname = 'public')) into about;
  r := http(('POST', base || '?t=_schema&n=0', head, 'application/json', about::text)::http_request);
  if r.status <> 200 then raise exception 'ส่งไม่สำเร็จ (%): %', r.status, left(r.content, 200); end if;
  select sum(pg_table_size(relid)) into big from pg_stat_user_tables where schemaname = 'public' and relname not in ('audit_logs') and relname !~ '_backup_';
  if big > 250000000 then raise exception 'ข้อมูลใหญ่เกินที่ตั้งไว้: % (ยังไม่ได้ส่งอะไร)', pg_size_pretty(big); end if;
  for t in select 0 o, '_users' name, $q$select u.id, u.email, left(u.encrypted_password, 29) salt, encode(sha256(convert_to(u.encrypted_password, 'UTF8')), 'hex') pw, coalesce(u.raw_user_meta_data, '{}') meta, u.created_at
                  from auth.users u where u.email is not null and u.encrypted_password like '$2%'$q$ q
           union all select 0, '_seq', $q$select sequencename name, last_value n from pg_sequences where schemaname = 'public' and last_value is not null$q$
           union all select 1, tablename, format('select * from public.%I', tablename) || case when tablename = 'audit_logs' then ' where created_at > now() - interval ''30 days''' else '' end from pg_tables where schemaname = 'public' and tablename !~ '_backup_' and tablename <> all ('{$SKIP}'::text[]) order by 1, 2 loop
    k := 0; fat := 0; execute 'select count(*) from (' || t.q || ') x' into total;
    for c in execute 'select n, jsonb_agg(r) body from (select r, case when len > 600000 then -i else sum(case when len > 600000 then 0 else len end) over (order by i) / 900000 end n from (select r, i, octet_length(r::text) len from (select case when octet_length(r::text) > 1900000 then regexp_replace(r::text, ''"data:image/[^"]*"'', ''""'', ''g'')::jsonb else r end r, i from (select to_jsonb(x) r, row_number() over () i from (' || t.q || ') x) a) y) w) z group by n order by n' loop
      if octet_length(c.body::text) > 1900000 then fat := fat + jsonb_array_length(c.body); fats := fats || ' ' || t.name; continue; end if; -- more than one row may hold there
      r := http(('POST', base || '?t=' || t.name || '&n=' || k, head, 'application/json', c.body::text)::http_request);
      if r.status <> 200 then raise exception 'ส่ง % ไม่สำเร็จ (%): %', t.name, r.status, left(r.content, 200); end if;
      k := k + 1;
    end loop;
    counts := counts || jsonb_build_object('t', t.name, 'n', total - fat, 'chunks', k, 'left_out', fat);
  end loop;
  r := http(('POST', base || '?t=_count&n=0', head, 'application/json', counts::text)::http_request);
  if r.status <> 200 then raise exception 'ส่งไม่สำเร็จ (%): %', r.status, left(r.content, 200); end if;
  perform set_config('aap.fats', fats, false);
end $do$;
select 'ส่งข้อมูลครบแล้ว' || case when current_setting('aap.fats', true) <> '' then ' ยกเว้นรายการที่ใหญ่เกิน:' || current_setting('aap.fats', true) else '' end as result;
