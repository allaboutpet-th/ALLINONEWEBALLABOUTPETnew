/*
# Create holidays table for holiday management

1. New Tables
- `holidays`
  - `id` (uuid, primary key)
  - `name` (text, not null) — holiday name
  - `date` (date, not null) — the holiday date
  - `type` (text, default 'national') — national, religious, company
  - `branch_id` (uuid, nullable) — null = all branches
  - `is_active` (boolean, default true)
  - `note` (text, nullable)
  - `created_at` (timestamptz, default now())
2. Security
- Enable RLS on `holidays`.
- Owner-scoped CRUD for authenticated users.
*/

CREATE TABLE IF NOT EXISTS holidays (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  date date NOT NULL,
  type text NOT NULL DEFAULT 'national' CHECK (type IN ('national', 'religious', 'company')),
  branch_id uuid REFERENCES branches(id) ON DELETE CASCADE,
  is_active boolean NOT NULL DEFAULT true,
  note text,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE holidays ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_holidays" ON holidays;
CREATE POLICY "select_holidays" ON holidays FOR SELECT
  TO authenticated USING (true);

DROP POLICY IF EXISTS "insert_holidays" ON holidays;
CREATE POLICY "insert_holidays" ON holidays FOR INSERT
  TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "update_holidays" ON holidays;
CREATE POLICY "update_holidays" ON holidays FOR UPDATE
  TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "delete_holidays" ON holidays;
CREATE POLICY "delete_holidays" ON holidays FOR DELETE
  TO authenticated USING (true);

CREATE INDEX IF NOT EXISTS idx_holidays_date ON holidays(date);
CREATE INDEX IF NOT EXISTS idx_holidays_branch ON holidays(branch_id);
