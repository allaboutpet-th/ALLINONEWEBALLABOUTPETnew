# เว็บพนักงานสำรองบน Cloudflare (แพ็กเกจฟรี)

Supabase + Vercel เป็นตัวหลัก ชุดนี้ใช้ตอนตัวหลักใช้ไม่ได้ ที่ https://aap-staff.allaboutpet.workers.dev
ห้ามบันทึกงานสองที่พร้อมกัน: ระหว่างใช้ตัวสำรอง ต้องเอาข้อมูลกลับไปตัวหลักก่อน แล้วค่อยกลับไปใช้ลิงก์เดิม

ใช้แทน Supabase ได้เลย เพราะตอบที่อยู่แบบเดียวกัน `npm run build:cloudflare` สร้างหน้าเว็บที่ชี้มาที่นี่
แยกจาก `aap-fallback` / `aap-db` ของเว็บหน้าร้านทั้งหมด

| ไฟล์ | ทำอะไร |
|---|---|
| `src/worker.js` | รับคำขอ เข้าสู่ระบบ รูป เพิ่มพนักงาน |
| `src/rest.js` | อ่าน/เขียนตาราง และสิทธิ์ของแต่ละคน |
| `src/rpc.js` | ฟังก์ชันของฐานข้อมูล |
| `src/live.js` | อัปเดตสดและใครออนไลน์อยู่ |
| `src/import.js`, `export.sql` | ย้ายข้อมูลจาก Supabase เดิม (ครั้งเดียว) |
| `migrations/0001_schema.sql`, `src/meta.js` | สร้างจาก `build-schema.py` ห้ามแก้เอง |
| `extra.sql` | ตารางและกฎที่เขียนเพิ่มเอง |

ค่าที่ต้องตั้งใน Worker: `JWT_SECRET` (ลับ), `SELF_URL` และระหว่างย้ายข้อมูล `IMPORT_HASH` (sha256 ของรหัสใช้ครั้งเดียว), `OLD_FILES` (ที่อยู่ Supabase เดิม ใช้ดึงรูปเก่า)

**ขึ้นเว็บ:** Worker `aap-staff` ต่อกับ GitHub (Settings → Build) branch `main`, build `npm run build:cloudflare`, deploy `npx wrangler deploy -c cloudflare/staff/wrangler.toml`

**เพิ่มตารางหรือคอลัมน์:** ไฟล์ใน `supabase/migrations` ไม่มีผลที่นี่ ต้องแก้ D1 ด้วยไฟล์ใหม่ใน `migrations/` และให้ `src/meta.js` ตรงกัน

**ขีดจำกัดฟรีต่อวัน:** 100,000 คำขอ, อ่าน 5 ล้านแถว, เขียน 100,000 แถว ข้อมูลรวมไม่เกิน 500 MB และรูปไม่เกิน 1 GB เกินแล้วใช้ไม่ได้จนถึง 7 โมงเช้าเวลาไทย (ไม่มีการเก็บเงิน)

## คัดลอกทุกคืน
- ตัวหลักคือฐานข้อมูลของ Bolt (`COPY_FROM`) ทุกคืนหลังตี 2 Worker จะถามว่ามีอะไรเปลี่ยน แล้วเขียนเฉพาะแถวที่ต่าง (`src/copy.js`)
- ฝั่งตัวหลักรัน `copy-source.sql` ครั้งเดียว โดยแทน `$HASH` ด้วย SHA-256 ของรหัส `COPY_CODE` (secret ใน Worker)
- ผลล่าสุดอยู่ใน `_state`: `copy` (สถานะ), `copy_note` (จำนวนที่ไม่ตรง), `copy_error`
- เป็นทางเดียว งานที่บันทึกในตัวสำรองไม่ได้ส่งกลับตัวหลัก
