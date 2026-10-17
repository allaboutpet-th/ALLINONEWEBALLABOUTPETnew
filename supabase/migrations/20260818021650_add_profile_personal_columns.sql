/*
# Add personal and salary fields to profiles

## What this does
Adds columns to the `profiles` table so employees can store personal info
(birthday, bank account) and super admins can configure salary settings
per employee (pay type, OT rate type, OT rate value). These are stored on
the profile so that salary calculation can snapshot them at calculation time.

## New columns on `profiles`
1. `birthday` (date, nullable) — employee's date of birth
2. `bank_account` (text, nullable) — employee's bank account number
3. `salary_pay_type` (text, default 'monthly') — 'monthly' or 'daily'
4. `salary_ot_type` (text, nullable) — 'multiplier' or 'fixed'
5. `salary_ot_value` (numeric, default 1.5) — multiplier (e.g. 1.5x) or fixed baht/hour

## Security
No policy changes needed — existing profiles_select and profiles_update
policies already allow users to read/update their own row (auth.uid() = id).
Super admins edit other profiles through the existing user_management module
access which already has full access to the profiles table.
*/

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS birthday date;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS bank_account text;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS salary_pay_type text NOT NULL DEFAULT 'monthly';
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS salary_ot_type text;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS salary_ot_value numeric NOT NULL DEFAULT 1.5;
