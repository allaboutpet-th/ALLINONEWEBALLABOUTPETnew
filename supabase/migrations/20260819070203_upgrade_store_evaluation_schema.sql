/*
# Upgrade Store Evaluation Schema

## Changes

### 1. evaluation_criteria — new columns
- `section` (text) — which side: 'health' (สุขภาพร้านค้า) or 'recommended' (สมัครร้านค้าแนะนำ)
- `main_topic` (text) — main category heading (e.g. "สถิติการจัดส่งสินค้า")
- `target_value` (text) — human-readable target (e.g. "น้อยกว่า 10%")
- `target_numeric` (numeric) — numeric threshold for auto-comparison (nullable, for "-" rows)
- `comparison` (text) — 'lt' | 'lte' | 'gt' | 'gte' | 'eq' — direction of comparison
- `is_sub_item` (boolean, default false) — true for indented "-" sub-rows
- `unit` (text, nullable) — unit label (e.g. "%", "ชม.", "วัน", "ออเดอร์", "บาท", "ราย")

### 2. store_evaluations — new column
- `recommended_store_status` (text) — 'not_recommended' | 'pending' | 'recommended' (user-selected, not auto-calculated)

### 3. Seed Shopee criteria
- Replaces the old 6-card slider criteria for Shopee with the proper 20-row two-column structure:
  - Left side (health): 14 rows across 3 main topics
  - Right side (recommended): 14 rows
- Includes sub-items (is_sub_item = true) with "-" prefix

### 4. Seed sample evaluation
- Seeds one store "mongmongpetshop" (Shopee) with the sample data from the spec
- Only 1 row fails ("เวลาตอบแชทเฉลี่ย" — 1.33 ชม. vs target <1 ชม.)
- Summary should show: 20 total, 19 pass, 1 fail

### Security
- No RLS policy changes — existing policies on evaluation_criteria and store_evaluations remain unchanged.
*/

-- 1. Add columns to evaluation_criteria
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'evaluation_criteria' AND column_name = 'section') THEN
    ALTER TABLE evaluation_criteria ADD COLUMN section text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'evaluation_criteria' AND column_name = 'main_topic') THEN
    ALTER TABLE evaluation_criteria ADD COLUMN main_topic text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'evaluation_criteria' AND column_name = 'target_value') THEN
    ALTER TABLE evaluation_criteria ADD COLUMN target_value text;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'evaluation_criteria' AND column_name = 'target_numeric') THEN
    ALTER TABLE evaluation_criteria ADD COLUMN target_numeric numeric;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'evaluation_criteria' AND column_name = 'comparison') THEN
    ALTER TABLE evaluation_criteria ADD COLUMN comparison text CHECK (comparison IN ('lt', 'lte', 'gt', 'gte', 'eq'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'evaluation_criteria' AND column_name = 'is_sub_item') THEN
    ALTER TABLE evaluation_criteria ADD COLUMN is_sub_item boolean NOT NULL DEFAULT false;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'evaluation_criteria' AND column_name = 'unit') THEN
    ALTER TABLE evaluation_criteria ADD COLUMN unit text;
  END IF;
END $$;

-- 2. Add recommended_store_status to store_evaluations
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'store_evaluations' AND column_name = 'recommended_store_status') THEN
    ALTER TABLE store_evaluations ADD COLUMN recommended_store_status text CHECK (recommended_store_status IN ('not_recommended', 'pending', 'recommended'));
  END IF;
END $$;

-- 3. Deactivate old Shopee criteria and seed new ones
UPDATE evaluation_criteria SET is_active = false WHERE platform = 'shopee' AND section IS NULL;

INSERT INTO evaluation_criteria
  (platform, criterion_name, description, max_score, pass_threshold, sort_order, is_active, section, main_topic, target_value, target_numeric, comparison, is_sub_item, unit)
SELECT platform, criterion_name, description, max_score, pass_threshold, sort_order, is_active, section, main_topic, target_value, target_numeric, comparison, is_sub_item, unit
FROM (VALUES
  -- LEFT SIDE: Health (section = 'health')
  -- Topic: สถิติการจัดส่งสินค้า
  ('shopee', 'อัตราคำสั่งซื้อที่ไม่สำเร็จ', NULL, 1, 0, 1, true, 'health', 'สถิติการจัดส่งสินค้า', 'น้อยกว่า 10%', 10, 'lt', false, '%'),
  ('shopee', 'อัตราการยกเลิก', NULL, 1, 0, 2, true, 'health', 'สถิติการจัดส่งสินค้า', '0', 0, 'eq', true, '%'),
  ('shopee', 'อัตราการคืนสินค้า/คืนเงิน', NULL, 1, 0, 3, true, 'health', 'สถิติการจัดส่งสินค้า', '0', 0, 'eq', true, '%'),
  ('shopee', 'อัตราการจัดส่งช้า', NULL, 1, 0, 4, true, 'health', 'สถิติการจัดส่งสินค้า', 'น้อยกว่า 15%', 15, 'lt', false, '%'),
  ('shopee', 'เวลาการจัดเตรียมพัสดุ', NULL, 1, 0, 5, true, 'health', 'สถิติการจัดส่งสินค้า', 'น้อยกว่า 2 วัน', 2, 'lt', false, 'วัน'),
  ('shopee', 'อัตราการจัดส่งเร็ว', NULL, 1, 0, 6, true, 'health', 'สถิติการจัดส่งสินค้า', 'มากกว่า 85%', 85, 'gt', false, '%'),
  -- Topic: สถิติรายการสินค้า
  ('shopee', 'สินค้าที่ถูกลบหรือแบน', NULL, 1, 0, 7, true, 'health', 'สถิติรายการสินค้า', '0', 0, 'eq', false, 'รายการ'),
  ('shopee', 'สินค้าสแปม', NULL, 1, 0, 8, true, 'health', 'สถิติรายการสินค้า', '0', 0, 'eq', true, 'รายการ'),
  ('shopee', 'สินค้าละเมิดทรัพย์สินทางปัญญา', NULL, 1, 0, 9, true, 'health', 'สถิติรายการสินค้า', '0', 0, 'eq', true, 'รายการ'),
  ('shopee', 'สินค้าต้องห้าม', NULL, 1, 0, 10, true, 'health', 'สถิติรายการสินค้า', '0', 0, 'eq', true, 'รายการ'),
  ('shopee', 'สินค้าพรีออเดอร์', NULL, 1, 0, 11, true, 'health', 'สถิติรายการสินค้า', '<10%', 10, 'lt', false, '%'),
  ('shopee', 'สินค้าละเมิดอื่นๆ', NULL, 1, 0, 12, true, 'health', 'สถิติรายการสินค้า', '0', 0, 'eq', false, 'รายการ'),
  -- Topic: สถิติรายการบริการลูกค้า
  ('shopee', 'แชทที่ไม่ได้ตอบกลับ', NULL, 1, 0, 13, true, 'health', 'สถิติรายการบริการลูกค้า', '<8 แชท', 8, 'lt', false, 'แชท'),
  ('shopee', 'อัตราการตอบกลับ', NULL, 1, 0, 14, true, 'health', 'สถิติรายการบริการลูกค้า', '>60%', 60, 'gt', false, '%'),
  ('shopee', 'เวลาตอบแชทครั้งแรก', NULL, 1, 0, 15, true, 'health', 'สถิติรายการบริการลูกค้า', '<12 ชม.', 12, 'lt', false, 'ชม.'),
  ('shopee', 'เวลาตอบแชทเฉลี่ย', NULL, 1, 0, 16, true, 'health', 'สถิติรายการบริการลูกค้า', '<1 ชม.', 1, 'lt', false, 'ชม.'),
  ('shopee', 'ความพึงพอใจในการตอบแชท', NULL, 1, 0, 17, true, 'health', 'สถิติรายการบริการลูกค้า', '>70%', 70, 'gt', false, '%'),
  ('shopee', 'อัตราความคิดเห็นโดยรวม', NULL, 1, 0, 18, true, 'health', 'สถิติรายการบริการลูกค้า', '>4.95/5 คะแนน', 4.95, 'gt', false, 'คะแนน'),

  -- RIGHT SIDE: Recommended (section = 'recommended')
  ('shopee', 'จำนวนคำสั่งซื้อ / 30 วันที่ผ่านมา', NULL, 1, 0, 1, true, 'recommended', NULL, '>100 ออเดอร์', 100, 'gt', false, 'ออเดอร์'),
  ('shopee', 'ยอดขาย / 30 วัน', NULL, 1, 0, 2, true, 'recommended', NULL, '>30000 บาท', 30000, 'gt', false, 'บาท'),
  ('shopee', 'จำนวนผู้ซื้อ', NULL, 1, 0, 3, true, 'recommended', NULL, '>15 ราย', 15, 'gt', false, 'ราย'),
  ('shopee', 'อัตราการตอบแชท', NULL, 1, 0, 4, true, 'recommended', NULL, '>70%', 70, 'gt', false, '%'),
  ('shopee', 'คะแนนร้านค้า', NULL, 1, 0, 5, true, 'recommended', NULL, '>4.50 คะแนน', 4.50, 'gt', false, 'คะแนน'),
  ('shopee', 'อัตราการจัดส่งเร็ว', NULL, 1, 0, 6, true, 'recommended', NULL, '>85%', 85, 'gt', false, '%'),
  ('shopee', 'อัตราการจัดส่งช้า', NULL, 1, 0, 7, true, 'recommended', NULL, '<10%', 10, 'lt', false, '%'),
  ('shopee', 'อัตราคำสั่งซื้อที่ไม่สำเร็จ', NULL, 1, 0, 8, true, 'recommended', NULL, '<10%', 10, 'lt', false, '%'),
  ('shopee', 'การละเมิดสินค้าต้องห้าม', NULL, 1, 0, 9, true, 'recommended', NULL, '<0 รายการ', 0, 'lt', false, 'รายการ'),
  ('shopee', 'สินค้าลิขสิทธิ์ที่ถูกลบ', NULL, 1, 0, 10, true, 'recommended', NULL, '<1 รายการ', 1, 'lt', false, 'รายการ'),
  ('shopee', 'การถูกตัดสิทธิประโยชน์', NULL, 1, 0, 11, true, 'recommended', NULL, 'ต้องไม่มี', 0, 'eq', false, ''),
  ('shopee', 'การหักคะแนนความประพฤติ', NULL, 1, 0, 12, true, 'recommended', NULL, '<0 คะแนน', 0, 'lt', false, 'คะแนน'),
  ('shopee', 'สินค้าพรีออเดอร์', NULL, 1, 0, 13, true, 'recommended', NULL, '<10%', 10, 'lt', false, '%'),
  ('shopee', 'จำนวนวันที่ละเมิดเกณฑ์สินค้าพรีออเดอร์', NULL, 1, 0, 14, true, 'recommended', NULL, '<5 วัน', 5, 'lt', false, 'วัน')
) AS v(platform, criterion_name, description, max_score, pass_threshold, sort_order, is_active, section, main_topic, target_value, target_numeric, comparison, is_sub_item, unit)
WHERE NOT EXISTS (
  SELECT 1 FROM evaluation_criteria ec
  WHERE ec.platform = v.platform AND ec.criterion_name = v.criterion_name AND ec.section = v.section
)
ON CONFLICT DO NOTHING;

-- 4. Seed sample store + evaluation
INSERT INTO evaluated_stores (name, brand, platform, is_active)
VALUES ('mongmongpetshop', 'buddy', 'shopee', true)
ON CONFLICT DO NOTHING;

-- Insert sample evaluation with the spec data (19 pass, 1 fail)
INSERT INTO store_evaluations (store_id, brand, platform, evaluation_date, results, total_score, max_total, pass_rate, is_passed, recommended_store_status)
SELECT
  es.id, 'buddy', 'shopee', '2026-08-19',
  '[
    {"criterion_name":"อัตราคำสั่งซื้อที่ไม่สำเร็จ","target_value":"น้อยกว่า 10%","current_value":"0","is_passed":true,"section":"health"},
    {"criterion_name":"อัตราการยกเลิก","target_value":"0","current_value":"0","is_passed":true,"section":"health","is_sub_item":true},
    {"criterion_name":"อัตราการคืนสินค้า/คืนเงิน","target_value":"0","current_value":"0","is_passed":true,"section":"health","is_sub_item":true},
    {"criterion_name":"อัตราการจัดส่งช้า","target_value":"น้อยกว่า 15%","current_value":"0","is_passed":true,"section":"health"},
    {"criterion_name":"เวลาการจัดเตรียมพัสดุ","target_value":"น้อยกว่า 2 วัน","current_value":"0.56 วัน","is_passed":true,"section":"health"},
    {"criterion_name":"อัตราการจัดส่งเร็ว","target_value":"มากกว่า 85%","current_value":"98.70%","is_passed":true,"section":"health"},
    {"criterion_name":"สินค้าที่ถูกลบหรือแบน","target_value":"0","current_value":"0","is_passed":true,"section":"health"},
    {"criterion_name":"สินค้าสแปม","target_value":"0","current_value":"-","is_passed":true,"section":"health","is_sub_item":true},
    {"criterion_name":"สินค้าละเมิดทรัพย์สินทางปัญญา","target_value":"0","current_value":"-","is_passed":true,"section":"health","is_sub_item":true},
    {"criterion_name":"สินค้าต้องห้าม","target_value":"0","current_value":"-","is_passed":true,"section":"health","is_sub_item":true},
    {"criterion_name":"สินค้าพรีออเดอร์","target_value":"<10%","current_value":"1.57%","is_passed":true,"section":"health"},
    {"criterion_name":"สินค้าละเมิดอื่นๆ","target_value":"0","current_value":"0","is_passed":true,"section":"health"},
    {"criterion_name":"แชทที่ไม่ได้ตอบกลับ","target_value":"<8 แชท","current_value":"0","is_passed":true,"section":"health"},
    {"criterion_name":"อัตราการตอบกลับ","target_value":">60%","current_value":"91.67%","is_passed":true,"section":"health"},
    {"criterion_name":"เวลาตอบแชทครั้งแรก","target_value":"<12 ชม.","current_value":"1.32 ชม.","is_passed":true,"section":"health"},
    {"criterion_name":"เวลาตอบแชทเฉลี่ย","target_value":"<1 ชม.","current_value":"1.33 ชม.","is_passed":false,"section":"health"},
    {"criterion_name":"ความพึงพอใจในการตอบแชท","target_value":">70%","current_value":"-","is_passed":true,"section":"health"},
    {"criterion_name":"อัตราความคิดเห็นโดยรวม","target_value":">4.95/5 คะแนน","current_value":"4.95/5 คะแนน","is_passed":true,"section":"health"},
    {"criterion_name":"จำนวนคำสั่งซื้อ / 30 วันที่ผ่านมา","target_value":">100 ออเดอร์","current_value":"152","is_passed":true,"section":"recommended"},
    {"criterion_name":"ยอดขาย / 30 วัน","target_value":">30000 บาท","current_value":"156,478","is_passed":true,"section":"recommended"},
    {"criterion_name":"จำนวนผู้ซื้อ","target_value":">15 ราย","current_value":"142","is_passed":true,"section":"recommended"},
    {"criterion_name":"อัตราการตอบแชท","target_value":">70%","current_value":"100%","is_passed":true,"section":"recommended"},
    {"criterion_name":"คะแนนร้านค้า","target_value":">4.50 คะแนน","current_value":"4.94","is_passed":true,"section":"recommended"},
    {"criterion_name":"อัตราการจัดส่งเร็ว","target_value":">85%","current_value":"98.66%","is_passed":true,"section":"recommended"},
    {"criterion_name":"อัตราการจัดส่งช้า","target_value":"<10%","current_value":"-","is_passed":true,"section":"recommended"},
    {"criterion_name":"อัตราคำสั่งซื้อที่ไม่สำเร็จ","target_value":"<10%","current_value":"-","is_passed":true,"section":"recommended"},
    {"criterion_name":"การละเมิดสินค้าต้องห้าม","target_value":"<0 รายการ","current_value":"-","is_passed":true,"section":"recommended"},
    {"criterion_name":"สินค้าลิขสิทธิ์ที่ถูกลบ","target_value":"<1 รายการ","current_value":"-","is_passed":true,"section":"recommended"},
    {"criterion_name":"การถูกตัดสิทธิประโยชน์","target_value":"ต้องไม่มี","current_value":"-","is_passed":true,"section":"recommended"},
    {"criterion_name":"การหักคะแนนความประพฤติ","target_value":"<0 คะแนน","current_value":"-","is_passed":true,"section":"recommended"},
    {"criterion_name":"สินค้าพรีออเดอร์","target_value":"<10%","current_value":"1.57%","is_passed":true,"section":"recommended"},
    {"criterion_name":"จำนวนวันที่ละเมิดเกณฑ์สินค้าพรีออเดอร์","target_value":"<5 วัน","current_value":"-","is_passed":true,"section":"recommended"}
  ]'::jsonb,
  19, 20, 95.0, false, 'pending'
FROM evaluated_stores es
WHERE es.name = 'mongmongpetshop'
AND NOT EXISTS (
  SELECT 1 FROM store_evaluations se WHERE se.store_id = es.id AND se.evaluation_date = '2026-08-19'
);