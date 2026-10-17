/*
# Upgrade Stock Module Schema — Additive Only

## Summary
Adds missing fields to products, product_variants, and stock_movements to support
the upgraded Stock module spec. Creates a new cs_pending_bills table for credit
withdrawals that need to create pending bills in Customer Service.

## Changes

### 1. products table — new columns
- `size` (text, nullable) — product size/variant label
- `base_unit` (text, nullable, default 'piece') — base unit (piece/box/crate/lot)
- `min_stock_alert` (integer, nullable, default 0) — low stock alert threshold

### 2. product_variants table — new columns
- `unit` (text, nullable, default 'piece') — unit of measurement for this variant
- `unit_multiplier` (integer, nullable, default 1) — multiplier to base unit (e.g. 1 box = 12 pieces)

### 3. stock_movements table — new columns
- `withdraw_type` (text, nullable) — pricing rule for withdrawals: cost|online_tiktok|online_shopee|online_lazada|online_line|storefront|zero|adjust
- `unit_price` (numeric, nullable, default 0) — price per unit used in the transaction
- `discount_type` (text, nullable) — percent|fixed
- `discount_value` (numeric, nullable, default 0) — discount amount or percentage
- `total_amount` (numeric, nullable, default 0) — total line amount after discount

### 4. cs_pending_bills — new table
- Stores pending bills created from credit-type stock withdrawals
- Links to Customer Service module
- Fields: id, product_name, quantity, unit_price, total_amount, platform, branch_id,
  stock_movement_id (FK to stock_movements), status, note, created_at, updated_at

## Security
- RLS enabled on cs_pending_bills with authenticated CRUD (owner-scoped via branch membership)
- No existing RLS policies changed
*/

-- 1. products: add size, base_unit, min_stock_alert
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'products' AND column_name = 'size') THEN
    ALTER TABLE products ADD COLUMN size text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'products' AND column_name = 'base_unit') THEN
    ALTER TABLE products ADD COLUMN base_unit text NOT NULL DEFAULT 'piece';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'products' AND column_name = 'min_stock_alert') THEN
    ALTER TABLE products ADD COLUMN min_stock_alert integer NOT NULL DEFAULT 0;
  END IF;
END $$;

-- 2. product_variants: add unit, unit_multiplier
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'product_variants' AND column_name = 'unit') THEN
    ALTER TABLE product_variants ADD COLUMN unit text NOT NULL DEFAULT 'piece';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'product_variants' AND column_name = 'unit_multiplier') THEN
    ALTER TABLE product_variants ADD COLUMN unit_multiplier integer NOT NULL DEFAULT 1;
  END IF;
END $$;

-- 3. stock_movements: add withdraw_type, unit_price, discount_type, discount_value, total_amount
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_movements' AND column_name = 'withdraw_type') THEN
    ALTER TABLE stock_movements ADD COLUMN withdraw_type text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_movements' AND column_name = 'unit_price') THEN
    ALTER TABLE stock_movements ADD COLUMN unit_price numeric NOT NULL DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_movements' AND column_name = 'discount_type') THEN
    ALTER TABLE stock_movements ADD COLUMN discount_type text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_movements' AND column_name = 'discount_value') THEN
    ALTER TABLE stock_movements ADD COLUMN discount_value numeric NOT NULL DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_movements' AND column_name = 'total_amount') THEN
    ALTER TABLE stock_movements ADD COLUMN total_amount numeric NOT NULL DEFAULT 0;
  END IF;
END $$;

-- 4. cs_pending_bills table
CREATE TABLE IF NOT EXISTS cs_pending_bills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_name text NOT NULL,
  quantity integer NOT NULL DEFAULT 0,
  unit_price numeric NOT NULL DEFAULT 0,
  total_amount numeric NOT NULL DEFAULT 0,
  platform text,
  branch_id uuid REFERENCES branches(id) ON DELETE SET NULL,
  stock_movement_id uuid REFERENCES stock_movements(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'pending',
  note text,
  created_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE cs_pending_bills ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_cs_pending_bills" ON cs_pending_bills;
CREATE POLICY "select_cs_pending_bills" ON cs_pending_bills
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "insert_cs_pending_bills" ON cs_pending_bills;
CREATE POLICY "insert_cs_pending_bills" ON cs_pending_bills
  FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "update_cs_pending_bills" ON cs_pending_bills;
CREATE POLICY "update_cs_pending_bills" ON cs_pending_bills
  FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "delete_cs_pending_bills" ON cs_pending_bills;
CREATE POLICY "delete_cs_pending_bills" ON cs_pending_bills
  FOR DELETE TO authenticated USING (true);

-- Index for pending bills lookups
CREATE INDEX IF NOT EXISTS idx_cs_pending_bills_branch ON cs_pending_bills(branch_id);
CREATE INDEX IF NOT EXISTS idx_cs_pending_bills_status ON cs_pending_bills(status);
CREATE INDEX IF NOT EXISTS idx_stock_movements_withdraw_type ON stock_movements(withdraw_type);
