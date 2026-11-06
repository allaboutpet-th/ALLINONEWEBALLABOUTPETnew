/*
# Lots: no automatic deletion or re-tagging

Lots stay until someone deletes them by hand, including empty ones (quantity 0).

1. `auto_maintain_lots()` becomes a no-op. It no longer deletes empty lots and no longer
   re-tags "new" lots as "old". It is kept so any old caller does not error.
2. Any pg_cron job that calls it or deletes from `lots` is unscheduled (only if pg_cron is installed).
*/

CREATE OR REPLACE FUNCTION auto_maintain_lots()
RETURNS TABLE(retagged int, deleted int)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY SELECT 0, 0;
END;
$$;

GRANT EXECUTE ON FUNCTION auto_maintain_lots() TO authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule(jobid) FROM cron.job
      WHERE command ILIKE '%auto_maintain_lots%' OR command ILIKE '%delete from lots%' OR command ILIKE '%delete from public.lots%';
  END IF;
END $$;
