/*
# Harden function privileges

## Summary
Closes two gaps the security linter found in the foundation migration:

1. `set_updated_at` had no fixed `search_path`, which is a general
   Postgres hardening rule for any function (a caller-controlled search
   path could otherwise shadow objects it references).
2. `log_audit` and `create_notification` were reachable by the anonymous
   (signed-out) role. Table grants on `audit_logs`/`notifications` already
   only allow `authenticated`, but the functions themselves need the same
   explicit restriction since Supabase grants EXECUTE on new functions to
   `anon` by default at creation time (a plain `REVOKE ... FROM PUBLIC`
   does not remove that direct grant).

No behavior changes for signed-in users; only removes what a signed-out
caller could do.
*/

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION log_audit(text, uuid, text, jsonb, jsonb) FROM anon;
REVOKE EXECUTE ON FUNCTION create_notification(uuid, text, uuid, text, text, text, text) FROM anon;
REVOKE EXECUTE ON FUNCTION set_user_roles(uuid, text[]) FROM anon;
REVOKE EXECUTE ON FUNCTION set_user_status(uuid, text) FROM anon;
