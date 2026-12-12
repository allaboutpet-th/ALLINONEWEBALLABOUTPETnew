-- Order workbook (ศูนย์คัดแยกออเดอร์) — run once in the Supabase SQL editor.
-- 1) "สถานะเคส" has its own column, like the Excel file (separate from สถานะการเคลม).
ALTER TABLE oc_problem_cases ADD COLUMN IF NOT EXISTS case_status text NOT NULL DEFAULT '';

-- 2) Everyone signed in can edit / delete any row (it is one shared workbook, like the Excel file),
--    not only the person who created the row.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['oc_problem_cases', 'oc_warehouse_damages', 'oc_packing_results', 'oc_daily_order_logs'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS "update_%1$s" ON %1$I', t);
    EXECUTE format('CREATE POLICY "update_%1$s" ON %1$I FOR UPDATE TO authenticated USING (true) WITH CHECK (true)', t);
    EXECUTE format('DROP POLICY IF EXISTS "delete_%1$s" ON %1$I', t);
    EXECUTE format('CREATE POLICY "delete_%1$s" ON %1$I FOR DELETE TO authenticated USING (true)', t);
  END LOOP;
END $$;
