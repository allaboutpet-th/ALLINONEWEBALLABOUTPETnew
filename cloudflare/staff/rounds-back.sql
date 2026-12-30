-- Lets the backup put back the pick rounds of 12-26 December 2026, which were not brought along to this database. Run once.
-- It only ever adds rounds that are missing; it never changes or deletes one. $HASH: see copy-source.sql.
create or replace function public.aap_rounds_back(p_code text, p_rows jsonb) returns integer
language plpgsql security definer set search_path = '' set statement_timeout = '60s' as $fn$
declare n integer;
begin
  if encode(sha256(convert_to(coalesce(p_code, ''), 'UTF8')), 'hex') <> '$HASH' then raise exception 'no'; end if;
  insert into public.picklist_rounds select * from jsonb_populate_recordset(null::public.picklist_rounds, p_rows) where created_at < '2026-12-27' on conflict (id) do nothing;
  get diagnostics n = row_count;
  return n;
end $fn$;
revoke all on function public.aap_rounds_back(text, jsonb) from public;
grant execute on function public.aap_rounds_back(text, jsonb) to anon;
notify pgrst, 'reload schema';
select 'เปิดรับใบหยิบเก่าแล้ว' as result;
