-- ตารางงาน: shift codes (กะ) created from the web — the code's colours; the times live in the sheet's "เวลาเข้างาน…" legend row.
-- Run once in the Supabase SQL editor.
CREATE TABLE IF NOT EXISTS work_shifts (
  code text PRIMARY KEY,
  bg text NOT NULL DEFAULT '',
  fg text NOT NULL DEFAULT '',
  note text NOT NULL DEFAULT '',          -- e.g. "10.00 - 19.00"
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE work_shifts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "select_work_shifts" ON work_shifts;
CREATE POLICY "select_work_shifts" ON work_shifts FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "insert_work_shifts" ON work_shifts;
CREATE POLICY "insert_work_shifts" ON work_shifts FOR INSERT TO authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "update_work_shifts" ON work_shifts;
CREATE POLICY "update_work_shifts" ON work_shifts FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "delete_work_shifts" ON work_shifts;
CREATE POLICY "delete_work_shifts" ON work_shifts FOR DELETE TO authenticated USING (true);
