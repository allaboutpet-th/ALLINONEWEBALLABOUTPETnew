/*
  Hand-written card notes, like the cells staff type on the stock sheet's cards:
  per product per branch: หมายเหตุ (note), ล็อต (lot, free text), EXP (date). Stock is not split by these lots.
  per product: ขนาดกล่อง (box_size, free text, e.g. "12 ชิ้น/ลัง").
*/
CREATE TABLE IF NOT EXISTS public.stock_notes (
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  note text NOT NULL DEFAULT '',
  lot text NOT NULL DEFAULT '',
  exp date,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  PRIMARY KEY (product_id, branch_id)
);
CREATE INDEX IF NOT EXISTS idx_stock_notes_exp ON public.stock_notes (exp);

ALTER TABLE public.stock_notes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "stock_notes_select" ON public.stock_notes;
CREATE POLICY "stock_notes_select" ON public.stock_notes FOR SELECT
  TO authenticated USING (get_module_access('stock') IN ('view', 'full'));
DROP POLICY IF EXISTS "stock_notes_write" ON public.stock_notes;
CREATE POLICY "stock_notes_write" ON public.stock_notes FOR ALL
  TO authenticated USING (get_module_access('stock') = 'full') WITH CHECK (get_module_access('stock') = 'full');

ALTER TABLE public.products ADD COLUMN IF NOT EXISTS box_size text;
