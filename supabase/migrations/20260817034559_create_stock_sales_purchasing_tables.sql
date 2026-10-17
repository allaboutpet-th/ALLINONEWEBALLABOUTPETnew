/*
# Stock · Sales · Purchasing — Core Commerce Tables

## Summary
Creates the full commerce data model: products (parent + variants), lots
(old/new batch tracking with per-platform pricing), stock movements,
sales records, sales targets, returns, sales issues, suppliers, purchase
requests, and purchase orders with PR→PO relationship.

## New Tables
1. products — parent/variant/plain products, branch-scoped
2. product_variants — child variants with own SKU/price/cost
3. lots — batch tracking, old/new, per-platform prices, CHECK quantity >= 0
4. stock_movements — receive/withdraw/transfer, branch-scoped
5. sales_records — daily per-branch with channel breakdown
6. sales_targets — daily/monthly targets per branch
7. returns — product returns with optional stock restore
8. sales_issues — problem reports with status/escalation
9. suppliers — vendor directory
10. purchase_requests — procurement requests
11. purchase_request_items — PR line items
12. purchase_orders — POs with source_pr_id (1 PR → many POs)
13. purchase_order_items — PO line items

## Security
- RLS on every table, scoped via get_module_access()
- SELECT: view or full access; INSERT/UPDATE/DELETE: full access only
*/

-- Sequences first (needed by functions)
DO $$ BEGIN
  CREATE SEQUENCE IF NOT EXISTS pr_seq START 1;
  CREATE SEQUENCE IF NOT EXISTS po_seq START 1;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ============================================================
-- 1. PRODUCTS
-- ============================================================

CREATE TABLE IF NOT EXISTS products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  brand text,
  category text,
  sku text UNIQUE,
  barcode text,
  description text,
  image_url text,
  product_type text NOT NULL DEFAULT 'plain' CHECK (product_type IN ('parent', 'variant', 'plain')),
  parent_id uuid REFERENCES products(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'discontinued')),
  branch_id uuid REFERENCES branches(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_products_parent ON products (parent_id);
CREATE INDEX IF NOT EXISTS idx_products_branch ON products (branch_id);
CREATE INDEX IF NOT EXISTS idx_products_status ON products (status);
CREATE INDEX IF NOT EXISTS idx_products_name ON products (name);
CREATE INDEX IF NOT EXISTS idx_products_sku ON products (sku);

-- ============================================================
-- 2. PRODUCT VARIANTS
-- ============================================================

CREATE TABLE IF NOT EXISTS product_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  name text NOT NULL,
  sku text UNIQUE,
  barcode text,
  price numeric(12,2) NOT NULL DEFAULT 0,
  cost_price numeric(12,2) NOT NULL DEFAULT 0,
  image_url text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_product_variants_product ON product_variants (product_id);

-- ============================================================
-- 3. LOTS
-- ============================================================

CREATE TABLE IF NOT EXISTS lots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid REFERENCES products(id) ON DELETE CASCADE,
  variant_id uuid REFERENCES product_variants(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES branches(id) ON DELETE SET NULL,
  lot_number text,
  lot_type text NOT NULL DEFAULT 'new' CHECK (lot_type IN ('old', 'new')),
  cost_price numeric(12,2) NOT NULL DEFAULT 0,
  sell_price numeric(12,2) NOT NULL DEFAULT 0,
  quantity int NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  expiry_date date,
  price_storefront numeric(12,2) NOT NULL DEFAULT 0,
  price_tiktok numeric(12,2) NOT NULL DEFAULT 0,
  price_shopee numeric(12,2) NOT NULL DEFAULT 0,
  price_lazada numeric(12,2) NOT NULL DEFAULT 0,
  price_line numeric(12,2) NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lots_product ON lots (product_id);
CREATE INDEX IF NOT EXISTS idx_lots_variant ON lots (variant_id);
CREATE INDEX IF NOT EXISTS idx_lots_branch ON lots (branch_id);
CREATE INDEX IF NOT EXISTS idx_lots_expiry ON lots (expiry_date);

-- ============================================================
-- 4. STOCK MOVEMENTS
-- ============================================================

CREATE TABLE IF NOT EXISTS stock_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  variant_id uuid REFERENCES product_variants(id) ON DELETE SET NULL,
  lot_id uuid REFERENCES lots(id) ON DELETE SET NULL,
  branch_id uuid NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  from_branch_id uuid REFERENCES branches(id) ON DELETE SET NULL,
  to_branch_id uuid REFERENCES branches(id) ON DELETE SET NULL,
  movement_type text NOT NULL CHECK (movement_type IN ('receive', 'withdraw', 'transfer', 'adjust', 'return')),
  quantity int NOT NULL,
  unit_cost numeric(12,2),
  reason text,
  reference_type text,
  reference_id uuid,
  created_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stock_movements_product ON stock_movements (product_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_branch ON stock_movements (branch_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_type ON stock_movements (movement_type);
CREATE INDEX IF NOT EXISTS idx_stock_movements_created ON stock_movements (created_at DESC);

-- ============================================================
-- 5. SALES RECORDS
-- ============================================================

CREATE TABLE IF NOT EXISTS sales_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  date date NOT NULL DEFAULT CURRENT_DATE,
  total_amount numeric(12,2) NOT NULL DEFAULT 0,
  bill_count int NOT NULL DEFAULT 0,
  amount_storefront numeric(12,2) NOT NULL DEFAULT 0,
  amount_line_branch numeric(12,2) NOT NULL DEFAULT 0,
  amount_line_oa numeric(12,2) NOT NULL DEFAULT 0,
  target_amount numeric(12,2) NOT NULL DEFAULT 0,
  is_closed boolean NOT NULL DEFAULT false,
  note text,
  created_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (branch_id, date)
);

CREATE INDEX IF NOT EXISTS idx_sales_records_branch ON sales_records (branch_id);
CREATE INDEX IF NOT EXISTS idx_sales_records_date ON sales_records (date);

-- ============================================================
-- 6. SALES TARGETS
-- ============================================================

CREATE TABLE IF NOT EXISTS sales_targets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  target_type text NOT NULL CHECK (target_type IN ('daily', 'monthly')),
  target_date date NOT NULL,
  amount numeric(12,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (branch_id, target_type, target_date)
);

CREATE INDEX IF NOT EXISTS idx_sales_targets_branch ON sales_targets (branch_id);

-- ============================================================
-- 7. RETURNS
-- ============================================================

CREATE TABLE IF NOT EXISTS returns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid REFERENCES products(id) ON DELETE SET NULL,
  branch_id uuid NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  amount numeric(12,2) NOT NULL DEFAULT 0,
  quantity int NOT NULL DEFAULT 1,
  reason text,
  restore_stock boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processed', 'rejected')),
  created_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_returns_branch ON returns (branch_id);
CREATE INDEX IF NOT EXISTS idx_returns_product ON returns (product_id);

-- ============================================================
-- 8. SALES ISSUES
-- ============================================================

CREATE TABLE IF NOT EXISTS sales_issues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  severity text NOT NULL DEFAULT 'medium' CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved', 'escalated')),
  assigned_to uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sales_issues_branch ON sales_issues (branch_id);
CREATE INDEX IF NOT EXISTS idx_sales_issues_status ON sales_issues (status);

-- ============================================================
-- 9. SUPPLIERS
-- ============================================================

CREATE TABLE IF NOT EXISTS suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  contact_name text,
  phone text,
  email text,
  address text,
  branch_id uuid REFERENCES branches(id) ON DELETE SET NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_suppliers_branch ON suppliers (branch_id);

-- ============================================================
-- 10. PURCHASE REQUESTS
-- ============================================================

CREATE TABLE IF NOT EXISTS purchase_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pr_number text UNIQUE NOT NULL,
  supplier_id uuid REFERENCES suppliers(id) ON DELETE SET NULL,
  branch_id uuid NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  expected_date date,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'closed')),
  total_amount numeric(12,2) NOT NULL DEFAULT 0,
  note text,
  approved_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  approved_at timestamptz,
  created_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_purchase_requests_branch ON purchase_requests (branch_id);
CREATE INDEX IF NOT EXISTS idx_purchase_requests_status ON purchase_requests (status);

-- ============================================================
-- 11. PURCHASE REQUEST ITEMS
-- ============================================================

CREATE TABLE IF NOT EXISTS purchase_request_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_request_id uuid NOT NULL REFERENCES purchase_requests(id) ON DELETE CASCADE,
  product_id uuid REFERENCES products(id) ON DELETE SET NULL,
  name text NOT NULL,
  quantity int NOT NULL DEFAULT 1,
  unit_price numeric(12,2) NOT NULL DEFAULT 0,
  subtotal numeric(12,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pr_items_pr ON purchase_request_items (purchase_request_id);

-- ============================================================
-- 12. PURCHASE ORDERS
-- ============================================================

CREATE TABLE IF NOT EXISTS purchase_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  po_number text UNIQUE NOT NULL,
  source_pr_id uuid REFERENCES purchase_requests(id) ON DELETE SET NULL,
  supplier_id uuid REFERENCES suppliers(id) ON DELETE SET NULL,
  branch_id uuid NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  expected_date date,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'partial', 'received', 'cancelled')),
  total_amount numeric(12,2) NOT NULL DEFAULT 0,
  note text,
  created_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_purchase_orders_branch ON purchase_orders (branch_id);
CREATE INDEX IF NOT EXISTS idx_purchase_orders_status ON purchase_orders (status);
CREATE INDEX IF NOT EXISTS idx_purchase_orders_pr ON purchase_orders (source_pr_id);

-- ============================================================
-- 13. PURCHASE ORDER ITEMS
-- ============================================================

CREATE TABLE IF NOT EXISTS purchase_order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_order_id uuid NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
  product_id uuid REFERENCES products(id) ON DELETE SET NULL,
  name text NOT NULL,
  quantity int NOT NULL DEFAULT 1,
  received_quantity int NOT NULL DEFAULT 0,
  unit_price numeric(12,2) NOT NULL DEFAULT 0,
  subtotal numeric(12,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_po_items_po ON purchase_order_items (purchase_order_id);

-- ============================================================
-- 14. AUTO-GENERATE FUNCTIONS (after sequences exist)
-- ============================================================

CREATE OR REPLACE FUNCTION generate_pr_number()
RETURNS text
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT 'PR-' || to_char(now(), 'YYYYMMDD') || '-' || lpad((nextval('pr_seq') % 10000)::text, 4, '0')
$$;

CREATE OR REPLACE FUNCTION generate_po_number()
RETURNS text
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT 'PO-' || to_char(now(), 'YYYYMMDD') || '-' || lpad((nextval('po_seq') % 10000)::text, 4, '0')
$$;

-- ============================================================
-- 15. TRIGGERS — updated_at
-- ============================================================

DROP TRIGGER IF EXISTS trg_products_updated_at ON products;
CREATE TRIGGER trg_products_updated_at BEFORE UPDATE ON products
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_product_variants_updated_at ON product_variants;
CREATE TRIGGER trg_product_variants_updated_at BEFORE UPDATE ON product_variants
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_lots_updated_at ON lots;
CREATE TRIGGER trg_lots_updated_at BEFORE UPDATE ON lots
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_sales_records_updated_at ON sales_records;
CREATE TRIGGER trg_sales_records_updated_at BEFORE UPDATE ON sales_records
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_sales_targets_updated_at ON sales_targets;
CREATE TRIGGER trg_sales_targets_updated_at BEFORE UPDATE ON sales_targets
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_returns_updated_at ON returns;
CREATE TRIGGER trg_returns_updated_at BEFORE UPDATE ON returns
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_sales_issues_updated_at ON sales_issues;
CREATE TRIGGER trg_sales_issues_updated_at BEFORE UPDATE ON sales_issues
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_suppliers_updated_at ON suppliers;
CREATE TRIGGER trg_suppliers_updated_at BEFORE UPDATE ON suppliers
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_purchase_requests_updated_at ON purchase_requests;
CREATE TRIGGER trg_purchase_requests_updated_at BEFORE UPDATE ON purchase_requests
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_purchase_orders_updated_at ON purchase_orders;
CREATE TRIGGER trg_purchase_orders_updated_at BEFORE UPDATE ON purchase_orders
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ============================================================
-- 16. ROW LEVEL SECURITY
-- ============================================================

ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE lots ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_targets ENABLE ROW LEVEL SECURITY;
ALTER TABLE returns ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_issues ENABLE ROW LEVEL SECURITY;
ALTER TABLE suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_request_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_order_items ENABLE ROW LEVEL SECURITY;

-- ---- products ----
DROP POLICY IF EXISTS "products_select" ON products;
CREATE POLICY "products_select" ON products FOR SELECT
  TO authenticated USING (get_module_access('stock') IN ('view', 'full'));
DROP POLICY IF EXISTS "products_insert" ON products;
CREATE POLICY "products_insert" ON products FOR INSERT
  TO authenticated WITH CHECK (get_module_access('stock') = 'full');
DROP POLICY IF EXISTS "products_update" ON products;
CREATE POLICY "products_update" ON products FOR UPDATE
  TO authenticated USING (get_module_access('stock') = 'full')
  WITH CHECK (get_module_access('stock') = 'full');
DROP POLICY IF EXISTS "products_delete" ON products;
CREATE POLICY "products_delete" ON products FOR DELETE
  TO authenticated USING (get_module_access('stock') = 'full');

-- ---- product_variants ----
DROP POLICY IF EXISTS "product_variants_select" ON product_variants;
CREATE POLICY "product_variants_select" ON product_variants FOR SELECT
  TO authenticated USING (get_module_access('stock') IN ('view', 'full'));
DROP POLICY IF EXISTS "product_variants_insert" ON product_variants;
CREATE POLICY "product_variants_insert" ON product_variants FOR INSERT
  TO authenticated WITH CHECK (get_module_access('stock') = 'full');
DROP POLICY IF EXISTS "product_variants_update" ON product_variants;
CREATE POLICY "product_variants_update" ON product_variants FOR UPDATE
  TO authenticated USING (get_module_access('stock') = 'full')
  WITH CHECK (get_module_access('stock') = 'full');
DROP POLICY IF EXISTS "product_variants_delete" ON product_variants;
CREATE POLICY "product_variants_delete" ON product_variants FOR DELETE
  TO authenticated USING (get_module_access('stock') = 'full');

-- ---- lots ----
DROP POLICY IF EXISTS "lots_select" ON lots;
CREATE POLICY "lots_select" ON lots FOR SELECT
  TO authenticated USING (get_module_access('stock') IN ('view', 'full'));
DROP POLICY IF EXISTS "lots_insert" ON lots;
CREATE POLICY "lots_insert" ON lots FOR INSERT
  TO authenticated WITH CHECK (get_module_access('stock') = 'full');
DROP POLICY IF EXISTS "lots_update" ON lots;
CREATE POLICY "lots_update" ON lots FOR UPDATE
  TO authenticated USING (get_module_access('stock') = 'full')
  WITH CHECK (get_module_access('stock') = 'full');
DROP POLICY IF EXISTS "lots_delete" ON lots;
CREATE POLICY "lots_delete" ON lots FOR DELETE
  TO authenticated USING (get_module_access('stock') = 'full');

-- ---- stock_movements ----
DROP POLICY IF EXISTS "stock_movements_select" ON stock_movements;
CREATE POLICY "stock_movements_select" ON stock_movements FOR SELECT
  TO authenticated USING (get_module_access('stock') IN ('view', 'full'));
DROP POLICY IF EXISTS "stock_movements_insert" ON stock_movements;
CREATE POLICY "stock_movements_insert" ON stock_movements FOR INSERT
  TO authenticated WITH CHECK (get_module_access('stock') = 'full');

-- ---- sales_records ----
DROP POLICY IF EXISTS "sales_records_select" ON sales_records;
CREATE POLICY "sales_records_select" ON sales_records FOR SELECT
  TO authenticated USING (get_module_access('sales') IN ('view', 'full'));
DROP POLICY IF EXISTS "sales_records_insert" ON sales_records;
CREATE POLICY "sales_records_insert" ON sales_records FOR INSERT
  TO authenticated WITH CHECK (get_module_access('sales') = 'full');
DROP POLICY IF EXISTS "sales_records_update" ON sales_records;
CREATE POLICY "sales_records_update" ON sales_records FOR UPDATE
  TO authenticated USING (get_module_access('sales') = 'full')
  WITH CHECK (get_module_access('sales') = 'full');
DROP POLICY IF EXISTS "sales_records_delete" ON sales_records;
CREATE POLICY "sales_records_delete" ON sales_records FOR DELETE
  TO authenticated USING (get_module_access('sales') = 'full');

-- ---- sales_targets ----
DROP POLICY IF EXISTS "sales_targets_select" ON sales_targets;
CREATE POLICY "sales_targets_select" ON sales_targets FOR SELECT
  TO authenticated USING (get_module_access('sales') IN ('view', 'full'));
DROP POLICY IF EXISTS "sales_targets_insert" ON sales_targets;
CREATE POLICY "sales_targets_insert" ON sales_targets FOR INSERT
  TO authenticated WITH CHECK (get_module_access('sales') = 'full');
DROP POLICY IF EXISTS "sales_targets_update" ON sales_targets;
CREATE POLICY "sales_targets_update" ON sales_targets FOR UPDATE
  TO authenticated USING (get_module_access('sales') = 'full')
  WITH CHECK (get_module_access('sales') = 'full');
DROP POLICY IF EXISTS "sales_targets_delete" ON sales_targets;
CREATE POLICY "sales_targets_delete" ON sales_targets FOR DELETE
  TO authenticated USING (get_module_access('sales') = 'full');

-- ---- returns ----
DROP POLICY IF EXISTS "returns_select" ON returns;
CREATE POLICY "returns_select" ON returns FOR SELECT
  TO authenticated USING (get_module_access('sales') IN ('view', 'full'));
DROP POLICY IF EXISTS "returns_insert" ON returns;
CREATE POLICY "returns_insert" ON returns FOR INSERT
  TO authenticated WITH CHECK (get_module_access('sales') = 'full');
DROP POLICY IF EXISTS "returns_update" ON returns;
CREATE POLICY "returns_update" ON returns FOR UPDATE
  TO authenticated USING (get_module_access('sales') = 'full')
  WITH CHECK (get_module_access('sales') = 'full');
DROP POLICY IF EXISTS "returns_delete" ON returns;
CREATE POLICY "returns_delete" ON returns FOR DELETE
  TO authenticated USING (get_module_access('sales') = 'full');

-- ---- sales_issues ----
DROP POLICY IF EXISTS "sales_issues_select" ON sales_issues;
CREATE POLICY "sales_issues_select" ON sales_issues FOR SELECT
  TO authenticated USING (get_module_access('sales') IN ('view', 'full'));
DROP POLICY IF EXISTS "sales_issues_insert" ON sales_issues;
CREATE POLICY "sales_issues_insert" ON sales_issues FOR INSERT
  TO authenticated WITH CHECK (get_module_access('sales') = 'full');
DROP POLICY IF EXISTS "sales_issues_update" ON sales_issues;
CREATE POLICY "sales_issues_update" ON sales_issues FOR UPDATE
  TO authenticated USING (get_module_access('sales') = 'full')
  WITH CHECK (get_module_access('sales') = 'full');
DROP POLICY IF EXISTS "sales_issues_delete" ON sales_issues;
CREATE POLICY "sales_issues_delete" ON sales_issues FOR DELETE
  TO authenticated USING (get_module_access('sales') = 'full');

-- ---- suppliers ----
DROP POLICY IF EXISTS "suppliers_select" ON suppliers;
CREATE POLICY "suppliers_select" ON suppliers FOR SELECT
  TO authenticated USING (get_module_access('purchasing') IN ('view', 'full'));
DROP POLICY IF EXISTS "suppliers_insert" ON suppliers;
CREATE POLICY "suppliers_insert" ON suppliers FOR INSERT
  TO authenticated WITH CHECK (get_module_access('purchasing') = 'full');
DROP POLICY IF EXISTS "suppliers_update" ON suppliers;
CREATE POLICY "suppliers_update" ON suppliers FOR UPDATE
  TO authenticated USING (get_module_access('purchasing') = 'full')
  WITH CHECK (get_module_access('purchasing') = 'full');
DROP POLICY IF EXISTS "suppliers_delete" ON suppliers;
CREATE POLICY "suppliers_delete" ON suppliers FOR DELETE
  TO authenticated USING (get_module_access('purchasing') = 'full');

-- ---- purchase_requests ----
DROP POLICY IF EXISTS "purchase_requests_select" ON purchase_requests;
CREATE POLICY "purchase_requests_select" ON purchase_requests FOR SELECT
  TO authenticated USING (get_module_access('purchasing') IN ('view', 'full'));
DROP POLICY IF EXISTS "purchase_requests_insert" ON purchase_requests;
CREATE POLICY "purchase_requests_insert" ON purchase_requests FOR INSERT
  TO authenticated WITH CHECK (get_module_access('purchasing') = 'full');
DROP POLICY IF EXISTS "purchase_requests_update" ON purchase_requests;
CREATE POLICY "purchase_requests_update" ON purchase_requests FOR UPDATE
  TO authenticated USING (get_module_access('purchasing') = 'full')
  WITH CHECK (get_module_access('purchasing') = 'full');
DROP POLICY IF EXISTS "purchase_requests_delete" ON purchase_requests;
CREATE POLICY "purchase_requests_delete" ON purchase_requests FOR DELETE
  TO authenticated USING (get_module_access('purchasing') = 'full');

-- ---- purchase_request_items ----
DROP POLICY IF EXISTS "pr_items_select" ON purchase_request_items;
CREATE POLICY "pr_items_select" ON purchase_request_items FOR SELECT
  TO authenticated USING (get_module_access('purchasing') IN ('view', 'full'));
DROP POLICY IF EXISTS "pr_items_insert" ON purchase_request_items;
CREATE POLICY "pr_items_insert" ON purchase_request_items FOR INSERT
  TO authenticated WITH CHECK (get_module_access('purchasing') = 'full');
DROP POLICY IF EXISTS "pr_items_delete" ON purchase_request_items;
CREATE POLICY "pr_items_delete" ON purchase_request_items FOR DELETE
  TO authenticated USING (get_module_access('purchasing') = 'full');

-- ---- purchase_orders ----
DROP POLICY IF EXISTS "purchase_orders_select" ON purchase_orders;
CREATE POLICY "purchase_orders_select" ON purchase_orders FOR SELECT
  TO authenticated USING (get_module_access('purchasing') IN ('view', 'full'));
DROP POLICY IF EXISTS "purchase_orders_insert" ON purchase_orders;
CREATE POLICY "purchase_orders_insert" ON purchase_orders FOR INSERT
  TO authenticated WITH CHECK (get_module_access('purchasing') = 'full');
DROP POLICY IF EXISTS "purchase_orders_update" ON purchase_orders;
CREATE POLICY "purchase_orders_update" ON purchase_orders FOR UPDATE
  TO authenticated USING (get_module_access('purchasing') = 'full')
  WITH CHECK (get_module_access('purchasing') = 'full');
DROP POLICY IF EXISTS "purchase_orders_delete" ON purchase_orders;
CREATE POLICY "purchase_orders_delete" ON purchase_orders FOR DELETE
  TO authenticated USING (get_module_access('purchasing') = 'full');

-- ---- purchase_order_items ----
DROP POLICY IF EXISTS "po_items_select" ON purchase_order_items;
CREATE POLICY "po_items_select" ON purchase_order_items FOR SELECT
  TO authenticated USING (get_module_access('purchasing') IN ('view', 'full'));
DROP POLICY IF EXISTS "po_items_insert" ON purchase_order_items;
CREATE POLICY "po_items_insert" ON purchase_order_items FOR INSERT
  TO authenticated WITH CHECK (get_module_access('purchasing') = 'full');
DROP POLICY IF EXISTS "po_items_delete" ON purchase_order_items;
CREATE POLICY "po_items_delete" ON purchase_order_items FOR DELETE
  TO authenticated USING (get_module_access('purchasing') = 'full');
