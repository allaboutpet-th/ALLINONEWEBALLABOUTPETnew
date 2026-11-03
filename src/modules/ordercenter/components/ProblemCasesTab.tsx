import { useOptionList } from '@/hooks/useOptionList';
import { RecordsView } from './RecordsView';
import { parseCaseRows, RECORD_TABS } from '../sheetImport';

export function ProblemCasesTab() {
  const { options: platforms } = useOptionList('platforms');
  const { options: carriers } = useOptionList('carriers');
  const { options: actions } = useOptionList('action_options');
  const { options: conditions } = useOptionList('condition_options');
  const { options: evidence } = useOptionList('evidence_options');
  const { options: claimInfo } = useOptionList('claim_info_options');
  const { options: claimStatus } = useOptionList('claim_status_options');
  return (
    <RecordsView cfg={{
      table: 'oc_problem_cases', sheetTab: RECORD_TABS.cases, noun: 'เคส',
      dateKey: 'case_date', titleKey: 'product_name', subKey: 'order_number', bodyKey: 'case_detail',
      metaKeys: ['platform', 'store_name', 'carrier'], tagKeys: ['request_type', 'action_taken'], statusKey: 'claim_status',
      amountKey: 'damage_amount', colorKey: 'request_type_color',
      defaults: { platform: 'Shopee', request_type_color: 'เหลือง' },
      parse: parseCaseRows,
      keyOf: (r) => `${r.case_date}|${String(r.order_number).trim()}|${String(r.product_name).trim()}`,
      fields: [
        { key: 'case_date', label: 'วันที่', type: 'date' },
        { key: 'request_type_color', label: 'สีเคส', type: 'color', wide: true },
        { key: 'platform', label: 'แพลตฟอร์ม', options: platforms },
        { key: 'store_name', label: 'ร้านค้า' },
        { key: 'carrier', label: 'ขนส่ง', options: carriers },
        { key: 'order_number', label: 'รหัสออเดอร์' },
        { key: 'request_type', label: 'ประเภทคำขอ', wide: true },
        { key: 'product_name', label: 'สินค้า', type: 'textarea' },
        { key: 'quantity', label: 'จำนวน', type: 'number' },
        { key: 'damage_amount', label: 'ค่าเสียหาย (บาท)', type: 'number' },
        { key: 'case_detail', label: 'รายละเอียดเคส', type: 'textarea' },
        { key: 'action_taken', label: 'การดำเนินการ', options: actions },
        { key: 'product_condition', label: 'สภาพสินค้า', options: conditions },
        { key: 'claim_evidence', label: 'หลักฐานการเคลม', options: evidence },
        { key: 'claim_info_status', label: 'ข้อมูลเคลม ครบ/ไม่ครบ', options: claimInfo },
        { key: 'claim_status', label: 'สถานะ', options: claimStatus, wide: true },
        { key: 'return_address', label: 'ที่อยู่ส่งกลับ', type: 'textarea' },
      ],
    }} />
  );
}
