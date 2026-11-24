/*
  ปิดใช้งานสินค้า (ยังอยู่ ไม่ถูกลบ): หน้าสต๊อกแสดงเป็นสีเทาพร้อมเหตุผล
  disabled_at = เวลาที่ปิด (ว่าง = ใช้งานอยู่), disabled_reason = เหตุผล, disabled_by = ชื่อคนที่ปิด
*/
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS disabled_at timestamptz;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS disabled_reason text;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS disabled_by text;
