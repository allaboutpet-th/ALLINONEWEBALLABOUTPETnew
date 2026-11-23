-- ดูพื้นที่ที่ใช้ไปของ Supabase (ฐานข้อมูล + ไฟล์รูป) สำหรับหน้า ตั้งค่าระบบ → สำรองข้อมูล
-- เรียกได้เฉพาะ owner / super_admin / admin
CREATE OR REPLACE FUNCTION public.storage_usage()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, storage
AS $$
DECLARE r jsonb;
BEGIN
  IF NOT has_role(ARRAY['owner','super_admin','admin']) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  SELECT jsonb_build_object(
    'db_bytes', pg_database_size(current_database()),
    'files_bytes', COALESCE((SELECT sum((metadata->>'size')::bigint) FROM storage.objects), 0),
    'files_count', (SELECT count(*) FROM storage.objects),
    'tables', COALESCE((
      SELECT jsonb_agg(t) FROM (
        SELECT jsonb_build_object('name', c.relname, 'bytes', pg_total_relation_size(c.oid), 'rows', GREATEST(c.reltuples, 0)::bigint) AS t
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind = 'r'
        ORDER BY pg_total_relation_size(c.oid) DESC LIMIT 12
      ) x), '[]'::jsonb)
  ) INTO r;
  RETURN r;
END $$;
GRANT EXECUTE ON FUNCTION public.storage_usage() TO authenticated;
