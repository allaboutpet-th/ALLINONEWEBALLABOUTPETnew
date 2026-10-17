-- Allow managers with full attendance access to insert/update records for other users
DROP POLICY IF EXISTS attendance_insert ON attendance;
CREATE POLICY attendance_insert ON attendance FOR INSERT
  TO authenticated
  WITH CHECK ((user_id = auth.uid()) OR (get_module_access('attendance'::text) = 'full'::access_level));
