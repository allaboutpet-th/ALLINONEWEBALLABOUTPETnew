-- ตารางงาน แบบ Excel — the work-schedule workbook ("1.ตารางงาน 2569") stored in Supabase as sheets + cells (value, fill colour, text colour, bold).
-- Run once in the Supabase SQL editor, then press "นำเข้าจากไฟล์ Excel" on the page (เช็คอิน/เวลาทำงาน → ตารางงาน).
CREATE TABLE IF NOT EXISTS work_sheets (
  name text PRIMARY KEY,
  pos int NOT NULL DEFAULT 0,
  rows int NOT NULL DEFAULT 60,
  cols int NOT NULL DEFAULT 43,
  widths jsonb NOT NULL DEFAULT '{}',    -- column number → Excel width
  heights jsonb NOT NULL DEFAULT '{}',   -- row number → points
  merges jsonb NOT NULL DEFAULT '[]',    -- [[r1,c1,r2,c2], …]
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS work_cells (
  sheet text NOT NULL REFERENCES work_sheets(name) ON DELETE CASCADE ON UPDATE CASCADE,
  r int NOT NULL,
  c int NOT NULL,
  v text NOT NULL DEFAULT '',
  bg text NOT NULL DEFAULT '',
  fg text NOT NULL DEFAULT '',
  b boolean NOT NULL DEFAULT false,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (sheet, r, c)
);
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['work_sheets','work_cells'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS "select_%1$s" ON %1$I', t);
    EXECUTE format('CREATE POLICY "select_%1$s" ON %1$I FOR SELECT TO authenticated USING (true)', t);
    EXECUTE format('DROP POLICY IF EXISTS "insert_%1$s" ON %1$I', t);
    EXECUTE format('CREATE POLICY "insert_%1$s" ON %1$I FOR INSERT TO authenticated WITH CHECK (true)', t);
    EXECUTE format('DROP POLICY IF EXISTS "update_%1$s" ON %1$I', t);
    EXECUTE format('CREATE POLICY "update_%1$s" ON %1$I FOR UPDATE TO authenticated USING (true) WITH CHECK (true)', t);
    EXECUTE format('DROP POLICY IF EXISTS "delete_%1$s" ON %1$I', t);
    EXECUTE format('CREATE POLICY "delete_%1$s" ON %1$I FOR DELETE TO authenticated USING (true)', t);
  END LOOP;
END $$;
