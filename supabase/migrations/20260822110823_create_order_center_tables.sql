/*
# Create Order Center tables (problem cases, warehouse damage, packing results, daily order logs)

1. New Tables
- `oc_problem_cases` — Online problem case records (เคสปัญหาออนไลน์)
  - `id` (uuid, PK)
  - `branch_id` (uuid, FK -> branches)
  - `case_date` (date) — วันที่เกิดเคส
  - `platform` (text) — แพลตฟอร์ม (Shopee, Lazada, Tiktok)
  - `store_name` (text) — ร้านค้า
  - `carrier` (text) — ขนส่ง
  - `order_number` (text) — รหัสออเดอร์
  - `request_type` (text) — ประเภทคำขอ
  - `request_type_color` (text) — สีตาม legend (แดง/ชมพู/ม่วง/ส้ม/เหลือง/เทา/ฟ้า)
  - `product_name` (text) — สินค้า
  - `quantity` (integer) — จำนวน
  - `case_detail` (text) — รายละเอียดเคส
  - `damage_amount` (numeric) — ค่าเสียหาย
  - `action_taken` (text) — การดำเนินการ
  - `product_condition` (text) — ตรวจสอบสภาพสินค้า
  - `claim_evidence` (text) — หลักฐานการเคลม
  - `claim_info_status` (text) — ข้อมูลการเคลม ครบ/ไม่ครบ
  - `claim_status` (text) — สถานะการเคลม
  - `return_address` (text) — ที่อยู่จัดส่งกลับ
  - `created_by` (uuid, FK -> auth.users)
  - `created_at` (timestamptz)
  - `updated_at` (timestamptz)

- `oc_warehouse_damages` — Warehouse damage account records (ค่าเสียหายคลัง)
  - `id` (uuid, PK)
  - `branch_id` (uuid, FK -> branches)
  - `damage_date` (date) — วันที่
  - `case_code` (text) — รหัสเคส/รหัสออเดอร์
  - `product_detail` (text) — ชื่อสินค้าและรายละเอียด
  - `problem_description` (text) — ปัญหาที่เกิด
  - `damage_amount` (numeric) — ค่าเสียหายที่คลังรับผิดชอบ
  - `payment_status` (text) — จ่ายแล้ว / ยังไม่ได้จ่าย
  - `created_by` (uuid)
  - `created_at` (timestamptz)
  - `updated_at` (timestamptz)

- `oc_packing_results` — Packing can results (แพ็คกระป๋อง)
  - `id` (uuid, PK)
  - `branch_id` (uuid, FK -> branches)
  - `order_date` (date) — ออเดอร์วันที่
  - `order_number` (text) — รหัสออเดอร์
  - `product_detail` (text) — ชื่อสินค้า/ปริมาณ
  - `quantity` (integer) — จำนวน
  - `store_name` (text) — ร้าน
  - `status` (text) — รอคำตอบ / ตอบแล้ว / ไม่ตอบ
  - `created_by` (uuid)
  - `created_at` (timestamptz)
  - `updated_at` (timestamptz)

- `oc_daily_order_logs` — Daily order sorting center snapshots (บันทึกออเดอร์รายวัน)
  - `id` (uuid, PK)
  - `branch_id` (uuid, FK -> branches)
  - `log_date` (date) — วันที่
  - `title` (text) — ชื่อหัวข้อ (แก้ไขได้)
  - `total_orders` (integer) — ยอดรวมออเดอร์ทั้งหมด
  - `platform_data` (jsonb) — snapshot ของทุกตารางแพลตฟอร์ม (shopee/lazada/tiktok/line)
  - `carrier_list` (jsonb) — รายการยอดตามขนส่ง
  - `print_checks` (jsonb) — การตรวจเช็คการปริ้นงาน
  - `created_by` (uuid)
  - `created_at` (timestamptz)
  - `updated_at` (timestamptz)

2. Security
- RLS enabled on all 4 tables.
- Policies: authenticated users with branch membership can CRUD their branch's data.
- Using TO authenticated with auth.uid() ownership on created_by for insert/update/delete.
- SELECT: authenticated users can see all rows (managers need visibility across branches).
- INSERT/UPDATE/DELETE: authenticated users can only modify rows they created.

3. Important Notes
- branch_id is nullable to support cross-branch or main-warehouse operations.
- jsonb columns store flexible data structures (platform tables, carrier lists, print checks) that can change columns month to month.
- payment_status and claim_status use text (not enum) because users can customize the status labels.
*/

-- Problem cases table
CREATE TABLE IF NOT EXISTS oc_problem_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid REFERENCES branches(id) ON DELETE SET NULL,
  case_date date NOT NULL DEFAULT CURRENT_DATE,
  platform text NOT NULL DEFAULT '',
  store_name text NOT NULL DEFAULT '',
  carrier text NOT NULL DEFAULT '',
  order_number text NOT NULL DEFAULT '',
  request_type text NOT NULL DEFAULT '',
  request_type_color text DEFAULT '',
  product_name text NOT NULL DEFAULT '',
  quantity integer NOT NULL DEFAULT 0,
  case_detail text NOT NULL DEFAULT '',
  damage_amount numeric NOT NULL DEFAULT 0,
  action_taken text NOT NULL DEFAULT '',
  product_condition text NOT NULL DEFAULT '',
  claim_evidence text NOT NULL DEFAULT '',
  claim_info_status text NOT NULL DEFAULT '',
  claim_status text NOT NULL DEFAULT '',
  return_address text NOT NULL DEFAULT '',
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE oc_problem_cases ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "select_oc_problem_cases" ON oc_problem_cases;
CREATE POLICY "select_oc_problem_cases" ON oc_problem_cases FOR SELECT
  TO authenticated USING (true);
DROP POLICY IF EXISTS "insert_oc_problem_cases" ON oc_problem_cases;
CREATE POLICY "insert_oc_problem_cases" ON oc_problem_cases FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = created_by);
DROP POLICY IF EXISTS "update_oc_problem_cases" ON oc_problem_cases;
CREATE POLICY "update_oc_problem_cases" ON oc_problem_cases FOR UPDATE
  TO authenticated USING (auth.uid() = created_by) WITH CHECK (auth.uid() = created_by);
DROP POLICY IF EXISTS "delete_oc_problem_cases" ON oc_problem_cases;
CREATE POLICY "delete_oc_problem_cases" ON oc_problem_cases FOR DELETE
  TO authenticated USING (auth.uid() = created_by);

-- Warehouse damages table
CREATE TABLE IF NOT EXISTS oc_warehouse_damages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid REFERENCES branches(id) ON DELETE SET NULL,
  damage_date date NOT NULL DEFAULT CURRENT_DATE,
  case_code text NOT NULL DEFAULT '',
  product_detail text NOT NULL DEFAULT '',
  problem_description text NOT NULL DEFAULT '',
  damage_amount numeric NOT NULL DEFAULT 0,
  payment_status text NOT NULL DEFAULT 'ยังไม่ได้จ่าย',
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE oc_warehouse_damages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "select_oc_warehouse_damages" ON oc_warehouse_damages;
CREATE POLICY "select_oc_warehouse_damages" ON oc_warehouse_damages FOR SELECT
  TO authenticated USING (true);
DROP POLICY IF EXISTS "insert_oc_warehouse_damages" ON oc_warehouse_damages;
CREATE POLICY "insert_oc_warehouse_damages" ON oc_warehouse_damages FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = created_by);
DROP POLICY IF EXISTS "update_oc_warehouse_damages" ON oc_warehouse_damages;
CREATE POLICY "update_oc_warehouse_damages" ON oc_warehouse_damages FOR UPDATE
  TO authenticated USING (auth.uid() = created_by) WITH CHECK (auth.uid() = created_by);
DROP POLICY IF EXISTS "delete_oc_warehouse_damages" ON oc_warehouse_damages;
CREATE POLICY "delete_oc_warehouse_damages" ON oc_warehouse_damages FOR DELETE
  TO authenticated USING (auth.uid() = created_by);

-- Packing results table
CREATE TABLE IF NOT EXISTS oc_packing_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid REFERENCES branches(id) ON DELETE SET NULL,
  order_date date NOT NULL DEFAULT CURRENT_DATE,
  order_number text NOT NULL DEFAULT '',
  product_detail text NOT NULL DEFAULT '',
  quantity integer NOT NULL DEFAULT 0,
  store_name text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'รอคำตอบ',
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE oc_packing_results ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "select_oc_packing_results" ON oc_packing_results;
CREATE POLICY "select_oc_packing_results" ON oc_packing_results FOR SELECT
  TO authenticated USING (true);
DROP POLICY IF EXISTS "insert_oc_packing_results" ON oc_packing_results;
CREATE POLICY "insert_oc_packing_results" ON oc_packing_results FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = created_by);
DROP POLICY IF EXISTS "update_oc_packing_results" ON oc_packing_results;
CREATE POLICY "update_oc_packing_results" ON oc_packing_results FOR UPDATE
  TO authenticated USING (auth.uid() = created_by) WITH CHECK (auth.uid() = created_by);
DROP POLICY IF EXISTS "delete_oc_packing_results" ON oc_packing_results;
CREATE POLICY "delete_oc_packing_results" ON oc_packing_results FOR DELETE
  TO authenticated USING (auth.uid() = created_by);

-- Daily order logs table
CREATE TABLE IF NOT EXISTS oc_daily_order_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid REFERENCES branches(id) ON DELETE SET NULL,
  log_date date NOT NULL DEFAULT CURRENT_DATE,
  title text NOT NULL DEFAULT 'ศูนย์คัดแยกออเดอร์',
  total_orders integer NOT NULL DEFAULT 0,
  platform_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  carrier_list jsonb NOT NULL DEFAULT '[]'::jsonb,
  print_checks jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE oc_daily_order_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "select_oc_daily_order_logs" ON oc_daily_order_logs;
CREATE POLICY "select_oc_daily_order_logs" ON oc_daily_order_logs FOR SELECT
  TO authenticated USING (true);
DROP POLICY IF EXISTS "insert_oc_daily_order_logs" ON oc_daily_order_logs;
CREATE POLICY "insert_oc_daily_order_logs" ON oc_daily_order_logs FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = created_by);
DROP POLICY IF EXISTS "update_oc_daily_order_logs" ON oc_daily_order_logs;
CREATE POLICY "update_oc_daily_order_logs" ON oc_daily_order_logs FOR UPDATE
  TO authenticated USING (auth.uid() = created_by) WITH CHECK (auth.uid() = created_by);
DROP POLICY IF EXISTS "delete_oc_daily_order_logs" ON oc_daily_order_logs;
CREATE POLICY "delete_oc_daily_order_logs" ON oc_daily_order_logs FOR DELETE
  TO authenticated USING (auth.uid() = created_by);

-- Grant table access to authenticated role
GRANT SELECT, INSERT, UPDATE, DELETE ON oc_problem_cases TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON oc_warehouse_damages TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON oc_packing_results TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON oc_daily_order_logs TO authenticated;

-- Add updated_at triggers
CREATE OR REPLACE FUNCTION oc_update_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS oc_problem_cases_updated_at ON oc_problem_cases;
CREATE TRIGGER oc_problem_cases_updated_at BEFORE UPDATE ON oc_problem_cases
  FOR EACH ROW EXECUTE FUNCTION oc_update_updated_at();

DROP TRIGGER IF EXISTS oc_warehouse_damages_updated_at ON oc_warehouse_damages;
CREATE TRIGGER oc_warehouse_damages_updated_at BEFORE UPDATE ON oc_warehouse_damages
  FOR EACH ROW EXECUTE FUNCTION oc_update_updated_at();

DROP TRIGGER IF EXISTS oc_packing_results_updated_at ON oc_packing_results;
CREATE TRIGGER oc_packing_results_updated_at BEFORE UPDATE ON oc_packing_results
  FOR EACH ROW EXECUTE FUNCTION oc_update_updated_at();

DROP TRIGGER IF EXISTS oc_daily_order_logs_updated_at ON oc_daily_order_logs;
CREATE TRIGGER oc_daily_order_logs_updated_at BEFORE UPDATE ON oc_daily_order_logs
  FOR EACH ROW EXECUTE FUNCTION oc_update_updated_at();

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_oc_problem_cases_date ON oc_problem_cases(case_date);
CREATE INDEX IF NOT EXISTS idx_oc_warehouse_damages_date ON oc_warehouse_damages(damage_date);
CREATE INDEX IF NOT EXISTS idx_oc_packing_results_date ON oc_packing_results(order_date);
CREATE INDEX IF NOT EXISTS idx_oc_daily_order_logs_date ON oc_daily_order_logs(log_date);
