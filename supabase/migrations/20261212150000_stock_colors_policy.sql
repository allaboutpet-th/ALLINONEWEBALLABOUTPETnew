-- Stock staff (full stock access) may save the stock card / header colours (app_settings key 'stock_block_colors').
-- Other shop-wide settings stay limited to full System Settings access.
DROP POLICY IF EXISTS "app_settings_insert_stock_colors" ON app_settings;
CREATE POLICY "app_settings_insert_stock_colors" ON app_settings FOR INSERT TO authenticated
  WITH CHECK (key = 'stock_block_colors' AND get_module_access('stock') = 'full');

DROP POLICY IF EXISTS "app_settings_update_stock_colors" ON app_settings;
CREATE POLICY "app_settings_update_stock_colors" ON app_settings FOR UPDATE TO authenticated
  USING (key = 'stock_block_colors' AND get_module_access('stock') = 'full')
  WITH CHECK (key = 'stock_block_colors' AND get_module_access('stock') = 'full');
