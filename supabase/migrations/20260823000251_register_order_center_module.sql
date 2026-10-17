/*
# Register Order Center module in navigation

1. Inserts a new module row `order_center` into the `modules` table
   - name: "บันทึกออเดอร์ / สรุปปัญหา"
   - category: "channels" (appears alongside customer service / online)
   - icon: "PackageSearch"
   - sort_order: 10 (after customer_service, before store_evaluation)
2. Grants full access to owner, super_admin, admin, manager, cs, online roles
3. Grants view access to stock, purchasing, marketing, finance, employee roles
*/

INSERT INTO modules (key, name, name_en, category, icon, sort_order)
VALUES ('order_center', 'บันทึกออเดอร์ / สรุปปัญหา', 'Order Center', 'channels', 'PackageSearch', 10)
ON CONFLICT (key) DO NOTHING;

-- Full access for privileged roles
INSERT INTO role_permissions (role_id, module_id, access_level)
SELECT r.id, m.id, 'full'
FROM roles r CROSS JOIN modules m
WHERE r.key IN ('owner', 'super_admin', 'admin', 'manager', 'cs', 'online')
  AND m.key = 'order_center'
ON CONFLICT (role_id, module_id) DO UPDATE SET access_level = 'full';

-- View access for other roles
INSERT INTO role_permissions (role_id, module_id, access_level)
SELECT r.id, m.id, 'view'
FROM roles r CROSS JOIN modules m
WHERE r.key IN ('stock', 'purchasing', 'marketing', 'finance', 'employee')
  AND m.key = 'order_center'
ON CONFLICT (role_id, module_id) DO UPDATE SET access_level = 'view';
