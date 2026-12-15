-- ตารางงานประจำ: only senior roles (owner / super_admin / admin / manager) see other people's tasks.
-- Everyone else sees tasks assigned to them and tasks for everybody (no assignee). Run once in the Supabase SQL editor.
DROP POLICY IF EXISTS "sel_routine_tasks" ON routine_tasks;
CREATE POLICY "sel_routine_tasks" ON routine_tasks FOR SELECT TO authenticated USING (
  get_module_access('my_day') <> 'none'
  AND (assignee_id IS NULL OR assignee_id = (SELECT auth.uid()) OR created_by = (SELECT auth.uid())
       OR has_role(ARRAY['owner', 'super_admin', 'admin', 'manager']))
);
-- ticks follow the task: a check is visible when its task is
DROP POLICY IF EXISTS "sel_routine_checks" ON routine_checks;
CREATE POLICY "sel_routine_checks" ON routine_checks FOR SELECT TO authenticated USING (
  get_module_access('my_day') <> 'none'
  AND EXISTS (SELECT 1 FROM routine_tasks t WHERE t.id = routine_checks.task_id)
);
