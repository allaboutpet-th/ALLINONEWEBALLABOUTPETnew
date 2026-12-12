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
