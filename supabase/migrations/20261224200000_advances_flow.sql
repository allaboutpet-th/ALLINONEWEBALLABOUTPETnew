-- เบิกเงินล่วงหน้า: make it work end to end — run once in the Supabase SQL editor.
--  * every active employee can send a request for themselves (status must start as 'pending')
--  * only owner / super_admin approve, reject, delete, create requests for others and make the installments
--  * owner + super_admin get a notification for each new request; the requester gets one when it is approved / rejected
-- Pay data (get_module_access('salary')) is now "full" for owner / super_admin only; everybody still sees their own rows.

CREATE OR REPLACE FUNCTION get_module_access(p_module_key text)
RETURNS access_level
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL THEN 'none'::access_level
    WHEN NOT EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.status = 'active') THEN 'none'::access_level
    WHEN p_module_key = 'salary'
      THEN CASE WHEN has_role(ARRAY['owner', 'super_admin']) THEN 'full'::access_level ELSE 'none'::access_level END
    WHEN p_module_key IN ('user_management', 'system_settings')
      THEN CASE WHEN has_role(ARRAY['owner', 'super_admin', 'admin']) THEN 'full'::access_level ELSE 'none'::access_level END
    ELSE 'full'::access_level
  END;
$$;

-- advances
DROP POLICY IF EXISTS "advances_select" ON advances;
CREATE POLICY "advances_select" ON advances FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR has_role(ARRAY['owner', 'super_admin']));
DROP POLICY IF EXISTS "advances_insert" ON advances;
CREATE POLICY "advances_insert" ON advances FOR INSERT TO authenticated
  WITH CHECK ((user_id = auth.uid() AND status = 'pending') OR has_role(ARRAY['owner', 'super_admin']));
DROP POLICY IF EXISTS "advances_update" ON advances;
CREATE POLICY "advances_update" ON advances FOR UPDATE TO authenticated
  USING (has_role(ARRAY['owner', 'super_admin']) OR (user_id = auth.uid() AND status = 'pending'))
  WITH CHECK (has_role(ARRAY['owner', 'super_admin']) OR (user_id = auth.uid() AND status = 'pending'));
DROP POLICY IF EXISTS "advances_delete" ON advances;
CREATE POLICY "advances_delete" ON advances FOR DELETE TO authenticated
  USING (has_role(ARRAY['owner', 'super_admin']) OR (user_id = auth.uid() AND status = 'pending'));

-- installments (made when a request is approved)
DROP POLICY IF EXISTS "advance_installments_select" ON advance_installments;
CREATE POLICY "advance_installments_select" ON advance_installments FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR has_role(ARRAY['owner', 'super_admin']));
DROP POLICY IF EXISTS "advance_installments_insert" ON advance_installments;
CREATE POLICY "advance_installments_insert" ON advance_installments FOR INSERT TO authenticated
  WITH CHECK (has_role(ARRAY['owner', 'super_admin']));
DROP POLICY IF EXISTS "advance_installments_update" ON advance_installments;
CREATE POLICY "advance_installments_update" ON advance_installments FOR UPDATE TO authenticated
  USING (has_role(ARRAY['owner', 'super_admin'])) WITH CHECK (has_role(ARRAY['owner', 'super_admin']));
DROP POLICY IF EXISTS "advance_installments_delete" ON advance_installments;
CREATE POLICY "advance_installments_delete" ON advance_installments FOR DELETE TO authenticated
  USING (has_role(ARRAY['owner', 'super_admin']));

-- notifications
CREATE OR REPLACE FUNCTION notify_advance()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  nm text;
  r record;
BEGIN
  SELECT COALESCE(NULLIF(nickname, ''), full_name) INTO nm FROM profiles WHERE id = NEW.user_id;
  IF TG_OP = 'INSERT' AND NEW.status = 'pending' THEN
    FOR r IN SELECT DISTINCT ur.user_id FROM user_roles ur JOIN roles ro ON ro.id = ur.role_id
             WHERE ro.key IN ('owner', 'super_admin') AND ur.user_id <> NEW.user_id LOOP
      INSERT INTO notifications (user_id, entity_type, entity_id, event_type, title, body, link)
      VALUES (r.user_id, 'advance', NEW.id, 'advance_requested', 'มีคำขอเบิกเงินล่วงหน้า',
              COALESCE(nm, 'พนักงาน') || ' ขอเบิก ฿' || to_char(NEW.amount, 'FM999,999,990') || COALESCE(' · ' || NULLIF(NEW.reason, ''), ''), 'salary:advances');
    END LOOP;
  ELSIF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('approved', 'rejected') THEN
    INSERT INTO notifications (user_id, entity_type, entity_id, event_type, title, body, link)
    VALUES (NEW.user_id, 'advance', NEW.id, 'advance_' || NEW.status,
            CASE WHEN NEW.status = 'approved' THEN 'อนุมัติเบิกเงินล่วงหน้าแล้ว' ELSE 'ไม่อนุมัติเบิกเงินล่วงหน้า' END,
            '฿' || to_char(NEW.amount, 'FM999,999,990'), 'salary:advances');
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_notify_advance ON advances;
CREATE TRIGGER trg_notify_advance AFTER INSERT OR UPDATE ON advances FOR EACH ROW EXECUTE FUNCTION notify_advance();
