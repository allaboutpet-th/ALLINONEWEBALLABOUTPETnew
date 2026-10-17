/*
# Add updated_by column to sales_records

1. Changes
- Adds `updated_by` (uuid, nullable) to `sales_records`, referencing `profiles(id)`.
- Backfills existing rows: sets `updated_by` = `created_by` so old records show the original creator as the fallback responsible person.
- The existing `trg_sales_records_updated_at` trigger already maintains `updated_at` on every UPDATE, so no trigger changes are needed.

2. Security
- No RLS policy changes. The existing CRUD policies on `sales_records` remain unchanged — `updated_by` is just a data column written by the same authenticated users who already have INSERT/UPDATE access.

3. Important notes
- `updated_by` is nullable so old rows and edge cases are handled gracefully.
- Frontend will set `updated_by` on every INSERT and UPDATE (including close-day).
- When `updated_by` is null, the UI falls back to `created_by` for the responsible person name.
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'sales_records' AND column_name = 'updated_by'
  ) THEN
    ALTER TABLE sales_records ADD COLUMN updated_by uuid REFERENCES profiles(id) ON DELETE SET NULL;
  END IF;
END $$;

-- Backfill: use created_by as fallback for existing rows
UPDATE sales_records SET updated_by = created_by WHERE updated_by IS NULL AND created_by IS NOT NULL;
