# สรุปงาน: ระบบสต๊อก + ใบหยิบสินค้า (สำหรับคนทำต่อ)

Repo: `dat123445/ALLINONEWEBALLABOUTPETnew` · Stack: React + Vite + TS + Tailwind, Supabase (Postgres/RLS/Realtime/RPC), Vercel (deploy จาก `main`), Google Apps Script (ชีตยิงสินค้า).
เช็กโค้ด: `npx tsc -p tsconfig.app.json --noEmit` (มี error เดิม 23 ตัว ไม่ใช่ของงานนี้ ห้ามเพิ่ม) · `npx vite build`

## 1. โครงสร้างโมดูลสต๊อก (`src/modules/stock/`)
| ไฟล์/โฟลเดอร์ | หน้าที่ |
|---|---|
| `Stock.tsx` | หน้าสต๊อก 5 แท็บ (ยิงสินค้า / สต๊อก / ...) + ตัวรันซิงก์ชีตระดับหน้า |
| `Scan.tsx` | หน้า "ยิงสินค้า": เคาต์เตอร์หลายคนต่อสาขา, เบิกออก/รับเข้า, บันทึกทันทีแล้วค่อยเขียนชีต |
| `scan/scanDb.ts` | อ่าน/เขียน `stock_movements`, ยกเลิก/ย้อนรายการ, `pullSheetCancels` (อ่านการยกเลิกจากชีตกลับมา), `scanActivity` |
| `scan/sheetSync.ts` | เช็กชีตเป็นระยะ; **รอ 10 วิถ้ากำลังยิงอยู่** (`scanActivity`) ให้ยิงลื่น |
| `data.ts`, `parts.tsx` | โหลดสต๊อก, `useStock()` context, UI ย่อย |
| `picklist/` | ระบบใบหยิบ (หัวข้อ 2) |
| `supabase/migrations/*.sql` | ทุก migration; รวมไฟล์เดียวรันซ้ำได้: `supabase/run-all-stock-sql.sql` |

บั๊กสำคัญที่แก้แล้ว: เว็บยกเลิกรายการเอง (แถวชีตที่เว็บเป็นคนยกเลิกถูกอ่านกลับแล้ว match ผิด) → ข้ามแถวที่ `by` ขึ้นต้น `เว็บ:` และ match ต้องจำนวนตรง. ความเสียหายเก่าไม่ถูกซ่อมอัตโนมัติ ต้องยิงแก้เอง.

## 2. ใบหยิบสินค้า (เมนูแยก "ใบหยิบสินค้า")
อัปโหลด PDF ใบหยิบ Shopee / Lazada / TikTok → อ่านเป็นรายการ → สร้าง "รอบหยิบ" → หยิบรวมตาม SKU → ตรวจแพ็กตามออเดอร์. **ไม่ตัดสต๊อก** และ **ไม่ผูกกับสินค้าในสต๊อก** (ใช้ชื่อ/SKU/ตัวเลือก/จำนวน/รูป ตาม PDF เท่านั้น; ผูกแล้วพัง ตามที่เจ้าของสั่ง).

ไฟล์ใน `src/modules/stock/picklist/`:
- `parse.ts` — ตัวอ่าน PDF (pdfjs-dist): แยกแพลตฟอร์ม, อ่านตารางตามตำแหน่ง, ตัดรูปสินค้า/ภาพชื่อจาก PDF (canvas), `dumpPdf` สำหรับไฟล์วินิจฉัย
- `model.ts` — ชนิดข้อมูล, `build(lines)` รวมเป็นสินค้า/ออเดอร์, CRUD รอบ, `patchRound` (RPC `picklist_patch`), `trialRound` (โหมดทดลอง ไม่บันทึก)
- `Picklist.tsx` — หน้าแรก: อัปโหลด, สรุปต่อไฟล์, สร้างรอบ, รายการรอบ (realtime)
- `RoundView.tsx` — หน้ารอบ: โหมดหยิบ/ตรวจแพ็ก, ช่องสแกน + ปุ่มกล้อง, ของไม่พอ, บันทึกงาน, พิมพ์
- `ScanPanel.tsx` — แผงรอบหยิบในหน้า "ยิงสินค้า" (ต้องยิงอะไร + ติ๊กด้วยกล้อง)
- `CameraScan.tsx` — สแกนบาร์โค้ดด้วยกล้องหลังมือถือ (BarcodeDetector ถ้ามี, ไม่งั้น `@zxing/browser`)
- `Zoom.tsx` — กดรูปสินค้าแล้วขยายเต็มจอ
- `print.ts` — PDF สองใบ: ใบหยิบ (คนหยิบ) และใบตรวจแพ็ก (คนตรวจ)
- `env.tsx`, `PicklistPage.tsx` — context + หน้า (สิทธิ์เดียวกับสต๊อก: `access.stock`; `full` = แก้ได้)

### ตาราง `picklist_rounds`
`id, name, branch_id, lines(jsonb PickLine[]), picked{productKey:n}, packed{"orderKey#productKey":n}, meta(jsonb), status(picking|packing|done), created_by(_name), created_at, updated_at`
- `productKey` = `sku:<sku>|<ตัวเลือก>` (หรือ `name:` ถ้าไม่มี SKU)
- `meta` คีย์แบน: `pick`/`pack` = {by[],start,done} · `s:<productKey>` = ของไม่พอ {note,by,at} · `o:<orderKey>` = ตรวจออเดอร์แล้ว {by,at,short?}
- เขียนผ่าน RPC `picklist_patch` ที่ merge ทีละคีย์ → หลายคนทำพร้อมกันไม่ทับกัน; realtime ผ่าน publication `supabase_realtime`
- `picklist_links` ไม่ได้ใช้แล้ว

## 3. ต้องทำฝั่งเจ้าของ (ยังค้าง)
1. รัน `supabase/run-all-stock-sql.sql` ใน SQL Editor ของโปรเจกต์ `bolt-native-database-70016050` (ปลอดภัย รันซ้ำได้)
2. ติดตั้ง Apps Script v12 ในชีตยิงสินค้าทั้งสองไฟล์ แล้ว Deploy เวอร์ชันใหม่
3. ยิงแก้สต๊อกที่เคยถูกยกเลิกผิด (เช่น VHN CAT GASTROINTES 2KG กม.9, Nexgard Spectra L กม.9)
4. **ตัวอ่าน PDF ยังอ่านแถว/จำนวนน้อยกว่าจริงในไฟล์ "ส่งด่วน food all.pdf"** — ต้องการไฟล์วินิจฉัย (.txt จากปุ่ม "ดาวน์โหลดไฟล์วินิจฉัย") หรือ PDF ตัวอย่าง เพื่อปรับ `parse.ts`
5. กล้องสแกนต้องเปิดผ่าน https และอนุญาตกล้อง; ยังไม่ได้ทดสอบกับมือถือจริง

## 4. ไอเดียต่อยอด
- ยิงเบิกออกในหน้า "ยิงสินค้า" แล้วนับหยิบอัตโนมัติ (ต้องจับคู่ SKU ใน PDF กับสินค้าในสต๊อก)
- โมดูลสิทธิ์แยกสำหรับใบหยิบ (ตอนนี้ใช้ `access.stock`)
- ทำ "ตัวเลือก" เป็นรูปตัดจาก PDF เมื่อข้อความไทยเพี้ยน
- Lazada/TikTok: ทดสอบกับไฟล์จริงหลายแบบ แล้วเพิ่มรูปแบบตารางใน `parse.ts`
- Export Excel ของใบหยิบ/สรุปของขาด; ช่องทางรับเข้า "ซื้อเข้าจาก Nikke"; โอนข้ามสาขาจากหน้ายิงสินค้า
- ถ้า Supabase เริ่มหนัก: รูปใน `lines` เป็น data-URL (เก็บครั้งเดียวต่อสินค้า) ย้ายไป Storage ได้; ยังไม่จำเป็นต้องแยกโปรเจกต์

## 5. หมายเหตุสำหรับคนทำต่อ
- tsconfig ไม่มี `replaceAll` / `findLastIndex` (lib เก่า) ใช้ regex / helper แทน
- PostgREST ต้อง `NOTIFY pgrst, 'reload schema';` หลังเปลี่ยนสคีมา (อยู่ในไฟล์ SQL แล้ว)
- เมนูมาจาก DB + `src/lib/menu.ts`; เพิ่มหน้าใหม่ต้องแก้ `menu.ts`, `App.tsx` (`pages`, `SUB_TITLES`)
- push ตรงเข้า `main` (Vercel deploy อัตโนมัติ)

## 6. ประสิทธิภาพ (สำคัญ)
- `picklist_rounds.lines` เก็บรูปจาก PDF เป็น data-URL → แถวละหลาย MB. ห้าม `select *` รายการรอบ: ใช้ `listRounds()` (ไม่มี lines) และ `getRound(id)` เมื่อเปิดรอบเท่านั้น
- ยอดรวมชิ้นของรอบเก็บใน `meta.total` (รอบเก่าไม่มี จะโชว์แค่ยอดหยิบ)
- ตอนกดหยิบ ใช้ RPC `picklist_patch_light` (ส่งกลับเฉพาะยอด) — ต้องรัน `20261212120000_picklist_light.sql`; ถ้ายังไม่รัน โค้ดสำรองไปใช้ `picklist_patch` ตัวเดิม (หนักกว่า)
- แผงรอบหยิบในหน้ายิงสินค้า (`ScanPanel`) ไม่ฟัง realtime แล้ว ดึงรายการเบาๆ ทุก 30 วินาที
- ทางต่อยอดที่ดีที่สุด: ย้ายรูปไป Supabase Storage แล้วเก็บแค่ URL ใน lines
