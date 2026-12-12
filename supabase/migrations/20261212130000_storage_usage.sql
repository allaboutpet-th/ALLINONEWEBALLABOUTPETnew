-- Database size for the settings page (storage usage + when it fills up).
create or replace function public.storage_usage()
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  tabs jsonb; oldest timestamptz;
begin
  select coalesce(jsonb_agg(jsonb_build_object('name', relname, 'bytes', pg_total_relation_size(c.oid)) order by pg_total_relation_size(c.oid) desc), '[]'::jsonb)
    into tabs
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and pg_total_relation_size(c.oid) > 65536;
  select least(
    coalesce((select min(created_at) from public.stock_movements), now()),
    coalesce((select min(created_at) from public.picklist_rounds), now())
  ) into oldest;
  return jsonb_build_object('db_bytes', pg_database_size(current_database()), 'tables', tabs, 'oldest', oldest);
end $$;
grant execute on function public.storage_usage() to authenticated;
notify pgrst, 'reload schema';
