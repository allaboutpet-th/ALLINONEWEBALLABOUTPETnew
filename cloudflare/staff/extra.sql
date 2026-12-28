-- The rules that were Postgres triggers, and the worker's own tables.
CREATE TABLE _ctx (one INTEGER PRIMARY KEY CHECK (one = 1), uid TEXT, name TEXT, mgr INTEGER);
INSERT INTO _ctx VALUES (1, NULL, NULL, 0);
CREATE TABLE _seq (name TEXT PRIMARY KEY, n INTEGER NOT NULL);
CREATE TABLE _users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, salt TEXT NOT NULL, pw TEXT NOT NULL, meta TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL DEFAULT ($NOW));
CREATE TABLE _sessions (token TEXT PRIMARY KEY, id TEXT NOT NULL, user_id TEXT NOT NULL REFERENCES _users(id) ON DELETE CASCADE, seen INTEGER NOT NULL);
CREATE INDEX _sessions_user ON _sessions (user_id);
CREATE TABLE _tries (who TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX _tries_who ON _tries (who, at);
CREATE TABLE _state (k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE _import (t TEXT NOT NULL, n INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY (t, n));
CREATE TRIGGER salary_lock_update BEFORE UPDATE ON salary_records WHEN OLD.is_locked = 1 BEGIN SELECT RAISE(ABORT, 'P0001:Salary record is locked and cannot be modified'); END;
CREATE TRIGGER salary_lock_delete BEFORE DELETE ON salary_records WHEN OLD.is_locked = 1 BEGIN SELECT RAISE(ABORT, 'P0001:Salary record is locked and cannot be modified'); END;
CREATE TRIGGER lots_max_ten BEFORE INSERT ON lots WHEN NEW.is_active = 1 AND NEW.product_id IS NOT NULL AND (SELECT uid FROM _ctx) IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM lots WHERE id = NEW.id)
  AND (SELECT count(*) FROM lots WHERE product_id = NEW.product_id AND branch_id = coalesce(NEW.branch_id, branch_id) AND is_active = 1) >= 10
  BEGIN SELECT RAISE(ABORT, 'P0001:สินค้านี้มีล็อตครบ 10 อันแล้ว ไม่สามารถเพิ่มได้ (กรุณาลบหรือรวมล็อตเก่า)'); END;
CREATE TRIGGER products_default_lot AFTER INSERT ON products WHEN (SELECT uid FROM _ctx) IS NOT NULL BEGIN
  INSERT INTO lots (product_id, branch_id, lot_number, lot_type, cost_price, sell_price, quantity, is_active)
  SELECT NEW.id, b.id, 'DEFAULT', 'new', 0, 0, 0, 1 FROM branches b WHERE b.is_active = 1 AND NOT EXISTS (SELECT 1 FROM lots l WHERE l.product_id = NEW.id AND l.branch_id = b.id AND l.is_active = 1);
END;
CREATE TRIGGER advance_requested AFTER INSERT ON advances WHEN NEW.status = 'pending' AND (SELECT uid FROM _ctx) IS NOT NULL BEGIN
  INSERT INTO notifications (user_id, entity_type, entity_id, event_type, title, body, link)
  SELECT DISTINCT ur.user_id, 'advance', NEW.id, 'advance_requested', 'มีคำขอเบิกเงินล่วงหน้า',
    coalesce((SELECT coalesce(nullif(nickname, ''), full_name) FROM profiles WHERE id = NEW.user_id), 'พนักงาน') || ' ขอเบิก ฿' || printf('%,d', round(NEW.amount)) || coalesce(' · ' || nullif(NEW.reason, ''), ''), 'salary:advances'
  FROM user_roles ur JOIN roles ro ON ro.id = ur.role_id WHERE ro.key IN ('owner', 'super_admin') AND ur.user_id <> NEW.user_id;
END;
CREATE TRIGGER advance_answered AFTER UPDATE ON advances WHEN NEW.status IS NOT OLD.status AND NEW.status IN ('approved', 'rejected') BEGIN
  INSERT INTO notifications (user_id, entity_type, entity_id, event_type, title, body, link)
  VALUES (NEW.user_id, 'advance', NEW.id, 'advance_' || NEW.status, CASE WHEN NEW.status = 'approved' THEN 'อนุมัติเบิกเงินล่วงหน้าแล้ว' ELSE 'ไม่อนุมัติเบิกเงินล่วงหน้า' END, '฿' || printf('%,d', round(NEW.amount)), 'salary:advances');
END;
CREATE TRIGGER profile_guard BEFORE UPDATE ON profiles WHEN (SELECT uid IS NOT NULL AND NOT mgr FROM _ctx) BEGIN
  SELECT RAISE(ABORT, '42501:เงินเดือน OT และสถานะ แก้ได้เฉพาะผู้ดูแลระดับสูง') WHERE NEW.salary_pay_type IS NOT OLD.salary_pay_type OR NEW.salary_ot_type IS NOT OLD.salary_ot_type OR NEW.salary_ot_value IS NOT OLD.salary_ot_value
    OR NEW.base_salary_rate IS NOT OLD.base_salary_rate OR NEW.employment_type IS NOT OLD.employment_type OR NEW.status IS NOT OLD.status OR NEW.track_attendance IS NOT OLD.track_attendance;
  SELECT RAISE(ABORT, '42501:ชื่อในตารางงานตั้งแล้ว ให้หัวหน้าเป็นคนแก้') WHERE NEW.nickname IS NOT OLD.nickname AND (OLD.nickname IS NOT NULL OR NEW.id <> (SELECT uid FROM _ctx));
END;
CREATE INDEX stock_movements_wtype_created ON stock_movements (withdraw_type, created_at) WHERE withdraw_type IS NOT NULL;
CREATE INDEX coupon_records_updated ON coupon_records (updated_at);
