-- ใบราคาออนไลน์ — price list per supplier company/brand with Shopee / Lazada / TikTok prices from cost + margin.
-- Run once in the Supabase SQL editor, then press "นำเข้าจากไฟล์ MASTER" on the page.
CREATE TABLE IF NOT EXISTS price_brands (
  name text PRIMARY KEY,
  pos int NOT NULL DEFAULT 0,
  m_shopee numeric, m_lazada numeric, m_tiktok numeric,   -- last margin set for the whole company (blank = per item)
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS price_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  brand text NOT NULL,
  section text NOT NULL DEFAULT '',
  pos int NOT NULL DEFAULT 0,
  sku text NOT NULL DEFAULT '',        -- SKU เดี่ยว
  sku_box text NOT NULL DEFAULT '',    -- SKU กล่อง
  sku_case text NOT NULL DEFAULT '',   -- SKU ลัง
  name text NOT NULL DEFAULT '',
  size text NOT NULL DEFAULT '',
  cost numeric,                        -- ทุนใหม่
  retail numeric,                      -- ราคาขายแนะนำ
  m_shopee numeric, m_lazada numeric, m_tiktok numeric,   -- margin 0.28 = 28%
  note text NOT NULL DEFAULT '',
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS price_items_brand_idx ON price_items (brand, pos);
CREATE INDEX IF NOT EXISTS price_items_sku_idx ON price_items (sku);
CREATE TABLE IF NOT EXISTS price_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['price_brands','price_items','price_settings'] LOOP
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
  -- company-level margin and fee changes are written to the activity log (items are not: a bulk margin change touches hundreds of rows)
  IF to_regprocedure('log_activity()') IS NOT NULL THEN
    FOREACH t IN ARRAY ARRAY['price_brands','price_settings'] LOOP
      EXECUTE format('DROP TRIGGER IF EXISTS trg_log_activity ON %I', t);
      EXECUTE format('CREATE TRIGGER trg_log_activity AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION log_activity()', t);
    END LOOP;
  END IF;
END $$;
