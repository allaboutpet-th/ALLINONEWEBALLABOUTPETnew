CREATE TABLE user_branches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, branch_id)
);

ALTER TABLE user_branches ENABLE ROW LEVEL SECURITY;

CREATE POLICY "select_own_user_branches" ON user_branches FOR SELECT
  TO authenticated USING (auth.uid() = user_id);

CREATE POLICY "insert_own_user_branches" ON user_branches FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = user_id);

CREATE POLICY "update_own_user_branches" ON user_branches FOR UPDATE
  TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "delete_own_user_branches" ON user_branches FOR DELETE
  TO authenticated USING (auth.uid() = user_id);

-- Allow super_admin/owner to manage any user's branches via SECURITY DEFINER function
CREATE OR REPLACE FUNCTION get_user_branch_ids(p_user_id uuid)
RETURNS TABLE (branch_id uuid)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT ub.branch_id FROM user_branches ub WHERE ub.user_id = p_user_id;
$$;

GRANT EXECUTE ON FUNCTION get_user_branch_ids(uuid) TO authenticated;