/*
# Backup snapshot of products.branch_id before unscoping products

1. New Tables
- `products_branch_id_backup_20260821`
  - Exact copy of products table (all columns + branch_id) taken before
    the unscoping migration runs. Used for rollback if needed.
  - Includes a `backup_at` timestamp column.

2. Security
- No RLS enabled on backup table — it is a pure snapshot for administrative
  rollback only, not accessed by the frontend.

3. Important Notes
- This table is a point-in-time snapshot. It is NOT kept in sync after creation.
- To rollback: UPDATE products SET branch_id = b.branch_id FROM
  products_branch_id_backup_20260821 b WHERE products.id = b.id;
*/

CREATE TABLE IF NOT EXISTS products_branch_id_backup_20260821 AS
SELECT *, now() AS backup_at FROM products;
