/*
# Grant UPDATE on all profile columns to authenticated role

## Problem
The `profiles` table's RLS policies correctly allow:
  - Self-update: `id = auth.uid()`
  - Manager-update: `get_module_access('user_management') = 'full'`

But the column-level GRANT for the `authenticated` role only allows updating
4 columns (`full_name`, `phone`, `avatar_url`, `default_branch_id`).
When the MyProfile form or EditUserModal tries to save other columns
(`position`, `birthday`, `bank_account`, `employment_type`, `salary_pay_type`,
`salary_ot_type`, `salary_ot_value`, `base_salary_rate`, `qr_code_url`), the
database rejects the UPDATE with a permission error.

## Fix
Grant UPDATE on ALL profile columns to the `authenticated` role.
The RLS policies still enforce who can update which row — the column grant
only controls which columns can be written, not which rows.

## Security
No change to RLS policies. Column privileges are widened but row-level
access control remains intact:
  - A user can still only update their own row or rows of users they manage
    (via user_management full access).
  - The `anon` role retains its existing grants (unchanged).
*/

GRANT UPDATE ON profiles TO authenticated;
