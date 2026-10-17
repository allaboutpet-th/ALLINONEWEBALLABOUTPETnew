/*
# Add purchasing cost breakdown and payment status fields

1. Modified Tables
- `purchase_orders` — add columns for cost breakdown and supplier payment tracking:
  - `shipping_cost` (numeric, default 0) — ค่าขนส่ง
  - `service_fee` (numeric, default 0) — ค่าบริการ
  - `discount_amount` (numeric, default 0) — ส่วนลด
  - `other_cost` (numeric, default 0) — ค่าใช้จ่ายอื่น
  - `payment_status` (text, default 'unpaid') — สถานะการจ่ายเงินให้ซัพพลายเออร์ (unpaid, partial, paid, overdue)
  - `paid_amount` (numeric, default 0) — ยอดที่จ่ายแล้ว
  - `payment_due_date` (date) — กำหนดชำระ
2. Security
- No new tables. Existing RLS policies on purchase_orders remain unchanged.
3. Notes
- All new columns are nullable or have safe defaults so existing rows are not affected.
- payment_status defaults to 'unpaid' for new purchase orders.
*/

ALTER TABLE purchase_orders
  ADD COLUMN IF NOT EXISTS shipping_cost numeric DEFAULT 0,
  ADD COLUMN IF NOT EXISTS service_fee numeric DEFAULT 0,
  ADD COLUMN IF NOT EXISTS discount_amount numeric DEFAULT 0,
  ADD COLUMN IF NOT EXISTS other_cost numeric DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_status text DEFAULT 'unpaid',
  ADD COLUMN IF NOT EXISTS paid_amount numeric DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_due_date date;
