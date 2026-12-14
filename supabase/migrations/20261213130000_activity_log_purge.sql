-- Lets owner / admins delete OLD activity-log rows (the table is otherwise append-only). Run once in the SQL editor.
CREATE OR REPLACE FUNCTION purge_activity_log(p_before timestamptz)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE n integer;
BEGIN
  IF NOT has_role(ARRAY['owner', 'super_admin', 'admin']) THEN RAISE EXCEPTION 'not allowed'; END IF;
  IF p_before > now() - interval '7 days' THEN RAISE EXCEPTION 'keep at least the last 7 days'; END IF;
  DELETE FROM audit_logs WHERE created_at < p_before;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;
REVOKE ALL ON FUNCTION purge_activity_log(timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION purge_activity_log(timestamptz) TO authenticated;
