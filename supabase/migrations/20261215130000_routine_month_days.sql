-- ตารางงานประจำ: งานรายเดือนเลือกได้หลายวัน (เช่น ทุกวันที่ 1-7 หรือ 1 กับ 4). Run once in the Supabase SQL editor.
ALTER TABLE routine_tasks ADD COLUMN IF NOT EXISTS month_days integer[] NOT NULL DEFAULT '{}';
-- existing monthly tasks keep their one day
UPDATE routine_tasks SET month_days = ARRAY[month_day] WHERE freq = 'monthly' AND month_day IS NOT NULL AND month_days = '{}';
