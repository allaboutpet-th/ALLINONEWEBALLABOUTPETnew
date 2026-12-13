-- แพลตฟอร์ม (weekly store-health reports of Shopee / Lazada / TikTok) — run once in the Supabase SQL editor.
-- One row per company (allabout | buddy) per week; `shops` holds every shop of that week like the Excel sheet:
-- [{ id, platform, name, sections: [{ title, cols: string[], rows: string[][] }] }]
CREATE TABLE IF NOT EXISTS platform_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company text NOT NULL,
  week date NOT NULL,
  shops jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company, week)
);
ALTER TABLE platform_reports ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "select_platform_reports" ON platform_reports;
CREATE POLICY "select_platform_reports" ON platform_reports FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "insert_platform_reports" ON platform_reports;
CREATE POLICY "insert_platform_reports" ON platform_reports FOR INSERT TO authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "update_platform_reports" ON platform_reports;
CREATE POLICY "update_platform_reports" ON platform_reports FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "delete_platform_reports" ON platform_reports;
CREATE POLICY "delete_platform_reports" ON platform_reports FOR DELETE TO authenticated USING (true);
-- log who changed what (needs log_activity() from 20261213120000_open_access_activity_log.sql)
DO $$ BEGIN
  IF to_regprocedure('log_activity()') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_log_activity ON platform_reports;
    CREATE TRIGGER trg_log_activity AFTER INSERT OR UPDATE OR DELETE ON platform_reports FOR EACH ROW EXECUTE FUNCTION log_activity();
  END IF;
END $$;
