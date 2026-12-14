export interface ProblemCase {
  id: string;
  branch_id: string | null;
  case_date: string;
  platform: string;
  store_name: string;
  carrier: string;
  order_number: string;
  request_type: string;
  request_type_color: string;
  product_name: string;
  quantity: number;
  case_detail: string;
  damage_amount: number;
  action_taken: string;
  product_condition: string;
  claim_evidence: string;
  claim_info_status: string;
  claim_status: string;
  return_address: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface WarehouseDamage {
  id: string;
  branch_id: string | null;
  damage_date: string;
  case_code: string;
  product_detail: string;
  problem_description: string;
  damage_amount: number;
  payment_status: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface PackingResult {
  id: string;
  branch_id: string | null;
  order_date: string;
  order_number: string;
  product_detail: string;
  quantity: number;
  store_name: string;
  status: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface DailyOrderLog {
  id: string;
  branch_id: string | null;
  log_date: string;
  title: string;
  total_orders: number;
  platform_data: Record<string, unknown>;
  carrier_list: CarrierEntry[];
  print_checks: PrintCheck[];
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface CarrierEntry {
  id: string;
  name: string;
  count: number;
  picked_up: boolean;
}

export interface PrintCheck {
  id: string;
  label: string;
  timestamp: string;
  done: boolean;
  responsible: string;
}

export interface PlatformTableData {
  carriers: string[];
  stores: { id: string; name: string; counts: number[] }[];
}

export interface PlatformSection {
  name: string;
  color: string;
  tables: { name: string; data: PlatformTableData; total?: string }[];
}

export const LEGEND_COLORS: Record<string, { bg: string; text: string; label: string }> = {
  แดง: { bg: 'bg-red-100 dark:bg-red-900/40', text: 'text-red-700 dark:text-red-300', label: 'แดง' },
  ชมพู: { bg: 'bg-pink-100 dark:bg-pink-900/40', text: 'text-pink-700 dark:text-pink-300', label: 'ชมพู' },
  ม่วง: { bg: 'bg-violet-100 dark:bg-violet-900/40', text: 'text-violet-700 dark:text-violet-300', label: 'ม่วง' },
  ส้ม: { bg: 'bg-orange-100 dark:bg-orange-900/40', text: 'text-orange-700 dark:text-orange-300', label: 'ส้ม' },
  เหลือง: { bg: 'bg-amber-100 dark:bg-amber-900/40', text: 'text-amber-700 dark:text-amber-300', label: 'เหลือง' },
  เทา: { bg: 'bg-slate-200 dark:bg-slate-700/40', text: 'text-slate-700 dark:text-slate-300', label: 'เทา' },
  ฟ้า: { bg: 'bg-sky-100 dark:bg-sky-900/40', text: 'text-sky-700 dark:text-sky-300', label: 'ฟ้า' },
};

export const STATUS_BADGE_STYLES: Record<string, string> = {
  'ปิดเคสแล้ว': 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-300',
  'เคลมสำเร็จ': 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  'กำลังดำเนินการ': 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
  'จ่ายแล้ว': 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  'ยังไม่ได้จ่าย': 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  'รอคำตอบ': 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
  'ตอบแล้ว': 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  'ไม่ตอบ': 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  'ครบ': 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  'ไม่ครบ': 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
};

export const PLATFORM_COLORS: Record<string, string> = {
  Shopee: 'bg-orange-500',
  Lazada: 'bg-teal-500',
  Tiktok: 'bg-slate-800',
  'Line OA': 'bg-green-500',
};
