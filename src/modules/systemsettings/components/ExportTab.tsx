import { useState } from 'react';
import * as XLSX from 'xlsx';
import { Download, FileSpreadsheet, Loader2, Package, ShoppingCart, Wallet, ArrowLeftRight, Users, BarChart3 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { Card, CardBody, Button, Badge } from '@/components/ui';
import { bangkokToday, formatBangkokDate } from '@/lib/timezone';

type DateRange = 'today' | 'yesterday' | 'this_week' | 'last_week' | 'this_month' | 'last_month' | 'this_year' | 'last_year' | 'custom' | 'all';

const RANGE_LABELS: Record<DateRange, string> = {
  today: 'วันนี้', yesterday: 'เมื่อวาน', this_week: 'อาทิตย์นี้', last_week: 'อาทิตย์ที่แล้ว',
  this_month: 'เดือนนี้', last_month: 'เดือนที่แล้ว', this_year: 'ปีนี้', last_year: 'ปีที่แล้ว',
  custom: 'กำหนดเอง', all: 'ทั้งหมด',
};

interface ReportDef {
  key: string;
  label: string;
  desc: string;
  icon: typeof Package;
}

const REPORTS: ReportDef[] = [
  { key: 'stock', label: 'รายงานสต็อกสินค้า', desc: 'คงเหลือ มูลค่า ใกล้หมดอายุ', icon: Package },
  { key: 'sales', label: 'รายงานยอดขาย', desc: 'แยกตามช่วงเวลา/สาขา/แพลตฟอร์ม', icon: ShoppingCart },
  { key: 'salary', label: 'รายงานเงินเดือน/เบิก/กู้', desc: 'สำหรับหัวหน้าตรวจสอบ', icon: Wallet },
  { key: 'movements', label: 'รายงานเคลื่อนไหวสต็อก', desc: 'รับเข้า/เบิกออก พร้อมประเภท', icon: ArrowLeftRight },
  { key: 'customers', label: 'รายงานลูกค้า', desc: 'ข้อมูลลูกค้าและประวัติ', icon: Users },
  { key: 'online', label: 'รายงานออเดอร์ออนไลน์', desc: 'แยกตามแพลตฟอร์ม/สถานะ', icon: BarChart3 },
];

function getRangeDates(range: DateRange, customStart?: string, customEnd?: string): { start?: string; end?: string } {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
  switch (range) {
    case 'today': return { start: today.toISOString(), end: end.toISOString() };
    case 'yesterday': {
      const s = new Date(today); s.setDate(s.getDate() - 1);
      const e = new Date(today); e.setMilliseconds(-1);
      return { start: s.toISOString(), end: e.toISOString() };
    }
    case 'this_week': {
      const s = new Date(today); s.setDate(s.getDate() - s.getDay());
      return { start: s.toISOString(), end: end.toISOString() };
    }
    case 'last_week': {
      const s = new Date(today); s.setDate(s.getDate() - s.getDay() - 7);
      const e = new Date(today); e.setDate(e.getDate() - s.getDay() - 1); e.setHours(23, 59, 59, 999);
      return { start: s.toISOString(), end: e.toISOString() };
    }
    case 'this_month': return { start: new Date(now.getFullYear(), now.getMonth(), 1).toISOString(), end: end.toISOString() };
    case 'last_month': return {
      start: new Date(now.getFullYear(), now.getMonth() - 1, 1).toISOString(),
      end: new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59).toISOString(),
    };
    case 'this_year': return { start: new Date(now.getFullYear(), 0, 1).toISOString(), end: end.toISOString() };
    case 'last_year': return {
      start: new Date(now.getFullYear() - 1, 0, 1).toISOString(),
      end: new Date(now.getFullYear() - 1, 11, 31, 23, 59, 59).toISOString(),
    };
    case 'custom': return { start: customStart ? new Date(customStart).toISOString() : undefined, end: customEnd ? new Date(customEnd + 'T23:59:59').toISOString() : undefined };
    case 'all': default: return {};
  }
}

function csvCell(v: unknown): string {
  const s = v instanceof Date ? formatBangkokDate(v.toISOString()) : String(v ?? '');
  return s.includes(',') || s.includes('"') ? `"${s.replace(/"/g, '""')}"` : s;
}

function buildCSV(headers: string[], rows: (string | number)[][]): string {
  const lines = [headers.map(csvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(csvCell).join(','));
  }
  return lines.join('\n');
}

function downloadCSV(filename: string, csv: string) {
  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

function downloadExcel(filename: string, headers: string[], rows: (string | number)[][]) {
  const wsData: (string | number)[][] = [headers, ...rows];
  const ws = XLSX.utils.aoa_to_sheet(wsData);
  ws['!cols'] = headers.map((h) => ({ wch: Math.max(h.length + 4, 14) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Report');
  XLSX.writeFile(wb, filename);
}

const PAGE_SIZE = 1000;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function fetchAllRows(builder: any): Promise<any[]> {
  const allRows: any[] = [];
  let offset = 0;
  for (;;) {
    const { data, error } = await builder.range(offset, offset + PAGE_SIZE - 1);
    if (error) break;
    if (!data || data.length === 0) break;
    allRows.push(...data);
    if (data.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
  }
  return allRows;
}

const PLATFORM_LABEL: Record<string, string> = {
  tiktok: 'TikTok', shopee: 'Shopee', lazada: 'Lazada', line: 'LINE',
  facebook: 'Facebook', instagram: 'Instagram', other: 'อื่นๆ',
};

const MOVEMENT_LABEL: Record<string, string> = {
  receive: 'รับเข้า', withdraw: 'เบิกออก', transfer: 'โอน',
  adjust: 'ปรับปรุง', return: 'คืนสินค้า',
};

const SALARY_STATUS_LABEL: Record<string, string> = {
  draft: 'ร่าง', calculated: 'คำนวณแล้ว', paid: 'จ่ายแล้ว', locked: 'ล็อคแล้ว',
};

const fmtMoney = (v: unknown) => Number(v ?? 0).toLocaleString('th-TH', { maximumFractionDigits: 2 });
const fmtDate = (v: unknown) => v ? formatBangkokDate(String(v)) : '';

export function ExportTab() {
  const { activeBranch, branches } = useAuth();
  const [exporting, setExporting] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, number>>({});
  const [range, setRange] = useState<DateRange>('all');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const branchName = (id: string | null) => {
    if (!id) return '—';
    const b = branches.find((br) => br.id === id);
    return b?.name ?? '—';
  };

  const doExport = async (key: string) => {
    setExporting(key);
    try {
      const dates = getRangeDates(range, customStart, customEnd);
      let csv = '';
      let rowCount = 0;

      if (key === 'stock') {
        const pq = supabase.from('products').select('id, name, sku, status');
        const products = await fetchAllRows(pq);

        let lq = supabase.from('lots').select('id, product_id, quantity, cost_price, sell_price, expiry_date, branch_id');
        if (activeBranch) lq = lq.eq('branch_id', activeBranch.id);
        const lots = await fetchAllRows(lq);

        const lotMap = new Map<string, typeof lots>();
        for (const lot of lots) {
          const arr = lotMap.get(lot.product_id) ?? [];
          arr.push(lot);
          lotMap.set(lot.product_id, arr);
        }

        const rows: (string | number)[][] = [];
        for (const p of products) {
          const pLots = lotMap.get(p.id) ?? [];
          const totalQty = pLots.reduce((s, l) => s + Number(l.quantity), 0);
          const totalValue = pLots.reduce((s, l) => s + Number(l.quantity) * Number(l.cost_price), 0);
          const soonExpiry = pLots.filter((l) => l.expiry_date && new Date(l.expiry_date as string) < new Date(Date.now() + 30 * 86400000));
          rows.push([
            p.name,
            p.sku ?? '',
            branchName(activeBranch?.id ?? null),
            p.status,
            totalQty,
            fmtMoney(totalValue),
            soonExpiry.length > 0 ? `ใกล้หมดอายุ (${soonExpiry.length} ล็อต)` : 'ปกติ',
          ]);
          rowCount++;
        }
        csv = buildCSV(['ชื่อสินค้า', 'SKU', 'สาขา', 'สถานะ', 'คงเหลือ', 'มูลค่าคงเหลือ (฿)', 'สถานะหมดอายุ'], rows);
        downloadCSV(`รายงานสต็อก_${bangkokToday()}.csv`, csv);
        downloadExcel(`รายงานสต็อก_${bangkokToday()}.xlsx`, ['ชื่อสินค้า', 'SKU', 'สาขา', 'สถานะ', 'คงเหลือ', 'มูลค่าคงเหลือ (฿)', 'สถานะหมดอายุ'], rows);

      } else if (key === 'sales') {
        let sq = supabase.from('sales_records').select('*').order('date', { ascending: false });
        if (activeBranch) sq = sq.eq('branch_id', activeBranch.id);
        if (dates.start) sq = sq.gte('date', dates.start.split('T')[0]);
        if (dates.end) sq = sq.lte('date', dates.end.split('T')[0]);
        const sales = await fetchAllRows(sq);

        const rows: (string | number)[][] = [];
        for (const s of sales) {
          rows.push([
            fmtDate(s.date),
            branchName(s.branch_id),
            s.customer_phone ?? '',
            fmtMoney(s.amount_storefront),
            fmtMoney(s.amount_line_branch),
            fmtMoney(s.amount_line_oa),
            fmtMoney(s.total_amount),
            s.bill_count ?? 0,
            s.bill_count > 0 ? fmtMoney(Number(s.total_amount) / Number(s.bill_count)) : '0',
            fmtMoney(s.target_amount),
            s.target_amount > 0 ? `${(Number(s.total_amount) / Number(s.target_amount) * 100).toFixed(1)}%` : '—',
            s.note ?? '',
          ]);
          rowCount++;
        }
        csv = buildCSV(['วันที่', 'สาขา', 'เบอร์ลูกค้า', 'หน้าร้าน (฿)', 'LINE สาขา (฿)', 'LINE OA (฿)', 'ยอดรวม (฿)', 'จำนวนบิล', 'เฉลี่ย/บิล (฿)', 'เป้าหมาย (฿)', '% สำเร็จ', 'หมายเหตุ'], rows);
        downloadCSV(`รายงานยอดขาย_${bangkokToday()}.csv`, csv);
        downloadExcel(`รายงานยอดขาย_${bangkokToday()}.xlsx`, ['วันที่', 'สาขา', 'เบอร์ลูกค้า', 'หน้าร้าน (฿)', 'LINE สาขา (฿)', 'LINE OA (฿)', 'ยอดรวม (฿)', 'จำนวนบิล', 'เฉลี่ย/บิล (฿)', 'เป้าหมาย (฿)', '% สำเร็จ', 'หมายเหตุ'], rows);

      } else if (key === 'salary') {
        let sq = supabase.from('salary_records').select('*').order('created_at', { ascending: false });
        if (activeBranch) sq = sq.eq('branch_id', activeBranch.id);
        if (dates.start) sq = sq.gte('created_at', dates.start);
        if (dates.end) sq = sq.lte('created_at', dates.end);
        const salaries = await fetchAllRows(sq);

        let aq = supabase.from('advances').select('user_id, amount, status, date').order('date', { ascending: false });
        if (dates.start) aq = aq.gte('date', dates.start.split('T')[0]);
        if (dates.end) aq = aq.lte('date', dates.end.split('T')[0]);
        const advances = await fetchAllRows(aq);

        let lq = supabase.from('loans').select('user_id, principal, interest_rate, installment_count, status').order('created_at', { ascending: false });
        if (dates.start) lq = lq.gte('created_at', dates.start);
        if (dates.end) lq = lq.lte('created_at', dates.end);
        const loans = await fetchAllRows(lq);

        const rows: (string | number)[][] = [];
        for (const s of salaries) {
          rows.push([
            s.employee_name ?? '—',
            s.employee_position ?? '',
            fmtDate(s.period_start),
            fmtDate(s.period_end),
            SALARY_STATUS_LABEL[s.status] ?? s.status,
            fmtMoney(s.base_salary),
            fmtMoney(s.ot_pay),
            fmtMoney(s.advance_deduction),
            fmtMoney(s.loan_deduction),
            fmtMoney(s.net_pay),
          ]);
          rowCount++;
        }
        csv = buildCSV(['พนักงาน', 'ตำแหน่ง', 'ตั้งแต่', 'ถึง', 'สถานะ', 'เงินเดือนพื้นฐาน (฿)', 'OT (฿)', 'หักเบิกล่วงหน้า (฿)', 'หักเงินกู้ (฿)', 'เงินได้สุทธิ (฿)'], rows);

        // Append advances and loans as sections
        if (advances.length > 0) {
          csv += '\n\nรายงานเบิกล่วงหน้า\n';
          const advRows: (string | number)[][] = [];
          for (const a of advances) {
            advRows.push([a.user_id, fmtDate(a.date), fmtMoney(a.amount), a.status]);
          }
          csv += buildCSV(['รหัสพนักงาน', 'วันที่', 'จำนวน (฿)', 'สถานะ'], advRows);
        }
        if (loans.length > 0) {
          csv += '\n\nรายงานสินเชื่อ\n';
          const loanRows: (string | number)[][] = [];
          for (const l of loans) {
            loanRows.push([l.user_id, fmtMoney(l.principal), `${l.interest_rate}%`, l.installment_count, l.status]);
          }
          csv += buildCSV(['รหัสพนักงาน', 'เงินต้น (฿)', 'ดอกเบี้ย', 'จำนวนงวด', 'สถานะ'], loanRows);
        }
        downloadCSV(`รายงานเงินเดือน_${bangkokToday()}.csv`, csv);
        const salaryRows: (string | number)[][] = [];
        for (const s of salaries) {
          salaryRows.push([
            s.employee_name ?? '—',
            s.employee_position ?? '',
            fmtDate(s.period_start),
            fmtDate(s.period_end),
            SALARY_STATUS_LABEL[s.status] ?? s.status,
            fmtMoney(s.base_salary),
            fmtMoney(s.ot_pay),
            fmtMoney(s.advance_deduction),
            fmtMoney(s.loan_deduction),
            fmtMoney(s.net_pay),
          ]);
        }
        downloadExcel(`รายงานเงินเดือน_${bangkokToday()}.xlsx`, ['พนักงาน', 'ตำแหน่ง', 'ตั้งแต่', 'ถึง', 'สถานะ', 'เงินเดือนพื้นฐาน (฿)', 'OT (฿)', 'หักเบิกล่วงหน้า (฿)', 'หักเงินกู้ (฿)', 'เงินได้สุทธิ (฿)'], salaryRows);

      } else if (key === 'movements') {
        let mq = supabase.from('stock_movements').select('*, product:products(name, sku)').order('created_at', { ascending: false });
        if (activeBranch) mq = mq.eq('branch_id', activeBranch.id);
        if (dates.start) mq = mq.gte('created_at', dates.start);
        if (dates.end) mq = mq.lte('created_at', dates.end);
        const movements = await fetchAllRows(mq);

        const rows: (string | number)[][] = [];
        for (const m of movements) {
          const prod = m.product as { name: string; sku: string | null } | null;
          rows.push([
            fmtDate(m.created_at),
            prod?.name ?? '—',
            prod?.sku ?? '',
            branchName(m.branch_id),
            MOVEMENT_LABEL[m.movement_type] ?? m.movement_type,
            Number(m.quantity),
            fmtMoney(m.unit_cost),
            m.reason ?? '',
          ]);
          rowCount++;
        }
        csv = buildCSV(['วันที่', 'สินค้า', 'SKU', 'สาขา', 'ประเภท', 'จำนวน', 'ต้นทุน/หน่วย (฿)', 'เหตุผล'], rows);
        downloadCSV(`รายงานเคลื่อนไหวสต็อก_${bangkokToday()}.csv`, csv);
        downloadExcel(`รายงานเคลื่อนไหวสต็อก_${bangkokToday()}.xlsx`, ['วันที่', 'สินค้า', 'SKU', 'สาขา', 'ประเภท', 'จำนวน', 'ต้นทุน/หน่วย (฿)', 'เหตุผล'], rows);

      } else if (key === 'customers') {
        let cq = supabase.from('online_customers').select('*').order('created_at', { ascending: false });
        if (activeBranch) cq = cq.eq('branch_id', activeBranch.id);
        const customers = await fetchAllRows(cq);

        const rows: (string | number)[][] = [];
        for (const c of customers) {
          rows.push([
            c.name ?? '',
            c.phone ?? '',
            c.email ?? '',
            PLATFORM_LABEL[c.platform] ?? c.platform ?? '',
            c.platform_username ?? '',
            branchName(c.branch_id),
            c.address ?? '',
            c.notes ?? '',
            fmtDate(c.created_at),
          ]);
          rowCount++;
        }
        csv = buildCSV(['ชื่อ', 'เบอร์โทร', 'อีเมล', 'แพลตฟอร์ม', 'ชื่อผู้ใช้แพลตฟอร์ม', 'สาขา', 'ที่อยู่', 'หมายเหตุ', 'วันที่สมัคร'], rows);
        downloadCSV(`รายงานลูกค้า_${bangkokToday()}.csv`, csv);
        downloadExcel(`รายงานลูกค้า_${bangkokToday()}.xlsx`, ['ชื่อ', 'เบอร์โทร', 'อีเมล', 'แพลตฟอร์ม', 'ชื่อผู้ใช้แพลตฟอร์ม', 'สาขา', 'ที่อยู่', 'หมายเหตุ', 'วันที่สมัคร'], rows);

      } else if (key === 'online') {
        let oq = supabase.from('online_orders').select('*').order('created_at', { ascending: false });
        if (activeBranch) oq = oq.eq('branch_id', activeBranch.id);
        if (dates.start) oq = oq.gte('created_at', dates.start);
        if (dates.end) oq = oq.lte('created_at', dates.end);
        const orders = await fetchAllRows(oq);

        const rows: (string | number)[][] = [];
        for (const o of orders) {
          rows.push([
            o.order_number ?? '',
            PLATFORM_LABEL[o.platform] ?? o.platform,
            branchName(o.branch_id),
            o.status,
            fmtMoney(o.subtotal),
            fmtMoney(o.discount),
            fmtMoney(o.shipping_cost),
            fmtMoney(o.platform_fee),
            fmtMoney(o.total_amount),
            fmtMoney(o.net_profit),
            o.tracking_number ?? '',
            fmtDate(o.created_at),
          ]);
          rowCount++;
        }
        csv = buildCSV(['เลขออเดอร์', 'แพลตฟอร์ม', 'สาขา', 'สถานะ', 'ยอดสินค้า (฿)', 'ส่วนลด (฿)', 'ค่าส่ง (฿)', 'ค่าธรรมเนียม (฿)', 'ยอดรวม (฿)', 'กำไรสุทธิ (฿)', 'เลขพัสดุ', 'วันที่'], rows);
        downloadCSV(`รายงานออเดอร์ออนไลน์_${bangkokToday()}.csv`, csv);
        downloadExcel(`รายงานออเดอร์ออนไลน์_${bangkokToday()}.xlsx`, ['เลขออเดอร์', 'แพลตฟอร์ม', 'สาขา', 'สถานะ', 'ยอดสินค้า (฿)', 'ส่วนลด (฿)', 'ค่าส่ง (฿)', 'ค่าธรรมเนียม (฿)', 'ยอดรวม (฿)', 'กำไรสุทธิ (฿)', 'เลขพัสดุ', 'วันที่'], rows);
      }

      setResults({ ...results, [key]: rowCount });
    } catch {
      setResults({ ...results, [key]: -1 });
    }
    setExporting(null);
  };

  const exportAll = async () => {
    setExporting('all');
    for (const rep of REPORTS) {
      await doExport(rep.key);
    }
    setExporting(null);
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardBody>
          <div className="mb-4">
            <h3 className="font-display text-lg text-primary-900 mb-1">ศูนย์ส่งออกรายงาน</h3>
            <p className="text-sm text-surface-400">ดาวน์โหลดรายงานเป็น CSV และ Excel (.xlsx) พร้อมหัวตารางภาษาไทย</p>
          </div>

          <div className="mb-4 space-y-3">
            <div>
              <label className="label-mono">ช่วงเวลา</label>
              <div className="mt-1 flex flex-wrap gap-2">
                {(Object.keys(RANGE_LABELS) as DateRange[]).map((r) => (
                  <button
                    key={r}
                    onClick={() => setRange(r)}
                    className={`rounded-pill px-3 py-1.5 text-xs font-medium transition ${range === r ? 'bg-primary-900 text-primary-50' : 'bg-surface-100 text-surface-600 hover:bg-surface-200'}`}
                  >
                    {RANGE_LABELS[r]}
                  </button>
                ))}
              </div>
            </div>
            {range === 'custom' && (
              <div className="flex gap-3">
                <div>
                  <label className="text-xs text-surface-400">จาก</label>
                  <input type="date" value={customStart} onChange={(e) => setCustomStart(e.target.value)} className="input-field text-sm" />
                </div>
                <div>
                  <label className="text-xs text-surface-400">ถึง</label>
                  <input type="date" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} className="input-field text-sm" />
                </div>
              </div>
            )}
          </div>

          <div className="mb-4 flex justify-end">
            <Button onClick={exportAll} loading={exporting === 'all'} leftIcon={<Download className="h-4 w-4" />}>ส่งออกรายงานทั้งหมด</Button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {REPORTS.map((rep) => {
              const Icon = rep.icon;
              return (
                <button
                  key={rep.key}
                  onClick={() => doExport(rep.key)}
                  disabled={exporting === rep.key || exporting === 'all'}
                  className="flex items-start gap-3 rounded-card border border-surface-200 p-4 text-left transition hover:border-primary-300 hover:bg-surface-soft disabled:opacity-50"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-pill bg-primary-50 text-primary-700">
                    {exporting === rep.key ? <Loader2 className="h-5 w-5 animate-spin" /> : <Icon className="h-5 w-5" />}
                  </span>
                  <div className="flex-1">
                    <p className="text-sm font-medium text-primary-900">{rep.label}</p>
                    <p className="text-xs text-surface-400">{rep.desc}</p>
                    {results[rep.key] !== undefined && (
                      <Badge tone={results[rep.key] >= 0 ? 'success' : 'error'}>
                        {results[rep.key] >= 0 ? `${results[rep.key]} แถว` : 'ไม่สำเร็จ'}
                      </Badge>
                    )}
                  </div>
                  <FileSpreadsheet className="h-4 w-4 text-surface-300" />
                </button>
              );
            })}
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
