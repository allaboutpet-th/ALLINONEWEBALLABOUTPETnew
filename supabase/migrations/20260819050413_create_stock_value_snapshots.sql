/*
# Create stock_value_snapshots table for daily stock value history

## Problem
The dashboard currently computes stock value live every time, so "yesterday's" value
always shows today's value. This makes historical data misleading.

## Solution
Create a `stock_value_snapshots` table that stores a per-branch, per-day snapshot of
total stock value (quantity * cost_price). A PL/pgSQL function `snapshot_stock_value`
computes the current value and upserts it for a given date. The frontend calls this
function for today's date on each dashboard load, ensuring today's snapshot is always
current. Historical snapshots remain frozen.

## New Tables
- `stock_value_snapshots`
  - `id` (uuid PK)
  - `branch_id` (uuid, nullable — null means "all branches")
  - `snapshot_date` (date — the Bangkok-calendar day this snapshot represents)
  - `total_value` (numeric — sum of quantity * cost_price for active lots)
  - `total_quantity` (numeric — sum of quantity for active lots)
  - `lot_count` (integer — number of active lots)
  - `created_at` (timestamptz)
  - Unique constraint on (branch_id, snapshot_date)

## Functions
- `snapshot_stock_value(p_date date DEFAULT NULL)` — SECURITY DEFINER
  Computes current stock value from active lots and upserts into stock_value_snapshots.
  If p_date is NULL, uses current Bangkok date.
  Handles both per-branch and all-branches (null branch_id) snapshots.

## Security
- RLS enabled on stock_value_snapshots
- SELECT: authenticated users can read
- INSERT/UPDATE: authenticated users can write (the function runs as SECURITY DEFINER)
- DELETE: authenticated users can delete
*/

CREATE TABLE IF NOT EXISTS stock_value_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid REFERENCES branches(id) ON DELETE CASCADE,
  snapshot_date date NOT NULL,
  total_value numeric DEFAULT 0,
  total_quantity numeric DEFAULT 0,
  lot_count integer DEFAULT 0,
  created_at timestamptz DEFAULT now(),
  UNIQUE (branch_id, snapshot_date)
);

ALTER TABLE stock_value_snapshots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_stock_snapshots" ON stock_value_snapshots;
CREATE POLICY "select_stock_snapshots"
ON stock_value_snapshots FOR SELECT
TO authenticated USING (true);

DROP POLICY IF EXISTS "insert_stock_snapshots" ON stock_value_snapshots;
CREATE POLICY "insert_stock_snapshots"
ON stock_value_snapshots FOR INSERT
TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "update_stock_snapshots" ON stock_value_snapshots;
CREATE POLICY "update_stock_snapshots"
ON stock_value_snapshots FOR UPDATE
TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "delete_stock_snapshots" ON stock_value_snapshots;
CREATE POLICY "delete_stock_snapshots"
ON stock_value_snapshots FOR DELETE
TO authenticated USING (true);

CREATE INDEX IF NOT EXISTS idx_stock_snapshots_date ON stock_value_snapshots(snapshot_date);
CREATE INDEX IF NOT EXISTS idx_stock_snapshots_branch_date ON stock_value_snapshots(branch_id, snapshot_date);

-- Function to snapshot current stock value for a given date
-- When p_branch_id is NULL, snapshots total across all branches
-- When p_branch_id is provided, snapshots for that specific branch
CREATE OR REPLACE FUNCTION snapshot_stock_value(
  p_date date DEFAULT NULL,
  p_branch_id uuid DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_date date := COALESCE(p_date, (now() AT TIME ZONE 'Asia/Bangkok')::date);
  v_total_value numeric := 0;
  v_total_qty numeric := 0;
  v_lot_count integer := 0;
BEGIN
  SELECT
    COALESCE(SUM(l.quantity * l.cost_price), 0),
    COALESCE(SUM(l.quantity), 0),
    COUNT(*)
  INTO v_total_value, v_total_qty, v_lot_count
  FROM lots l
  WHERE l.is_active = true
    AND (p_branch_id IS NULL OR l.branch_id = p_branch_id);

  INSERT INTO stock_value_snapshots (branch_id, snapshot_date, total_value, total_quantity, lot_count)
  VALUES (p_branch_id, v_date, v_total_value, v_total_qty, v_lot_count)
  ON CONFLICT (branch_id, snapshot_date)
  DO UPDATE SET
    total_value = EXCLUDED.total_value,
    total_quantity = EXCLUDED.total_quantity,
    lot_count = EXCLUDED.lot_count,
    created_at = now();
END;
$$;

GRANT EXECUTE ON FUNCTION snapshot_stock_value(date, uuid) TO authenticated;
