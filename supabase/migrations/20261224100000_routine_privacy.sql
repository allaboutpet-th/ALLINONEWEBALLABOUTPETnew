-- งานของฉัน: only owner / super_admin see and change other people's tasks. Everybody else (admin and manager included) sees
-- the tasks given to them or to everybody, and may only add/edit tasks given to themselves.
-- Run once in the Supabase SQL editor.
DROP POLICY IF EXISTS "sel_routine_tasks" ON routine_tasks;
CREATE POLICY "sel_routine_tasks" ON routine_tasks FOR SELECT TO authenticated USING (
  get_module_access('my_day') <> 'none'
  AND (has_role(ARRAY['owner', 'super_admin']) OR assignee_id IS NULL OR assignee_id = auth.uid())
);
DROP POLICY IF EXISTS "chg_routine_tasks" ON routine_tasks;
CREATE POLICY "chg_routine_tasks" ON routine_tasks FOR ALL TO authenticated
  USING (
    has_role(ARRAY['owner', 'super_admin'])
    OR ((get_module_access('my_day') = 'full' OR has_role(ARRAY['admin', 'manager'])) AND assignee_id = auth.uid())
  )
  WITH CHECK (
    has_role(ARRAY['owner', 'super_admin'])
    OR ((get_module_access('my_day') = 'full' OR has_role(ARRAY['admin', 'manager'])) AND assignee_id = auth.uid())
  );
-- ticks follow the task: you can only see / change ticks of tasks you can see
DROP POLICY IF EXISTS "sel_routine_checks" ON routine_checks;
CREATE POLICY "sel_routine_checks" ON routine_checks FOR SELECT TO authenticated USING (
  get_module_access('my_day') <> 'none' AND EXISTS (SELECT 1 FROM routine_tasks t WHERE t.id = task_id)
);
DROP POLICY IF EXISTS "chg_routine_checks" ON routine_checks;
CREATE POLICY "chg_routine_checks" ON routine_checks FOR ALL TO authenticated
  USING (get_module_access('my_day') <> 'none' AND EXISTS (SELECT 1 FROM routine_tasks t WHERE t.id = task_id))
  WITH CHECK (get_module_access('my_day') <> 'none' AND EXISTS (SELECT 1 FROM routine_tasks t WHERE t.id = task_id));
