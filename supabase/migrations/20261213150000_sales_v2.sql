-- รายงานยอดขาย V.2 — daily sales workbook (one row per day) — run once in the Supabase SQL editor.
-- `vals` holds only the typed numbers of that day, e.g. {"b1.t":70000,"b1.s":65587,"a.sh.sp":27537}
-- (b1..b6 = the six branches: .t target, .s store, .l line, .o online, .n bills; a.* / b.* = online shops of All About Pet / Buddy).
-- Totals and Ach % are worked out by the page, like the formulas in the Excel file.
CREATE TABLE IF NOT EXISTS sales_v2_days (
  day date PRIMARY KEY,
  vals jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE sales_v2_days ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "select_sales_v2_days" ON sales_v2_days;
CREATE POLICY "select_sales_v2_days" ON sales_v2_days FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "insert_sales_v2_days" ON sales_v2_days;
CREATE POLICY "insert_sales_v2_days" ON sales_v2_days FOR INSERT TO authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "update_sales_v2_days" ON sales_v2_days;
CREATE POLICY "update_sales_v2_days" ON sales_v2_days FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "delete_sales_v2_days" ON sales_v2_days;
CREATE POLICY "delete_sales_v2_days" ON sales_v2_days FOR DELETE TO authenticated USING (true);
DO $$ BEGIN
  IF to_regprocedure('log_activity()') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_log_activity ON sales_v2_days;
    CREATE TRIGGER trg_log_activity AFTER INSERT OR UPDATE OR DELETE ON sales_v2_days FOR EACH ROW EXECUTE FUNCTION log_activity();
  END IF;
END $$;
