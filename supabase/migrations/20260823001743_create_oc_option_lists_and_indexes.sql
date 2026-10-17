/*
# Create option lists table + add performance indexes

## 1. New Table: oc_option_lists
Stores customizable dropdown options for the Order Center module.
Each row is one option belonging to a named list (e.g. "carriers", "platforms", "stores").
Users with full access to order_center can create/rename/delete options.
All authenticated users can read the lists (shared across the org).

Columns:
- id (uuid PK)
- list_key (text) — grouping key, e.g. 'carriers', 'action_options', 'condition_options'
- label (text) — the display text of the option
- sort_order (int) — ordering within the list
- created_by (uuid) — the user who created it
- created_at, updated_at (timestamptz)

## 2. Performance Indexes
Added indexes on frequently filtered/ordered columns in all oc_ tables:
- oc_problem_cases: case_date, claim_status, platform, carrier
- oc_warehouse_damages: damage_date, payment_status
- oc_packing_results: order_date, status
- oc_daily_order_logs: log_date
- oc_option_lists: list_key (unique within list)

## 3. Security
- RLS enabled on oc_option_lists
- SELECT: any authenticated user (shared data)
- INSERT/UPDATE/DELETE: only users with 'full' access to order_center module
  (uses the existing get_module_access() helper function)
*/

CREATE TABLE IF NOT EXISTS oc_option_lists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  list_key text NOT NULL,
  label text NOT NULL,
  sort_order int NOT NULL DEFAULT 0,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE oc_option_lists ENABLE ROW LEVEL SECURITY;

-- Unique constraint: one label per list_key
CREATE UNIQUE INDEX IF NOT EXISTS oc_option_lists_unique_label
  ON oc_option_lists (list_key, label);

-- Index for fast lookup by list_key
CREATE INDEX IF NOT EXISTS oc_option_lists_list_key_idx
  ON oc_option_lists (list_key);

-- RLS policies
DROP POLICY IF EXISTS "select_oc_option_lists" ON oc_option_lists;
CREATE POLICY "select_oc_option_lists" ON oc_option_lists FOR SELECT
  TO authenticated USING (true);

DROP POLICY IF EXISTS "insert_oc_option_lists" ON oc_option_lists;
CREATE POLICY "insert_oc_option_lists" ON oc_option_lists FOR INSERT
  TO authenticated WITH CHECK (get_module_access('order_center') = 'full');

DROP POLICY IF EXISTS "update_oc_option_lists" ON oc_option_lists;
CREATE POLICY "update_oc_option_lists" ON oc_option_lists FOR UPDATE
  TO authenticated USING (get_module_access('order_center') = 'full')
  WITH CHECK (get_module_access('order_center') = 'full');

DROP POLICY IF EXISTS "delete_oc_option_lists" ON oc_option_lists;
CREATE POLICY "delete_oc_option_lists" ON oc_option_lists FOR DELETE
  TO authenticated USING (get_module_access('order_center') = 'full');

-- Performance indexes on oc_ tables
CREATE INDEX IF NOT EXISTS oc_problem_cases_case_date_idx ON oc_problem_cases (case_date DESC);
CREATE INDEX IF NOT EXISTS oc_problem_cases_claim_status_idx ON oc_problem_cases (claim_status);
CREATE INDEX IF NOT EXISTS oc_problem_cases_platform_idx ON oc_problem_cases (platform);
CREATE INDEX IF NOT EXISTS oc_problem_cases_carrier_idx ON oc_problem_cases (carrier);
CREATE INDEX IF NOT EXISTS oc_problem_cases_created_by_idx ON oc_problem_cases (created_by);

CREATE INDEX IF NOT EXISTS oc_warehouse_damages_damage_date_idx ON oc_warehouse_damages (damage_date DESC);
CREATE INDEX IF NOT EXISTS oc_warehouse_damages_payment_status_idx ON oc_warehouse_damages (payment_status);
CREATE INDEX IF NOT EXISTS oc_warehouse_damages_created_by_idx ON oc_warehouse_damages (created_by);

CREATE INDEX IF NOT EXISTS oc_packing_results_order_date_idx ON oc_packing_results (order_date DESC);
CREATE INDEX IF NOT EXISTS oc_packing_results_status_idx ON oc_packing_results (status);
CREATE INDEX IF NOT EXISTS oc_packing_results_created_by_idx ON oc_packing_results (created_by);

CREATE INDEX IF NOT EXISTS oc_daily_order_logs_log_date_idx ON oc_daily_order_logs (log_date DESC);
CREATE INDEX IF NOT EXISTS oc_daily_order_logs_created_by_idx ON oc_daily_order_logs (created_by);

-- Seed default options
INSERT INTO oc_option_lists (list_key, label, sort_order) VALUES
  ('platforms', 'Shopee', 1),
  ('platforms', 'Lazada', 2),
  ('platforms', 'Tiktok', 3),
  ('platforms', 'Line OA', 4),
  ('carriers', 'SPX', 1),
  ('carriers', 'J&T', 2),
  ('carriers', 'Flash', 3),
  ('carriers', 'LEX', 4),
  ('carriers', 'ไปรษณีย์', 5),
  ('carriers', 'Best Express', 6),
  ('carriers', 'คุณมุก', 7),
  ('action_options', 'เปิดข้อพิพาท', 1),
  ('action_options', 'ติดต่อลูกค้า', 2),
  ('action_options', 'รอสินค้ากลับ', 3),
  ('action_options', 'ส่งเคลม', 4),
  ('action_options', 'ปิดเคส', 5),
  ('condition_options', 'สมบูรณ์', 1),
  ('condition_options', 'ไม่สมบูรณ์', 2),
  ('condition_options', 'ชำรุด', 3),
  ('condition_options', 'สูญหาย', 4),
  ('evidence_options', 'ถ่ายรูป', 1),
  ('evidence_options', 'วิดีโอ', 2),
  ('evidence_options', 'ไม่มี', 3),
  ('evidence_options', 'ครบ', 4),
  ('claim_info_options', 'ครบ', 1),
  ('claim_info_options', 'ไม่ครบ', 2),
  ('claim_status_options', 'กำลังดำเนินการ', 1),
  ('claim_status_options', 'เคลมสำเร็จ', 2),
  ('claim_status_options', 'ปิดเคสแล้ว', 3),
  ('claim_status_options', 'รอเอกสาร', 4),
  ('payment_options', 'ยังไม่ได้จ่าย', 1),
  ('payment_options', 'จ่ายแล้ว', 2),
  ('packing_status_options', 'รอคำตอบ', 1),
  ('packing_status_options', 'ตอบแล้ว', 2),
  ('packing_status_options', 'ไม่ตอบ', 3),
  ('packing_store_options', 'super', 1),
  ('packing_store_options', 'smart', 2),
  ('packing_store_options', 'best', 3),
  ('packing_store_options', 'mong', 4),
  ('packing_store_options', '236', 5),
  ('packing_store_options', 'doggie', 6),
  ('packing_store_options', 'good_health', 7),
  ('packing_store_options', 'long_doo_pet', 8),
  ('packing_store_options', 'zoo_world', 9),
  ('packing_store_options', 'pantang', 10)
ON CONFLICT (list_key, label) DO NOTHING;
