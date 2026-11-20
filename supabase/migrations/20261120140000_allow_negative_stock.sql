/*
  Allow stock to go below zero.

  The shop scans sales first and audits counts later (ออดิตปรับสต๊อก), like the Google Sheet does.
  A sale must never be blocked because the web count is behind, so lots.quantity may be negative.
  Drops every CHECK constraint on lots that mentions quantity (the original one is lots_quantity_check).
*/
DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'public' AND rel.relname = 'lots' AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) ILIKE '%quantity%'
  LOOP
    EXECUTE format('ALTER TABLE public.lots DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;
