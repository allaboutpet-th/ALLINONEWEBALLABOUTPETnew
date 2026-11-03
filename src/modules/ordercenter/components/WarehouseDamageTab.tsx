import { useOptionList } from '@/hooks/useOptionList';
import { RecordsView } from './RecordsView';
import { parseDamageRows, RECORD_TABS } from '../sheetImport';

export function WarehouseDamageTab() {
  const { options: payment } = useOptionList('payment_options');
  return (
    <RecordsView cfg={{
      table: 'oc_warehouse_damages', sheetTab: RECORD_TABS.damage, noun: 'ค่าเสียหาย',
      dateKey: 'damage_date', titleKey: 'product_detail', subKey: 'case_code', bodyKey: 'problem_description',
      metaKeys: [], tagKeys: [], statusKey: 'payment_status', amountKey: 'damage_amount',
      defaults: { payment_status: 'ยังไม่ได้จ่าย' },
      parse: parseDamageRows,
      keyOf: (r) => `${r.damage_date}|${String(r.case_code).trim()}`,
      fields: [
        { key: 'damage_date', label: 'วันที่', type: 'date' },
        { key: 'case_code', label: 'รหัสเคส / ออเดอร์' },
        { key: 'product_detail', label: 'สินค้า', type: 'textarea' },
        { key: 'problem_description', label: 'ปัญหาที่เกิด', type: 'textarea' },
        { key: 'damage_amount', label: 'ค่าเสียหายที่คลังรับผิดชอบ (บาท)', type: 'number' },
        { key: 'payment_status', label: 'สถานะ', options: payment.length ? payment : ['ยังไม่ได้จ่าย', 'จ่ายแล้ว'] },
      ],
    }} />
  );
}
