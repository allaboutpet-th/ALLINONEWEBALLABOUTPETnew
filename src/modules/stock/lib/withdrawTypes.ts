import type { WithdrawType } from '@/lib/types';

export const WITHDRAW_TYPE_LABELS: Record<WithdrawType, string> = {
  storefront: 'หน้าร้าน',
  online_line: 'LINE OA',
  online_tiktok: 'TikTok',
  online_shopee: 'Shopee',
  online_lazada: 'Lazada',
  express_spx: 'ส่งด่วน SPX',
  express_food: 'ส่งด่วน Food',
  credit_partner: 'ขายรอวางบิล',
  buddy_credit: 'ขายบัดดี้รอวางบิล',
  cost_partner: 'ขายราคาทุน',
  transfer_to_branch: 'เบิกออกโอนย้ายไปให้สาขาอื่น',
  adjust: 'ปรับปรุง',
  claim: 'เคลม',
  refill_storefront: 'เติมหน้าร้าน',
  pook: 'ปุ๊ก',
  freebie: 'แถม',
};

export const WITHDRAW_TYPE_OPTIONS: { value: string; label: string }[] = (
  Object.keys(WITHDRAW_TYPE_LABELS) as WithdrawType[]
).map((key) => ({ value: key, label: WITHDRAW_TYPE_LABELS[key] }));
