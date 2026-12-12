-- บันทึกเวลาตอบแชท (customer service chat log) — run once in the Supabase SQL editor.
-- One row per day; `groups` holds every store group of that day like the Excel file:
-- [{ name, stores: string[][], chat: [{label, done, time, by}], promo: [{label, done, time, by}] }]
CREATE TABLE IF NOT EXISTS cs_chat_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  log_date date NOT NULL UNIQUE,
  groups jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE cs_chat_logs ENABLE ROW LEVEL SECURITY;
-- one shared workbook: everyone signed in can read and write it, like the Excel file
DROP POLICY IF EXISTS "select_cs_chat_logs" ON cs_chat_logs;
CREATE POLICY "select_cs_chat_logs" ON cs_chat_logs FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "insert_cs_chat_logs" ON cs_chat_logs;
CREATE POLICY "insert_cs_chat_logs" ON cs_chat_logs FOR INSERT TO authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "update_cs_chat_logs" ON cs_chat_logs;
CREATE POLICY "update_cs_chat_logs" ON cs_chat_logs FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "delete_cs_chat_logs" ON cs_chat_logs;
CREATE POLICY "delete_cs_chat_logs" ON cs_chat_logs FOR DELETE TO authenticated USING (true);
