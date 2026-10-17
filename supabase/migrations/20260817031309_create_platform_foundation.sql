/*
# All-About-Pet — Platform Foundation

## Summary
This migration lays the foundation every other module in the All-About-Pet
platform will build on: branches, user profiles, the 11-role permission
system, a generic audit log, and a generic notification system. It is
designed so that new roles, modules and features can be added later purely
by inserting rows (config-driven), not by changing code or breaking
existing data.

## New Tables
- `branches` — physical/operational branches. Soft-delete only via `is_active`.
- `profiles` — one row per authenticated user (extends `auth.users`).
  `status` tracks pending-approval / active / inactive accounts.
- `roles` — lookup table of the 11 roles (Owner, Super Admin, Admin,
  Manager, Stock, Purchasing, Online, Marketing, CS, Finance, Employee).
- `modules` — lookup table of the 16 permission-bearing modules, each with
  a nav category and icon so navigation is entirely data-driven.
- `user_roles` — many-to-many between users and roles (a user can hold
  multiple roles; the highest permission across roles wins).
- `role_permissions` — per role, per module access level (none/view/full).
- `audit_logs` — append-only trail of who changed what, when, before/after.
- `notifications` — generic `entity_type + entity_id + event_type` design so
  future modules can raise notifications without new tables.

## Security
- Row Level Security is enabled on every table above.
- Privileged columns (role assignments, account status) are never
  client-writable directly — they only change through `SECURITY DEFINER`
  functions (`set_user_roles`, `set_user_status`) that verify the caller
  already holds full access to the user-management module.
- `get_module_access(module_key)` is the single function every table/UI
  uses to check "can this user do X" — it looks at all of a user's roles
  and returns the highest access level, so it never needs to be
  reimplemented per module.
- The very first person to ever sign up automatically becomes Owner and is
  activated immediately (bootstrap case); everyone after that starts as
  `pending` until an admin assigns them a role.
*/

-- ---------------------------------------------------------------------
-- 1. Core lookup + operational tables
-- ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS branches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  short_code text UNIQUE NOT NULL,
  address text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text UNIQUE NOT NULL,
  name text NOT NULL,
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS modules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text UNIQUE NOT NULL,
  name text NOT NULL,
  name_en text NOT NULL,
  category text NOT NULL,
  icon text NOT NULL,
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

DO $$ BEGIN
  CREATE TYPE access_level AS ENUM ('none', 'view', 'full');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS role_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  module_id uuid NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
  access_level access_level NOT NULL DEFAULT 'none',
  UNIQUE (role_id, module_id)
);

CREATE TABLE IF NOT EXISTS profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  phone text,
  position text,
  avatar_url text,
  employment_type text NOT NULL DEFAULT 'monthly' CHECK (employment_type IN ('daily', 'monthly')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'inactive')),
  default_branch_id uuid REFERENCES branches(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  role_id uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role_id)
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
  table_name text NOT NULL,
  record_id uuid,
  action text NOT NULL,
  old_value jsonb,
  new_value jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_table_record ON audit_logs (table_name, record_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs (created_at);

CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  entity_type text NOT NULL,
  entity_id uuid,
  event_type text NOT NULL,
  title text NOT NULL,
  body text,
  link text,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON notifications (user_id, is_read, created_at DESC);

-- ---------------------------------------------------------------------
-- 2. Seed roles (11) and modules (16)
-- ---------------------------------------------------------------------

INSERT INTO roles (key, name, sort_order) VALUES
  ('owner', 'Owner', 1),
  ('super_admin', 'Super Admin', 2),
  ('admin', 'Admin', 3),
  ('manager', 'Manager', 4),
  ('stock', 'Stock', 5),
  ('purchasing', 'Purchasing', 6),
  ('online', 'Online', 7),
  ('marketing', 'Marketing', 8),
  ('cs', 'CS', 9),
  ('finance', 'Finance', 10),
  ('employee', 'Employee', 11)
ON CONFLICT (key) DO NOTHING;

INSERT INTO modules (key, name, name_en, category, icon, sort_order) VALUES
  ('dashboard', 'แดชบอร์ด', 'Dashboard', 'overview', 'LayoutDashboard', 1),
  ('my_day', 'งานของฉัน', 'My Day', 'overview', 'ListTodo', 2),
  ('attendance', 'เวลาทำงาน', 'Attendance', 'team', 'Clock', 3),
  ('salary', 'เงินเดือน', 'Salary', 'finance', 'Wallet', 4),
  ('sales', 'ยอดขาย', 'Sales', 'finance', 'TrendingUp', 5),
  ('stock', 'สต๊อกสินค้า', 'Stock', 'stock', 'Package', 6),
  ('purchasing', 'จัดซื้อ', 'Purchasing', 'stock', 'ShoppingCart', 7),
  ('online', 'ออนไลน์', 'Online', 'channels', 'Globe', 8),
  ('marketing', 'การตลาด', 'Marketing', 'channels', 'Megaphone', 9),
  ('customer_service', 'บริการลูกค้า', 'Customer Service', 'channels', 'Headphones', 10),
  ('store_evaluation', 'ร้านค้า Evaluate', 'Store Evaluation', 'channels', 'ClipboardCheck', 11),
  ('user_management', 'จัดการผู้ใช้', 'User Management', 'team', 'Users', 12),
  ('branch_management', 'จัดการสาขา', 'Branch Management', 'team', 'Building2', 13),
  ('data_tables', 'ตารางข้อมูล', 'Data Tables', 'tools', 'Table', 14),
  ('calculator', 'เครื่องคิดเลข', 'Calculator', 'tools', 'Calculator', 15),
  ('system_settings', 'ตั้งค่าระบบ', 'System Settings', 'tools', 'Settings', 16)
ON CONFLICT (key) DO NOTHING;

-- ---------------------------------------------------------------------
-- 3. Seed default role_permissions matrix
-- ---------------------------------------------------------------------

INSERT INTO role_permissions (role_id, module_id, access_level)
SELECT r.id, m.id, 'full'
FROM roles r CROSS JOIN modules m
WHERE r.key IN ('owner', 'super_admin', 'admin')
ON CONFLICT (role_id, module_id) DO NOTHING;

DO $$
BEGIN
  CREATE TEMP TABLE tmp_role_perms (role_key text, module_key text, lvl access_level) ON COMMIT DROP;

  INSERT INTO tmp_role_perms VALUES
    ('manager', 'dashboard', 'view'),
    ('manager', 'my_day', 'full'),
    ('manager', 'attendance', 'full'),
    ('manager', 'salary', 'view'),
    ('manager', 'sales', 'full'),
    ('manager', 'stock', 'full'),
    ('manager', 'purchasing', 'full'),
    ('manager', 'online', 'full'),
    ('manager', 'marketing', 'full'),
    ('manager', 'customer_service', 'full'),
    ('manager', 'store_evaluation', 'full'),
    ('manager', 'user_management', 'view'),
    ('manager', 'branch_management', 'view'),
    ('manager', 'data_tables', 'full'),
    ('manager', 'calculator', 'full'),

    ('stock', 'dashboard', 'view'),
    ('stock', 'my_day', 'full'),
    ('stock', 'attendance', 'full'),
    ('stock', 'stock', 'full'),
    ('stock', 'purchasing', 'full'),
    ('stock', 'calculator', 'view'),
    ('stock', 'data_tables', 'view'),

    ('purchasing', 'dashboard', 'view'),
    ('purchasing', 'my_day', 'full'),
    ('purchasing', 'attendance', 'full'),
    ('purchasing', 'stock', 'view'),
    ('purchasing', 'purchasing', 'full'),
    ('purchasing', 'calculator', 'view'),

    ('online', 'dashboard', 'view'),
    ('online', 'my_day', 'full'),
    ('online', 'attendance', 'full'),
    ('online', 'online', 'full'),
    ('online', 'marketing', 'view'),
    ('online', 'calculator', 'view'),

    ('marketing', 'dashboard', 'view'),
    ('marketing', 'my_day', 'full'),
    ('marketing', 'attendance', 'full'),
    ('marketing', 'marketing', 'full'),
    ('marketing', 'online', 'view'),
    ('marketing', 'calculator', 'view'),

    ('cs', 'dashboard', 'view'),
    ('cs', 'my_day', 'full'),
    ('cs', 'attendance', 'full'),
    ('cs', 'customer_service', 'full'),
    ('cs', 'store_evaluation', 'full'),
    ('cs', 'calculator', 'view'),

    ('finance', 'dashboard', 'view'),
    ('finance', 'my_day', 'full'),
    ('finance', 'attendance', 'view'),
    ('finance', 'salary', 'full'),
    ('finance', 'sales', 'view'),
    ('finance', 'calculator', 'view'),

    ('employee', 'dashboard', 'view'),
    ('employee', 'my_day', 'full'),
    ('employee', 'attendance', 'full'),
    ('employee', 'salary', 'view'),
    ('employee', 'calculator', 'view');

  INSERT INTO role_permissions (role_id, module_id, access_level)
  SELECT r.id, m.id, tmp.lvl
  FROM tmp_role_perms tmp
  JOIN roles r ON r.key = tmp.role_key
  JOIN modules m ON m.key = tmp.module_key
  ON CONFLICT (role_id, module_id) DO NOTHING;
END $$;

-- ---------------------------------------------------------------------
-- 4. Helper functions
-- ---------------------------------------------------------------------

CREATE OR REPLACE FUNCTION get_module_access(p_module_key text)
RETURNS access_level
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT COALESCE(
    (SELECT CASE
       WHEN bool_or(rp.access_level = 'full') THEN 'full'::access_level
       WHEN bool_or(rp.access_level = 'view') THEN 'view'::access_level
       ELSE 'none'::access_level
     END
     FROM user_roles ur
     JOIN role_permissions rp ON rp.role_id = ur.role_id
     JOIN modules m ON m.id = rp.module_id
     WHERE ur.user_id = auth.uid() AND m.key = p_module_key),
    'none'::access_level
  );
$$;

CREATE OR REPLACE FUNCTION has_role(p_role_keys text[])
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM user_roles ur
    JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.key = ANY(p_role_keys)
  );
$$;

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_branches_updated_at ON branches;
CREATE TRIGGER trg_branches_updated_at BEFORE UPDATE ON branches
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON profiles;
CREATE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON profiles
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------
-- 5. New-user bootstrap: first signup becomes Owner, everyone else pending
-- ---------------------------------------------------------------------

CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_first boolean;
  v_owner_role_id uuid;
BEGIN
  SELECT NOT EXISTS (SELECT 1 FROM profiles) INTO v_is_first;

  INSERT INTO profiles (id, full_name, email, status)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    NEW.email,
    CASE WHEN v_is_first THEN 'active' ELSE 'pending' END
  );

  IF v_is_first THEN
    SELECT id INTO v_owner_role_id FROM roles WHERE key = 'owner';
    IF v_owner_role_id IS NOT NULL THEN
      INSERT INTO user_roles (user_id, role_id) VALUES (NEW.id, v_owner_role_id)
      ON CONFLICT DO NOTHING;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION handle_new_user();

-- ---------------------------------------------------------------------
-- 6. Audit + notification write functions (append-only, no direct insert)
-- ---------------------------------------------------------------------

CREATE OR REPLACE FUNCTION log_audit(
  p_table_name text, p_record_id uuid, p_action text,
  p_old_value jsonb DEFAULT NULL, p_new_value jsonb DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  INSERT INTO audit_logs (actor_id, table_name, record_id, action, old_value, new_value)
  VALUES (auth.uid(), p_table_name, p_record_id, p_action, p_old_value, p_new_value)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION log_audit FROM PUBLIC;
GRANT EXECUTE ON FUNCTION log_audit TO authenticated;

CREATE OR REPLACE FUNCTION create_notification(
  p_user_id uuid, p_entity_type text, p_entity_id uuid, p_event_type text,
  p_title text, p_body text DEFAULT NULL, p_link text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  INSERT INTO notifications (user_id, entity_type, entity_id, event_type, title, body, link)
  VALUES (p_user_id, p_entity_type, p_entity_id, p_event_type, p_title, p_body, p_link)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION create_notification FROM PUBLIC;
GRANT EXECUTE ON FUNCTION create_notification TO authenticated;

-- ---------------------------------------------------------------------
-- 7. Privileged mutation functions (role/status changes never go through
--    a direct table grant — only through these, which check the caller)
-- ---------------------------------------------------------------------

CREATE OR REPLACE FUNCTION set_user_roles(p_user_id uuid, p_role_keys text[])
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF get_module_access('user_management') <> 'full' THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  DELETE FROM user_roles WHERE user_id = p_user_id;

  INSERT INTO user_roles (user_id, role_id)
  SELECT p_user_id, r.id FROM roles r WHERE r.key = ANY(p_role_keys)
  ON CONFLICT DO NOTHING;

  UPDATE profiles SET status = 'active'
  WHERE id = p_user_id AND status = 'pending' AND array_length(p_role_keys, 1) > 0;

  PERFORM log_audit('user_roles', p_user_id, 'update', NULL, jsonb_build_object('role_keys', p_role_keys));
END;
$$;

REVOKE ALL ON FUNCTION set_user_roles FROM PUBLIC;
GRANT EXECUTE ON FUNCTION set_user_roles TO authenticated;

CREATE OR REPLACE FUNCTION set_user_status(p_user_id uuid, p_status text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old_status text;
BEGIN
  IF get_module_access('user_management') <> 'full' THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  IF p_status NOT IN ('active', 'inactive') THEN
    RAISE EXCEPTION 'Invalid status';
  END IF;

  SELECT status INTO v_old_status FROM profiles WHERE id = p_user_id;

  UPDATE profiles SET status = p_status WHERE id = p_user_id;

  PERFORM log_audit('profiles', p_user_id, 'update',
    jsonb_build_object('status', v_old_status), jsonb_build_object('status', p_status));
END;
$$;

REVOKE ALL ON FUNCTION set_user_status FROM PUBLIC;
GRANT EXECUTE ON FUNCTION set_user_status TO authenticated;

-- ---------------------------------------------------------------------
-- 8. Row Level Security
-- ---------------------------------------------------------------------

ALTER TABLE branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE modules ENABLE ROW LEVEL SECURITY;
ALTER TABLE role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;

-- branches: everyone signed-in can see the branch list; only users with
-- full access to branch_management can create/edit (soft-delete only).
DROP POLICY IF EXISTS "branches_select" ON branches;
CREATE POLICY "branches_select" ON branches FOR SELECT
  TO authenticated USING (true);

DROP POLICY IF EXISTS "branches_insert" ON branches;
CREATE POLICY "branches_insert" ON branches FOR INSERT
  TO authenticated WITH CHECK (get_module_access('branch_management') = 'full');

DROP POLICY IF EXISTS "branches_update" ON branches;
CREATE POLICY "branches_update" ON branches FOR UPDATE
  TO authenticated USING (get_module_access('branch_management') = 'full')
  WITH CHECK (get_module_access('branch_management') = 'full');

-- roles / modules / role_permissions: readable by all signed-in users
-- (needed to render nav + permission UI); only owner/super_admin can edit
-- the permission matrix itself.
DROP POLICY IF EXISTS "roles_select" ON roles;
CREATE POLICY "roles_select" ON roles FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "modules_select" ON modules;
CREATE POLICY "modules_select" ON modules FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "role_permissions_select" ON role_permissions;
CREATE POLICY "role_permissions_select" ON role_permissions FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "role_permissions_update" ON role_permissions;
CREATE POLICY "role_permissions_update" ON role_permissions FOR UPDATE
  TO authenticated USING (has_role(ARRAY['owner', 'super_admin']))
  WITH CHECK (has_role(ARRAY['owner', 'super_admin']));

DROP POLICY IF EXISTS "role_permissions_insert" ON role_permissions;
CREATE POLICY "role_permissions_insert" ON role_permissions FOR INSERT
  TO authenticated WITH CHECK (has_role(ARRAY['owner', 'super_admin']));

-- profiles: everyone can read their own row; user-management staff can
-- read every row. Direct column grants below stop anyone from writing
-- status/role columns themselves.
DROP POLICY IF EXISTS "profiles_select" ON profiles;
CREATE POLICY "profiles_select" ON profiles FOR SELECT
  TO authenticated USING (
    id = auth.uid() OR get_module_access('user_management') IN ('view', 'full')
  );

DROP POLICY IF EXISTS "profiles_update" ON profiles;
CREATE POLICY "profiles_update" ON profiles FOR UPDATE
  TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());

REVOKE UPDATE ON profiles FROM authenticated;
GRANT UPDATE (full_name, phone, avatar_url, default_branch_id) ON profiles TO authenticated;

-- user_roles: readable by the user themself and by user-management staff;
-- writes only via set_user_roles().
DROP POLICY IF EXISTS "user_roles_select" ON user_roles;
CREATE POLICY "user_roles_select" ON user_roles FOR SELECT
  TO authenticated USING (
    user_id = auth.uid() OR get_module_access('user_management') IN ('view', 'full')
  );

-- audit_logs: append-only, readable by owner/super_admin/admin only.
DROP POLICY IF EXISTS "audit_logs_select" ON audit_logs;
CREATE POLICY "audit_logs_select" ON audit_logs FOR SELECT
  TO authenticated USING (has_role(ARRAY['owner', 'super_admin', 'admin']));

-- notifications: strictly own rows; only is_read is client-writable.
DROP POLICY IF EXISTS "notifications_select" ON notifications;
CREATE POLICY "notifications_select" ON notifications FOR SELECT
  TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "notifications_update" ON notifications;
CREATE POLICY "notifications_update" ON notifications FOR UPDATE
  TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

REVOKE UPDATE ON notifications FROM authenticated;
GRANT UPDATE (is_read) ON notifications TO authenticated;
