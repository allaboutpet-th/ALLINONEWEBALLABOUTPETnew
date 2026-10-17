-- Add snapshot columns to salary_records for immutable employee info at calculation time
ALTER TABLE salary_records
  ADD COLUMN IF NOT EXISTS employee_name text,
  ADD COLUMN IF NOT EXISTS employee_position text,
  ADD COLUMN IF NOT EXISTS employee_phone text,
  ADD COLUMN IF NOT EXISTS employee_email text;

-- Backfill existing rows from profiles join
UPDATE salary_records sr
SET
  employee_name = p.full_name,
  employee_position = p.position,
  employee_phone = p.phone,
  employee_email = p.email
FROM profiles p
WHERE sr.user_id = p.id
  AND sr.employee_name IS NULL;
