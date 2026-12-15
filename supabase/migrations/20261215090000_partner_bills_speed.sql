-- หน้า บัดดี้ / Nikke โหลดไม่ขึ้น ("canceling statement due to statement timeout").
-- 1) indexes for the two filters the page uses, already in date order
-- 2) the access check runs once per query instead of once per row  (SELECT …) — same rule as before
-- Run once in the Supabase SQL editor.

CREATE INDEX IF NOT EXISTS idx_partner_bills_partner_id_created ON partner_bills (partner_id, created_at, id);
CREATE INDEX IF NOT EXISTS idx_partner_bills_wtype_created ON partner_bills (withdraw_type, created_at, id);
CREATE INDEX IF NOT EXISTS idx_partner_bills_partner_created ON partner_bills (partner, created_at, id);

DROP POLICY IF EXISTS "partner_bills_select" ON partner_bills;
CREATE POLICY "partner_bills_select" ON partner_bills FOR SELECT
  TO authenticated USING ((SELECT get_module_access('customer_service')) IN ('view', 'full'));

ANALYZE partner_bills;
