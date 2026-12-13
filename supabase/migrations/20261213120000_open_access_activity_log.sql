-- 1) Open access + 2) activity log (who did what) — run once in the Supabase SQL editor.
--
-- 1) Every active (approved) account can open and edit every page. Only these stay admin-only (owner / super_admin / admin):
--    salary (incl. advances, loans, money adjustments), user management, system settings, and the activity log.
-- 2) The database itself records every insert / update / delete with the signed-in person, in the existing
--    append-only `audit_logs` table, which only owner / super_admin / admin can read.

-- ---------- 1) access ----------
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
    WHEN p_module_key IN ('salary', 'user_management', 'system_settings')
      THEN CASE WHEN has_role(ARRAY['owner', 'super_admin', 'admin']) THEN 'full'::access_level ELSE 'none'::access_level END
    ELSE 'full'::access_level
  END;
$$;

-- ---------- 2) activity log ----------
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS actor_name text NOT NULL DEFAULT '';
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS label text NOT NULL DEFAULT '';
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS changes jsonb;
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON audit_logs (actor_id, created_at DESC);

CREATE OR REPLACE FUNCTION log_activity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  nm text;
  o jsonb;
  n jsonb;
  j jsonb;
  k text;
  chg jsonb := '{}'::jsonb;
  rid text;
  lbl text;
BEGIN
  IF uid IS NULL THEN RETURN COALESCE(NEW, OLD); END IF; -- changes made in the SQL editor / by the service are not people
  SELECT full_name INTO nm FROM profiles WHERE id = uid;
  IF TG_OP <> 'INSERT' THEN o := to_jsonb(OLD); END IF;
  IF TG_OP <> 'DELETE' THEN n := to_jsonb(NEW); END IF;
  j := COALESCE(n, o);
  rid := j->>'id';
  lbl := COALESCE(j->>'title', j->>'name', j->>'full_name', j->>'product_name', j->>'order_number', j->>'case_code',
                  j->>'log_date', j->>'check_date', j->>'case_date', j->>'damage_date', j->>'order_date', '');
  IF TG_OP = 'UPDATE' THEN
    FOR k IN SELECT jsonb_object_keys(n) LOOP
      IF k IN ('updated_at', 'created_at', 'updated_by') THEN CONTINUE; END IF;
      IF n->k IS DISTINCT FROM o->k THEN
        chg := chg || jsonb_build_object(k,
          CASE WHEN length((o->k)::text) < 160 AND length((n->k)::text) < 160 THEN jsonb_build_array(o->k, n->k) ELSE to_jsonb('changed'::text) END);
      END IF;
    END LOOP;
    IF chg = '{}'::jsonb THEN RETURN NEW; END IF; -- only timestamps moved
  END IF;
  INSERT INTO audit_logs (actor_id, actor_name, table_name, record_id, action, label, changes, old_value, new_value)
  VALUES (
    uid, COALESCE(nm, ''), TG_TABLE_NAME,
    CASE WHEN rid ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN rid::uuid END,
    lower(TG_OP), left(lbl, 200),
    CASE WHEN TG_OP = 'UPDATE' THEN chg END,
    CASE WHEN TG_OP = 'DELETE' AND length(o::text) < 4000 THEN o END,
    CASE WHEN TG_OP = 'INSERT' AND length(n::text) < 4000 THEN n END
  );
  RETURN COALESCE(NEW, OLD);
END;
$$;
REVOKE ALL ON FUNCTION log_activity() FROM PUBLIC;

-- attach to every table (re-run this file after adding new tables)
DO $$
DECLARE t text;
BEGIN
  FOR t IN
    SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
      AND table_name NOT IN ('audit_logs', 'notifications', 'coupon_records') AND table_name NOT LIKE '%backup%'
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_log_activity ON %I', t);
    EXECUTE format('CREATE TRIGGER trg_log_activity AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION log_activity()', t);
  END LOOP;
END $$;

-- append-only: nobody can edit or delete log rows from the app; only owner / admins can read them
DROP POLICY IF EXISTS "audit_logs_select" ON audit_logs;
CREATE POLICY "audit_logs_select" ON audit_logs FOR SELECT TO authenticated USING (has_role(ARRAY['owner', 'super_admin', 'admin']));
REVOKE INSERT, UPDATE, DELETE ON audit_logs FROM authenticated;
