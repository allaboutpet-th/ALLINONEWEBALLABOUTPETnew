-- Shop-wide settings everyone signed in can read (e.g. the logo shown in the sidebar).
-- Only people with full access to System Settings can change them.
CREATE TABLE IF NOT EXISTS app_settings (
  key text PRIMARY KEY,
  value text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "app_settings_select" ON app_settings;
CREATE POLICY "app_settings_select" ON app_settings FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "app_settings_insert" ON app_settings;
CREATE POLICY "app_settings_insert" ON app_settings FOR INSERT TO authenticated
  WITH CHECK (get_module_access('system_settings') = 'full');

DROP POLICY IF EXISTS "app_settings_update" ON app_settings;
CREATE POLICY "app_settings_update" ON app_settings FOR UPDATE TO authenticated
  USING (get_module_access('system_settings') = 'full')
  WITH CHECK (get_module_access('system_settings') = 'full');
