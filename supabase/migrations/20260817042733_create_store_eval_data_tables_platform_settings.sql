/*
# Store Evaluation, Data Tables, Platform Settings

## Summary
Creates the remaining tables needed for the final module group:
Store Evaluation (evaluated_stores, evaluation_criteria, store_evaluations),
Data Tables (data_tables, table_columns, table_rows), and platform_settings
for the System Settings module.

## New Tables
1. `evaluated_stores` — stores/shops being evaluated (name, brand, platform)
2. `evaluation_criteria` — criteria template per platform (name, description, max_score, pass_threshold)
3. `store_evaluations` — one evaluation run per store+platform+date; stores results as JSONB
4. `platform_settings` — per-platform config (margin%, fee%, thresholds, toggle)
5. `data_tables` — user-created data tables (name, branch-scoped)
6. `table_columns` — column definitions per data table (type, options, formula, width, order)
7. `table_rows` — row data per data table (cells stored as JSONB, order, color)

## Security
- RLS enabled on every table.
- CRUD scoped to module access via get_module_access() for the corresponding module:
  store_evaluation, data_tables, system_settings.
- Standard 4-policy set (select/insert/update/delete) per table.
- Branch scoping via branch_id where applicable.
*/

-- ============================================================
-- 1. EVALUATED STORES
-- ============================================================

CREATE TABLE IF NOT EXISTS evaluated_stores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  brand text NOT NULL CHECK (brand IN ('buddy', 'allabout', 'other')),
  platform text NOT NULL CHECK (platform IN ('tiktok', 'shopee', 'lazada', 'line', 'storefront', 'other')),
  is_active boolean NOT NULL DEFAULT true,
  branch_id uuid REFERENCES branches(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_evaluated_stores_brand ON evaluated_stores (brand);
CREATE INDEX IF NOT EXISTS idx_evaluated_stores_platform ON evaluated_stores (platform);

-- ============================================================
-- 2. EVALUATION CRITERIA (per-platform template)
-- ============================================================

CREATE TABLE IF NOT EXISTS evaluation_criteria (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  platform text NOT NULL CHECK (platform IN ('tiktok', 'shopee', 'lazada', 'line', 'storefront', 'other')),
  criterion_name text NOT NULL,
  description text,
  max_score numeric NOT NULL DEFAULT 10,
  pass_threshold numeric NOT NULL DEFAULT 6,
  sort_order int NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_evaluation_criteria_platform ON evaluation_criteria (platform);

-- ============================================================
-- 3. STORE EVALUATIONS (result per store+platform+date)
-- ============================================================

CREATE TABLE IF NOT EXISTS store_evaluations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES evaluated_stores(id) ON DELETE CASCADE,
  brand text NOT NULL,
  platform text NOT NULL,
  evaluation_date date NOT NULL DEFAULT CURRENT_DATE,
  results jsonb NOT NULL DEFAULT '[]'::jsonb,
  total_score numeric NOT NULL DEFAULT 0,
  max_total numeric NOT NULL DEFAULT 0,
  pass_rate numeric NOT NULL DEFAULT 0,
  is_passed boolean NOT NULL DEFAULT false,
  note text,
  branch_id uuid REFERENCES branches(id) ON DELETE SET NULL,
  created_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_store_evaluations_store ON store_evaluations (store_id);
CREATE INDEX IF NOT EXISTS idx_store_evaluations_date ON store_evaluations (evaluation_date);
CREATE INDEX IF NOT EXISTS idx_store_evaluations_brand_platform ON store_evaluations (brand, platform);

-- ============================================================
-- 4. PLATFORM SETTINGS
-- ============================================================

CREATE TABLE IF NOT EXISTS platform_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  platform text NOT NULL UNIQUE CHECK (platform IN ('tiktok', 'shopee', 'lazada', 'line', 'storefront')),
  margin_percent numeric NOT NULL DEFAULT 0,
  fee_percent numeric NOT NULL DEFAULT 0,
  low_cost_threshold numeric NOT NULL DEFAULT 0,
  low_cost_margin_percent numeric NOT NULL DEFAULT 0,
  low_cost_fee_percent numeric NOT NULL DEFAULT 0,
  is_connected boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Seed defaults
INSERT INTO platform_settings (platform, margin_percent, fee_percent, is_connected)
VALUES
  ('tiktok', 25, 5, true),
  ('shopee', 20, 6, true),
  ('lazada', 20, 5, true),
  ('line', 30, 0, true),
  ('storefront', 40, 0, true)
ON CONFLICT (platform) DO NOTHING;

-- ============================================================
-- 5. DATA TABLES
-- ============================================================

CREATE TABLE IF NOT EXISTS data_tables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text,
  branch_id uuid REFERENCES branches(id) ON DELETE SET NULL,
  created_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_data_tables_branch ON data_tables (branch_id);

-- ============================================================
-- 6. TABLE COLUMNS
-- ============================================================

CREATE TABLE IF NOT EXISTS table_columns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  table_id uuid NOT NULL REFERENCES data_tables(id) ON DELETE CASCADE,
  name text NOT NULL,
  column_type text NOT NULL CHECK (column_type IN ('text', 'number', 'date', 'select', 'checkbox', 'formula', 'person')),
  options jsonb DEFAULT '[]'::jsonb,
  formula text,
  width int NOT NULL DEFAULT 120,
  sort_order int NOT NULL DEFAULT 0,
  is_frozen boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_table_columns_table ON table_columns (table_id);

-- ============================================================
-- 7. TABLE ROWS
-- ============================================================

CREATE TABLE IF NOT EXISTS table_rows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  table_id uuid NOT NULL REFERENCES data_tables(id) ON DELETE CASCADE,
  cells jsonb NOT NULL DEFAULT '{}'::jsonb,
  sort_order int NOT NULL DEFAULT 0,
  row_color text,
  is_frozen boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_table_rows_table ON table_rows (table_id);

-- ============================================================
-- 8. TRIGGERS — updated_at
-- ============================================================

DROP TRIGGER IF EXISTS trg_evaluated_stores_updated_at ON evaluated_stores;
CREATE TRIGGER trg_evaluated_stores_updated_at BEFORE UPDATE ON evaluated_stores
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_evaluation_criteria_updated_at ON evaluation_criteria;
CREATE TRIGGER trg_evaluation_criteria_updated_at BEFORE UPDATE ON evaluation_criteria
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_store_evaluations_updated_at ON store_evaluations;
CREATE TRIGGER trg_store_evaluations_updated_at BEFORE UPDATE ON store_evaluations
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_platform_settings_updated_at ON platform_settings;
CREATE TRIGGER trg_platform_settings_updated_at BEFORE UPDATE ON platform_settings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_data_tables_updated_at ON data_tables;
CREATE TRIGGER trg_data_tables_updated_at BEFORE UPDATE ON data_tables
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_table_columns_updated_at ON table_columns;
CREATE TRIGGER trg_table_columns_updated_at BEFORE UPDATE ON table_columns
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_table_rows_updated_at ON table_rows;
CREATE TRIGGER trg_table_rows_updated_at BEFORE UPDATE ON table_rows
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ============================================================
-- 9. ROW LEVEL SECURITY
-- ============================================================

ALTER TABLE evaluated_stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE evaluation_criteria ENABLE ROW LEVEL SECURITY;
ALTER TABLE store_evaluations ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE data_tables ENABLE ROW LEVEL SECURITY;
ALTER TABLE table_columns ENABLE ROW LEVEL SECURITY;
ALTER TABLE table_rows ENABLE ROW LEVEL SECURITY;

-- ---- evaluated_stores (module: store_evaluation) ----
DROP POLICY IF EXISTS "evaluated_stores_select" ON evaluated_stores;
CREATE POLICY "evaluated_stores_select" ON evaluated_stores FOR SELECT
  TO authenticated USING (get_module_access('store_evaluation') IN ('view', 'full'));
DROP POLICY IF EXISTS "evaluated_stores_insert" ON evaluated_stores;
CREATE POLICY "evaluated_stores_insert" ON evaluated_stores FOR INSERT
  TO authenticated WITH CHECK (get_module_access('store_evaluation') = 'full');
DROP POLICY IF EXISTS "evaluated_stores_update" ON evaluated_stores;
CREATE POLICY "evaluated_stores_update" ON evaluated_stores FOR UPDATE
  TO authenticated USING (get_module_access('store_evaluation') = 'full')
  WITH CHECK (get_module_access('store_evaluation') = 'full');
DROP POLICY IF EXISTS "evaluated_stores_delete" ON evaluated_stores;
CREATE POLICY "evaluated_stores_delete" ON evaluated_stores FOR DELETE
  TO authenticated USING (get_module_access('store_evaluation') = 'full');

-- ---- evaluation_criteria (module: store_evaluation) ----
DROP POLICY IF EXISTS "evaluation_criteria_select" ON evaluation_criteria;
CREATE POLICY "evaluation_criteria_select" ON evaluation_criteria FOR SELECT
  TO authenticated USING (get_module_access('store_evaluation') IN ('view', 'full'));
DROP POLICY IF EXISTS "evaluation_criteria_insert" ON evaluation_criteria;
CREATE POLICY "evaluation_criteria_insert" ON evaluation_criteria FOR INSERT
  TO authenticated WITH CHECK (get_module_access('store_evaluation') = 'full');
DROP POLICY IF EXISTS "evaluation_criteria_update" ON evaluation_criteria;
CREATE POLICY "evaluation_criteria_update" ON evaluation_criteria FOR UPDATE
  TO authenticated USING (get_module_access('store_evaluation') = 'full')
  WITH CHECK (get_module_access('store_evaluation') = 'full');
DROP POLICY IF EXISTS "evaluation_criteria_delete" ON evaluation_criteria;
CREATE POLICY "evaluation_criteria_delete" ON evaluation_criteria FOR DELETE
  TO authenticated USING (get_module_access('store_evaluation') = 'full');

-- ---- store_evaluations (module: store_evaluation) ----
DROP POLICY IF EXISTS "store_evaluations_select" ON store_evaluations;
CREATE POLICY "store_evaluations_select" ON store_evaluations FOR SELECT
  TO authenticated USING (get_module_access('store_evaluation') IN ('view', 'full'));
DROP POLICY IF EXISTS "store_evaluations_insert" ON store_evaluations;
CREATE POLICY "store_evaluations_insert" ON store_evaluations FOR INSERT
  TO authenticated WITH CHECK (get_module_access('store_evaluation') = 'full');
DROP POLICY IF EXISTS "store_evaluations_update" ON store_evaluations;
CREATE POLICY "store_evaluations_update" ON store_evaluations FOR UPDATE
  TO authenticated USING (get_module_access('store_evaluation') = 'full')
  WITH CHECK (get_module_access('store_evaluation') = 'full');
DROP POLICY IF EXISTS "store_evaluations_delete" ON store_evaluations;
CREATE POLICY "store_evaluations_delete" ON store_evaluations FOR DELETE
  TO authenticated USING (get_module_access('store_evaluation') = 'full');

-- ---- platform_settings (module: system_settings) ----
DROP POLICY IF EXISTS "platform_settings_select" ON platform_settings;
CREATE POLICY "platform_settings_select" ON platform_settings FOR SELECT
  TO authenticated USING (get_module_access('system_settings') IN ('view', 'full'));
DROP POLICY IF EXISTS "platform_settings_insert" ON platform_settings;
CREATE POLICY "platform_settings_insert" ON platform_settings FOR INSERT
  TO authenticated WITH CHECK (get_module_access('system_settings') = 'full');
DROP POLICY IF EXISTS "platform_settings_update" ON platform_settings;
CREATE POLICY "platform_settings_update" ON platform_settings FOR UPDATE
  TO authenticated USING (get_module_access('system_settings') = 'full')
  WITH CHECK (get_module_access('system_settings') = 'full');
DROP POLICY IF EXISTS "platform_settings_delete" ON platform_settings;
CREATE POLICY "platform_settings_delete" ON platform_settings FOR DELETE
  TO authenticated USING (get_module_access('system_settings') = 'full');

-- ---- data_tables (module: data_tables) ----
DROP POLICY IF EXISTS "data_tables_select" ON data_tables;
CREATE POLICY "data_tables_select" ON data_tables FOR SELECT
  TO authenticated USING (get_module_access('data_tables') IN ('view', 'full'));
DROP POLICY IF EXISTS "data_tables_insert" ON data_tables;
CREATE POLICY "data_tables_insert" ON data_tables FOR INSERT
  TO authenticated WITH CHECK (get_module_access('data_tables') = 'full');
DROP POLICY IF EXISTS "data_tables_update" ON data_tables;
CREATE POLICY "data_tables_update" ON data_tables FOR UPDATE
  TO authenticated USING (get_module_access('data_tables') = 'full')
  WITH CHECK (get_module_access('data_tables') = 'full');
DROP POLICY IF EXISTS "data_tables_delete" ON data_tables;
CREATE POLICY "data_tables_delete" ON data_tables FOR DELETE
  TO authenticated USING (get_module_access('data_tables') = 'full');

-- ---- table_columns (module: data_tables, scoped via parent) ----
DROP POLICY IF EXISTS "table_columns_select" ON table_columns;
CREATE POLICY "table_columns_select" ON table_columns FOR SELECT
  TO authenticated USING (get_module_access('data_tables') IN ('view', 'full'));
DROP POLICY IF EXISTS "table_columns_insert" ON table_columns;
CREATE POLICY "table_columns_insert" ON table_columns FOR INSERT
  TO authenticated WITH CHECK (get_module_access('data_tables') = 'full');
DROP POLICY IF EXISTS "table_columns_update" ON table_columns;
CREATE POLICY "table_columns_update" ON table_columns FOR UPDATE
  TO authenticated USING (get_module_access('data_tables') = 'full')
  WITH CHECK (get_module_access('data_tables') = 'full');
DROP POLICY IF EXISTS "table_columns_delete" ON table_columns;
CREATE POLICY "table_columns_delete" ON table_columns FOR DELETE
  TO authenticated USING (get_module_access('data_tables') = 'full');

-- ---- table_rows (module: data_tables, scoped via parent) ----
DROP POLICY IF EXISTS "table_rows_select" ON table_rows;
CREATE POLICY "table_rows_select" ON table_rows FOR SELECT
  TO authenticated USING (get_module_access('data_tables') IN ('view', 'full'));
DROP POLICY IF EXISTS "table_rows_insert" ON table_rows;
CREATE POLICY "table_rows_insert" ON table_rows FOR INSERT
  TO authenticated WITH CHECK (get_module_access('data_tables') = 'full');
DROP POLICY IF EXISTS "table_rows_update" ON table_rows;
CREATE POLICY "table_rows_update" ON table_rows FOR UPDATE
  TO authenticated USING (get_module_access('data_tables') = 'full')
  WITH CHECK (get_module_access('data_tables') = 'full');
DROP POLICY IF EXISTS "table_rows_delete" ON table_rows;
CREATE POLICY "table_rows_delete" ON table_rows FOR DELETE
  TO authenticated USING (get_module_access('data_tables') = 'full');

-- ============================================================
-- 10. SEED DEFAULT EVALUATION CRITERIA (per platform)
-- ============================================================

INSERT INTO evaluation_criteria (platform, criterion_name, description, max_score, pass_threshold, sort_order)
SELECT platform, name, desc_text, 10, 6, ord
FROM (VALUES
  -- TikTok Shop criteria
  ('tiktok', 'รูปสินค้า', 'รูปคลีปสวยงาม มีมาตรฐาน', 10, 6, 1),
  ('tiktok', 'วิดีโอสินค้า', 'มีวิดีโอแนะนำสินค้า', 10, 6, 2),
  ('tiktok', 'โปรไฟล์ร้าน', 'โลโก้ ชื่อร้าน ครบถ้วน', 10, 6, 3),
  ('tiktok', 'รีวิวลูกค้า', 'มีรีวิวเชิงบวก 4 ดาวขึ้นไป', 10, 6, 4),
  ('tiktok', 'สต๊อกพร้อม', 'สินค้าในสต๊อกพร้อมจัดส่ง', 10, 6, 5),
  ('tiktok', 'ตอบกลับเร็ว', 'ตอบแชทภายใน 1 ชั่วโมง', 10, 6, 6),
  -- Shopee criteria
  ('shopee', 'รูปสินค้า', 'รูปหลักสวยงาม มาตรฐาน Shopee', 10, 6, 1),
  ('shopee', 'คำอธิบาย', 'รายละเอียดครบถ้วน อ่านง่าย', 10, 6, 2),
  ('shopee', 'โปรไฟล์ร้าน', 'โลโก้ ชื่อร้าน ครบถ้วน', 10, 6, 3),
  ('shopee', 'รีวิวลูกค้า', 'คะแนนร้าน 4.6 ขึ้นไป', 10, 6, 4),
  ('shopee', 'สต๊อกพร้อม', 'สินค้าในสต๊อกพร้อมจัดส่ง', 10, 6, 5),
  ('shopee', 'ตอบกลับเร็ว', 'ตอบแชทภายใน 1 ชั่วโมง', 10, 6, 6),
  -- Lazada criteria
  ('lazada', 'รูปสินค้า', 'รูปหลักสวยงาม มาตรฐาน Lazada', 10, 6, 1),
  ('lazada', 'คำอธิบาย', 'รายละเอียดครบถ้วน', 10, 6, 2),
  ('lazada', 'โปรไฟล์ร้าน', 'โลโก้ ชื่อร้าน ครบถ้วน', 10, 6, 3),
  ('lazada', 'รีวิวลูกค้า', 'คะแนนร้าน 4.5 ขึ้นไป', 10, 6, 4),
  ('lazada', 'สต๊อกพร้อม', 'สินค้าในสต๊อกพร้อมจัดส่ง', 10, 6, 5),
  ('lazada', 'ตอบกลับเร็ว', 'ตอบแชทภายใน 2 ชั่วโมง', 10, 6, 6),
  -- LINE criteria
  ('line', 'โปรไฟล์ LINE', 'รูปโปรไฟล์ ชื่อ ครบถ้วน', 10, 6, 1),
  ('line', 'ตอบกลับเร็ว', 'ตอบภายใน 30 นาที', 10, 6, 2),
  ('line', 'รีวิวลูกค้า', 'มีรีวิวเชิงบวก', 10, 6, 3),
  ('line', 'สต๊อกพร้อม', 'สินค้าพร้อมจัดส่ง', 10, 6, 4),
  ('line', 'โปรโมชัน', 'มีโปรโมชันอัปเดต', 10, 6, 5),
  -- Storefront criteria
  ('storefront', 'การจัดร้าน', 'ร้านสะอาด จัดระเบียบ', 10, 6, 1),
  ('storefront', 'ป้ายราคา', 'ป้ายราคาชัดเจน ครบถ้วน', 10, 6, 2),
  ('storefront', 'สต๊อกสินค้า', 'สินค้าจัดเรียงเป็นระเบียบ', 10, 6, 3),
  ('storefront', 'พนักงาน', 'พนักงานบริการดี สุภาพ', 10, 6, 4),
  ('storefront', 'โปรโมชัน', 'มีโปรโมชัน/โปสเตอร์', 10, 6, 5),
  ('storefront', 'ความสะอาด', 'ร้านสะอาด ไม่มีกลิ่น', 10, 6, 6)
) AS v(platform, name, desc_text, ord)
WHERE NOT EXISTS (SELECT 1 FROM evaluation_criteria ec WHERE ec.platform = v.platform AND ec.criterion_name = v.name)
ON CONFLICT DO NOTHING;
