import { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Search, BookOpen, ChevronDown, ChevronUp, List, ListOrdered } from 'lucide-react';

interface GuideSection {
  id: string;
  category: string;
  title: string;
  summary: string;
  steps: string[];
}

const CATEGORY_LABELS: Record<string, string> = {
  overview: 'ภาพรวม',
  finance: 'การเงิน',
  stock: 'สต็อก',
  channels: 'ช่องทางขาย',
  team: 'ทีม',
  tools: 'เครื่องมือ',
};

const CATEGORY_ORDER = ['overview', 'finance', 'stock', 'channels', 'team', 'tools'];

const SECTIONS: GuideSection[] = [
  {
    id: 'dashboard',
    category: 'overview',
    title: 'แดชบอร์ด (ภาพรวม)',
    summary: 'หน้าหลักสรุปข้อมูลทุกด้านของธุรกิจในรอบเวลาที่เลือก พร้อมกราฟและตัวชี้วัดสำคัญ',
    steps: [
      'เลือกช่วงเวลา (วันนี้ / 7 วัน / 30 วัน / กำหนดเอง) ที่มุมบนของหน้า',
      'สลับแท็บด้านบนเพื่อดูภาพรวม ยอดขาย สต็อก การเงิน ลูกค้า การตลาด ทีมงาน หรือประเมินร้าน',
      'ดูตัวเลขสำคัญในการ์ดสรุป เช่น ยอดขายรวม กำไร จำนวนบิล',
      'เลื่อนลงเพื่อดูกราฟแนวโน้มและตารางรายละเอียดของแต่ละหัวข้อ',
    ],
  },
  {
    id: 'my_day',
    category: 'overview',
    title: 'วันของฉัน (My Day)',
    summary: 'จัดการงานประจำวันและการนัดหมายส่วนตัว พร้อมบอร์ด Kanban และปฏิทิน',
    steps: [
      'กดปุ่ม "สร้างงาน" เพื่อเพิ่มงานใหม่ กรอกชื่องาน ความสำคัญ และกำหนดส่ง',
      'ลากการ์ดงานระหว่างคอลัมน์ To Do / Doing / Review / Done ในบอร์ด Kanban',
      'กดแท็บปฏิทินเพื่อดูงานและกำหนดส่งในรูปแบบปฏิทินรายเดือน',
      'กดปุ่มรูปดาวเพื่อติดปินงานสำคัญไว้ด้านบน',
    ],
  },
  {
    id: 'sales',
    category: 'finance',
    title: 'ยอดขาย — บันทึกยอดขาย',
    summary: 'บันทึกและติดตามยอดขายรายวัน เปรียบเทียบเป้าหมาย และจัดการปัญหาการขาย',
    steps: [
      'เปิดโมดูล "ยอดขาย" จากเมนูด้านซ้าย',
      'กดปุ่ม "บันทึกยอดขาย" ที่มุมขวาบน',
      'เลือกวันที่ที่ต้องการบันทึก (ค่าเริ่มต้นเป็นวันนี้)',
      'กรอกยอดขายแยกตามช่องทาง: หน้าร้าน, TikTok, Shopee, Lazada, LINE',
      'กรอกจำนวนบิลและยอดรวมในแต่ละช่องทาง',
      'กด "บันทึก" ระบบจะบันทึกยอดขายและอัปเดตกราฟทันที',
      'ดูภาพรวมยอดขายในแท็บ "ภาพรวม" พร้อมเปรียบเทียบเป้าหมายและช่วงเวลาก่อนหน้า',
      'ตั้งเป้าหมายยอดขายรายวัน/รายเดือนในแท็บ "เป้าหมาย"',
      'บันทึกปัญหาการขายในแท็บ "ปัญหา" เช่น สินค้าขาด ระบบล่ม พนักงานขาด',
      'ดูประวัติยอดขายย้อนหลังในแท็บ "บันทึกยอด" สามารถกรองตามวันที่และช่องทาง',
    ],
  },
  {
    id: 'salary',
    category: 'finance',
    title: 'เงินเดือน',
    summary: 'คำนวณเงินเดือน รวม OT และการหักเงิน พร้อมจัดการเงินทดลองและเงินกู้',
    steps: [
      'เลือกเดือนที่ต้องการคำนวณในหน้าภาพรวม',
      'กด "คำนวณเงินเดือน" ระบบจะดึงข้อมูลการเข้างานและ OT มาคำนวณอัตโนมัติ',
      'ตรวจสอบรายละเอียดเงินเดือนของพนักงานแต่ละคนในตาราง',
      'บันทึกเงินทดลองหรือเงินกู้ในแท็บ "ทดลองจ่าย" และ "เงินกู้"',
      'กด "จ่ายเงินเดือน" เพื่อเปลี่ยนสถานะเป็นจ่ายแล้ว',
    ],
  },
  {
    id: 'stock_products',
    category: 'stock',
    title: 'สต็อกสินค้า — เพิ่ม/แก้ไขสินค้า',
    summary: 'จัดการรายการสินค้า ราคา และรูปภาพ พร้อมสถานะเปิด/ปิดใช้งาน',
    steps: [
      'กดปุ่ม "เพิ่มสินค้า" ที่มุมขวาบนของหน้าสต็อก',
      'กรอกข้อมูลสินค้า: ชื่อ, บาร์โค้ด, SKU, หมวดหมู่ และอัปโหลดรูปภาพ',
      'ตั้งราคาขายแต่ละช่องทาง (หน้าร้าน, TikTok, Shopee, Lazada, LINE)',
      'กดบันทึก สินค้าจะปรากฏในรายการทันที',
      'กดที่สินค้าในรายการเพื่อดูรายละเอียดหรือแก้ไขข้อมูล',
      'กดปุ่มสถานะ (เปิด/ปิด) เพื่อหยุดขายสินค้าชั่วคราว พร้อมระบุเหตุผล',
    ],
  },
  {
    id: 'stock_receive',
    category: 'stock',
    title: 'สต็อกสินค้า — รับสินค้าเข้า (รับเข้า)',
    summary: 'บันทึกการรับสินค้าเข้าสต็อกจากซัพพลายเออร์หรือโอนระหว่างสาขา',
    steps: [
      'เปิดโมดูล "สต็อก" จากเมนูด้านซ้าย',
      'กดปุ่ม "รับสินค้าเข้า" ที่ด้านบนของหน้า',
      'เลือกวันที่ทำรายการในช่อง "วันที่ทำรายการ" ค่าเริ่มต้นเป็นวันนี้ แต่เปลี่ยนเป็นวันอื่นได้',
      'สแกนบาร์โค้ดหรือพิมพ์ SKU แล้วกด Enter หรือเลือกสินค้าจาก dropdown',
      'เลือกประเภทการรับ เช่น รับจากซัพพลายเออร์, รับโอนจากสาขาอื่น, รับคืนจากลูกค้า',
      'กรอกจำนวนที่รับเข้าและราคาทุนต่อหน่วย',
      'ถ้าสินค้ามีล็อต เลือกล็อตที่ต้องการรับเข้า หรือสร้างล็อตใหม่ได้',
      'กด "บันทึก" ระบบจะบันทึกเป็นประวัติการรับเข้าและอัปเดตจำนวนสต็อก',
      'ตรวจสอบประวัติได้ในแท็บ "การเคลื่อนไหวสต็อก"',
    ],
  },
  {
    id: 'stock_withdraw',
    category: 'stock',
    title: 'สต็อกสินค้า — เบิกสินค้าออก (เบิกออก)',
    summary: 'บันทึกการเบิกสินค้าออกจากสต็อก เช่น ขายหน้าร้าน ส่งออนไลน์ ใช้ภายใน',
    steps: [
      'เปิดโมดูล "สต็อก" จากเมนูด้านซ้าย',
      'กดปุ่ม "เบิกสินค้าออก" ที่ด้านบนของหน้า',
      'เลือกวันที่ทำรายการ (ค่าเริ่มต้นเป็นวันนี้)',
      'สแกนบาร์โค้ดหรือพิมพ์ SKU แล้วกด Enter หรือเลือกสินค้าจาก dropdown',
      'เลือกประเภทการเบิก เช่น ขายหน้าร้าน, TikTok, Shopee, Lazada, LINE, ใช้ภายใน, ชำรุด',
      'กรอกจำนวนที่เบิกออก สามารถใส่ส่วนลดได้ (ถ้ามี)',
      'ถ้าสินค้ามีหลายล็อต เลือกล็อตที่ต้องการเบิก ระบบใช้ FIFO (ล็อตเก่าก่อน) โดยอัตโนมัติ',
      'กด "บันทึก" ระบบจะบันทึกเป็นประวัติการเบิกออกและหักจำนวนสต็อก',
      'ตรวจสอบประวัติได้ในแท็บ "การเคลื่อนไหวสต็อก"',
    ],
  },
  {
    id: 'stock_import',
    category: 'stock',
    title: 'สต็อกสินค้า — นำเข้าไฟล์ CSV',
    summary: 'นำเข้ารายการรับ/เบิกจำนวนมากผ่านไฟล์ CSV พร้อมตรวจสอบ SKU อัตโนมัติ',
    steps: [
      'กดปุ่ม "เทมเพลต" เพื่อดาวน์โหลดไฟล์ตัวอย่าง CSV',
      'กรอกข้อมูลในไฟล์: บาร์โค้ด, จำนวน, ราคาทุน, ประเภท และวันที่ (คอลัมน์ date)',
      'กดปุ่ม "CSV" แล้วเลือกไฟล์ที่กรอกแล้ว',
      'ระบบตรวจสอบ SKU ทุกแถว ถ้าไม่พบจะข้ามแถวนั้นและแสดงในรายการที่นำเข้าแล้ว',
      'ตรวจสอบรายการในตาราง แล้วกด "บันทึก"',
      'การนำเข้าบันทึกเป็นประวัติเท่านั้น ไม่หัก/บวกสต็อกจริง',
    ],
  },
  {
    id: 'stock_lots',
    category: 'stock',
    title: 'สต็อกสินค้า — จัดการล็อต',
    summary: 'ดูและจัดการล็อตสินค้า แยกตามประเภทล็อตใหม่/เก่า และวันหมดอายุ',
    steps: [
      'กดที่สินค้าในรายการเพื่อเปิดหน้ารายละเอียด',
      'เลื่อนไปส่วน "จัดการล็อต" เพื่อดูล็อตทั้งหมดของสินค้านั้น',
      'กด "เพิ่มล็อต" แล้วกรอกหมายเลขล็อต, ประเภท (ใหม่/เก่า), จำนวน, ราคาทุน และวันหมดอายุ',
      'กดแก้ไขล็อตที่มีอยู่เพื่อปรับจำนวนหรือราคา',
      'ระบบใช้ FIFO (ล็อตเก่าก่อน) เมื่อเบิกสินค้าโดยไม่ระบุล็อต',
    ],
  },
  {
    id: 'stock_movements',
    category: 'stock',
    title: 'สต็อกสินค้า — การเคลื่อนไหวสต็อก',
    summary: 'ดูประวัติการรับเข้า/เบิกออก/โอนทั้งหมด พร้อมกรองตามประเภทและวันที่',
    steps: [
      'กดแท็บ "การเคลื่อนไหวสต็อก" ในหน้าสต็อก',
      'ดูประวัติทั้งหมดเรียงจากใหม่ล่าสุด',
      'กรองตามประเภท (รับเข้า/เบิกออก/โอน) และช่วงวันที่ได้',
      'กดปุ่มลบเพื่อลบรายการประวัติที่ไม่ต้องการ',
      'ดูกราฟแสดงแนวโน้มการเคลื่อนไหวในช่วงเวลาที่เลือก',
    ],
  },
  {
    id: 'stock_branch_compare',
    category: 'stock',
    title: 'สต็อกสินค้า — เปรียบเทียบสาขา',
    summary: 'เปรียบเทียบยอดสต็อกและการเคลื่อนไหวระหว่างสาขาต่างๆ',
    steps: [
      'กดแท็บ "เปรียบเทียบสาขา" ในหน้าสต็อก',
      'เลือกสาขาที่ต้องการเปรียบเทียบ',
      'ดูตารางเปรียบเทียบจำนวนสต็อกและมูลค่าของแต่ละสาขา',
      'ใช้ข้อมูลนี้วางแผนการโอนสินค้าระหว่างสาขา',
    ],
  },
  {
    id: 'purchasing',
    category: 'stock',
    title: 'การสั่งซื้อ',
    summary: 'สร้างคำขอซื้อ ใบสั่งซื้อ และจัดการซัพพลายเออร์',
    steps: [
      'สร้างคำขอซื้อในแท็บ "คำขอซื้อ" โดยเพิ่มสินค้าและจำนวนที่ต้องการ',
      'อนุมัติคำขอซื้อแล้วสร้างใบสั่งซื้อในแท็บ "ใบสั่งซื้อ"',
      'จัดการรายชื่อซัพพลายเออร์ในแท็บ "ซัพพลายเออร์"',
      'ติดตามสถานะใบสั่งซื้อ: รอส่ง / ส่งบางส่วน / รับแล้ว / ยกเลิก',
    ],
  },
  {
    id: 'online',
    category: 'channels',
    title: 'ออนไลน์ — จัดการคำสั่งซื้อ (LINE OA, TikTok, Shopee, Lazada)',
    summary: 'จัดการคำสั่งซื้อและลูกค้าจากทุกแพลตฟอร์มในที่เดียว',
    steps: [
      'เปิดโมดูล "ออนไลน์" จากเมนูด้านซ้าย',
      'ดูรายการคำสั่งซื้อทั้งหมดในแท็บ "คำสั่งซื้อ" พร้อมสถานะ',
      'กด "สร้างคำสั่งซื้อ" แล้วเลือกแพลตฟอร์ม (LINE OA, TikTok, Shopee, Lazada)',
      'เลือกลูกค้าจากรายชื่อหรือเพิ่มลูกค้าใหม่ กรอกที่อยู่จัดส่ง',
      'เพิ่มสินค้าเข้าคำสั่งซื้อ กรอกจำนวนและราคา',
      'เลือกวิธีจัดส่งและกรอกหมายเลขพัสดุ (ถ้ามี)',
      'กดบันทึก ระบบจะสร้างคำสั่งซื้อและส่งแจ้งเตือนผ่าน LINE OA อัตโนมัติ (ถ้าเชื่อมต่อแล้ว)',
      'ใช้ "สร้างคำสั่งด่วน" เพื่อบันทึกคำสั่งซื้อแบบรวดเร็ว เพียงเลือกสินค้าและจำนวน',
      'อัปเดตสถานะคำสั่ง: รอ / รอส่ง / ส่งแล้ว / สำเร็จ / ยกเลิก',
      'จัดการลูกค้าในแท็บ "ลูกค้า" — ดูประวัติการสั่งซื้อและสถิติ',
    ],
  },
  {
    id: 'line_oa_notifications',
    category: 'channels',
    title: 'การแจ้งเตือนผ่าน LINE OA',
    summary: 'ระบบส่งแจ้งเตือนอัตโนมัติผ่าน LINE OA เมื่อมีเหตุการณ์สำคัญ',
    steps: [
      'เชื่อมต่อ LINE OA ในโมดูล "ตั้งค่าระบบ" > แท็บ "แพลตฟอร์ม" กรอก Channel Access Token และตั้งค่า LINE Notify',
      'ระบบจะส่งแจ้งเตือนอัตโนมัติเมื่อ: มีคำสั่งซื้อใหม่จากออนไลน์',
      'แจ้งเตือนเมื่อ: สต็อกสินค้าต่ำกว่าเกณฑ์ที่ตั้งไว้ (Low Stock Alert)',
      'แจ้งเตือนเมื่อ: มีคำขอลา/OT ใหม่รอการอนุมัติ',
      'แจ้งเตือนเมื่อ: มีร้องเรียนหรือเคลมใหม่จากลูกค้า',
      'แจ้งเตือนเมื่อ: มีใบสั่งซื้อที่รอรับสินค้าจากซัพพลายเออร์',
      'ตรวจสอบและทดสอบการเชื่อมต่อ LINE OA ได้ใน "ตั้งค่าระบบ" > "แพลตฟอร์ม"',
      'สามารถปรับเป้าหมายแจ้งเตือน (กลุ่มหรือบุคคล) ได้ในหน้าตั้งค่า',
    ],
  },
  {
    id: 'marketing',
    category: 'channels',
    title: 'การตลาด',
    summary: 'จัดการโปรโมชัน แคมเปญ และแผนคอนเทนต์',
    steps: [
      'สร้างโปรโมชันในแท็บ "โปรโมชัน" — ตั้งประเภทส่วนลด, ค่า, และช่วงเวลา',
      'ติดตามแคมเปญโฆษณาในแท็บ "แคมเปญ" — บันทึกงบประมาณและผลลัพธ์',
      'วางแผนคอนเทนต์ในแท็บ "แผนคอนเทนต์" — กำหนดวันเผยแพร่และสถานะ',
      'ดูสถิติการใช้โปรโมชันและรายได้ที่เกิดขึ้น',
    ],
  },
  {
    id: 'customer_service',
    category: 'channels',
    title: 'บริการลูกค้า',
    summary: 'จัดการรับคืน เคลม ร้องเรียน ติดตามงาน รีวิว และบิลพาร์ทเนอร์',
    steps: [
      'บันทึกคำขอรับคืนสินค้าในแท็บ "รับคืน" พร้อมสถานะดำเนินการ',
      'บันทึกเคลมสินค้าในแท็บ "เคลม" และติดตามสถานะจนเสร็จ',
      'รับเรื่องร้องเรียนในแท็บ "ร้องเรียน" และบันทึกการแก้ไข',
      'สร้างงานติดตามลูกค้าในแท็บ "ติดตามงาน"',
      'ดูรีวิวจากลูกค้าในแท็บ "รีวิว" และตอบกลับ',
      'จัดการบิลพาร์ทเนอร์ (รอวางบิล/ราคาทุน) ในแท็บ "บิลพาร์ทเนอร์"',
    ],
  },
  {
    id: 'store_evaluation',
    category: 'channels',
    title: 'ประเมินร้าน',
    summary: 'ประเมินคุณภาพร้านค้าตามเกณฑ์ที่กำหนด พร้อมดูประวัติการประเมิน',
    steps: [
      'กด "สร้างการประเมิน" แล้วเลือกสาขาและวันที่',
      'ให้คะแนนในแต่ละหัวข้อประเมินตามเกณฑ์',
      'เพิ่มหมายเหตุหรือข้อสังเกตในหัวข้อที่ต้องการ',
      'กดบันทึก ระบบจะคำนวณคะแนนรวมอัตโนมัติ',
      'ดูประวัติและแนวโน้มคะแนนในแท็บ "ประวัติ"',
    ],
  },
  {
    id: 'attendance_checkin',
    category: 'team',
    title: 'การเข้างาน — เช็คอิน/เช็คเอาท์',
    summary: 'บันทึกเวลาทำงาน ดูสถานะ และตรวจสอบการมาสาย/ออกก่อนเวลา',
    steps: [
      'เปิดโมดูล "การเข้างาน" จากเมนูด้านซ้าย ระบบจะแสดงเวลาปัจจุบันและสถานะ',
      'เลือก "สาขา" ก่อน จากนั้น dropdown "กะ" จะแสดงเฉพาะกะของสาขาที่เลือก',
      'ถ้ายังไม่เลือกสาขา dropdown กะจะปิดอยู่ พร้อมข้อความ "กรุณาเลือกสาขาก่อน"',
      'เลือกกะที่ต้องการ (ถ้ามีกะประจำระบบจะเลือกให้อัตโนมัติ สามารถเปลี่ยนได้)',
      'กดปุ่ม "เช็คอิน" ระบบจะบันทึกเวลาและตำแหน่ง GPS อัตโนมัติ',
      'ถ้าเช็คอินเกินเวลากะมากกว่า 5 นาที ระบบจะบันทึกเป็น "มาสาย" และคำนวณการหักเงิน',
      'เมื่อเลิกงาน กดปุ่ม "เช็คเอาท์" ระบบจะคำนวณชั่วโมงทำงานและ OT อัตโนมัติ',
      'ถ้าทำงานเกินเวลากะมากกว่า 1 ชั่วโมง ระบบจะสร้างคำขอ OT อัตโนมัติรอการอนุมัติ',
      'ดูสถานะในการ์ดสรุป: เวลาปัจจุบัน, สถานะ, ชั่วโมงทำงาน, OT',
      'ดูประวัติการเข้างานในแท็บ "ประวัติ" และปฏิทิน',
    ],
  },
  {
    id: 'attendance_leave_ot',
    category: 'team',
    title: 'การเข้างาน — ขอลา/OT',
    summary: 'ส่งคำขอลาและคำขอ OT พร้อมการอนุมัติจากผู้จัดการ',
    steps: [
      'ในโมดูล "การเข้างาน" กดแท็บ "ลา/OT"',
      'ส่งคำขอลา: เลือกประเภท (ลาป่วย, ลากิจ, ลาพักร้อน), วันที่เริ่ม-สิ้นสุด และเหตุผล',
      'ส่งคำขอ OT: เลือกวันที่, เวลาเริ่ม-สิ้นสุด และเหตุผล',
      'กดบันทึก คำขอจะถูกส่งให้ผู้จัดการพิจารณา',
      'ผู้จัดการกดแท็บ "อนุมัติ OT" เพื่อดูคำขอทั้งหมดและกดอนุมัติหรือปฏิเสธ',
      'เมื่ออนุมัติ/ปฏิเสธ ระบบจะส่งแจ้งเตือนผ่าน LINE OA และในแอป',
      'สถานะคำขอ: รอพิจารณา / อนุมัติ / ปฏิเสธ',
    ],
  },
  {
    id: 'attendance_shifts',
    category: 'team',
    title: 'การเข้างาน — จัดการกะ (สำหรับผู้จัดการ)',
    summary: 'สร้างกะ ผูกกะกับสาขา และมอบหมายพนักงานเข้ากะรายวัน',
    steps: [
      'ในโมดูล "การเข้างาน" กดแท็บ "จัดการกะ" (ต้องมีสิทธิ์ผู้จัดการขึ้นไป)',
      'กด "สร้างกะ" กรอกชื่อกะ, เวลาเริ่ม-เลิก และเลือกสาขาที่กะนี้ใช้',
      'การเลือกสาขาสำคัญ: เมื่อพนักงานเลือกสาขาในหน้าเช็คอิน จะเห็นเฉพาะกะที่ผูกกับสาขานั้น',
      'ถ้าเลือก "ทุกสาขา" กะนั้นจะแสดงในทุกสาขา',
      'กดแก้ไขกะที่มีอยู่เพื่อปรับเวลาหรือเปลี่ยนสาขาที่ผูก',
      'กดปุ่ม "มอบหมายกะ" เพื่อมอบหมายพนักงานเข้ากะเฉพาะวัน',
      'เลือกพนักงาน, กะ, วันที่ และหมายเหตุ (ถ้ามี) แล้วกดบันทึก',
      'ดูการมอบหมายล่าสุดในส่วน "การมอบหมายล่าสุด (7 วัน)"',
    ],
  },
  {
    id: 'attendance_holidays',
    category: 'team',
    title: 'การเข้างาน — วันหยุด',
    summary: 'จัดการวันหยุดนักขัตฤกษ์ ศาสนา และบริษัท',
    steps: [
      'ในโมดูล "การเข้างาน" กดแท็บ "วันหยุด"',
      'กด "เพิ่มวันหยุด" กรอกชื่อ, วันที่, ประเภท (นักขัตฤกษ์/ศาสนา/บริษัท)',
      'เลือกสาขาที่วันหยุดนี้ใช้ หรือเลือกทุกสาขา',
      'กดบันทึก วันหยุดจะแสดงในปฏิทินการเข้างาน',
    ],
  },
  {
    id: 'change_password',
    category: 'team',
    title: 'โปรไฟล์ — เปลี่ยนรหัสผ่าน',
    summary: 'เปลี่ยนรหัสผ่านเข้าระบบได้เองโดยไม่ต้องให้แอดมินรีเซ็ต',
    steps: [
      'กดที่รูปโปรไฟล์ (มุมขวาบน) แล้วเลือก "โปรไฟล์ของฉัน"',
      'เลื่อนลงไปส่วน "รหัสผ่าน" ด้านล่างสุดของหน้า',
      'กดปุ่ม "เปลี่ยนรหัสผ่าน"',
      'กรอกรหัสผ่านปัจจุบันในช่อง "รหัสผ่านปัจจุบัน"',
      'กรอกรหัสผ่านใหม่ (อย่างน้อย 6 ตัวอักษร) ในช่อง "รหัสผ่านใหม่"',
      'กรอกรหัสผ่านใหม่อีกครั้งในช่อง "ยืนยันรหัสผ่านใหม่"',
      'กด "ยืนยันเปลี่ยนรหัสผ่าน" ระบบจะตรวจสอบรหัสผ่านเดิมก่อนบันทึก',
      'ถ้ารหัสผ่านเดิมถูกต้อง ระบบจะอัปเดตรหัสผ่านใหม่ทันที',
    ],
  },
  {
    id: 'user_management',
    category: 'team',
    title: 'จัดการผู้ใช้',
    summary: 'เพิ่ม แก้ไข อนุมัติผู้ใช้ และจัดการบทบาท/สิทธิ์',
    steps: [
      'ดูผู้ใช้ที่ใช้งานอยู่ในแท็บ "ผู้ใช้ที่ใช้งาน" และอนุมัติผู้ใช้ใหม่ในแท็บ "รออนุมัติ"',
      'กด "เพิ่มผู้ใช้" แล้วกรอกชื่อ อีเมล และมอบหมายบทบาท',
      'กดที่ผู้ใช้เพื่อแก้ไขข้อมูล บทบาท หรือสาขาที่เข้าถึงได้',
      'จัดการบทบาทและสิทธิ์ในแท็บ "จัดการบทบาท"',
      'ใช้ "สร้างหลายคน" เพื่อเพิ่มผู้ใช้พร้อมกันหลายคน',
    ],
  },
  {
    id: 'branch_management',
    category: 'team',
    title: 'จัดการสาขา',
    summary: 'เพิ่ม แก้ไข และเปิด/ปิดสาขา',
    steps: [
      'ดูรายการสาขาทั้งหมดในหน้าจอหลัก',
      'กด "เพิ่มสาขา" แล้วกรอกชื่อ รหัส และที่อยู่',
      'กดที่สาขาเพื่อแก้ไขข้อมูลหรือสลับสถานะเปิด/ปิด',
      'สาขาที่ปิดจะไม่แสดงในตัวเลือกสาขาทั่วแอป',
    ],
  },
  {
    id: 'order_center',
    category: 'channels',
    title: 'ศูนย์คำสั่งซื้อ (Order Center)',
    summary: 'รวมคำสั่งซื้อจากทุกช่องทาง จัดการ แพ็ค และติดตามปัญหา',
    steps: [
      'เปิดโมดูล "ศูนย์คำสั่งซื้อ" จากเมนูด้านซ้าย',
      'ดูภาพรวมในแท็บ "แดชบอร์ด" — สถิติคำสั่งซื้อรายวัน ปัญหา และผลการแพ็ค',
      'ดูคำสั่งซื้อรายวันในแท็บ "คำสั่งซื้อรายวัน" กรองตามวันที่และสถานะ',
      'บันทึกผลการแพ็คในแท็บ "ผลการแพ็ค" — จำนวนที่แพ็คได้ ขาด ชำรุด',
      'ติดตามปัญหาในแท็บ "กรณีปัญหา" — สินค้าผิด ขาด ชำรุด ล่าช้า',
      'บันทึกความเสียหายในคลังในแท็บ "ความเสียหายคลัง"',
    ],
  },
  {
    id: 'data_tables',
    category: 'tools',
    title: 'ตารางข้อมูล',
    summary: 'ดูและแก้ไขข้อมูลในตารางต่างๆ ของระบบในรูปแบบกริด',
    steps: [
      'เลือกตารางที่ต้องการดูจาก dropdown ด้านบน',
      'ดูข้อมูลในรูปแบบตารางกริด สามารถแก้ไขเซลล์ได้โดยตรง',
      'ใช้ปุ่มเพิ่ม/ลบแถวเพื่อจัดการข้อมูล',
      'กดบันทึกหลังแก้ไขเสร็จ',
    ],
  },
  {
    id: 'calculator',
    category: 'tools',
    title: 'เครื่องคำนวณ',
    summary: 'เครื่องมือคำนวณราคาสินค้า ต้นทุน โปรโมชัน และธุรกิจ',
    steps: [
      'เลือกประเภทเครื่องคำนวณ: ราคาสินค้า, ต้นทุน, โปรโมชัน, ธุรกิจ, หรือ Marketplace',
      'กรอกค่าตามฟิลด์ที่ระบบแสดง',
      'ระบบจะคำนวณผลลัพธ์แสดงในช่องผลอัตโนมัติ',
      'ใช้ผลลัพธ์เพื่อตั้งราคาหรือวางแผนธุรกิจ',
    ],
  },
  {
    id: 'system_settings',
    category: 'tools',
    title: 'ตั้งค่าระบบ — นำเข้า/ส่งออก/สำรองข้อมูล',
    summary: 'นำเข้าข้อมูล ส่งออกไฟล์ สำรองข้อมูล และจัดการแพลตฟอร์ม',
    steps: [
      'ในแท็บ "นำเข้า" เลือกประเภทข้อมูลและอัปโหลดไฟล์ CSV',
      'ในแท็บ "ส่งออก" เลือกตารางที่ต้องการแล้วกดดาวน์โหลดไฟล์ CSV',
      'ในแท็บ "สำรองข้อมูล" สร้างหรือกู้คืนข้อมูลสำรอง',
      'ในแท็บ "แพลตฟอร์ม" ตั้งค่าการเชื่อมต่อแพลตฟอร์มออนไลน์ (LINE OA, TikTok, Shopee, Lazada)',
      'ในแท็บ "ล้างสต็อก" รีเซ็ตข้อมูลสต็อกเมื่อต้องการ',
    ],
  },
];

interface UserGuideProps {
  open: boolean;
  onClose: () => void;
}

export function UserGuide({ open, onClose }: UserGuideProps) {
  const [search, setSearch] = useState('');
  const [detailMode, setDetailMode] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  const filtered = useMemo(() => {
    if (!search.trim()) return SECTIONS;
    const q = search.toLowerCase();
    return SECTIONS.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.summary.toLowerCase().includes(q) ||
        s.steps.some((st) => st.toLowerCase().includes(q)) ||
        CATEGORY_LABELS[s.category].toLowerCase().includes(q),
    );
  }, [search]);

  const grouped = useMemo(() => {
    return CATEGORY_ORDER.map((cat) => ({
      category: cat,
      items: filtered.filter((s) => s.category === cat),
    })).filter((g) => g.items.length > 0);
  }, [filtered]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center sm:p-4">
      <div className="absolute inset-0 bg-primary-900/40 backdrop-blur-sm" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        className="relative z-10 flex h-[95vh] w-full max-w-4xl flex-col bg-white shadow-card animate-fade-in-up rounded-t-card-lg sm:rounded-card-lg sm:max-h-[90vh]"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-surface-100 px-4 py-3 sm:px-6 sm:py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary-50">
              <BookOpen className="h-5 w-5 text-primary-700" />
            </div>
            <div>
              <h2 className="font-display text-lg leading-tight text-primary-900">คู่มือการใช้งาน</h2>
              <p className="text-xs text-surface-500">วิธีใช้งานระบบทุกหน้า</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="shrink-0 rounded-pill p-2 text-surface-500 transition hover:bg-surface-100 hover:text-primary-900"
            aria-label="ปิด"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Controls */}
        <div className="flex flex-col gap-3 border-b border-surface-100 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="relative flex-1 sm:max-w-md">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-surface-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาฟีเจอร์ที่ต้องการ..."
              className="input-field pl-9 text-sm"
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-surface-500">โหมดแสดงผล:</span>
            <div className="flex rounded-pill bg-surface-100 p-0.5">
              <button
                onClick={() => setDetailMode(false)}
                className={`flex items-center gap-1.5 rounded-pill px-3 py-1.5 text-xs font-medium transition ${
                  !detailMode ? 'bg-primary-900 text-primary-50' : 'text-surface-500 hover:text-primary-900'
                }`}
              >
                <List className="h-3.5 w-3.5" />
                สรุปย่อ
              </button>
              <button
                onClick={() => setDetailMode(true)}
                className={`flex items-center gap-1.5 rounded-pill px-3 py-1.5 text-xs font-medium transition ${
                  detailMode ? 'bg-primary-900 text-primary-50' : 'text-surface-500 hover:text-primary-900'
                }`}
              >
                <ListOrdered className="h-3.5 w-3.5" />
                ละเอียด
              </button>
            </div>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6">
          {grouped.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <Search className="mb-3 h-10 w-10 text-surface-300" />
              <p className="text-sm text-surface-500">ไม่พบผลลัพธ์สำหรับ "{search}"</p>
              <button onClick={() => setSearch('')} className="mt-2 text-xs text-primary-600 hover:underline">
                ล้างการค้นหา
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              {grouped.map((group) => (
                <div key={group.category}>
                  <div className="mb-2.5 flex items-center gap-2">
                    <div className="h-1.5 w-1.5 rounded-full bg-primary-500" />
                    <h3 className="font-mono text-xs uppercase tracking-wider text-surface-400">
                      {CATEGORY_LABELS[group.category]}
                    </h3>
                    <div className="h-px flex-1 bg-surface-100" />
                  </div>
                  <div className="space-y-2">
                    {group.items.map((section) => {
                      const isExpanded = detailMode || expandedIds.has(section.id);
                      return (
                        <div
                          key={section.id}
                          className="rounded-card border border-surface-100 transition hover:border-surface-200"
                        >
                          <button
                            onClick={() => !detailMode && toggleExpand(section.id)}
                            className="flex w-full items-start justify-between gap-3 p-3.5 text-left"
                          >
                            <div className="min-w-0 flex-1">
                              <h4 className="text-sm font-medium text-primary-900">{section.title}</h4>
                              <p className="mt-0.5 text-xs text-surface-500">{section.summary}</p>
                            </div>
                            {!detailMode && (
                              <div className="shrink-0 pt-0.5">
                                {isExpanded ? (
                                  <ChevronUp className="h-4 w-4 text-surface-400" />
                                ) : (
                                  <ChevronDown className="h-4 w-4 text-surface-400" />
                                )}
                              </div>
                            )}
                          </button>
                          {isExpanded && (
                            <div className="border-t border-surface-100 px-3.5 pb-3.5 pt-3">
                              <ol className="space-y-2">
                                {section.steps.map((step, i) => (
                                  <li key={i} className="flex gap-2.5 text-xs text-surface-600">
                                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary-50 font-mono text-[10px] font-medium text-primary-700">
                                      {i + 1}
                                    </span>
                                    <span className="pt-0.5 leading-relaxed">{step}</span>
                                  </li>
                                ))}
                              </ol>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
