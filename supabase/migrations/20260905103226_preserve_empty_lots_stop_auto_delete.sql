/*
# Stop auto-deleting empty lots

## Problem
The live `auto_maintain_lots()` function still deletes lots where `quantity = 0`
and `emptied_at` is more than 2 days old. Users want empty lots to remain
visible until they manually delete them — stock hitting zero should NOT cause
the lot to disappear.

## Changes
1. Recreate `auto_maintain_lots()` to ONLY re-tag "new" lots older than 15 days
   to "old". The DELETE block is removed entirely.

## Security
- No policy changes. `auto_maintain_lots()` remains SECURITY DEFINER, callable
  by authenticated users.

## Important Notes
1. Empty lots (quantity = 0) will now persist indefinitely until a user
   manually deletes them.
2. The `emptied_at` column and its trigger are retained for auditing purposes
   but no longer trigger deletion.
3. The re-tag from "new" to "old" after 15 days still runs automatically.
*/

CREATE OR REPLACE FUNCTION auto_maintain_lots()
RETURNS TABLE(retagged int, deleted int)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_retagged int := 0;
BEGIN
  -- Re-tag "new" lots older than 15 days to "old"
  UPDATE lots
    SET lot_type = 'old', updated_at = now()
    WHERE lot_type = 'new'
      AND created_at < now() - interval '15 days';
  GET DIAGNOSTICS v_retagged = ROW_COUNT;

  -- No longer delete empty lots — users manage deletion manually.
  RETURN QUERY SELECT v_retagged, 0;
END;
$$;

GRANT EXECUTE ON FUNCTION auto_maintain_lots() TO authenticated;
