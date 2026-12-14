-- แพลนยิงแอด LINE OA — monthly ad calendar (a note + "ยิงแอดแล้ว/รอยิงแอด" status per day), the My Shop coupon list and a free note per month.
-- Run once in the Supabase SQL editor, then press "นำเข้าจากไฟล์ Excel" on the page (LINE OA → แพลนยิงแอด).
CREATE TABLE IF NOT EXISTS ad_plan_days (
  day date PRIMARY KEY,
  note text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT '' CHECK (status IN ('', 'wait', 'done')),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ad_plan_coupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  month text NOT NULL,                 -- 'YYYY-MM'
  shop text NOT NULL,
  pos int NOT NULL DEFAULT 0,
  coupon text NOT NULL DEFAULT '',
  period text NOT NULL DEFAULT '',
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ad_plan_coupons_month_idx ON ad_plan_coupons (month, shop, pos);
CREATE TABLE IF NOT EXISTS ad_plan_notes (
  month text PRIMARY KEY,
  note text NOT NULL DEFAULT '',
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['ad_plan_days','ad_plan_coupons','ad_plan_notes'] LOOP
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
