import { useOptionList } from '@/hooks/useOptionList';
import { RecordsView } from './RecordsView';
import { parsePackingRows, RECORD_TABS } from '../sheetImport';

export function PackingResultsTab() {
  const { options: statuses } = useOptionList('packing_status_options');
  const { options: stores } = useOptionList('packing_store_options');
  return (
    <RecordsView cfg={{
      table: 'oc_packing_results', sheetTab: RECORD_TABS.packing, noun: 'ผลแพ็คกระป๋อง',
      dateKey: 'order_date', titleKey: 'product_detail', subKey: 'order_number',
      metaKeys: ['store_name'], tagKeys: [], statusKey: 'status',
      defaults: { status: 'รอคำตอบ', quantity: 1 },
      parse: parsePackingRows,
      keyOf: (r) => `${r.order_date}|${String(r.order_number).trim()}`,
      fields: [
        { key: 'order_date', label: 'ออเดอร์วันที่', type: 'date' },
        { key: 'order_number', label: 'รหัสออเดอร์' },
        { key: 'product_detail', label: 'สินค้า', type: 'textarea' },
        { key: 'quantity', label: 'จำนวน', type: 'number' },
        { key: 'store_name', label: 'ร้าน', options: stores },
        { key: 'status', label: 'สถานะ', options: statuses.length ? statuses : ['รอคำตอบ', 'ตอบแล้ว', 'ไม่ตอบ'] },
      ],
    }} />
  );
}
