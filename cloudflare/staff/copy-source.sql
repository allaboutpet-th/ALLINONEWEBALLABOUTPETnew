-- Lets the backup on Cloudflare read what changed here since last night. Run once in the main database's SQL Editor; safe to run again.
-- It changes no shop data: it adds one function, which answers only to the backup's own code, and a small private notebook of what was already sent.
-- $HASH is the SHA-256 of that code; the code itself exists only inside the Worker. To switch the copying off: drop function public.aap_copy; drop schema aap_backup cascade;
create schema if not exists aap_backup;
revoke all on schema aap_backup from public, anon, authenticated;
create table if not exists aap_backup.seen (t text, k text, h text not null, primary key (t, k));
create table if not exists aap_backup.todo (t text, k text, op text not null, batch bigint not null, h text, tries int not null default 0, primary key (t, k));
create index if not exists todo_batch on aap_backup.todo (batch);
create or replace view aap_backup._users as select u.id, u.email::text email, left(u.encrypted_password, 29) salt, encode(sha256(convert_to(u.encrypted_password, 'UTF8')), 'hex') pw, coalesce(u.raw_user_meta_data, '{}') meta, u.created_at
  from auth.users u where u.email is not null and u.encrypted_password like '$2%';
create or replace view aap_backup._seq as select sequencename::text name, last_value n from pg_sequences where schemaname = 'public' and last_value is not null;
do $do$ begin
  if to_regclass('public.audit_logs') is not null then execute 'create or replace view aap_backup.audit_logs as select * from public.audit_logs where created_at > now() - interval ''30 days'''; end if;
end $do$;

-- p_begin: the backup's tables, parents first, each as [name, key columns...]. Without it: tick off batch p_ack (or put it back, p_ok = false) and hand over the next one.
create or replace function public.aap_copy(p_code text, p_begin jsonb default null, p_fresh boolean default false, p_ack bigint default null, p_ok boolean default true, p_next boolean default true)
returns json language plpgsql security definer set search_path = '' set timezone = 'UTC' set statement_timeout = '120s' as $fn$
declare
  x jsonb; name text; rel text; ord int := 0; base bigint; b record; keys text; body text; counts jsonb := '{}'; n bigint;
begin
  if encode(sha256(convert_to(coalesce(p_code, ''), 'UTF8')), 'hex') <> '$HASH' then raise exception 'no'; end if;
  perform pg_advisory_xact_lock(7266231);
  if p_begin is not null then
    delete from aap_backup.todo where true;
    if p_fresh then delete from aap_backup.seen where true; end if;
    base := floor(extract(epoch from clock_timestamp()))::bigint * 100000;
    for x in select value from jsonb_array_elements(p_begin) loop
      ord := ord + 1; name := x ->> 0;
      rel := case when to_regclass(format('aap_backup.%I', name)) is not null and name not in ('seen', 'todo') then 'aap_backup' else 'public' end;
      if to_regclass(format('%I.%I', rel, name)) is null then continue; end if;
      rel := format('%I.%I', rel, name);
      select string_agg(format('%L, x.%I', c, c), ', ') into keys from jsonb_array_elements_text(x - 0) c;
      -- rows that are gone go first, children before parents; then new and changed rows, parents before children
      execute format($q$
        insert into aap_backup.todo (t, k, op, batch)
        select %1$L, k, op, $1 + case op when 'd' then (1000 - $2) * 40 else 45000 + $2 * 500 end + least(part, case op when 'd' then 39 else 499 end)
        from (select k, op, (case when len > 600000 then 200 + row_number() over (partition by op, len > 600000 order by k)
                else sum(len + 100) over (partition by op, len > 600000 order by k) / 900000 end)::int part
          from (select coalesce(n.k, s.k) k, case when n.k is null then 'd' else 'u' end op, coalesce(n.len, 0) len
            from (select jsonb_build_object(%2$s)::text k, md5(to_jsonb(x)::text) h, octet_length(to_jsonb(x)::text) len from %3$s x) n
            full join (select k, h from aap_backup.seen where t = %1$L) s on s.k = n.k where s.h is distinct from n.h) a) z$q$, name, keys, rel) using base, ord;
    end loop;
    select count(*) into n from aap_backup.todo;
    return json_build_object('begun', n);
  end if;
  if p_ack is not null and p_ok then
    delete from aap_backup.seen s using aap_backup.todo d where d.batch = p_ack and d.op = 'd' and s.t = d.t and s.k = d.k;
    insert into aap_backup.seen (t, k, h) select t, k, h from aap_backup.todo where batch = p_ack and op = 'u' and h is not null on conflict (t, k) do update set h = excluded.h;
    delete from aap_backup.todo where batch = p_ack;
  elsif p_ack is not null then -- something it needs may still be on its way: back of the queue, in ten smaller parts, so that one bad row does not hold up the others
    update aap_backup.todo d set tries = tries + 1, batch = (select max(batch) + 1 from aap_backup.todo) + z.part
      from (select t, k, ntile(10) over (order by k) part from aap_backup.todo where batch = p_ack) z where d.t = z.t and d.k = z.k;
  end if;
  if not p_next then return '{}'; end if;
  select batch, min(t) t, min(op) op into b from aap_backup.todo where tries < 6 group by batch order by batch limit 1;
  if b.batch is null then
    for x in select value from jsonb_array_elements((select coalesce(jsonb_agg(distinct s.t), '[]') from aap_backup.seen s)) loop
      name := x #>> '{}'; rel := case when to_regclass(format('aap_backup.%I', name)) is not null then 'aap_backup' else 'public' end;
      if to_regclass(format('%I.%I', rel, name)) is null then continue; end if;
      execute format('select count(*) from %I.%I', rel, name) into n; counts := counts || jsonb_build_object(name, n);
    end loop;
    return json_build_object('batch', null, 'counts', counts, 'failed', (select coalesce(json_object_agg(t, c), '{}') from (select t, count(*) c from aap_backup.todo group by t) f));
  end if;
  if b.op = 'd' then
    select string_agg(k, ',') into body from aap_backup.todo where batch = b.batch;
  else
    rel := format('%I.%I', case when to_regclass(format('aap_backup.%I', b.t)) is not null then 'aap_backup' else 'public' end, b.t);
    select string_agg(format('x.%1$I = (jsonb_populate_record(null::%2$s, d.k::jsonb)).%1$I', c, rel), ' and ') into keys from jsonb_object_keys((select k::jsonb from aap_backup.todo where batch = b.batch limit 1)) c;
    update aap_backup.todo set h = null where batch = b.batch;
    -- a row over 1.9 MB does not fit on the other side: it goes without its pictures
    execute format($q$
      with r as materialized (select d.k, to_jsonb(y)::text j from aap_backup.todo d cross join lateral (select * from %s x where %s) y where d.batch = $1),
           m as (update aap_backup.todo d set h = md5(r.j) from r where d.batch = $1 and d.k = r.k returning 1)
      select string_agg(case when octet_length(j) > 1900000 then regexp_replace(j, '"data:image/[^"]*"', '""', 'g') else j end, ','), (select count(*) from m) from r$q$, rel, keys) into body, n using b.batch;
  end if;
  return ('{"batch":' || b.batch || ',"t":"' || b.t || '","op":"' || b.op || '","rows":[' || coalesce(body, '') || ']}')::json;
end $fn$;
revoke all on function public.aap_copy(text, jsonb, boolean, bigint, boolean, boolean) from public;
grant execute on function public.aap_copy(text, jsonb, boolean, bigint, boolean, boolean) to anon;
notify pgrst, 'reload schema';
select 'ตั้งระบบคัดลอกแล้ว' as result;
