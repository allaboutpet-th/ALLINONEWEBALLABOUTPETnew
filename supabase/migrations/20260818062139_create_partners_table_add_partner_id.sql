/*
# Create partners table + add partner_id to partner_bills and stock_movements

## Summary
Creates a new `partners` table to store partner/customer names dynamically (replacing hardcoded 'buddy'|'nike'|'other').
Adds `partner_id` foreign key to `partner_bills` and `stock_movements` so withdrawals can be linked to specific partners.
Seeds initial partners: Buddy, Nike (credit partners), and sample cost partners (รพส.ลาดพร้าว, หมอประนะ, รพส.ศรีวรา).

## New Tables
- `partners`
  - `id` (uuid, PK)
  - `name` (text, not null) — partner display name
  - `is_credit_partner` (boolean, default true) — appears in "ขายรอวางบิล" group
  - `is_cost_partner` (boolean, default false) — appears in "ขายราคาทุน" group
  - `phone` (text, nullable)
  - `is_active` (boolean, default true)
  - `created_at` (timestamptz)
  - `updated_at` (timestamptz)

## Modified Tables
- `partner_bills` — add `partner_id` (uuid, nullable, FK to partners)
- `stock_movements` — add `partner_id` (uuid, nullable, FK to partners)

## Security
- RLS enabled on `partners` with authenticated CRUD (all authenticated users can read/write)
- No existing RLS policies changed on partner_bills or stock_movements

## Notes
1. The existing `partner` text column on partner_bills is kept for backwards compatibility.
2. New records will use `partner_id` instead. The PartnerBills page will filter by `partner_id`.
3. Partners can be both credit and cost partners (both booleans true).
*/

CREATE TABLE IF NOT EXISTS partners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  is_credit_partner boolean NOT NULL DEFAULT true,
  is_cost_partner boolean NOT NULL DEFAULT false,
  phone text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE partners ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_partners" ON partners;
CREATE POLICY "select_partners" ON partners
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "insert_partners" ON partners;
CREATE POLICY "insert_partners" ON partners
  FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "update_partners" ON partners;
CREATE POLICY "update_partners" ON partners
  FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "delete_partners" ON partners;
CREATE POLICY "delete_partners" ON partners
  FOR DELETE TO authenticated USING (true);

-- Add partner_id to partner_bills
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'partner_bills' AND column_name = 'partner_id') THEN
    ALTER TABLE partner_bills ADD COLUMN partner_id uuid REFERENCES partners(id) ON DELETE SET NULL;
  END IF;
END $$;

-- Add partner_id to stock_movements
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'stock_movements' AND column_name = 'partner_id') THEN
    ALTER TABLE stock_movements ADD COLUMN partner_id uuid REFERENCES partners(id) ON DELETE SET NULL;
  END IF;
END $$;

-- Seed initial partners
INSERT INTO partners (name, is_credit_partner, is_cost_partner) VALUES
  ('Buddy', true, false),
  ('Nike', true, false),
  ('รพส.ลาดพร้าว', false, true),
  ('หมอประนะ', false, true),
  ('รพส.ศรีวรา', false, true)
ON CONFLICT DO NOTHING;

CREATE INDEX IF NOT EXISTS idx_partners_active ON partners(is_active);
CREATE INDEX IF NOT EXISTS idx_partner_bills_partner_id ON partner_bills(partner_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_partner_id ON stock_movements(partner_id);
