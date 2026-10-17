-- Allow stock module users to create partner bills from stock withdrawals
-- The partner_bills RLS requires customer_service=full, but stock users
-- only have stock=full. This SECURITY DEFINER function bypasses RLS and
-- authorizes based on stock module access instead.

CREATE OR REPLACE FUNCTION create_partner_bill_from_stock(
  p_partner_id uuid,
  p_product_id uuid,
  p_product_name text,
  p_product_image_url text,
  p_lot_label text,
  p_quantity int,
  p_unit_price numeric,
  p_total_amount numeric,
  p_branch_id uuid,
  p_withdraw_type text,
  p_discount_type text,
  p_discount_value numeric,
  p_stock_movement_id uuid,
  p_note text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_bill_id uuid;
BEGIN
  -- Authorize the caller based on stock module access
  IF get_module_access('stock') <> 'full' THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  -- Validate quantity
  IF p_quantity IS NULL OR p_quantity < 1 THEN
    RAISE EXCEPTION 'Invalid quantity';
  END IF;

  INSERT INTO partner_bills (
    partner,
    partner_id,
    product_id,
    product_name,
    product_image_url,
    lot_label,
    quantity,
    unit_price,
    total_amount,
    branch_id,
    withdraw_type,
    discount_type,
    discount_value,
    stock_movement_id,
    note
  ) VALUES (
    'other',
    p_partner_id,
    p_product_id,
    p_product_name,
    p_product_image_url,
    p_lot_label,
    p_quantity,
    p_unit_price,
    p_total_amount,
    p_branch_id,
    p_withdraw_type,
    p_discount_type,
    p_discount_value,
    p_stock_movement_id,
    p_note
  )
  RETURNING id INTO v_bill_id;

  RETURN v_bill_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION create_partner_bill_from_stock FROM anon;
GRANT EXECUTE ON FUNCTION create_partner_bill_from_stock TO authenticated;
