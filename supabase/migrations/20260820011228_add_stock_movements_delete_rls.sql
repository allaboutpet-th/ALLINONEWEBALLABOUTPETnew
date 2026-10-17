-- Allow users with full stock access to delete stock movement records
CREATE POLICY "stock_movements_delete"
  ON stock_movements FOR DELETE
  TO authenticated
  USING (get_module_access('stock') = 'full'::access_level);
