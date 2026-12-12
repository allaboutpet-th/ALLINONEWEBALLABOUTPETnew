-- ===== 20261123100000_stock_notes_box_size =====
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

-- ===== 20261123110000_stock_notes_free_text =====
/*
  The two bottom cells of a stock card hold any text staff like (often a lot or an EXP, written their own way).
  stock_notes.lot = bottom-left text, right_text = bottom-right text; exp = a date found in either, for the expiring list.
  products.box_size holds JSON {"w","l","h","size"} (free text each), web only.
*/
ALTER TABLE public.stock_notes ADD COLUMN IF NOT EXISTS right_text text NOT NULL DEFAULT '';

-- ===== 20261123120000_storage_usage =====
-- ดูพื้นที่ที่ใช้ไปของ Supabase (ฐานข้อมูล + ไฟล์รูป) สำหรับหน้า ตั้งค่าระบบ → สำรองข้อมูล
-- เรียกได้เฉพาะ owner / super_admin / admin
CREATE OR REPLACE FUNCTION public.storage_usage()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, storage
AS $$
DECLARE r jsonb;
BEGIN
  IF NOT has_role(ARRAY['owner','super_admin','admin']) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
  SELECT jsonb_build_object(
    'db_bytes', pg_database_size(current_database()),
    'files_bytes', COALESCE((SELECT sum((metadata->>'size')::bigint) FROM storage.objects), 0),
    'files_count', (SELECT count(*) FROM storage.objects),
    'tables', COALESCE((
      SELECT jsonb_agg(t) FROM (
        SELECT jsonb_build_object('name', c.relname, 'bytes', pg_total_relation_size(c.oid), 'rows', GREATEST(c.reltuples, 0)::bigint) AS t
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind = 'r'
        ORDER BY pg_total_relation_size(c.oid) DESC LIMIT 12
      ) x), '[]'::jsonb)
  ) INTO r;
  RETURN r;
END $$;
GRANT EXECUTE ON FUNCTION public.storage_usage() TO authenticated;

-- ===== 20261124100000_products_disabled =====
/*
  ปิดใช้งานสินค้า (ยังอยู่ ไม่ถูกลบ): หน้าสต๊อกแสดงเป็นสีเทาพร้อมเหตุผล
  disabled_at = เวลาที่ปิด (ว่าง = ใช้งานอยู่), disabled_reason = เหตุผล, disabled_by = ชื่อคนที่ปิด
*/
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS disabled_at timestamptz;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS disabled_reason text;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS disabled_by text;

-- ===== 20261125100000_stock_notes_cells =====
/*
  การ์ดสต๊อก: ช่องล่าง 4 ช่อง (2 บรรทัด x 2 ช่อง) พิมพ์อะไรก็ได้ ใส่สีต่อช่องได้ แยกตามสาขา
  lot = ซ้ายบน (เดิม), right_text = ขวาบน (เดิม), left2 = ซ้ายล่าง, right2 = ขวาล่าง
  colors = JSON อาร์เรย์สี 4 ช่อง เช่น ["#FDE047","","",""]
  ไม่เกี่ยวกับการหักล็อตของสต๊อก เป็นแค่ข้อความบันทึก
*/
ALTER TABLE public.stock_notes ADD COLUMN IF NOT EXISTS left2 text NOT NULL DEFAULT '';
ALTER TABLE public.stock_notes ADD COLUMN IF NOT EXISTS right2 text NOT NULL DEFAULT '';
ALTER TABLE public.stock_notes ADD COLUMN IF NOT EXISTS colors text NOT NULL DEFAULT '';

-- ===== 20261207100000_picklist =====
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

-- ===== 20261207120000_picklist_log =====
/*
  ใบหยิบ: บันทึกงาน (ใครหยิบ/ใครตรวจ/เวลา), ของไม่พอ, และให้หลายคนทำรอบเดียวกันพร้อมกันได้โดยไม่ทับกัน
  meta = บันทึกงานของรอบ (คีย์แบนๆ: pick, pack, s:<สินค้า>, o:<ออเดอร์>, a:<สินค้า>)
  picklist_patch = รวมยอดที่เปลี่ยนเข้ากับของเดิมทีละคีย์ในฐานข้อมูล (คนละสินค้าไม่ทับกัน)
*/
ALTER TABLE public.picklist_rounds ADD COLUMN IF NOT EXISTS meta jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE OR REPLACE FUNCTION public.picklist_patch(p_id uuid, p_picked jsonb, p_packed jsonb, p_meta jsonb, p_status text)
RETURNS public.picklist_rounds
LANGUAGE sql
SECURITY INVOKER
AS $$
  UPDATE public.picklist_rounds SET
    picked = picked || COALESCE(p_picked, '{}'::jsonb),
    packed = packed || COALESCE(p_packed, '{}'::jsonb),
    meta = meta || COALESCE(p_meta, '{}'::jsonb),
    status = COALESCE(p_status, status),
    updated_at = now()
  WHERE id = p_id
  RETURNING *;
$$;
GRANT EXECUTE ON FUNCTION public.picklist_patch(uuid, jsonb, jsonb, jsonb, text) TO authenticated;

-- ให้หน้าจอของทุกคนที่เปิดรอบเดียวกันอัปเดตตามกันทันที
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.picklist_rounds;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

NOTIFY pgrst, 'reload schema';

NOTIFY pgrst, 'reload schema';

-- ===== 20261212120000_picklist_light.sql =====
/*
  ใบหยิบ: ให้ตอนกดหยิบ/ตรวจ ฐานข้อมูลส่งกลับเฉพาะยอด (ไม่ส่งรูปทั้งรอบกลับมาทุกครั้ง) -> เว็บเบาลงมาก
  ฟังก์ชันใหม่ picklist_patch_light (ของเดิม picklist_patch ยังอยู่ ใช้เป็นตัวสำรอง) รันซ้ำได้
*/
CREATE OR REPLACE FUNCTION public.picklist_patch_light(p_id uuid, p_picked jsonb, p_packed jsonb, p_meta jsonb, p_status text)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
AS $$
  WITH u AS (
    UPDATE public.picklist_rounds SET
      picked = picked || COALESCE(p_picked, '{}'::jsonb),
      packed = packed || COALESCE(p_packed, '{}'::jsonb),
      meta = meta || COALESCE(p_meta, '{}'::jsonb),
      status = COALESCE(p_status, status),
      updated_at = now()
    WHERE id = p_id
    RETURNING id, picked, packed, meta, status, updated_at
  )
  SELECT to_jsonb(u) FROM u;
$$;
GRANT EXECUTE ON FUNCTION public.picklist_patch_light(uuid, jsonb, jsonb, jsonb, text) TO authenticated;

NOTIFY pgrst, 'reload schema';

-- ===== storage_usage (settings → พื้นที่เก็บข้อมูล) =====
-- Database size for the settings page (storage usage + when it fills up).
create or replace function public.storage_usage()
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  tabs jsonb; oldest timestamptz;
begin
  select coalesce(jsonb_agg(jsonb_build_object('name', relname, 'bytes', pg_total_relation_size(c.oid)) order by pg_total_relation_size(c.oid) desc), '[]'::jsonb)
    into tabs
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and pg_total_relation_size(c.oid) > 65536;
  select least(
    coalesce((select min(created_at) from public.stock_movements), now()),
    coalesce((select min(created_at) from public.picklist_rounds), now())
  ) into oldest;
  return jsonb_build_object('db_bytes', pg_database_size(current_database()), 'tables', tabs, 'oldest', oldest);
end $$;
grant execute on function public.storage_usage() to authenticated;
notify pgrst, 'reload schema';

-- ===== 20261212150000_stock_colors_policy.sql =====
-- Stock staff (full stock access) may save the stock card / header colours (app_settings key 'stock_block_colors').
-- Other shop-wide settings stay limited to full System Settings access.
DROP POLICY IF EXISTS "app_settings_insert_stock_colors" ON app_settings;
CREATE POLICY "app_settings_insert_stock_colors" ON app_settings FOR INSERT TO authenticated
  WITH CHECK (key = 'stock_block_colors' AND get_module_access('stock') = 'full');

DROP POLICY IF EXISTS "app_settings_update_stock_colors" ON app_settings;
CREATE POLICY "app_settings_update_stock_colors" ON app_settings FOR UPDATE TO authenticated
  USING (key = 'stock_block_colors' AND get_module_access('stock') = 'full')
  WITH CHECK (key = 'stock_block_colors' AND get_module_access('stock') = 'full');
