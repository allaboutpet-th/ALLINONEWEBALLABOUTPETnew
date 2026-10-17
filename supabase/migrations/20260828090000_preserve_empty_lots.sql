-- Keep empty lots so their historical prices and lot identity remain available.
DELETE FROM lots WHERE cost_price <= 0;

ALTER TABLE lots
  ADD CONSTRAINT lots_cost_price_positive CHECK (cost_price > 0);

CREATE OR REPLACE FUNCTION auto_maintain_lots()
RETURNS TABLE(retagged int, deleted int)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_retagged int := 0;
BEGIN
  UPDATE lots
    SET lot_type = 'old', updated_at = now()
    WHERE lot_type = 'new'
      AND created_at < now() - interval '15 days';
  GET DIAGNOSTICS v_retagged = ROW_COUNT;

  RETURN QUERY SELECT v_retagged, 0;
END;
$$;

GRANT EXECUTE ON FUNCTION auto_maintain_lots() TO authenticated;
