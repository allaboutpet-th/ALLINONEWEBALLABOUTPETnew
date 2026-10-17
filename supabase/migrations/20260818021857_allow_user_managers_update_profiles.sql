/*
# Allow user managers to update other profiles

## What this does
Updates the profiles_update RLS policy so that users with 'full' access to
the user_management module can update any profile row — not just their own.
This is needed for super admins to edit other employees' data including
salary settings.

The select policy already allows user_management viewers to read all profiles.
This change extends update access to the same group, but only with 'full' access.

## Security
- Users can still always update their own profile (id = auth.uid())
- Additionally, users with user_management 'full' access can update any profile
- This follows the principle that user managers need to edit employee data
*/

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "profiles_update" ON profiles;
CREATE POLICY "profiles_update"
ON profiles FOR UPDATE
TO authenticated
USING (id = auth.uid() OR get_module_access('user_management') = 'full')
WITH CHECK (id = auth.uid() OR get_module_access('user_management') = 'full');
