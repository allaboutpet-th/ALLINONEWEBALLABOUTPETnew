-- เว็บคุมคูปอง (Voucher Ledger) — keeps ITS OWN data in OUR database, shared by everyone who signs in.
-- The coupon app stores its records (shops, datasets, imports, budgets, settings/tasks) in the browser; the page copies every
-- change here and loads it back for the next person / device. Run once in the Supabase SQL editor.
CREATE TABLE IF NOT EXISTS coupon_records (
  store text NOT NULL,
  key text NOT NULL,
  value jsonb NOT NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (store, key)
);
ALTER TABLE coupon_records ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "select_coupon_records" ON coupon_records;
CREATE POLICY "select_coupon_records" ON coupon_records FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "insert_coupon_records" ON coupon_records;
CREATE POLICY "insert_coupon_records" ON coupon_records FOR INSERT TO authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "update_coupon_records" ON coupon_records;
CREATE POLICY "update_coupon_records" ON coupon_records FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "delete_coupon_records" ON coupon_records;
CREATE POLICY "delete_coupon_records" ON coupon_records FOR DELETE TO authenticated USING (true);
-- not in the activity log: one import writes thousands of rows
DROP TRIGGER IF EXISTS trg_log_activity ON coupon_records;
