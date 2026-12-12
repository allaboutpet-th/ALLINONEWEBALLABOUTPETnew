-- ข้อมูลบริษัท (company info workbook) — run once in the Supabase SQL editor.
-- One row per sheet tab; `rows` is the sheet's cells as text (string[][]), like the Excel file.
-- Sheets marked `secret` (logins / passwords) are readable and writable only by owner / super_admin / admin.
CREATE TABLE IF NOT EXISTS company_sheets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  position integer NOT NULL DEFAULT 0,
  rows jsonb NOT NULL DEFAULT '[]'::jsonb,
  widths jsonb NOT NULL DEFAULT '[]'::jsonb,
  secret boolean NOT NULL DEFAULT false,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE company_sheets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_company_sheets" ON company_sheets;
CREATE POLICY "select_company_sheets" ON company_sheets FOR SELECT TO authenticated
  USING (get_module_access('branch_management') <> 'none' AND (NOT secret OR has_role(ARRAY['owner', 'super_admin', 'admin'])));
DROP POLICY IF EXISTS "insert_company_sheets" ON company_sheets;
CREATE POLICY "insert_company_sheets" ON company_sheets FOR INSERT TO authenticated
  WITH CHECK (get_module_access('branch_management') = 'full' AND (NOT secret OR has_role(ARRAY['owner', 'super_admin', 'admin'])));
DROP POLICY IF EXISTS "update_company_sheets" ON company_sheets;
CREATE POLICY "update_company_sheets" ON company_sheets FOR UPDATE TO authenticated
  USING (get_module_access('branch_management') = 'full' AND (NOT secret OR has_role(ARRAY['owner', 'super_admin', 'admin'])))
  WITH CHECK (get_module_access('branch_management') = 'full' AND (NOT secret OR has_role(ARRAY['owner', 'super_admin', 'admin'])));
DROP POLICY IF EXISTS "delete_company_sheets" ON company_sheets;
CREATE POLICY "delete_company_sheets" ON company_sheets FOR DELETE TO authenticated
  USING (get_module_access('branch_management') = 'full' AND (NOT secret OR has_role(ARRAY['owner', 'super_admin', 'admin'])));
