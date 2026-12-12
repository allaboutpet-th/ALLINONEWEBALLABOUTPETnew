import { useState } from 'react';
import { Download, Loader2, X } from 'lucide-react';
import { utils, writeFile } from 'xlsx';
import { supabase } from '@/lib/supabase';
import { bangkokToday } from '@/lib/timezone';
import { useStock } from '../parts';
import { parseReason } from './reason';
import { RETURN_IN, RETURN_OUT, type Mode } from './scanDb';

interface Row { created_at: string; created_by: string | null; product_id: string; branch_id: string; quantity: number; unit_price: number | null; total_amount: number | null; reason: string | null; movement_type: string }
const monthStart = (d: string) => `${d.slice(0, 8)}01`;
const monthEnd = (d: string) => { const [y, m] = d.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };

/** Download the scan history of a day / month / any range as an Excel report. */
export function HistoryReport({ mode, branch, onClose }: { mode: Mode; branch: string; onClose: () => void }) {
  const { items, branchName } = useStock();
  const today = bangkokToday();
  const [from, setFrom] = useState(today), [to, setTo] = useState(today);
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const set = (a: string, b: string) => { setFrom(a); setTo(b); };
  const yest = () => { const d = new Date(`${today}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };
  const lastMonth = () => { const d = new Date(`${monthStart(today)}T00:00:00Z`); d.setUTCDate(0); return d.toISOString().slice(0, 10); };

  const run = async () => {
    setBusy(true); setMsg('');
    try {
      const page = (k: number, count?: 'exact') => {
        let q = supabase.from('stock_movements').select('created_at, created_by, product_id, branch_id, quantity, unit_price, total_amount, reason, movement_type', count ? { count } : undefined)
          .or(mode === 'out' ? `movement_type.eq.withdraw,and(movement_type.eq.adjust,reason.like.${RETURN_OUT}*)` : `movement_type.eq.receive,and(movement_type.eq.adjust,reason.like.${RETURN_IN}*)`)
          .gte('created_at', `${from}T00:00:00+07:00`).lte('created_at', `${to}T23:59:59.999+07:00`);
        if (!all) q = q.eq('branch_id', branch);
        return q.order('created_at').range(k, k + 999);
      };
      const first = await page(0, 'exact');
      if (first.error) throw new Error(first.error.message);
      const total = first.count ?? 0;
      const rest = await Promise.all(Array.from({ length: Math.max(0, Math.ceil(total / 1000) - 1) }, async (_, k) => { const r = await page((k + 1) * 1000); if (r.error) throw new Error(r.error.message); return r.data ?? []; }));
      const data = [...(first.data ?? []), ...rest.flat()] as Row[];
      if (!data.length) { setMsg('ไม่มีรายการในช่วงนี้'); return; }
      const ids = [...new Set(data.map((m) => m.created_by).filter((x): x is string => !!x))];
      const names: Record<string, string> = {};
      for (let k = 0; k < ids.length; k += 100) {
        const { data: ps } = await supabase.from('profiles').select('id, full_name, nickname').in('id', ids.slice(k, k + 100));
        for (const p of (ps ?? []) as { id: string; full_name: string | null; nickname: string | null }[]) names[p.id] = p.nickname || p.full_name || '';
      }
      const byId = new Map(items.map((i) => [i.id, i]));
      const fmt = (d: string) => new Date(d).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
      const rows = data.map((m) => {
        const p = parseReason(m.reason), i = byId.get(m.product_id);
        return {
          'วันที่-เวลา': fmt(m.created_at), 'สาขา': branchName(m.branch_id), 'SKU': i?.sku || i?.barcode || '', 'บาร์โค้ด': i?.barcode ?? '', 'สินค้า': i?.name ?? '', 'บริษัท': i?.brand ?? '',
          'ช่องทาง': p.ch, 'ล็อต': p.lot, 'จำนวน': p.back ? m.quantity : m.quantity, 'ราคา/ชิ้น': m.unit_price ?? '', 'รวมเงิน': m.total_amount ?? '',
          'ผู้ยิง': p.who || (m.created_by ? names[m.created_by] ?? '' : ''), 'เคาน์เตอร์': p.counter,
          'สถานะ': p.back ? 'คืนจากยกเลิก' : p.cancelled ? `ยกเลิกโดย ${p.cancelledBy || '-'}` : 'ปกติ',
        };
      });
      const ws = utils.json_to_sheet(rows); ws['!cols'] = [18, 14, 16, 16, 40, 20, 14, 8, 8, 10, 10, 12, 12, 22].map((wch) => ({ wch }));
      const wb = utils.book_new(); utils.book_append_sheet(wb, ws, mode === 'out' ? 'เบิกออก' : 'รับเข้า');
      writeFile(wb, `ประวัติ${mode === 'out' ? 'เบิกออก' : 'รับเข้า'}_${all ? 'ทุกสาขา' : branchName(branch)}_${from}${to !== from ? `_ถึง_${to}` : ''}.xlsx`);
      setMsg(`ดาวน์โหลดแล้ว ${rows.length.toLocaleString()} รายการ`);
    } catch (e) { setMsg(e instanceof Error ? e.message : 'ดาวน์โหลดไม่สำเร็จ'); } finally { setBusy(false); }
  };

  const chip = 'h-8 rounded-lg bg-[var(--bg)] px-2.5 text-xs font-bold text-[var(--ink-2)] ring-1 ring-inset ring-[var(--line)] hover:text-[var(--ink)]';
  return (
    <div className="space-y-2.5 border-b border-[var(--line)] bg-[var(--bg)]/50 px-4 py-3">
      <div className="flex items-center justify-between"><p className="text-sm font-bold text-[var(--ink)]">ดาวน์โหลดรายงานประวัติ{mode === 'out' ? 'เบิกออก' : 'รับเข้า'} (Excel)</p><button onClick={onClose} aria-label="ปิด" className="text-[var(--ink-3)]"><X size={16} /></button></div>
      <div className="flex flex-wrap gap-1.5">
        <button className={chip} onClick={() => set(today, today)}>วันนี้</button>
        <button className={chip} onClick={() => set(yest(), yest())}>เมื่อวาน</button>
        <button className={chip} onClick={() => set(monthStart(today), today)}>เดือนนี้</button>
        <button className={chip} onClick={() => { const e = lastMonth(); set(monthStart(e), e); }}>เดือนที่แล้ว</button>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm text-[var(--ink-2)]">
        จาก <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="h-9 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2" />
        ถึง <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="h-9 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2" />
        <button className={chip} onClick={() => set(monthStart(from), monthEnd(from))}>ทั้งเดือนที่เลือก</button>
      </div>
      <label className="flex items-center gap-2 text-sm text-[var(--ink-2)]"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> รวมทุกสาขา (ไม่ติ๊ก = เฉพาะ {branchName(branch)})</label>
      <div className="flex items-center gap-3">
        <button onClick={run} disabled={busy || !from || !to} className="inline-flex h-10 items-center gap-2 rounded-xl bg-[var(--brand)] px-4 text-sm font-bold text-white disabled:opacity-60">
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />} ดาวน์โหลด
        </button>
        {msg && <span className="text-sm text-[var(--ink-2)]">{msg}</span>}
      </div>
    </div>
  );
}
