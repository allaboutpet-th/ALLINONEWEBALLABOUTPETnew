-- คอนเทนต์ — Excel-style workbooks (สรุปยอด Engagement, Check list) stored as sheets + cells, one "book" per workbook.
-- Run once in the Supabase SQL editor, then press "นำเข้าจากไฟล์ Excel" on each page.
CREATE TABLE IF NOT EXISTS book_sheets (
  book text NOT NULL,
  name text NOT NULL,
  pos int NOT NULL DEFAULT 0,
  rows int NOT NULL DEFAULT 60,
  cols int NOT NULL DEFAULT 20,
  widths jsonb NOT NULL DEFAULT '{}',
  heights jsonb NOT NULL DEFAULT '{}',
  merges jsonb NOT NULL DEFAULT '[]',
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (book, name)
);
CREATE TABLE IF NOT EXISTS book_cells (
  book text NOT NULL,
  sheet text NOT NULL,
  r int NOT NULL,
  c int NOT NULL,
  v text NOT NULL DEFAULT '',
  bg text NOT NULL DEFAULT '',
  fg text NOT NULL DEFAULT '',
  b boolean NOT NULL DEFAULT false,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (book, sheet, r, c),
  FOREIGN KEY (book, sheet) REFERENCES book_sheets(book, name) ON DELETE CASCADE ON UPDATE CASCADE
);
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['book_sheets','book_cells'] LOOP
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
