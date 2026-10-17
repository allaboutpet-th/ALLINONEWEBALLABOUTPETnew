/*
# Online · Marketing · Customer Service — Tables

## Summary
Creates the data model for three new module groups:
1. Online commerce: online_customers, online_orders, online_order_items
2. Marketing: promotions, campaigns, content_plans
3. Customer Service: cs_returns, cs_claims, cs_complaints, cs_followups, cs_reviews, partner_bills

## New Tables (18 total)

### Online
- `online_customers` — customer directory (name, phone, platform, address, notes), branch-scoped
- `online_orders` — orders from TikTok/Shopee/Lazada/LINE, linked to customer, branch-scoped
- `online_order_items` — line items per order, linked to products from Stock module

### Marketing
- `promotions` — promo codes with discount type (percent/fixed), date range, usage tracking
- `campaigns` — ad campaigns with budget, spend, revenue, ROI
- `content_plans` — content calendar (topic, platform, type, publish date, status)

### Customer Service
- `cs_returns` — product returns with customer/platform/product, status tracking
- `cs_claims` — warranty/damage claims with status tracking
- `cs_complaints` — complaints with severity and escalation
- `cs_followups` — follow-up appointments with customers
- `cs_reviews` — customer reviews with star rating and sentiment flag
- `partner_bills` — partner (buddy/Nike) bills with lot labels, amounts, paid status

## Security
- RLS on every table, scoped via get_module_access()
- SELECT: view or full access; INSERT/UPDATE/DELETE: full access only
- All tables branch-scoped where applicable
- FK to products (Stock module), branches, profiles
*/

-- Sequence for online order numbers
DO $$ BEGIN
  CREATE SEQUENCE IF NOT EXISTS online_order_seq START 1;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ============================================================
-- 1. ONLINE CUSTOMERS
-- ============================================================

CREATE TABLE IF NOT EXISTS online_customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  phone text,
  email text,
  platform text CHECK (platform IN ('tiktok', 'shopee', 'lazada', 'line', 'other')),
  platform_username text,
  address text,
  notes text,
  branch_id uuid REFERENCES branches(id) ON DELETE SET NULL,
  total_spent numeric(12,2) NOT NULL DEFAULT 0,
  order_count int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_online_customers_branch ON online_customers (branch_id);
CREATE INDEX IF NOT EXISTS idx_online_customers_phone ON online_customers (phone);
CREATE INDEX IF NOT EXISTS idx_online_customers_platform ON online_customers (platform);

-- ============================================================
-- 2. ONLINE ORDERS
-- ============================================================

CREATE TABLE IF NOT EXISTS online_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number text UNIQUE NOT NULL,
  customer_id uuid REFERENCES online_customers(id) ON DELETE SET NULL,
  platform text NOT NULL CHECK (platform IN ('tiktok', 'shopee', 'lazada', 'line')),
  branch_id uuid NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'to_ship', 'shipped', 'completed', 'cancelled', 'returned')),
  subtotal numeric(12,2) NOT NULL DEFAULT 0,
  discount numeric(12,2) NOT NULL DEFAULT 0,
  shipping_cost numeric(12,2) NOT NULL DEFAULT 0,
  platform_fee numeric(12,2) NOT NULL DEFAULT 0,
  total_amount numeric(12,2) NOT NULL DEFAULT 0,
  net_profit numeric(12,2) NOT NULL DEFAULT 0,
  tracking_number text,
  shipping_provider text,
  note text,
  created_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_online_orders_branch ON online_orders (branch_id);
CREATE INDEX IF NOT EXISTS idx_online_orders_status ON online_orders (status);
CREATE INDEX IF NOT EXISTS idx_online_orders_platform ON online_orders (platform);
CREATE INDEX IF NOT EXISTS idx_online_orders_customer ON online_orders (customer_id);

-- ============================================================
-- 3. ONLINE ORDER ITEMS
-- ============================================================

CREATE TABLE IF NOT EXISTS online_order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  online_order_id uuid NOT NULL REFERENCES online_orders(id) ON DELETE CASCADE,
  product_id uuid REFERENCES products(id) ON DELETE SET NULL,
  product_name text NOT NULL,
  quantity int NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_price numeric(12,2) NOT NULL DEFAULT 0,
  cost_price numeric(12,2) NOT NULL DEFAULT 0,
  discount numeric(12,2) NOT NULL DEFAULT 0,
  subtotal numeric(12,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_online_order_items_order ON online_order_items (online_order_id);
CREATE INDEX IF NOT EXISTS idx_online_order_items_product ON online_order_items (product_id);

-- ============================================================
-- 4. PROMOTIONS
-- ============================================================

CREATE TABLE IF NOT EXISTS promotions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  code text UNIQUE,
  discount_type text NOT NULL CHECK (discount_type IN ('percent', 'fixed')),
  discount_value numeric(12,2) NOT NULL DEFAULT 0,
  start_date date NOT NULL DEFAULT CURRENT_DATE,
  end_date date,
  is_active boolean NOT NULL DEFAULT true,
  usage_count int NOT NULL DEFAULT 0,
  usage_limit int,
  revenue_generated numeric(12,2) NOT NULL DEFAULT 0,
  branch_id uuid REFERENCES branches(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_promotions_branch ON promotions (branch_id);
CREATE INDEX IF NOT EXISTS idx_promotions_active ON promotions (is_active);

-- ============================================================
-- 5. CAMPAIGNS
-- ============================================================

CREATE TABLE IF NOT EXISTS campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  platform text CHECK (platform IN ('tiktok', 'shopee', 'lazada', 'line', 'facebook', 'instagram', 'other')),
  budget numeric(12,2) NOT NULL DEFAULT 0,
  spend numeric(12,2) NOT NULL DEFAULT 0,
  revenue numeric(12,2) NOT NULL DEFAULT 0,
  start_date date NOT NULL DEFAULT CURRENT_DATE,
  end_date date,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'ended', 'cancelled')),
  branch_id uuid REFERENCES branches(id) ON DELETE SET NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_campaigns_branch ON campaigns (branch_id);
CREATE INDEX IF NOT EXISTS idx_campaigns_status ON campaigns (status);

-- ============================================================
-- 6. CONTENT PLANS
-- ============================================================

CREATE TABLE IF NOT EXISTS content_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  platform text CHECK (platform IN ('tiktok', 'shopee', 'lazada', 'line', 'facebook', 'instagram', 'youtube', 'other')),
  content_type text NOT NULL CHECK (content_type IN ('video', 'image', 'live', 'story', 'reel', 'post', 'other')),
  publish_date date NOT NULL DEFAULT CURRENT_DATE,
  status text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'in_progress', 'published', 'cancelled')),
  note text,
  branch_id uuid REFERENCES branches(id) ON DELETE SET NULL,
  created_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_content_plans_branch ON content_plans (branch_id);
CREATE INDEX IF NOT EXISTS idx_content_plans_date ON content_plans (publish_date);
CREATE INDEX IF NOT EXISTS idx_content_plans_status ON content_plans (status);

-- ============================================================
-- 7. CS RETURNS
-- ============================================================

CREATE TABLE IF NOT EXISTS cs_returns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_name text NOT NULL,
  customer_phone text,
  platform text CHECK (platform IN ('tiktok', 'shopee', 'lazada', 'line', 'storefront', 'other')),
  product_id uuid REFERENCES products(id) ON DELETE SET NULL,
  product_name text,
  amount numeric(12,2) NOT NULL DEFAULT 0,
  quantity int NOT NULL DEFAULT 1,
  reason text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'reviewing', 'approved', 'refunded', 'rejected')),
  branch_id uuid NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  created_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cs_returns_branch ON cs_returns (branch_id);
CREATE INDEX IF NOT EXISTS idx_cs_returns_status ON cs_returns (status);

-- ============================================================
-- 8. CS CLAIMS
-- ============================================================

CREATE TABLE IF NOT EXISTS cs_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_name text NOT NULL,
  customer_phone text,
  platform text CHECK (platform IN ('tiktok', 'shopee', 'lazada', 'line', 'storefront', 'other')),
  product_id uuid REFERENCES products(id) ON DELETE SET NULL,
  product_name text,
  description text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved', 'rejected')),
  branch_id uuid NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  created_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cs_claims_branch ON cs_claims (branch_id);
CREATE INDEX IF NOT EXISTS idx_cs_claims_status ON cs_claims (status);

-- ============================================================
-- 9. CS COMPLAINTS
-- ============================================================

CREATE TABLE IF NOT EXISTS cs_complaints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_name text NOT NULL,
  customer_phone text,
  severity text NOT NULL DEFAULT 'medium' CHECK (severity IN ('low', 'medium', 'high')),
  description text,
  is_escalated boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'escalated')),
  branch_id uuid NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  created_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cs_complaints_branch ON cs_complaints (branch_id);
CREATE INDEX IF NOT EXISTS idx_cs_complaints_status ON cs_complaints (status);

-- ============================================================
-- 10. CS FOLLOW-UPS
-- ============================================================

CREATE TABLE IF NOT EXISTS cs_followups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_name text NOT NULL,
  customer_phone text,
  followup_date date NOT NULL DEFAULT CURRENT_DATE,
  note text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done', 'skipped')),
  branch_id uuid NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  created_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cs_followups_branch ON cs_followups (branch_id);
CREATE INDEX IF NOT EXISTS idx_cs_followups_date ON cs_followups (followup_date);
CREATE INDEX IF NOT EXISTS idx_cs_followups_status ON cs_followups (status);

-- ============================================================
-- 11. CS REVIEWS
-- ============================================================

CREATE TABLE IF NOT EXISTS cs_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_name text,
  platform text CHECK (platform IN ('tiktok', 'shopee', 'lazada', 'line', 'google', 'other')),
  rating int NOT NULL DEFAULT 5 CHECK (rating >= 1 AND rating <= 5),
  comment text,
  is_negative boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'responded', 'ignored')),
  branch_id uuid REFERENCES branches(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cs_reviews_branch ON cs_reviews (branch_id);
CREATE INDEX IF NOT EXISTS idx_cs_reviews_rating ON cs_reviews (rating);

-- ============================================================
-- 12. PARTNER BILLS
-- ============================================================

CREATE TABLE IF NOT EXISTS partner_bills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner text NOT NULL CHECK (partner IN ('buddy', 'nike', 'other')),
  product_id uuid REFERENCES products(id) ON DELETE SET NULL,
  product_name text,
  product_image_url text,
  lot_label text CHECK (lot_label IN ('old', 'new')),
  quantity int NOT NULL DEFAULT 0,
  unit_price numeric(12,2) NOT NULL DEFAULT 0,
  total_amount numeric(12,2) NOT NULL DEFAULT 0,
  branch_id uuid REFERENCES branches(id) ON DELETE SET NULL,
  is_billed boolean NOT NULL DEFAULT false,
  billed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_partner_bills_branch ON partner_bills (branch_id);
CREATE INDEX IF NOT EXISTS idx_partner_bills_partner ON partner_bills (partner);
CREATE INDEX IF NOT EXISTS idx_partner_bills_billed ON partner_bills (is_billed);

-- ============================================================
-- 13. AUTO-GENERATE FUNCTION
-- ============================================================

CREATE OR REPLACE FUNCTION generate_online_order_number()
RETURNS text
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT 'ON-' || to_char(now(), 'YYYYMMDD') || '-' || lpad((nextval('online_order_seq') % 10000)::text, 4, '0')
$$;

-- ============================================================
-- 14. TRIGGERS — updated_at
-- ============================================================

DROP TRIGGER IF EXISTS trg_online_customers_updated_at ON online_customers;
CREATE TRIGGER trg_online_customers_updated_at BEFORE UPDATE ON online_customers
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_online_orders_updated_at ON online_orders;
CREATE TRIGGER trg_online_orders_updated_at BEFORE UPDATE ON online_orders
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_promotions_updated_at ON promotions;
CREATE TRIGGER trg_promotions_updated_at BEFORE UPDATE ON promotions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_campaigns_updated_at ON campaigns;
CREATE TRIGGER trg_campaigns_updated_at BEFORE UPDATE ON campaigns
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_content_plans_updated_at ON content_plans;
CREATE TRIGGER trg_content_plans_updated_at BEFORE UPDATE ON content_plans
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_cs_returns_updated_at ON cs_returns;
CREATE TRIGGER trg_cs_returns_updated_at BEFORE UPDATE ON cs_returns
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_cs_claims_updated_at ON cs_claims;
CREATE TRIGGER trg_cs_claims_updated_at BEFORE UPDATE ON cs_claims
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_cs_complaints_updated_at ON cs_complaints;
CREATE TRIGGER trg_cs_complaints_updated_at BEFORE UPDATE ON cs_complaints
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_cs_followups_updated_at ON cs_followups;
CREATE TRIGGER trg_cs_followups_updated_at BEFORE UPDATE ON cs_followups
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_cs_reviews_updated_at ON cs_reviews;
CREATE TRIGGER trg_cs_reviews_updated_at BEFORE UPDATE ON cs_reviews
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_partner_bills_updated_at ON partner_bills;
CREATE TRIGGER trg_partner_bills_updated_at BEFORE UPDATE ON partner_bills
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ============================================================
-- 15. ROW LEVEL SECURITY
-- ============================================================

ALTER TABLE online_customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE online_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE online_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE promotions ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE content_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE cs_returns ENABLE ROW LEVEL SECURITY;
ALTER TABLE cs_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE cs_complaints ENABLE ROW LEVEL SECURITY;
ALTER TABLE cs_followups ENABLE ROW LEVEL SECURITY;
ALTER TABLE cs_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE partner_bills ENABLE ROW LEVEL SECURITY;

-- Helper: create standard 4-policy set for a table scoped to a module
-- We write them inline for clarity.

-- ---- online_customers (module: online) ----
DROP POLICY IF EXISTS "online_customers_select" ON online_customers;
CREATE POLICY "online_customers_select" ON online_customers FOR SELECT
  TO authenticated USING (get_module_access('online') IN ('view', 'full'));
DROP POLICY IF EXISTS "online_customers_insert" ON online_customers;
CREATE POLICY "online_customers_insert" ON online_customers FOR INSERT
  TO authenticated WITH CHECK (get_module_access('online') = 'full');
DROP POLICY IF EXISTS "online_customers_update" ON online_customers;
CREATE POLICY "online_customers_update" ON online_customers FOR UPDATE
  TO authenticated USING (get_module_access('online') = 'full')
  WITH CHECK (get_module_access('online') = 'full');
DROP POLICY IF EXISTS "online_customers_delete" ON online_customers;
CREATE POLICY "online_customers_delete" ON online_customers FOR DELETE
  TO authenticated USING (get_module_access('online') = 'full');

-- ---- online_orders (module: online) ----
DROP POLICY IF EXISTS "online_orders_select" ON online_orders;
CREATE POLICY "online_orders_select" ON online_orders FOR SELECT
  TO authenticated USING (get_module_access('online') IN ('view', 'full'));
DROP POLICY IF EXISTS "online_orders_insert" ON online_orders;
CREATE POLICY "online_orders_insert" ON online_orders FOR INSERT
  TO authenticated WITH CHECK (get_module_access('online') = 'full');
DROP POLICY IF EXISTS "online_orders_update" ON online_orders;
CREATE POLICY "online_orders_update" ON online_orders FOR UPDATE
  TO authenticated USING (get_module_access('online') = 'full')
  WITH CHECK (get_module_access('online') = 'full');
DROP POLICY IF EXISTS "online_orders_delete" ON online_orders;
CREATE POLICY "online_orders_delete" ON online_orders FOR DELETE
  TO authenticated USING (get_module_access('online') = 'full');

-- ---- online_order_items (module: online) ----
DROP POLICY IF EXISTS "online_order_items_select" ON online_order_items;
CREATE POLICY "online_order_items_select" ON online_order_items FOR SELECT
  TO authenticated USING (get_module_access('online') IN ('view', 'full'));
DROP POLICY IF EXISTS "online_order_items_insert" ON online_order_items;
CREATE POLICY "online_order_items_insert" ON online_order_items FOR INSERT
  TO authenticated WITH CHECK (get_module_access('online') = 'full');
DROP POLICY IF EXISTS "online_order_items_delete" ON online_order_items;
CREATE POLICY "online_order_items_delete" ON online_order_items FOR DELETE
  TO authenticated USING (get_module_access('online') = 'full');

-- ---- promotions (module: marketing) ----
DROP POLICY IF EXISTS "promotions_select" ON promotions;
CREATE POLICY "promotions_select" ON promotions FOR SELECT
  TO authenticated USING (get_module_access('marketing') IN ('view', 'full'));
DROP POLICY IF EXISTS "promotions_insert" ON promotions;
CREATE POLICY "promotions_insert" ON promotions FOR INSERT
  TO authenticated WITH CHECK (get_module_access('marketing') = 'full');
DROP POLICY IF EXISTS "promotions_update" ON promotions;
CREATE POLICY "promotions_update" ON promotions FOR UPDATE
  TO authenticated USING (get_module_access('marketing') = 'full')
  WITH CHECK (get_module_access('marketing') = 'full');
DROP POLICY IF EXISTS "promotions_delete" ON promotions;
CREATE POLICY "promotions_delete" ON promotions FOR DELETE
  TO authenticated USING (get_module_access('marketing') = 'full');

-- ---- campaigns (module: marketing) ----
DROP POLICY IF EXISTS "campaigns_select" ON campaigns;
CREATE POLICY "campaigns_select" ON campaigns FOR SELECT
  TO authenticated USING (get_module_access('marketing') IN ('view', 'full'));
DROP POLICY IF EXISTS "campaigns_insert" ON campaigns;
CREATE POLICY "campaigns_insert" ON campaigns FOR INSERT
  TO authenticated WITH CHECK (get_module_access('marketing') = 'full');
DROP POLICY IF EXISTS "campaigns_update" ON campaigns;
CREATE POLICY "campaigns_update" ON campaigns FOR UPDATE
  TO authenticated USING (get_module_access('marketing') = 'full')
  WITH CHECK (get_module_access('marketing') = 'full');
DROP POLICY IF EXISTS "campaigns_delete" ON campaigns;
CREATE POLICY "campaigns_delete" ON campaigns FOR DELETE
  TO authenticated USING (get_module_access('marketing') = 'full');

-- ---- content_plans (module: marketing) ----
DROP POLICY IF EXISTS "content_plans_select" ON content_plans;
CREATE POLICY "content_plans_select" ON content_plans FOR SELECT
  TO authenticated USING (get_module_access('marketing') IN ('view', 'full'));
DROP POLICY IF EXISTS "content_plans_insert" ON content_plans;
CREATE POLICY "content_plans_insert" ON content_plans FOR INSERT
  TO authenticated WITH CHECK (get_module_access('marketing') = 'full');
DROP POLICY IF EXISTS "content_plans_update" ON content_plans;
CREATE POLICY "content_plans_update" ON content_plans FOR UPDATE
  TO authenticated USING (get_module_access('marketing') = 'full')
  WITH CHECK (get_module_access('marketing') = 'full');
DROP POLICY IF EXISTS "content_plans_delete" ON content_plans;
CREATE POLICY "content_plans_delete" ON content_plans FOR DELETE
  TO authenticated USING (get_module_access('marketing') = 'full');

-- ---- cs_returns (module: customer_service) ----
DROP POLICY IF EXISTS "cs_returns_select" ON cs_returns;
CREATE POLICY "cs_returns_select" ON cs_returns FOR SELECT
  TO authenticated USING (get_module_access('customer_service') IN ('view', 'full'));
DROP POLICY IF EXISTS "cs_returns_insert" ON cs_returns;
CREATE POLICY "cs_returns_insert" ON cs_returns FOR INSERT
  TO authenticated WITH CHECK (get_module_access('customer_service') = 'full');
DROP POLICY IF EXISTS "cs_returns_update" ON cs_returns;
CREATE POLICY "cs_returns_update" ON cs_returns FOR UPDATE
  TO authenticated USING (get_module_access('customer_service') = 'full')
  WITH CHECK (get_module_access('customer_service') = 'full');
DROP POLICY IF EXISTS "cs_returns_delete" ON cs_returns;
CREATE POLICY "cs_returns_delete" ON cs_returns FOR DELETE
  TO authenticated USING (get_module_access('customer_service') = 'full');

-- ---- cs_claims (module: customer_service) ----
DROP POLICY IF EXISTS "cs_claims_select" ON cs_claims;
CREATE POLICY "cs_claims_select" ON cs_claims FOR SELECT
  TO authenticated USING (get_module_access('customer_service') IN ('view', 'full'));
DROP POLICY IF EXISTS "cs_claims_insert" ON cs_claims;
CREATE POLICY "cs_claims_insert" ON cs_claims FOR INSERT
  TO authenticated WITH CHECK (get_module_access('customer_service') = 'full');
DROP POLICY IF EXISTS "cs_claims_update" ON cs_claims;
CREATE POLICY "cs_claims_update" ON cs_claims FOR UPDATE
  TO authenticated USING (get_module_access('customer_service') = 'full')
  WITH CHECK (get_module_access('customer_service') = 'full');
DROP POLICY IF EXISTS "cs_claims_delete" ON cs_claims;
CREATE POLICY "cs_claims_delete" ON cs_claims FOR DELETE
  TO authenticated USING (get_module_access('customer_service') = 'full');

-- ---- cs_complaints (module: customer_service) ----
DROP POLICY IF EXISTS "cs_complaints_select" ON cs_complaints;
CREATE POLICY "cs_complaints_select" ON cs_complaints FOR SELECT
  TO authenticated USING (get_module_access('customer_service') IN ('view', 'full'));
DROP POLICY IF EXISTS "cs_complaints_insert" ON cs_complaints;
CREATE POLICY "cs_complaints_insert" ON cs_complaints FOR INSERT
  TO authenticated WITH CHECK (get_module_access('customer_service') = 'full');
DROP POLICY IF EXISTS "cs_complaints_update" ON cs_complaints;
CREATE POLICY "cs_complaints_update" ON cs_complaints FOR UPDATE
  TO authenticated USING (get_module_access('customer_service') = 'full')
  WITH CHECK (get_module_access('customer_service') = 'full');
DROP POLICY IF EXISTS "cs_complaints_delete" ON cs_complaints;
CREATE POLICY "cs_complaints_delete" ON cs_complaints FOR DELETE
  TO authenticated USING (get_module_access('customer_service') = 'full');

-- ---- cs_followups (module: customer_service) ----
DROP POLICY IF EXISTS "cs_followups_select" ON cs_followups;
CREATE POLICY "cs_followups_select" ON cs_followups FOR SELECT
  TO authenticated USING (get_module_access('customer_service') IN ('view', 'full'));
DROP POLICY IF EXISTS "cs_followups_insert" ON cs_followups;
CREATE POLICY "cs_followups_insert" ON cs_followups FOR INSERT
  TO authenticated WITH CHECK (get_module_access('customer_service') = 'full');
DROP POLICY IF EXISTS "cs_followups_update" ON cs_followups;
CREATE POLICY "cs_followups_update" ON cs_followups FOR UPDATE
  TO authenticated USING (get_module_access('customer_service') = 'full')
  WITH CHECK (get_module_access('customer_service') = 'full');
DROP POLICY IF EXISTS "cs_followups_delete" ON cs_followups;
CREATE POLICY "cs_followups_delete" ON cs_followups FOR DELETE
  TO authenticated USING (get_module_access('customer_service') = 'full');

-- ---- cs_reviews (module: customer_service) ----
DROP POLICY IF EXISTS "cs_reviews_select" ON cs_reviews;
CREATE POLICY "cs_reviews_select" ON cs_reviews FOR SELECT
  TO authenticated USING (get_module_access('customer_service') IN ('view', 'full'));
DROP POLICY IF EXISTS "cs_reviews_insert" ON cs_reviews;
CREATE POLICY "cs_reviews_insert" ON cs_reviews FOR INSERT
  TO authenticated WITH CHECK (get_module_access('customer_service') = 'full');
DROP POLICY IF EXISTS "cs_reviews_update" ON cs_reviews;
CREATE POLICY "cs_reviews_update" ON cs_reviews FOR UPDATE
  TO authenticated USING (get_module_access('customer_service') = 'full')
  WITH CHECK (get_module_access('customer_service') = 'full');
DROP POLICY IF EXISTS "cs_reviews_delete" ON cs_reviews;
CREATE POLICY "cs_reviews_delete" ON cs_reviews FOR DELETE
  TO authenticated USING (get_module_access('customer_service') = 'full');

-- ---- partner_bills (module: customer_service) ----
DROP POLICY IF EXISTS "partner_bills_select" ON partner_bills;
CREATE POLICY "partner_bills_select" ON partner_bills FOR SELECT
  TO authenticated USING (get_module_access('customer_service') IN ('view', 'full'));
DROP POLICY IF EXISTS "partner_bills_insert" ON partner_bills;
CREATE POLICY "partner_bills_insert" ON partner_bills FOR INSERT
  TO authenticated WITH CHECK (get_module_access('customer_service') = 'full');
DROP POLICY IF EXISTS "partner_bills_update" ON partner_bills;
CREATE POLICY "partner_bills_update" ON partner_bills FOR UPDATE
  TO authenticated USING (get_module_access('customer_service') = 'full')
  WITH CHECK (get_module_access('customer_service') = 'full');
DROP POLICY IF EXISTS "partner_bills_delete" ON partner_bills;
CREATE POLICY "partner_bills_delete" ON partner_bills FOR DELETE
  TO authenticated USING (get_module_access('customer_service') = 'full');
