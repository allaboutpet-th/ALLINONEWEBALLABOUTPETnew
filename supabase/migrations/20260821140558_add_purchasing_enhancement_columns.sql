/*
# Enhance Purchasing System — Add Missing Columns

## Summary
Adds columns to the existing `purchase_orders` and `purchase_order_items` tables
to support the full purchasing workflow as specified in the requirements.

## Changes to `purchase_orders`
1. `vat_amount` (numeric, default 0) — VAT/tax amount
2. `invoice_number` (text, nullable) — Tax invoice number (เลขที่ใบกำกับภาษี)
3. `delivery_note_number` (text, nullable) — Delivery note number (เลขที่ใบส่งของ)
4. `bill_image_url` (text, nullable) — URL to uploaded bill/receipt image
5. `payment_method` (text, nullable) — Payment method: cash / transfer / credit

## Changes to `purchase_order_items`
1. `discount` (numeric, default 0) — Per-item discount amount
2. `unit` (text, nullable) — Unit of measure (ชิ้น, กก., ลัง, etc.)

## Security
No RLS policy changes — existing policies remain in effect.
All additions are additive (ALTER TABLE ADD COLUMN), no data loss risk.
*/

-- Add columns to purchase_orders
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'purchase_orders' AND column_name = 'vat_amount') THEN
    ALTER TABLE purchase_orders ADD COLUMN vat_amount numeric NOT NULL DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'purchase_orders' AND column_name = 'invoice_number') THEN
    ALTER TABLE purchase_orders ADD COLUMN invoice_number text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'purchase_orders' AND column_name = 'delivery_note_number') THEN
    ALTER TABLE purchase_orders ADD COLUMN delivery_note_number text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'purchase_orders' AND column_name = 'bill_image_url') THEN
    ALTER TABLE purchase_orders ADD COLUMN bill_image_url text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'purchase_orders' AND column_name = 'payment_method') THEN
    ALTER TABLE purchase_orders ADD COLUMN payment_method text;
  END IF;
END $$;

-- Add columns to purchase_order_items
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'purchase_order_items' AND column_name = 'discount') THEN
    ALTER TABLE purchase_order_items ADD COLUMN discount numeric NOT NULL DEFAULT 0;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'purchase_order_items' AND column_name = 'unit') THEN
    ALTER TABLE purchase_order_items ADD COLUMN unit text;
  END IF;
END $$;
