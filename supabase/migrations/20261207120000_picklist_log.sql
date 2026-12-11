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
