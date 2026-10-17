/*
# Add withdraw_type, lot_label, discount columns to partner_bills

1. New Columns
- `partner_bills.withdraw_type` (text, nullable) — the withdraw type from StockMoveModal (e.g. credit_spx, credit_food, credit_general, credit_card, cost_partner, transfer_branch)
- `partner_bills.lot_label` already exists as text nullable ('old' | 'new')
- `partner_bills.discount_type` (text, nullable) — 'percent' | 'fixed'
- `partner_bills.discount_value` (numeric, default 0) — discount amount/percent
- `partner_bills.stock_movement_id` (uuid, nullable) — link to stock_movements for traceability

2. Purpose
- When a withdraw of type credit_* or cost_partner or transfer_branch is saved, a partner_bill row is auto-created with these fields populated.
- Allows PartnerBills page to show which withdraw type and lot type each bill came from.

3. Security
- No RLS policy changes. Existing policies on partner_bills already allow authenticated users to INSERT/SELECT.
*/

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'partner_bills' AND column_name = 'withdraw_type') THEN
    ALTER TABLE partner_bills ADD COLUMN withdraw_type text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'partner_bills' AND column_name = 'discount_type') THEN
    ALTER TABLE partner_bills ADD COLUMN discount_type text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'partner_bills' AND column_name = 'discount_value') THEN
    ALTER TABLE partner_bills ADD COLUMN discount_value numeric DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'partner_bills' AND column_name = 'stock_movement_id') THEN
    ALTER TABLE partner_bills ADD COLUMN stock_movement_id uuid;
  END IF;
END $$;