/*
# Add base salary rate to profiles

## What this does
Adds a `base_salary_rate` column to `profiles` so admins can set each
employee's base salary rate (monthly or daily amount). This replaces the
hardcoded 15000/month and 400/day in the salary calculator.

## New column on `profiles`
1. `base_salary_rate` (numeric, default 15000) — base salary amount
   (monthly rate if salary_pay_type='monthly', daily rate if 'daily')
*/

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS base_salary_rate numeric NOT NULL DEFAULT 15000;
