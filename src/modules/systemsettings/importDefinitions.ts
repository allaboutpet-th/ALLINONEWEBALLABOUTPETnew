import {
  Package, Boxes, ShoppingCart, Users, ShoppingCart as Purchase,
  Clock, Wallet, HeadphonesIcon, Building2, Megaphone, ArrowLeftRight,
  type LucideIcon,
} from 'lucide-react';

export type ColumnType = 'text' | 'number' | 'integer' | 'boolean' | 'date' | 'enum';

export interface ColumnDef {
  /** CSV header / display name */
  label: string;
  /** Database field name */
  field: string;
  required: boolean;
  type: ColumnType;
  /** For enum type: allowed values */
  enumValues?: string[];
  /** Example value shown in template guide */
  example: string;
}

export interface ImportTarget {
  key: string;
  label: string;
  desc: string;
  table: string;
  icon: LucideIcon;
  /** Tailwind color classes for icon badge */
  color: string;
  columns: ColumnDef[];
  /** True for product import (special parent/variant logic) */
  isProductImport?: boolean;
  /** True if table requires branch_id (auto-filled from active branch) */
  needsBranch?: boolean;
  /** True if table requires user_id (auto-filled from auth) */
  needsUserId?: boolean;
  /** True for stock receive import (adds quantity to lots by SKU) */
  isStockReceive?: boolean;
  /** True for stock withdraw import (subtracts quantity from lots by SKU) */
  isStockWithdraw?: boolean;
  /** True for any stock movement import that supports record_mode (adjust/history) */
  isStockMovement?: boolean;
  /** True for stock balance import (sets absolute quantity per SKU) */
  isStockBalance?: boolean;
}

export const IMPORT_TARGETS: ImportTarget[] = [
  {
    key: 'products',
    label: 'สินค้า',
    desc: 'นำเข้าข้อมูลสินค้า (ชื่อ, SKU, ราคา) รองรับสินค้าเดี่ยวและ Parent-Variant',
    table: 'products',
    icon: Package,
    color: 'bg-blue-50 text-blue-700',
    isProductImport: true,
    columns: [
      { label: 'ประเภทแถว', field: 'row_type', required: true, type: 'enum', enumValues: ['single', 'parent', 'variant'], example: 'single' },
      { label: 'รหัสอ้างอิง Parent', field: 'parent_ref', required: false, type: 'text', example: 'P001' },
      { label: 'ชื่อสินค้า', field: 'product_name', required: true, type: 'text', example: 'อาหารสุนัขแบบแห้ง 1กก.' },
      { label: 'ชื่อตัวเลือกย่อย', field: 'variant_name', required: false, type: 'text', example: 'รสทูน่า 1กก.' },
      { label: 'SKU (รหัส)', field: 'sku', required: false, type: 'text', example: 'BD-001' },
      { label: 'หมวดหมู่', field: 'category', required: false, type: 'text', example: 'อาหารสัตว์' },
      { label: 'แบรนด์', field: 'brand', required: false, type: 'text', example: 'Buddy' },
      { label: 'รายละเอียด', field: 'description', required: false, type: 'text', example: 'อาหารสุนัขพันธุ์เล็ก' },
      { label: 'URL รูปภาพ', field: 'image_url', required: false, type: 'text', example: '' },
      { label: 'ขนาด', field: 'size', required: false, type: 'text', example: '1kg' },
      { label: 'หน่วย', field: 'base_unit', required: false, type: 'text', example: 'piece' },
      { label: 'แจ้งเตือนสต็อกต่ำ', field: 'min_stock_alert', required: false, type: 'integer', example: '5' },
      { label: 'ประเภทสินค้า', field: 'product_type', required: false, type: 'enum', enumValues: ['plain', 'parent'], example: 'plain' },
      { label: 'สถานะสินค้า', field: 'status', required: false, type: 'enum', enumValues: ['active', 'inactive', 'discontinued'], example: 'active' },
      { label: 'ประเภทล็อต', field: 'lot_type', required: false, type: 'enum', enumValues: ['new', 'old'], example: 'new' },
      { label: 'เลขล็อต', field: 'lot_number', required: false, type: 'text', example: 'LOT-2026-001' },
      { label: 'ราคาทุน', field: 'cost_price', required: false, type: 'number', example: '300' },
      { label: 'ราคาขายหน้าร้าน', field: 'sell_price', required: false, type: 'number', example: '390' },
      { label: 'จำนวนสต็อก', field: 'quantity', required: false, type: 'integer', example: '50' },
      { label: 'วันหมดอายุ', field: 'expiry_date', required: false, type: 'date', example: '2027-01-31' },
    ],
  },
  {
    key: 'stock_movements',
    label: 'เบิก-รับสินค้า',
    desc: 'การเคลื่อนไหวสต็อก (รับเข้า, เบิกออก, โอน, ปรับ) — รองรับโหมดปรับสต็อกจริงและบันทึกประวัติเท่านั้น',
    table: 'stock_movements',
    icon: ArrowLeftRight,
    color: 'bg-cyan-50 text-cyan-700',
    needsBranch: true,
    isStockMovement: true,
    columns: [
      { label: 'รหัสสินค้า', field: 'product_id', required: true, type: 'text', example: 'UUID สินค้า หรือ SKU' },
      { label: 'จำนวน', field: 'quantity', required: true, type: 'integer', example: '50' },
      { label: 'โหมดบันทึก', field: 'record_mode', required: true, type: 'enum', enumValues: ['adjust', 'history'], example: 'adjust' },
      { label: 'ประเภทการเคลื่อนไหว', field: 'movement_type', required: true, type: 'enum', enumValues: ['receive', 'withdraw', 'transfer', 'adjust', 'return'], example: 'receive' },
      { label: 'วันที่ทำรายการ', field: 'created_at', required: false, type: 'date', example: '2026-08-21' },
      { label: 'ต้นทุน/หน่วย', field: 'unit_cost', required: false, type: 'number', example: '300' },
      { label: 'หมายเหตุ', field: 'reason', required: false, type: 'text', example: 'รับเข้าจากซัพพลายเออร์' },
    ],
  },
  {
    key: 'stock_receive',
    label: 'รับสินค้า',
    desc: 'นำเข้าไฟล์รับสินค้าตาม SKU — รองรับโหมดปรับสต็อกจริงและบันทึกประวัติเท่านั้น',
    table: 'stock_movements',
    icon: Boxes,
    color: 'bg-green-50 text-green-700',
    isStockReceive: true,
    isStockMovement: true,
    needsBranch: true,
    needsUserId: true,
    columns: [
      { label: 'รหัสสินค้า', field: 'sku', required: true, type: 'text', example: 'BD-001' },
      { label: 'จำนวน', field: 'quantity', required: true, type: 'integer', example: '50' },
      { label: 'โหมดบันทึก', field: 'record_mode', required: true, type: 'enum', enumValues: ['adjust', 'history'], example: 'adjust' },
      { label: 'วันที่ทำรายการ', field: 'received_date', required: false, type: 'date', example: '2026-08-21' },
      { label: 'ล็อต (เก่า/ใหม่)', field: 'lot_type', required: false, type: 'enum', enumValues: ['new', 'old'], example: 'new' },
      { label: 'เลขล็อต', field: 'lot_number', required: false, type: 'text', example: 'LOT-2026-001' },
      { label: 'ต้นทุน/หน่วย', field: 'unit_cost', required: false, type: 'number', example: '300' },
      { label: 'ประเภทการรับ', field: 'receive_type', required: true, type: 'enum', enumValues: ['ซื้อเข้าจากซัพ', 'รับโอนจากสาขา', 'ของตีกลับ', 'ลูกค้าหน้าร้านเปลี่ยน/คืนสินค้า', 'ออดิตปรับสต็อก'], example: 'ซื้อเข้าจากซัพ' },
      { label: 'หมายเหตุ', field: 'note', required: false, type: 'text', example: 'รับเข้าจากซัพพลายเออร์' },
    ],
  },
  {
    key: 'stock_withdraw',
    label: 'เบิกสินค้า',
    desc: 'นำเข้าไฟล์เบิกสินค้าตาม SKU — รองรับโหมดปรับสต็อกจริงและบันทึกประวัติเท่านั้น',
    table: 'stock_movements',
    icon: ShoppingCart,
    color: 'bg-orange-50 text-orange-700',
    isStockWithdraw: true,
    isStockMovement: true,
    needsBranch: true,
    needsUserId: true,
    columns: [
      { label: 'รหัสสินค้า', field: 'sku', required: true, type: 'text', example: 'BD-001' },
      { label: 'จำนวน', field: 'quantity', required: true, type: 'integer', example: '10' },
      { label: 'โหมดบันทึก', field: 'record_mode', required: true, type: 'enum', enumValues: ['adjust', 'history'], example: 'adjust' },
      { label: 'วันที่ทำรายการ', field: 'withdraw_date', required: false, type: 'date', example: '2026-08-21' },
      { label: 'ประเภท/ช่องทาง', field: 'withdraw_type', required: true, type: 'enum', enumValues: [
        'ขายไลน์แอด', 'Tiktok', 'Lazada', 'Shopee', 'ส่งด่วน_SPX', 'ส่งด่วน_FOOD',
        'ขายบัดดี้รอวางบิล', 'ขายNikeรอวางบิล',
        'โอนไปสาขาอื่น', 'รพส.ลาดพร้าว', 'ขายพม่า', 'หมอประสะ', 'รพส.ศรีวรา',
        'ปรับสต๊อก', 'ส่งเคลม', 'เติมหน้าร้าน', 'ออกปุ๊ก', 'ของแถม', 'ขายหน้าร้าน', 'พี่มด',
      ], example: 'Tiktok' },
      { label: 'ต้นทุน/หน่วย', field: 'unit_price', required: false, type: 'number', example: '390' },
      { label: 'ส่วนลด', field: 'discount', required: false, type: 'number', example: '0' },
      { label: 'ชื่อพาร์ทเนอร์', field: 'partner_name', required: false, type: 'text', example: 'บัดดี้' },
      { label: 'หมายเหตุ', field: 'note', required: false, type: 'text', example: 'ขายออนไลน์' },
    ],
  },
  {
    key: 'stock_balance',
    label: 'คงเหลือสินค้า',
    desc: 'นำเข้าจำนวนคงเหลือสินค้าตาม SKU — ระบบจะปรับสต็อกให้ตรงกับจำนวนที่ระบุ (เหมาะสำหรับตรวจนับสต็อก)',
    table: 'lots',
    icon: Boxes,
    color: 'bg-blue-50 text-blue-700',
    isStockBalance: true,
    needsBranch: true,
    needsUserId: true,
    columns: [
      { label: 'SKU', field: 'sku', required: true, type: 'text', example: 'BD-001' },
      { label: 'จำนวนคงเหลือ', field: 'quantity', required: true, type: 'integer', example: '50' },
    ],
  },
  {
    key: 'sales_records',
    label: 'ยอดขาย',
    desc: 'บันทึกการขายรายวัน แยกตามช่องทาง',
    table: 'sales_records',
    icon: ShoppingCart,
    color: 'bg-emerald-50 text-emerald-700',
    needsBranch: true,
    columns: [
      { label: 'วันที่', field: 'date', required: true, type: 'date', example: '2026-01-15' },
      { label: 'ยอดหน้าร้าน', field: 'amount_storefront', required: false, type: 'number', example: '5000' },
      { label: 'ยอด LINE สาขา', field: 'amount_line_branch', required: false, type: 'number', example: '3000' },
      { label: 'ยอด LINE OA', field: 'amount_line_oa', required: false, type: 'number', example: '2000' },
      { label: 'ยอดรวม', field: 'total_amount', required: false, type: 'number', example: '10000' },
      { label: 'จำนวนบิล', field: 'bill_count', required: false, type: 'integer', example: '25' },
      { label: 'เป้าหมาย', field: 'target_amount', required: false, type: 'number', example: '12000' },
      { label: 'หมายเหตุ', field: 'note', required: false, type: 'text', example: '' },
    ],
  },
  {
    key: 'profiles',
    label: 'ผู้ใช้',
    desc: 'ข้อมูลผู้ใช้งานระบบ (ต้องมีบัญชีในระบบแล้ว ใช้สำหรับอัปเดต)',
    table: 'profiles',
    icon: Users,
    color: 'bg-violet-50 text-violet-700',
    columns: [
      { label: 'รหัสผู้ใช้ (UUID)', field: 'id', required: true, type: 'text', example: 'UUID ของ auth.users' },
      { label: 'ชื่อ-สกุล', field: 'full_name', required: false, type: 'text', example: 'สมชาย ใจดี' },
      { label: 'อีเมล', field: 'email', required: false, type: 'text', example: 'somchai@example.com' },
      { label: 'เบอร์โทร', field: 'phone', required: false, type: 'text', example: '0812345678' },
      { label: 'ตำแหน่ง', field: 'position', required: false, type: 'text', example: 'พนักงานขาย' },
      { label: 'ประเภทการจ้าง', field: 'employment_type', required: false, type: 'enum', enumValues: ['daily', 'monthly'], example: 'monthly' },
      { label: 'สถานะ', field: 'status', required: false, type: 'enum', enumValues: ['pending', 'active', 'inactive'], example: 'active' },
    ],
  },
  {
    key: 'purchase_requests',
    label: 'จัดซื้อ',
    desc: 'คำขอจัดซื้อสินค้า (สร้าง PR อัตโนมัติ)',
    table: 'purchase_requests',
    icon: Purchase,
    color: 'bg-amber-50 text-amber-700',
    needsBranch: true,
    columns: [
      { label: 'ชื่อสินค้า', field: 'item_name', required: true, type: 'text', example: 'อาหารแมว 1กก.' },
      { label: 'จำนวน', field: 'item_quantity', required: true, type: 'integer', example: '100' },
      { label: 'ราคา/หน่วย', field: 'item_unit_price', required: false, type: 'number', example: '300' },
      { label: 'วันที่คาดหวัง', field: 'expected_date', required: false, type: 'date', example: '2026-02-01' },
      { label: 'หมายเหตุ', field: 'note', required: false, type: 'text', example: 'สั่งเพิ่มสต็อก' },
    ],
  },
  {
    key: 'attendance',
    label: 'เวลาเข้างาน',
    desc: 'บันทึกเวลาเข้า-ออกงานของพนักงาน',
    table: 'attendance',
    icon: Clock,
    color: 'bg-rose-50 text-rose-700',
    needsBranch: true,
    columns: [
      { label: 'รหัสพนักงาน (UUID)', field: 'user_id', required: true, type: 'text', example: 'UUID พนักงาน' },
      { label: 'เวลาเข้างาน', field: 'check_in_at', required: true, type: 'text', example: '2026-01-15T08:05:00+07:00' },
      { label: 'เวลาออกงาน', field: 'check_out_at', required: false, type: 'text', example: '2026-01-15T17:10:00+07:00' },
      { label: 'มาสาย', field: 'is_late', required: false, type: 'boolean', example: 'false' },
      { label: 'นาทีสาย', field: 'late_minutes', required: false, type: 'integer', example: '0' },
      { label: 'นาที OT', field: 'ot_minutes', required: false, type: 'integer', example: '0' },
      { label: 'สถานะ', field: 'status', required: false, type: 'enum', enumValues: ['present', 'absent', 'leave', 'holiday'], example: 'present' },
    ],
  },
  {
    key: 'salary_records',
    label: 'เงินเดือน',
    desc: 'ข้อมูลเงินเดือนและค่าจ้างรอบเงินเดือน',
    table: 'salary_records',
    icon: Wallet,
    color: 'bg-indigo-50 text-indigo-700',
    needsBranch: true,
    columns: [
      { label: 'รหัสพนักงาน (UUID)', field: 'user_id', required: true, type: 'text', example: 'UUID พนักงาน' },
      { label: 'วันเริ่มต้นรอบ', field: 'period_start', required: true, type: 'date', example: '2026-01-01' },
      { label: 'วันสิ้นสุดรอบ', field: 'period_end', required: true, type: 'date', example: '2026-01-31' },
      { label: 'ประเภทการจ้าง', field: 'employment_type', required: true, type: 'enum', enumValues: ['daily', 'monthly'], example: 'monthly' },
      { label: 'เงินเดือนพื้นฐาน', field: 'base_salary', required: false, type: 'number', example: '15000' },
      { label: 'ค่า OT', field: 'ot_pay', required: false, type: 'number', example: '1500' },
      { label: 'หักเบิกล่วงหน้า', field: 'advance_deduction', required: false, type: 'number', example: '1000' },
      { label: 'หักเงินกู้', field: 'loan_deduction', required: false, type: 'number', example: '500' },
      { label: 'เงินได้สุทธิ', field: 'net_pay', required: false, type: 'number', example: '15000' },
      { label: 'สถานะ', field: 'status', required: false, type: 'enum', enumValues: ['draft', 'calculated', 'paid', 'locked'], example: 'draft' },
    ],
  },
  {
    key: 'online_customers',
    label: 'ลูกค้า',
    desc: 'ข้อมูลลูกค้าออนไลน์ (ชื่อ, เบอร์, แพลตฟอร์ม)',
    table: 'online_customers',
    icon: HeadphonesIcon,
    color: 'bg-teal-50 text-teal-700',
    needsBranch: true,
    columns: [
      { label: 'ชื่อ', field: 'name', required: true, type: 'text', example: 'คุณสมหญิง' },
      { label: 'เบอร์โทร', field: 'phone', required: false, type: 'text', example: '0812345678' },
      { label: 'อีเมล', field: 'email', required: false, type: 'text', example: '' },
      { label: 'แพลตฟอร์ม', field: 'platform', required: false, type: 'enum', enumValues: ['tiktok', 'shopee', 'lazada', 'line', 'other'], example: 'line' },
      { label: 'ชื่อผู้ใช้แพลตฟอร์ม', field: 'platform_username', required: false, type: 'text', example: 'somying123' },
      { label: 'ที่อยู่', field: 'address', required: false, type: 'text', example: '' },
      { label: 'หมายเหตุ', field: 'notes', required: false, type: 'text', example: 'ลูกค้าประจำ' },
    ],
  },
  {
    key: 'branches',
    label: 'สาขา',
    desc: 'ข้อมูลสาขา (ชื่อ, รหัส, สถานะ)',
    table: 'branches',
    icon: Building2,
    color: 'bg-orange-50 text-orange-700',
    columns: [
      { label: 'ชื่อสาขา', field: 'name', required: true, type: 'text', example: 'สาขาลาดพร้าม' },
      { label: 'รหัสสาขา', field: 'short_code', required: true, type: 'text', example: 'LAD' },
      { label: 'ที่อยู่', field: 'address', required: false, type: 'text', example: '' },
      { label: 'ใช้งาน', field: 'is_active', required: false, type: 'boolean', example: 'true' },
    ],
  },
  {
    key: 'campaigns',
    label: 'การตลาด',
    desc: 'แคมเปญและโปรโมชั่น',
    table: 'campaigns',
    icon: Megaphone,
    color: 'bg-pink-50 text-pink-700',
    needsBranch: true,
    columns: [
      { label: 'ชื่อแคมเปญ', field: 'name', required: true, type: 'text', example: 'โปรวันแม่' },
      { label: 'แพลตฟอร์ม', field: 'platform', required: true, type: 'enum', enumValues: ['tiktok', 'shopee', 'lazada', 'line', 'facebook', 'instagram', 'other'], example: 'line' },
      { label: 'งบประมาณ', field: 'budget', required: false, type: 'number', example: '5000' },
      { label: 'วันเริ่มต้น', field: 'start_date', required: true, type: 'date', example: '2026-08-01' },
      { label: 'วันสิ้นสุด', field: 'end_date', required: false, type: 'date', example: '2026-08-12' },
      { label: 'สถานะ', field: 'status', required: false, type: 'enum', enumValues: ['active', 'paused', 'ended', 'cancelled'], example: 'active' },
      { label: 'หมายเหตุ', field: 'note', required: false, type: 'text', example: '' },
    ],
  },
];
