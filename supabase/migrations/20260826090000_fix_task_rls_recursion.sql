-- Break the circular tasks <-> task_assignees RLS dependency.
-- These helpers run with the function owner's privileges and only answer
-- the narrow relationship question needed by each policy.

CREATE OR REPLACE FUNCTION public.is_task_creator(p_task_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.tasks
    WHERE id = p_task_id
      AND created_by = p_user_id
  );
$$;

CREATE OR REPLACE FUNCTION public.is_task_assignee(p_task_id uuid, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.task_assignees
    WHERE task_id = p_task_id
      AND user_id = p_user_id
  );
$$;

REVOKE ALL ON FUNCTION public.is_task_creator(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_task_assignee(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_task_creator(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_task_assignee(uuid, uuid) TO authenticated;

DROP POLICY IF EXISTS "tasks_select" ON public.tasks;
CREATE POLICY "tasks_select" ON public.tasks FOR SELECT
  TO authenticated USING (
    created_by = auth.uid()
    OR public.is_task_assignee(id, auth.uid())
    OR get_module_access('my_day') IN ('view', 'full')
  );

DROP POLICY IF EXISTS "task_assignees_select" ON public.task_assignees;
CREATE POLICY "task_assignees_select" ON public.task_assignees FOR SELECT
  TO authenticated USING (
    user_id = auth.uid()
    OR public.is_task_creator(task_id, auth.uid())
    OR get_module_access('my_day') IN ('view', 'full')
  );

DROP POLICY IF EXISTS "task_assignees_insert" ON public.task_assignees;
CREATE POLICY "task_assignees_insert" ON public.task_assignees FOR INSERT
  TO authenticated WITH CHECK (
    public.is_task_creator(task_id, auth.uid())
    OR get_module_access('my_day') = 'full'
  );

DROP POLICY IF EXISTS "task_assignees_delete" ON public.task_assignees;
CREATE POLICY "task_assignees_delete" ON public.task_assignees FOR DELETE
  TO authenticated USING (
    public.is_task_creator(task_id, auth.uid())
    OR get_module_access('my_day') = 'full'
  );