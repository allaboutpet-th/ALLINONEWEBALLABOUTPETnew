/*
# Add salary rate snapshot columns

## What this does
Adds columns to `salary_records` to snapshot the salary rate settings at the
time of calculation. This ensures that when an admin changes an employee's
salary settings (pay type, OT rate), previously calculated/locked/paid salary
records retain their original rates and are not affected.

## New columns on `salary_records`
1. `salary_pay_type_snapshot` (text, nullable) — 'monthly' or 'daily' at calc time
2. `salary_ot_type_snapshot` (text, nullable) — 'multiplier' or 'fixed' at calc time
3. `salary_ot_value_snapshot` (numeric, nullable) — OT rate value at calc time
4. `base_rate_snapshot` (numeric, nullable) — base monthly/daily rate at calc time

## Security
No policy changes — these columns are written by the salary calculation flow
which already requires salary module access.
*/

ALTER TABLE salary_records
  ADD COLUMN IF NOT EXISTS salary_pay_type_snapshot text,
  ADD COLUMN IF NOT EXISTS salary_ot_type_snapshot text,
  ADD COLUMN IF NOT EXISTS salary_ot_value_snapshot numeric,
  ADD COLUMN IF NOT EXISTS base_rate_snapshot numeric;
