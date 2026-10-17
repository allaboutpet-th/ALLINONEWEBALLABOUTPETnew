/*
# Add RLS policies for role management

## Summary
The existing schema allows owner/super_admin to INSERT and UPDATE `role_permissions`,
but there is no DELETE policy and no UPDATE on the `roles` table itself.
This migration adds:
1. UPDATE/DELETE policies on `role_permissions` (for removing/resetting permissions)
2. UPDATE policy on `roles` (for renaming roles)
3. DELETE policy on `role_permissions` for bulk resets

## Security
- All write operations on `role_permissions` and `roles` require `owner` or `super_admin` role via `has_role()`.
- SELECT remains open to all authenticated users (already in place).
*/

-- role_permissions: allow owner/super_admin to delete (needed for resetting a role's permissions)
DROP POLICY IF EXISTS "role_permissions_delete" ON role_permissions;
CREATE POLICY "role_permissions_delete" ON role_permissions FOR DELETE
  TO authenticated USING (has_role(ARRAY['owner', 'super_admin']));

-- roles: allow owner/super_admin to update (e.g. rename display name)
ALTER TABLE roles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "roles_update" ON roles;
CREATE POLICY "roles_update" ON roles FOR UPDATE
  TO authenticated USING (has_role(ARRAY['owner', 'super_admin']))
  WITH CHECK (has_role(ARRAY['owner', 'super_admin']));
