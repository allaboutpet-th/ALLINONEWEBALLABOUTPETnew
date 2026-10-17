/*
# Enhance Lot Management System

## Summary
This migration adds three automated lot management features:
1. Auto-re-tag "new" lots as "old" after 15 days
2. Auto-delete empty lots (quantity = 0) after 2 days of inactivity
3. Enforce maximum 10 active lots per product per branch

## Changes

### 1. New column: `emptied_at` on `lots`
- Tracks when a lot's quantity first reached 0
- NULL when lot has stock; set to now() when quantity hits 0
- Reset to NULL when lot is refilled (quantity > 0)
- Used by the cleanup function to identify lots ready for deletion

### 2. Trigger: `trg_lots_track_emptied_at`
- BEFORE UPDATE trigger on `lots`
- When quantity transitions to 0: sets `emptied_at = now()`
- When quantity transitions back above 0: clears `emptied_at = NULL`

### 3. Trigger: `trg_lots_max_ten_check`
- BEFORE INSERT trigger on `lots`
- Prevents creating more than 10 active lots for the same product + branch
- Only counts lots where `is_active = true`
- Error message tells the user the limit is 10

### 4. Function: `auto_maintain_lots()`
- SECURITY DEFINER function callable by authenticated users
- Performs two maintenance tasks:
  a. Re-tags lots older than 15 days from "new" to "old" (only if still "new")
  b. Deletes lots where quantity = 0 AND emptied_at is more than 2 days ago
- Returns a summary of how many were re-tagged and deleted
- The frontend calls this on lot page load and after stock movements

### 5. RLS policies for the new `emptied_at` column
- No policy changes needed — `emptied_at` is covered by existing lot policies

## Important Notes
1. The auto-tag and auto-delete run when the app calls `auto_maintain_lots()` —
   this happens on lot page load and after stock movements. There is no
   background cron; maintenance is triggered by user activity.
2. The 10-lot limit only applies to active lots (is_active = true). Inactive
   lots don't count toward the limit.
3. The 15-day auto-tag uses `created_at` as the starting point — a lot is
   re-tagged 15 days after it was first created.
4. The 2-day auto-delete uses `emptied_at` — a lot is deleted 2 days after its
   quantity last reached 0, giving users a 2-day window to refill it.
*/

-- 1. Add emptied_at column
ALTER TABLE lots ADD COLUMN IF NOT EXISTS emptied_at timestamptz;

-- 2. Trigger: track when lot quantity reaches 0
CREATE OR REPLACE FUNCTION track_lot_emptied_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.quantity = 0 AND (OLD.quantity > 0 OR OLD.emptied_at IS NULL) THEN
    NEW.emptied_at = now();
  ELSIF NEW.quantity > 0 THEN
    NEW.emptied_at = NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_lots_track_emptied_at ON lots;
CREATE TRIGGER trg_lots_track_emptied_at
  BEFORE UPDATE ON lots
  FOR EACH ROW
  EXECUTE FUNCTION track_lot_emptied_at();

-- 3. Trigger: enforce max 10 active lots per product + branch
CREATE OR REPLACE FUNCTION enforce_max_ten_lots()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  lot_count int;
BEGIN
  IF NEW.is_active = true AND NEW.product_id IS NOT NULL THEN
    SELECT count(*) INTO lot_count
    FROM lots
    WHERE product_id = NEW.product_id
      AND branch_id = COALESCE(NEW.branch_id, branch_id)
      AND is_active = true;
    IF lot_count >= 10 THEN
      RAISE EXCEPTION 'สินค้านี้มีล็อตครบ 10 อันแล้ว ไม่สามารถเพิ่มได้ (กรุณาลบหรือรวมล็อตเก่า)';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_lots_max_ten_check ON lots;
CREATE TRIGGER trg_lots_max_ten_check
  BEFORE INSERT ON lots
  FOR EACH ROW
  EXECUTE FUNCTION enforce_max_ten_lots();

-- 4. Function: auto-maintain lots (re-tag old + delete empty)
CREATE OR REPLACE FUNCTION auto_maintain_lots()
RETURNS TABLE(retagged int, deleted int)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_retagged int := 0;
  v_deleted int := 0;
BEGIN
  -- Re-tag "new" lots older than 15 days to "old"
  UPDATE lots
    SET lot_type = 'old', updated_at = now()
    WHERE lot_type = 'new'
      AND created_at < now() - interval '15 days';
  GET DIAGNOSTICS v_retagged = ROW_COUNT;

  -- Delete empty lots that have been at 0 for more than 2 days
  DELETE FROM lots
    WHERE quantity = 0
      AND emptied_at IS NOT NULL
      AND emptied_at < now() - interval '2 days';
  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  RETURN QUERY SELECT v_retagged, v_deleted;
END;
$$;

-- Grant execute to authenticated
GRANT EXECUTE ON FUNCTION auto_maintain_lots() TO authenticated;

-- 5. Backfill emptied_at for existing empty lots
UPDATE lots SET emptied_at = now() WHERE quantity = 0 AND emptied_at IS NULL;