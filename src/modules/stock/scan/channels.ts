import type { WithdrawType } from '@/lib/types';

/** Which price a channel sells at. Same choices as the "ช่องทาง" sheet. */
export type PriceKind = 'store' | 'shopee' | 'lazada' | 'tiktok' | 'cost' | 'none';

export interface Channel {
  name: string;          // the exact name used in the Google Sheet
  bg: string; fg: string;
  price?: PriceKind;     // withdraw only
  fee?: number;          // % platform fee, withdraw only
  wt?: WithdrawType;     // stored on stock_movements.withdraw_type
  bill?: BillPartner;    // also becomes an unpaid partner bill (ขายรอวางบิล)
  branches?: string[];   // only these branches (by name) may use it
}

/** Partners whose sales wait for a bill. `partner` is partner_bills.partner (the database already allows 'nike'). */
export type BillPartner = 'buddy' | 'nike';
export const BILL_PARTNERS: Record<BillPartner, { label: string; channel: string; match: string }> = {
  buddy: { label: 'Buddy', channel: 'ขายบัดดี้รอวางบิล', match: 'buddy%' },
  nike: { label: 'Nikke', channel: 'ขายNikkeรอวางบิล', match: 'nik%' },
};

const cleanName = (s: string) => s.replace(/[\s.]/g, '').toLowerCase();
/** Channels a branch may use (some are for one branch only). */
export const channelsFor = (list: Channel[], branchName: string) => list.filter((c) => !c.branches || c.branches.some((b) => cleanName(b) === cleanName(branchName)));

/** Counters of a branch, like checkout tills. The first one is the branch's own scan sheet. Same names as the Apps Script. */
export const countersFor = (branchName: string) => (cleanName(branchName).includes('กม9') ? ['หน้าร้าน', 'Store', 'สแปร์ 1', 'สแปร์ 2'] : ['หน้าร้าน', 'สแปร์']);

/** Same list, order and colours as the เบิกออก sheet. */
export const OUT_CHANNELS: Channel[] = [
  { name: 'Tiktok', bg: '#000000', fg: '#FFFFFF', price: 'tiktok', fee: 22, wt: 'online_tiktok' },
  { name: 'Shopee', bg: '#FF9900', fg: '#FFFFFF', price: 'shopee', fee: 28, wt: 'online_shopee' },
  { name: 'Lazada', bg: '#0B3D91', fg: '#FFFFFF', price: 'lazada', fee: 21, wt: 'online_lazada' },
  { name: 'ส่งด่วน_SPX', bg: '#FF66CC', fg: '#FFFFFF', price: 'store', fee: 0, wt: 'express_spx' },
  { name: 'ส่งด่วน_FOOD', bg: '#0B6E4F', fg: '#FFFFFF', price: 'store', fee: 0, wt: 'express_food' },
  { name: 'ขายหน้าร้าน', bg: '#4A3B1F', fg: '#FFFFFF', price: 'store', fee: 0, wt: 'storefront' },
  { name: 'ขายบัดดี้รอวางบิล', bg: '#00A86B', fg: '#FFFFFF', price: 'store', fee: 0, wt: 'buddy_credit', bill: 'buddy', branches: ['กม.9'] },
  { name: 'ขายNikkeรอวางบิล', bg: '#7C3AED', fg: '#FFFFFF', price: 'store', fee: 0, wt: 'credit_partner', bill: 'nike', branches: ['เอกมัย'] },
  { name: 'โอนไปสาขาอื่น', bg: '#2F5D62', fg: '#FFFFFF', price: 'none', fee: 0, wt: 'transfer_to_branch' },
  { name: 'ขายไลน์แอด', bg: '#BFE1F6', fg: '#0B5394', price: 'store', fee: 0, wt: 'online_line' },
  { name: 'รพส.ลาดพร้าว', bg: '#5B2C83', fg: '#FFFFFF', price: 'store', fee: 0, wt: 'credit_partner' },
  { name: 'ขายพม่า', bg: '#FFE599', fg: '#7F6000', price: 'store', fee: 0, wt: 'storefront' },
  { name: 'พี่มด', bg: '#0B5394', fg: '#FFFFFF', price: 'store', fee: 0, wt: 'credit_partner' },
  { name: 'หมอประมะ', bg: '#E6D5F5', fg: '#5B2C83', price: 'store', fee: 0, wt: 'credit_partner' },
  { name: 'รพส.ศิริวรา', bg: '#FFE599', fg: '#7F6000', price: 'store', fee: 0, wt: 'credit_partner' },
  { name: 'ปรับสต๊อก', bg: '#E0E0E0', fg: '#333333', price: 'none', fee: 0, wt: 'adjust' },
  { name: 'ส่งเคลม', bg: '#990000', fg: '#FFFFFF', price: 'none', fee: 0, wt: 'claim' },
  { name: 'เติมหน้าร้าน', bg: '#E6D5F5', fg: '#5B2C83', price: 'none', fee: 0, wt: 'refill_storefront' },
  { name: 'ออกบูธ', bg: '#B10202', fg: '#FFFFFF', price: 'store', fee: 0, wt: 'storefront' },
  { name: 'ของแถม', bg: '#E6D5F5', fg: '#5B2C83', price: 'none', fee: 0, wt: 'freebie' },
  { name: 'บริษัทรับกลับ', bg: '#E6D5F5', fg: '#5B2C83', price: 'none', fee: 0, wt: 'claim' },
  { name: 'ขายให้ออลตรง', bg: '#FF6A13', fg: '#FFFFFF', price: 'store', fee: 0, wt: 'credit_partner' },
  { name: 'วางบิลCNแล้ว', bg: '#1C4587', fg: '#FFFFFF', price: 'none', fee: 0, wt: 'claim' },
];

/** Same list, order and colours as the รับเข้า sheet. */
export const IN_CHANNELS: Channel[] = [
  { name: 'ซื้อเข้าจากซัพ', bg: '#0B6E4F', fg: '#FFFFFF' },
  { name: 'ออดิตปรับสต๊อก', bg: '#E6D5F5', fg: '#5B2C83' },
  { name: 'โอนย้ายจากหน้าร้าน', bg: '#E6D5F5', fg: '#5B2C83' },
  { name: 'โอนย้ายจากสาขาอื่น', bg: '#FFE599', fg: '#7F6000' },
  { name: 'ของตีกลับ', bg: '#F9CB9C', fg: '#7F3300' },
  { name: 'ลูกค้าหน้าร้านเปลี่ยน/คืนสินค้า', bg: '#F4CCCC', fg: '#990000' },
  { name: 'ซื้อเข้าจากบัดดี้', bg: '#E0E0E0', fg: '#333333' },
  { name: 'กลับจากบูธ', bg: '#990000', fg: '#FFFFFF' },
  { name: 'ซื้อเข้าจากเคยู', bg: '#0B5394', fg: '#FFFFFF' },
  { name: 'ลูกค้ายกเลิก', bg: '#22DD22', fg: '#FFFFFF' },
  { name: 'ของแถม', bg: '#E6D5F5', fg: '#5B2C83' },
  { name: 'วางบิลCNแล้ว', bg: '#1C4587', fg: '#FFFFFF' },
  { name: 'วางบิลแล้ว', bg: '#274E13', fg: '#FFFFFF' },
];
