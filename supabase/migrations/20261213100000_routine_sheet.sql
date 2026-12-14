-- ตารางงานประจำ (shared to-do sheet: daily / weekly / monthly / one-off tasks, ticked per day) — run once in the Supabase SQL editor.
CREATE TABLE IF NOT EXISTS routine_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  group_name text NOT NULL DEFAULT '',
  freq text NOT NULL DEFAULT 'daily' CHECK (freq IN ('daily', 'weekly', 'monthly', 'once')),
  weekdays integer[] NOT NULL DEFAULT '{}',          -- weekly: 0 = Sunday … 6 = Saturday
  month_day integer,                                  -- monthly: day of the month (31 = last day of shorter months)
  due_date date,                                      -- once: the day
  start_date date NOT NULL DEFAULT CURRENT_DATE,      -- repeating tasks count from this day
  assignee_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('urgent', 'normal', 'low')),
  note text NOT NULL DEFAULT '',
  position integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS routine_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES routine_tasks(id) ON DELETE CASCADE,
  check_date date NOT NULL,
  done_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  done_by_name text NOT NULL DEFAULT '',
  done_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (task_id, check_date)
);
CREATE INDEX IF NOT EXISTS routine_checks_date_idx ON routine_checks (check_date);
ALTER TABLE routine_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE routine_checks ENABLE ROW LEVEL SECURITY;

-- everyone with the "งานของฉัน" module sees the sheet and ticks; only "full" access (or owner/admin/manager) changes the task list
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['routine_tasks', 'routine_checks'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS "sel_%1$s" ON %1$I', t);
    EXECUTE format('CREATE POLICY "sel_%1$s" ON %1$I FOR SELECT TO authenticated USING (get_module_access(''my_day'') <> ''none'')', t);
  END LOOP;
END $$;
DROP POLICY IF EXISTS "chg_routine_tasks" ON routine_tasks;
CREATE POLICY "chg_routine_tasks" ON routine_tasks FOR ALL TO authenticated
  USING (get_module_access('my_day') = 'full' OR has_role(ARRAY['owner', 'super_admin', 'admin', 'manager']))
  WITH CHECK (get_module_access('my_day') = 'full' OR has_role(ARRAY['owner', 'super_admin', 'admin', 'manager']));
DROP POLICY IF EXISTS "chg_routine_checks" ON routine_checks;
CREATE POLICY "chg_routine_checks" ON routine_checks FOR ALL TO authenticated
  USING (get_module_access('my_day') <> 'none') WITH CHECK (get_module_access('my_day') <> 'none');
