# ย้ายฐานข้อมูลเว็บพนักงานไปเซิร์ฟเวอร์เอง + Cloudflare

ชุดนี้ติดตั้ง Supabase ชุดทางการ (v0.8.7) บนเซิร์ฟเวอร์ของร้าน คัดลอกข้อมูลเดิมมา แล้วต่อออกเน็ตผ่าน Cloudflare Tunnel
โค้ดเว็บไม่ต้องแก้ เปลี่ยนแค่ที่อยู่กับคีย์ รหัสผ่านทั้งหมดอยู่ใน `/opt/aap/.env` บนเซิร์ฟเวอร์เท่านั้น ห้ามใส่ใน repo

## ต้องมี
- เซิร์ฟเวอร์ Ubuntu 24.04 แรม 4 GB ขึ้นไป ดิสก์ 40 GB ขึ้นไป (สิงคโปร์)
- โดเมนที่อยู่ในบัญชี Cloudflare (ด้านล่างใช้ `api.example.com` แทนที่อยู่จริง)
- connection string ของฐานข้อมูลเก่า: Supabase → โปรเจกต์ → Connect → Session pooler

## ขั้นตอน (บนเซิร์ฟเวอร์ ในโฟลเดอร์ `deploy/server`)
1. `sudo bash 1-install.sh api.example.com https://allaboutpet.vercel.app`
2. `sudo bash 2-export.sh` แล้ววาง connection string (อ่านอย่างเดียว ไม่แก้ของเก่า)
3. `sudo bash 3-import.sh https://<โปรเจกต์เก่า>.supabase.co` ต้องจบด้วย "ตรงกันทุกตาราง"
4. `sudo python3 4-files.py https://<โปรเจกต์เก่า>.supabase.co` คัดลอกรูป รันซ้ำได้
5. Cloudflare → Zero Trust → Networks → Tunnels: สร้าง tunnel, ชี้ `api.example.com` ไปที่ `http://api-gw:8000`,
   เอา token ใส่ `TUNNEL_TOKEN=` ใน `/opt/aap/.env` แล้วรัน `cd /opt/aap && sudo docker compose --profile tunnel up -d`
   หน้าจัดการฐานข้อมูล (Studio) จะเปิดที่อยู่เดียวกัน มีรหัส `DASHBOARD_PASSWORD` กั้น ควรเพิ่ม Cloudflare Access กั้นอีกชั้น
   เฉพาะหน้า Studio เท่านั้น อย่ากั้น `/auth/v1` `/rest/v1` `/storage/v1` `/realtime/v1` `/functions/v1`

## สลับเว็บ (ทำตอนไม่มีคนใช้ และข้อมูลเก่าต้องไม่ถูกแก้หลังข้อ 2)
- Vercel: `VITE_SUPABASE_URL` = `https://api.example.com`, `VITE_SUPABASE_ANON_KEY` = `SUPABASE_PUBLISHABLE_KEY` จาก `.env` แล้ว deploy ใหม่
- `apps-script/scan-sheet.gs`: `SUPABASE_URL`, `SUPABASE_KEY` แล้วสร้างการทำให้ใช้งานได้รายการใหม่
- Apps Script ตารางงาน: script property `SUPABASE_URL` และคีย์ที่ตั้งไว้คู่กัน
- พนักงานต้องล็อกอินใหม่หนึ่งครั้งด้วยรหัสผ่านเดิม
- ย้อนกลับ: เปลี่ยนค่าเดิมกลับใน Vercel (ข้อมูลที่กรอกบนเครื่องใหม่จะไม่กลับไปด้วย)

## สิ่งที่ต่างจากเดิม
- ปิดการสมัครเอง บัญชีใหม่สร้างจากหน้าจัดการผู้ใช้
- ไม่มีระบบส่งอีเมล จนกว่าจะตั้ง SMTP ใน `.env`

## สำรองข้อมูล
ทุกคืนตี 2:30 เก็บใน `/opt/aap/backups/<วันที่>` 14 วัน **อยู่ในเครื่องเดียวกัน** ต้องคัดลอกออกไปที่อื่นด้วย เผื่อเครื่องพัง
กู้คืนบนเครื่องที่เพิ่งติดตั้งใหม่ (ข้อ 1):

    cd /opt/aap && sudo tar -xzf <backup>/files.tgz && sudo docker compose restart storage
    sudo AAP_IN=<backup> bash 3-import.sh https://api.example.com
