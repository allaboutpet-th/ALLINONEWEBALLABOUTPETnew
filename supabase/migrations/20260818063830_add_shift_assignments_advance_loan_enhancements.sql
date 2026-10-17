/*
# Shift assignments, advance/loan reason + paid tracking with audit trail

## Summary
1. New table `shift_assignments` — flexible per-day shift roster for employees.
   - One employee can be assigned the same shift on consecutive days.
   - One employee can have multiple shifts on the same day (e.g. morning + afternoon).
   - No uniqueness constraint on (user_id, date) — multiple shifts per day allowed.
2. Add `reason` column to `advances` (already exists on type but ensure column).
3. Add `reason` column to `loans` for loan request justification.
4. Add `paid_by`, `paid_at` columns to `advance_installments` and `loan_installments`
   so managers can mark individual installments as "paid" (cash handover) separately
   from "deducted" (salary deduction).
5. Add `is_paid` boolean to installments for quick filtering.
6. Add audit columns: `paid_undo_by`, `paid_undo_at` for undo tracking.

## Tables
- `shift_assignments`: id, user_id, shift_id, branch_id, assignment_date, note, created_by, created_at, updated_at
- Modified `advances`: add `reason` text column if not exists
- Modified `loans`: add `reason` text column
- Modified `advance_installments`: add is_paid, paid_by, paid_at, paid_undo_by, paid_undo_at
- Modified `loan_installments`: add is_paid, paid_by, paid_at, paid_undo_by, paid_undo_at

## Security
- RLS enabled on shift_assignments with authenticated CRUD policies.
*/

-- shift_assignments table
CREATE TABLE IF NOT EXISTS shift_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  shift_id uuid NOT NULL REFERENCES shifts(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES branches(id) ON DELETE SET NULL,
  assignment_date date NOT NULL,
  note text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_shift_assignments_user_date ON shift_assignments(user_id, assignment_date);
CREATE INDEX IF NOT EXISTS idx_shift_assignments_date ON shift_assignments(assignment_date);
CREATE INDEX IF NOT EXISTS idx_shift_assignments_branch ON shift_assignments(branch_id);

ALTER TABLE shift_assignments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_shift_assignments" ON shift_assignments;
CREATE POLICY "select_own_shift_assignments" ON shift_assignments FOR SELECT
  TO authenticated USING (true);

DROP POLICY IF EXISTS "insert_shift_assignments" ON shift_assignments;
CREATE POLICY "insert_shift_assignments" ON shift_assignments FOR INSERT
  TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "update_shift_assignments" ON shift_assignments;
CREATE POLICY "update_shift_assignments" ON shift_assignments FOR UPDATE
  TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "delete_shift_assignments" ON shift_assignments;
CREATE POLICY "delete_shift_assignments" ON shift_assignments FOR DELETE
  TO authenticated USING (true);

-- Add reason to advances if not exists
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'advances' AND column_name = 'reason') THEN
    ALTER TABLE advances ADD COLUMN reason text;
  END IF;
END $$;

-- Add reason to loans
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'loans' AND column_name = 'reason') THEN
    ALTER TABLE loans ADD COLUMN reason text;
  END IF;
END $$;

-- Add paid tracking to advance_installments
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'advance_installments' AND column_name = 'is_paid') THEN
    ALTER TABLE advance_installments ADD COLUMN is_paid boolean NOT NULL DEFAULT false;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'advance_installments' AND column_name = 'paid_by') THEN
    ALTER TABLE advance_installments ADD COLUMN paid_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'advance_installments' AND column_name = 'paid_at') THEN
    ALTER TABLE advance_installments ADD COLUMN paid_at timestamptz;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'advance_installments' AND column_name = 'paid_undo_by') THEN
    ALTER TABLE advance_installments ADD COLUMN paid_undo_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'advance_installments' AND column_name = 'paid_undo_at') THEN
    ALTER TABLE advance_installments ADD COLUMN paid_undo_at timestamptz;
  END IF;
END $$;

-- Add paid tracking to loan_installments
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'loan_installments' AND column_name = 'is_paid') THEN
    ALTER TABLE loan_installments ADD COLUMN is_paid boolean NOT NULL DEFAULT false;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'loan_installments' AND column_name = 'paid_by') THEN
    ALTER TABLE loan_installments ADD COLUMN paid_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'loan_installments' AND column_name = 'paid_at') THEN
    ALTER TABLE loan_installments ADD COLUMN paid_at timestamptz;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'loan_installments' AND column_name = 'paid_undo_by') THEN
    ALTER TABLE loan_installments ADD COLUMN paid_undo_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'loan_installments' AND column_name = 'paid_undo_at') THEN
    ALTER TABLE loan_installments ADD COLUMN paid_undo_at timestamptz;
  END IF;
END $$;
