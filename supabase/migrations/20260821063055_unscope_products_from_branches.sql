/*
# Unscope products from branches — make products a shared company-wide catalog

## Plain-English explanation
Currently every row in `products` has a `branch_id` pointing at one branch
(all 1,637 rows point at "กม.9"). This means switching the branch dropdown
in the UI shows an empty product list for every other branch.

This migration makes the product CATALOG shared across all branches by
setting `products.branch_id = NULL` for every row. Stock quantities are
NOT touched — they live in the `lots` table, which keeps its own
`branch_id` column and its existing rows. Only the catalog (name, SKU,
barcode, image, brand, category, platform prices, etc.) becomes shared.

## Changes
- `products.branch_id` set to NULL for ALL existing rows.
- NO changes to `lots` table — every lot row keeps its branch_id and quantity.
- NO changes to `stock_movements` table.
- NO changes to RLS policies (existing policies use get_module_access('stock'),
  which does not depend on branch_id).

## Rollback
A backup snapshot was saved in `products_branch_id_backup_20260821` by the
previous migration. To rollback:
  UPDATE products SET branch_id = b.branch_id
  FROM products_branch_id_backup_20260821 b
  WHERE products.id = b.id;

## Important Notes
1. This does NOT delete or duplicate any products — same 1,637 rows, same IDs.
2. This does NOT touch lots — all 1,637 lots / 17,928 units remain unchanged.
3. After this, the frontend must stop filtering products by branch_id;
   that change is done in the application code, not here.
*/

UPDATE products SET branch_id = NULL WHERE branch_id IS NOT NULL;
