/*
# Create channel_types table and add buddy_credit withdraw type

## Summary
Creates a `channel_types` table as the single source of truth for withdraw/receive channel names,
their display labels, and behavioral properties (stock deduction, partner bill grouping).
Seeds it with all existing channels plus a new `buddy_credit` type for "ขายบัดดี้รอวางบิล"
that was previously incorrectly mapped to generic `credit_partner`.

## New Tables
- `channel_types`: Central registry of channel types
  - `id` (text, primary key) — internal enum value (e.g. 'credit_partner', 'buddy_credit')
  - `label` (text) — Thai display label
  - `import_labels` (text[]) — all strings from import files that map to this channel
  - `movement_direction` (text) — 'withdraw' or 'receive'
  - `should_deduct_stock` (boolean, default true)
  - `is_partner_bill` (boolean, default false)
  - `is_active` (boolean, default true)
  - `sort_order` (integer, default 0)

## Important Notes
1. Replaces hardcoded WITHDRAW_TYPE_MAP in import code.
2. `buddy_credit` is distinct from `credit_partner`:
   - `buddy_credit`: should_deduct_stock=true, is_partner_bill=true
   - `credit_partner`: should_deduct_stock=false, is_partner_bill=true
3. Import must do exact match against import_labels, failing on unknown channels.
*/

CREATE TABLE IF NOT EXISTS channel_types (
  id text PRIMARY KEY,
  label text NOT NULL,
  import_labels text[] NOT NULL DEFAULT '{}',
  movement_direction text NOT NULL DEFAULT 'withdraw',
  should_deduct_stock boolean NOT NULL DEFAULT true,
  is_partner_bill boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE channel_types ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "channel_types_select" ON channel_types;
CREATE POLICY "channel_types_select" ON channel_types FOR SELECT
  TO authenticated USING (true);

DROP POLICY IF EXISTS "channel_types_insert" ON channel_types;
CREATE POLICY "channel_types_insert" ON channel_types FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM user_roles ur
            JOIN roles r ON ur.role_id = r.id
            WHERE ur.user_id = auth.uid() AND r.name IN ('Owner', 'Super Admin', 'Admin', 'Manager'))
  );

DROP POLICY IF EXISTS "channel_types_update" ON channel_types;
CREATE POLICY "channel_types_update" ON channel_types FOR UPDATE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM user_roles ur
            JOIN roles r ON ur.role_id = r.id
            WHERE ur.user_id = auth.uid() AND r.name IN ('Owner', 'Super Admin', 'Admin', 'Manager'))
  ) WITH CHECK (
    EXISTS (SELECT 1 FROM user_roles ur
            JOIN roles r ON ur.role_id = r.id
            WHERE ur.user_id = auth.uid() AND r.name IN ('Owner', 'Super Admin', 'Admin', 'Manager'))
  );

-- Seed withdraw channel types
INSERT INTO channel_types (id, label, import_labels, movement_direction, should_deduct_stock, is_partner_bill, sort_order) VALUES
  ('storefront', 'ขายหน้าร้าน', ARRAY['ขายหน้าร้าน'], 'withdraw', true, false, 10),
  ('online_line', 'ขายไลน์แอด', ARRAY['ขายไลน์แอด'], 'withdraw', true, false, 20),
  ('online_tiktok', 'TikTok', ARRAY['Tiktok', 'TikTok'], 'withdraw', true, false, 30),
  ('online_shopee', 'Shopee', ARRAY['Shopee'], 'withdraw', true, false, 40),
  ('online_lazada', 'Lazada', ARRAY['Lazada'], 'withdraw', true, false, 50),
  ('express_spx', 'ส่งด่วน SPX', ARRAY['ส่งด่วน_SPX', 'ส่งด่วน SPX'], 'withdraw', true, false, 60),
  ('express_food', 'ส่งด่วน FOOD', ARRAY['ส่งด่วน_FOOD', 'ส่งด่วน FOOD'], 'withdraw', true, false, 70),
  ('credit_partner', 'ขายรอวางบิล', ARRAY['ขายรอวางบิล'], 'withdraw', false, true, 80),
  ('buddy_credit', 'ขายบัดดี้รอวางบิล', ARRAY['ขายบัดดี้รอวางบิล'], 'withdraw', true, true, 81),
  ('cost_partner', 'ขายราคาทุน', ARRAY['ขายราคาทุน'], 'withdraw', true, true, 82),
  ('adjust', 'ปรับสต๊อก', ARRAY['ปรับสต๊อก', 'ปรับสต็อก', 'โอนไปสาขาอื่น', 'รพส.ลาดพร้าว', 'ขายพม่า', 'หมอประสะ', 'รพส.ศรีวรา', 'พี่มด'], 'withdraw', true, false, 90),
  ('claim', 'ส่งเคลม', ARRAY['ส่งเคลม'], 'withdraw', true, false, 100),
  ('refill_storefront', 'เติมหน้าร้าน', ARRAY['เติมหน้าร้าน'], 'withdraw', true, false, 110),
  ('pook', 'ออกปุ๊ก', ARRAY['ออกปุ๊ก'], 'withdraw', true, false, 120),
  ('freebie', 'ของแถม', ARRAY['ของแถม'], 'withdraw', true, false, 130)
ON CONFLICT (id) DO NOTHING;

-- Seed receive channel types
INSERT INTO channel_types (id, label, import_labels, movement_direction, should_deduct_stock, is_partner_bill, sort_order) VALUES
  ('supplier', 'ซื้อเข้าจากซัพ', ARRAY['ซื้อเข้าจากซัพ', 'supplier'], 'receive', true, false, 10),
  ('supplier_credit', 'ซื้อเข้าจากบัตรเครดิต', ARRAY['ซื้อเข้าจากบัตรเครดิต', 'supplier_credit'], 'receive', true, false, 20),
  ('adjust_receive', 'ปรับสต็อก (รับ)', ARRAY['ปรับสต็อก', 'adjust'], 'receive', true, false, 90),
  ('transfer_from_storefront', 'โอนย้ายจากหน้าร้าน', ARRAY['โอนย้ายจากหน้าร้าน'], 'receive', true, false, 100),
  ('transfer_from_branch', 'โอนย้ายจากสาขาอื่น', ARRAY['โอนย้ายจากสาขาอื่น'], 'receive', true, false, 110),
  ('promo_return', 'ของแถมกลับ', ARRAY['ของแถมกลับ'], 'receive', true, false, 120),
  ('customer_return', 'ลูกค้าหน้าร้านเปลี่ยน/คืนสินค้า', ARRAY['ลูกค้าหน้าร้านเปลี่ยน/คืนสินค้า'], 'receive', true, false, 130),
  ('pook_return', 'กลับจากปุ๊ก', ARRAY['กลับจากปุ๊ก'], 'receive', true, false, 140),
  ('cancel_order', 'ลูกค้ายกเลิก', ARRAY['ลูกค้ายกเลิก'], 'receive', true, false, 150),
  ('freebie_receive', 'ของแถม (รับ)', ARRAY['ของแถม'], 'receive', true, false, 160)
ON CONFLICT (id) DO NOTHING;

CREATE INDEX IF NOT EXISTS idx_channel_types_import_labels ON channel_types USING gin (import_labels);
CREATE INDEX IF NOT EXISTS idx_channel_types_active ON channel_types (movement_direction, is_active);
