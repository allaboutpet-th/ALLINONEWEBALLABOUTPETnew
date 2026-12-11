/*
  ใบหยิบสินค้า (แท็บ "ใบหยิบ" ในหน้าสต๊อก): อ่านใบหยิบ PDF จาก Shopee / Lazada / TikTok แล้วรวมหยิบตาม SKU
  ไม่หักสต๊อก เป็นแค่ใบงานสำหรับหยิบของและตรวจแพ็ก
  picklist_rounds = รอบหยิบ (รายการ + ยอดหยิบแล้ว + ยอดตรวจแพ็กแล้ว)
  picklist_links  = ผูก SKU ของ marketplace กับสินค้าในสต๊อก (จำไว้ใช้รอบต่อไป)
*/
CREATE TABLE IF NOT EXISTS public.picklist_rounds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL,
  lines jsonb NOT NULL DEFAULT '[]'::jsonb,
  picked jsonb NOT NULL DEFAULT '{}'::jsonb,
  packed jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'picking' CHECK (status IN ('picking', 'packing', 'done')),
  created_by uuid,
  created_by_name text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_picklist_rounds_created ON public.picklist_rounds (created_at DESC);

CREATE TABLE IF NOT EXISTS public.picklist_links (
  source_key text PRIMARY KEY,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.picklist_rounds ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "picklist_rounds_select" ON public.picklist_rounds;
CREATE POLICY "picklist_rounds_select" ON public.picklist_rounds FOR SELECT
  TO authenticated USING (get_module_access('stock') IN ('view', 'full'));
DROP POLICY IF EXISTS "picklist_rounds_write" ON public.picklist_rounds;
CREATE POLICY "picklist_rounds_write" ON public.picklist_rounds FOR ALL
  TO authenticated USING (get_module_access('stock') = 'full') WITH CHECK (get_module_access('stock') = 'full');

ALTER TABLE public.picklist_links ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "picklist_links_select" ON public.picklist_links;
CREATE POLICY "picklist_links_select" ON public.picklist_links FOR SELECT
  TO authenticated USING (get_module_access('stock') IN ('view', 'full'));
DROP POLICY IF EXISTS "picklist_links_write" ON public.picklist_links;
CREATE POLICY "picklist_links_write" ON public.picklist_links FOR ALL
  TO authenticated USING (get_module_access('stock') = 'full') WITH CHECK (get_module_access('stock') = 'full');

NOTIFY pgrst, 'reload schema';
