/*
  การ์ดสต๊อก: ช่องล่าง 4 ช่อง (2 บรรทัด x 2 ช่อง) พิมพ์อะไรก็ได้ ใส่สีต่อช่องได้ แยกตามสาขา
  lot = ซ้ายบน (เดิม), right_text = ขวาบน (เดิม), left2 = ซ้ายล่าง, right2 = ขวาล่าง
  colors = JSON อาร์เรย์สี 4 ช่อง เช่น ["#FDE047","","",""]
  ไม่เกี่ยวกับการหักล็อตของสต๊อก เป็นแค่ข้อความบันทึก
*/
ALTER TABLE public.stock_notes ADD COLUMN IF NOT EXISTS left2 text NOT NULL DEFAULT '';
ALTER TABLE public.stock_notes ADD COLUMN IF NOT EXISTS right2 text NOT NULL DEFAULT '';
ALTER TABLE public.stock_notes ADD COLUMN IF NOT EXISTS colors text NOT NULL DEFAULT '';
