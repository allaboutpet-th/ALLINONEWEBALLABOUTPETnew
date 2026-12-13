-- คูปองออนไลน์ — the workbook "MPL Online Promotion 2026" (promotion master, discount, coupon, brand price sheets) — run once in the SQL editor.
-- One row per sheet: `rows` is the grid as jsonb string[][] (the first `freeze_rows` rows are the header rows).
CREATE TABLE IF NOT EXISTS promo_sheets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  position int NOT NULL DEFAULT 0,
  freeze_rows int NOT NULL DEFAULT 1,
  freeze_cols int NOT NULL DEFAULT 0,
  widths jsonb NOT NULL DEFAULT '[]'::jsonb,
  checks jsonb NOT NULL DEFAULT '[]'::jsonb,   -- column numbers (0-based) that are tick boxes
  lists jsonb NOT NULL DEFAULT '{}'::jsonb,    -- column number -> drop-down choices
  rows jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE promo_sheets ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "select_promo_sheets" ON promo_sheets;
CREATE POLICY "select_promo_sheets" ON promo_sheets FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "insert_promo_sheets" ON promo_sheets;
CREATE POLICY "insert_promo_sheets" ON promo_sheets FOR INSERT TO authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "update_promo_sheets" ON promo_sheets;
CREATE POLICY "update_promo_sheets" ON promo_sheets FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "delete_promo_sheets" ON promo_sheets;
CREATE POLICY "delete_promo_sheets" ON promo_sheets FOR DELETE TO authenticated USING (true);
DO $$ BEGIN
  IF to_regprocedure('log_activity()') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_log_activity ON promo_sheets;
    CREATE TRIGGER trg_log_activity AFTER INSERT OR UPDATE OR DELETE ON promo_sheets FOR EACH ROW EXECUTE FUNCTION log_activity();
  END IF;
END $$;
