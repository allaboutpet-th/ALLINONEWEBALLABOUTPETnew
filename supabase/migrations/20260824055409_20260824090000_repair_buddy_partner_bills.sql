/*
# Repair Buddy partner-bill history and restore exact channel identity

## Summary
Repairs historical stock withdrawals imported with the visible channel name "ขายบัดดี้รอวางบิล" but stored under the generic internal type `credit_partner` without a Buddy partner reference. It also creates the missing unpaid partner bills so those withdrawals appear in Customer Service > Partner Bills.

## Modified data
- `stock_movements.withdraw_type`: changes only rows whose source reason is exactly "ขายบัดดี้รอวางบิล" to `buddy_credit`.
- `stock_movements.partner_id`: assigns the existing active Buddy partner to those rows.
- `partner_bills`: creates one unpaid bill for each repaired stock movement that does not already have a linked bill.

## Security
- No tables, columns, permissions, or RLS policies are changed.
- The operation is idempotent: rerunning it does not create duplicate bills because existing `stock_movement_id` links are checked.

## Important notes
1. Cost partners and their records are not deleted or changed.
2. Rows with a different source reason are left untouched.
3. Bill quantities are stored as positive values while stock withdrawal quantities remain negative.
*/

UPDATE stock_movements
SET
  withdraw_type = 'buddy_credit',
  partner_id = (
    SELECT id
    FROM partners
    WHERE is_active = true
      AND is_credit_partner = true
      AND lower(name) = 'buddy'
    LIMIT 1
  )
WHERE movement_type = 'withdraw'
  AND reason = 'ขายบัดดี้รอวางบิล';

INSERT INTO partner_bills (
  partner,
  partner_id,
  product_id,
  product_name,
  product_sku,
  product_image_url,
  lot_label,
  quantity,
  unit_price,
  discount_type,
  discount_value,
  total_amount,
  branch_id,
  withdraw_type,
  stock_movement_id,
  bill_status,
  is_billed
)
SELECT
  'other',
  sm.partner_id,
  sm.product_id,
  p.name,
  p.sku,
  p.image_url,
  l.lot_type,
  abs(sm.quantity),
  coalesce(sm.unit_price, 0),
  coalesce(sm.discount_type, 'percent'),
  coalesce(sm.discount_value, 0),
  coalesce(sm.total_amount, abs(sm.quantity) * coalesce(sm.unit_price, 0)),
  sm.branch_id,
  sm.withdraw_type,
  sm.id,
  'unpaid',
  false
FROM stock_movements sm
JOIN partners pa ON pa.id = sm.partner_id
LEFT JOIN products p ON p.id = sm.product_id
LEFT JOIN lots l ON l.id = sm.lot_id
WHERE sm.movement_type = 'withdraw'
  AND sm.withdraw_type = 'buddy_credit'
  AND sm.reason = 'ขายบัดดี้รอวางบิล'
  AND NOT EXISTS (
    SELECT 1
    FROM partner_bills pb
    WHERE pb.stock_movement_id = sm.id
  );