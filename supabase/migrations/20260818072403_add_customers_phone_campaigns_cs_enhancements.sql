/*
# Customer phone lookup, campaign content, CS complaint resolution notes

## Summary
1. Create `customers` table — stores customer phone numbers and names. When a phone number is entered in a sales form, the system looks up purchase history by joining through `online_order_items` and `sales_records`.
2. Add `customer_phone` to `sales_records` — so POS sales can be linked to a customer by phone.
3. Add `content_detail` and `response_result` columns to `campaigns` — for recording marketing content/promotion details and response results.
4. Add `resolution_note` column to `cs_complaints` — for recording how a complaint was resolved.
5. Add `customer_id` to `cs_complaints` — FK to customers table for linking complaints to customer history.

## Tables
- `customers`: id, phone (unique), name, note, branch_id, created_at, updated_at
- Modified `sales_records`: add `customer_phone` text
- Modified `campaigns`: add `content_detail` text, `response_result` text
- Modified `cs_complaints`: add `resolution_note` text, `customer_id` uuid FK

## Security
- RLS enabled on `customers` with authenticated CRUD policies.
*/

-- Create customers table
CREATE TABLE IF NOT EXISTS customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone text UNIQUE,
  name text,
  note text,
  branch_id uuid REFERENCES branches(id) ON DELETE SET NULL,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone);
CREATE INDEX IF NOT EXISTS idx_customers_branch ON customers(branch_id);

ALTER TABLE customers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_customers" ON customers;
CREATE POLICY "select_customers" ON customers FOR SELECT
  TO authenticated USING (true);

DROP POLICY IF EXISTS "insert_customers" ON customers;
CREATE POLICY "insert_customers" ON customers FOR INSERT
  TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "update_customers" ON customers;
CREATE POLICY "update_customers" ON customers FOR UPDATE
  TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "delete_customers" ON customers;
CREATE POLICY "delete_customers" ON customers FOR DELETE
  TO authenticated USING (true);

-- Add customer_phone to sales_records
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'sales_records' AND column_name = 'customer_phone') THEN
    ALTER TABLE sales_records ADD COLUMN customer_phone text;
  END IF;
END $$;

-- Add content_detail and response_result to campaigns
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'campaigns' AND column_name = 'content_detail') THEN
    ALTER TABLE campaigns ADD COLUMN content_detail text;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'campaigns' AND column_name = 'response_result') THEN
    ALTER TABLE campaigns ADD COLUMN response_result text;
  END IF;
END $$;

-- Add resolution_note and customer_id to cs_complaints
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'cs_complaints' AND column_name = 'resolution_note') THEN
    ALTER TABLE cs_complaints ADD COLUMN resolution_note text;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'cs_complaints' AND column_name = 'customer_id') THEN
    ALTER TABLE cs_complaints ADD COLUMN customer_id uuid REFERENCES customers(id) ON DELETE SET NULL;
  END IF;
END $$;
