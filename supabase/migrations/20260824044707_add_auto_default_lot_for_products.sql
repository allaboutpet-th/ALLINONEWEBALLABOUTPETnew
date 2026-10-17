-- Auto-create a default lot when a new product is created
CREATE OR REPLACE FUNCTION ensure_default_lot_for_product(p_product_id uuid, p_branch_id uuid DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  existing_count int;
  b RECORD;
BEGIN
  IF p_branch_id IS NOT NULL THEN
    SELECT count(*) INTO existing_count
    FROM lots
    WHERE product_id = p_product_id AND branch_id = p_branch_id AND is_active = true;
    
    IF existing_count = 0 THEN
      INSERT INTO lots (product_id, branch_id, lot_number, lot_type, cost_price, sell_price, quantity, is_active)
      VALUES (p_product_id, p_branch_id, 'DEFAULT', 'new', 0, 0, 0, true);
    END IF;
  ELSE
    FOR b IN SELECT id FROM branches WHERE is_active = true LOOP
      SELECT count(*) INTO existing_count
      FROM lots
      WHERE product_id = p_product_id AND branch_id = b.id AND is_active = true;
      
      IF existing_count = 0 THEN
        INSERT INTO lots (product_id, branch_id, lot_number, lot_type, cost_price, sell_price, quantity, is_active)
        VALUES (p_product_id, b.id, 'DEFAULT', 'new', 0, 0, 0, true);
      END IF;
    END LOOP;
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION ensure_default_lot_for_product(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION auto_create_default_lot_on_product_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM ensure_default_lot_for_product(NEW.id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_auto_default_lot ON products;
CREATE TRIGGER trg_auto_default_lot
  AFTER INSERT ON products
  FOR EACH ROW
  EXECUTE FUNCTION auto_create_default_lot_on_product_insert();

GRANT EXECUTE ON FUNCTION auto_create_default_lot_on_product_insert() TO authenticated;

DO $$
DECLARE
  p RECORD;
BEGIN
  FOR p IN SELECT id FROM products LOOP
    PERFORM ensure_default_lot_for_product(p.id);
  END LOOP;
END $$;