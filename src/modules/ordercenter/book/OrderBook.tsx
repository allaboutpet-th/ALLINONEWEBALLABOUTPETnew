import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Plus, FileUp, Loader2, TriangleAlert } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { bangkokToday } from '@/lib/timezone';
import { useOptionList } from '@/hooks/useOptionList';
import { MonthSheet } from './MonthSheet';
import { RecordSheet, type SheetCfg } from './RecordSheet';
import { monthName } from './model';
import { useMonthTabs } from './months';
import CONTACTS from './contacts.json';

type Status = { kind: 'idle' | 'saving' | 'saved' | 'error'; text?: string };
const FIRST = '2026-01'; // ม.ค 2569, the first month of the file
const LS = 'aap:orderbook-tab';

/**
 * The order workbook ("1_สรุปออเดอร์-บันทึกเคสปัญหาออนไลน์") inside the web: sheet tabs along the bottom like Excel,
 * a tab per month up to next month, then the record tabs. Type straight into the cells; each one saves on its own.
 */
export function OrderBook() {
  const { access, user, activeBranch } = useAuth();
  const canEdit = access.order_center === 'full';
  const today = bangkokToday();
  const { months, next, addNext } = useMonthTabs(FIRST, today, 'oc_daily_order_logs', 'log_date', 'aap:orderbook-months');
  const { options: platforms } = useOptionList('platforms');
  const { options: carriers } = useOptionList('carriers');
  const { options: actions } = useOptionList('action_options');
  const { options: claimStatus } = useOptionList('claim_status_options');

  const tabs = useMemo(() => [
    ...months.map((m) => ({ key: m, label: monthName(m) })),
    { key: 'cases', label: 'บันทึกเคสประจำเดือน' },
    { key: 'damage', label: 'บันทึกบัญชีค่าเสียหายคลัง' },
    { key: 'packing', label: 'ติดตามผลการแพ็คกระป๋อง' },
    { key: 'contacts', label: 'ช่องทางการติดต่อพบปัญหาสินค้า' },
  ], [months]);
  const [tab, setTab] = useState(() => { try { const t = localStorage.getItem(LS); if (t) return t; } catch { /* private mode */ } return today.slice(0, 7); });
  const active = tabs.some((t) => t.key === tab) ? tab : today.slice(0, 7);
  useEffect(() => { try { localStorage.setItem(LS, active); } catch { /* private mode */ } }, [active]);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const onStatus = useCallback((s: Status) => setStatus(s), []);

  const cfgs: Record<string, SheetCfg> = {
    cases: {
      table: 'oc_problem_cases', title: 'แบบฟอร์มบันทึกเคสปัญหาออนไลน์', dateKey: 'case_date', legend: true,
      cols: [
        { key: 'request_type_color', label: 'สี', w: 80, type: 'color' },
        { key: 'case_date', label: 'วันที่', w: 130, type: 'date' },
        { key: 'platform', label: 'แฟลตฟอร์ม', w: 90, options: platforms },
        { key: 'store_name', label: 'ร้านค้า', w: 120 },
        { key: 'carrier', label: 'ขนส่ง', w: 90, options: carriers },
        { key: 'order_number', label: 'รหัสออเดอร์', w: 160 },
        { key: 'request_type', label: 'ประเภทคำขอ', w: 200, type: 'long' },
        { key: 'product_name', label: 'สินค้า', w: 260, type: 'long' },
        { key: 'quantity', label: 'จำนวน', w: 60, type: 'number' },
        { key: 'case_detail', label: 'รายละเอียดเคส', w: 220, type: 'long' },
        { key: 'damage_amount', label: 'ค่าเสียหาย', w: 90, type: 'number' },
        { key: 'action_taken', label: 'การดำเนินการ', w: 160, options: actions },
        { key: 'product_condition', label: 'ตรวจสอบสภาพสินค้า', w: 140, type: 'long' },
        { key: 'claim_evidence', label: 'หลักฐานการเคลม', w: 140, type: 'long' },
        { key: 'claim_info_status', label: 'ข้อมูลการเคลม ครบ/ไม่ครบ', w: 110 },
        { key: 'claim_status', label: 'สถานะการเคลม', w: 150, options: claimStatus },
        { key: 'case_status', label: 'สถานะเคส', w: 200, type: 'long' },
        { key: 'return_address', label: 'ที่อยู่ส่งกลับ', w: 260, type: 'long' },
      ],
    },
    damage: {
      table: 'oc_warehouse_damages', title: 'บันทึกบัญชีค่าเสียหายคลัง', dateKey: 'damage_date',
      cols: [
        { key: 'damage_date', label: 'วันที่', w: 130, type: 'date' },
        { key: 'case_code', label: 'รายการเคสความเสียหาย', w: 160 },
        { key: 'product_detail', label: 'สินค้า', w: 320, type: 'long' },
        { key: 'problem_description', label: 'ปัญหาที่เกิด', w: 220, type: 'long' },
        { key: 'damage_amount', label: 'ค่าเสียหายที่ทางคลังรับผิดชอบ', w: 120, type: 'number' },
        { key: 'payment_status', label: 'สถานะ', w: 120, options: ['จ่ายแล้ว', 'ยังไม่ได้จ่าย'] },
      ],
    },
    packing: {
      table: 'oc_packing_results', title: 'บันทึกตามผลการแพ็คกระป๋อง', dateKey: 'order_date',
      cols: [
        { key: 'order_date', label: 'ออเดอร์วันที่', w: 130, type: 'date' },
        { key: 'order_number', label: 'รายการ', w: 160 },
        { key: 'product_detail', label: 'สินค้า', w: 340, type: 'long' },
        { key: 'quantity', label: 'จำนวน', w: 60, type: 'number' },
        { key: 'store_name', label: 'ร้าน', w: 100 },
        { key: 'status', label: 'สถานะ', w: 110, options: ['รอคำตอบ', 'ตอบแล้ว', 'ไม่ตอบ'] },
      ],
    },
  };

  // ---- one-time import of the Excel file (ม.ค – 12 ธ.ค 2569) ----
  const [needImport, setNeedImport] = useState(false);
  const [importing, setImporting] = useState('');
  useEffect(() => {
    if (!canEdit) return;
    void supabase.from('oc_daily_order_logs').select('id', { count: 'exact', head: true }).gte('log_date', '2026-01-01').lte('log_date', '2026-12-12')
      .then(({ count }) => setNeedImport((count ?? 0) < 300));
  }, [canEdit]);
  const runImport = async () => {
    if (!window.confirm('นำข้อมูลจากไฟล์ Excel (1 ม.ค. – 12 ธ.ค. 2569) เข้าเว็บ?\nวันที่มีในไฟล์จะถูกเขียนทับด้วยข้อมูลจากไฟล์ ส่วนเคส/ค่าเสียหาย/แพ็คกระป๋อง จะเพิ่มเฉพาะแถวที่ยังไม่มี')) return;
    try {
      setImporting('กำลังโหลดไฟล์…');
      const seed = (await import('./seed2569.json')).default as unknown as {
        days: { date: string; total: number; sections: unknown[]; carriers: unknown[]; printChecks: unknown[] }[];
        cases: Record<string, string | number>[]; damages: Record<string, string | number>[]; packing: Record<string, string | number>[];
      };
      const own = { branch_id: activeBranch?.id ?? null, created_by: user?.id ?? null };
      const { data: have, error: e0 } = await supabase.from('oc_daily_order_logs').select('id, log_date').gte('log_date', '2026-01-01').lte('log_date', '2026-12-31');
      if (e0) throw e0;
      const byDate = new Map((have ?? []).map((r) => [r.log_date as string, r.id as string]));
      const rows = seed.days.map((d) => ({ log_date: d.date, title: 'ศูนย์คัดแยกออเดอร์', total_orders: d.total, platform_data: { sections: d.sections, auto: false }, carrier_list: d.carriers, print_checks: d.printChecks }));
      let n = 0;
      for (const r of rows.filter((x) => byDate.has(x.log_date))) {
        const { error } = await supabase.from('oc_daily_order_logs').update({ ...r, updated_at: new Date().toISOString() }).eq('id', byDate.get(r.log_date)!);
        if (error) throw error;
        setImporting(`ออเดอร์รายวัน ${++n}/${rows.length}`);
      }
      const fresh = rows.filter((x) => !byDate.has(x.log_date));
      for (let i = 0; i < fresh.length; i += 40) {
        const { error } = await supabase.from('oc_daily_order_logs').insert(fresh.slice(i, i + 40).map((r) => ({ ...r, ...own })));
        if (error) throw error;
        n += Math.min(40, fresh.length - i);
        setImporting(`ออเดอร์รายวัน ${n}/${rows.length}`);
      }
      const addNew = async (table: string, list: Record<string, string | number>[], key: (r: Record<string, unknown>) => string, label: string) => {
        const { data, error } = await supabase.from(table).select('*');
        if (error) throw error;
        const seen = new Set((data ?? []).map((r) => key(r as Record<string, unknown>)));
        const add = list.filter((r) => !seen.has(key(r)));
        for (let i = 0; i < add.length; i += 50) {
          const { error: e } = await supabase.from(table).insert(add.slice(i, i + 50).map((r) => ({ ...r, ...own })));
          if (e) throw e;
          setImporting(`${label} ${Math.min(i + 50, add.length)}/${add.length}`);
        }
      };
      const k = (...f: string[]) => (r: Record<string, unknown>) => f.map((x) => String(r[x] ?? '').trim()).join('|');
      await addNew('oc_problem_cases', seed.cases, k('case_date', 'order_number', 'product_name'), 'เคส');
      await addNew('oc_warehouse_damages', seed.damages, k('damage_date', 'case_code', 'product_detail'), 'ค่าเสียหายคลัง');
      await addNew('oc_packing_results', seed.packing, k('order_date', 'order_number', 'product_detail'), 'แพ็คกระป๋อง');
      setNeedImport(false);
      setStatus({ kind: 'saved', text: 'นำเข้าข้อมูลจากไฟล์ครบแล้ว' });
      setTab(today.slice(0, 7));
      window.location.reload();
    } catch (e) {
      const m = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
      setStatus({ kind: 'error', text: `นำเข้าไม่สำเร็จ: ${m}${/case_status|policy|row-level/i.test(m) ? ' — ให้แอดมินรัน SQL 20261212170000_order_book.sql ก่อน' : ''}` });
    } finally { setImporting(''); }
  };

  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => { bar.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }, [active]);
  const label = tabs.find((t) => t.key === active)?.label ?? '';

  return (
    <div className="flex h-[calc(100dvh-210px)] min-h-[480px] lg:h-[calc(100dvh-150px)] lg:min-h-[520px] flex-col overflow-hidden rounded-xl bg-white ring-1 ring-slate-300 dark:bg-slate-900 dark:ring-slate-700">
      {/* title bar like the spreadsheet's */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-300 bg-emerald-700 px-3 py-2 text-white">
        <span className="text-[15px] font-black sm:text-base">1_สรุปออเดอร์-บันทึกเคสปัญหาออนไลน์</span>
        <span className="rounded bg-white/15 px-2 py-0.5 text-sm font-bold">{label}</span>
        <span className="ml-auto flex items-center gap-1.5 text-sm">
          {status.kind === 'saving' && <><Loader2 size={14} className="animate-spin" />กำลังบันทึก…</>}
          {status.kind === 'saved' && <><Check size={14} />{status.text ?? 'บันทึกแล้ว'}</>}
          {status.kind === 'error' && <span className="flex items-center gap-1 rounded bg-red-600 px-2 py-0.5"><TriangleAlert size={14} />{status.text}</span>}
          {!canEdit && <span className="rounded bg-white/15 px-2 py-0.5">ดูอย่างเดียว</span>}
        </span>
      </div>
      {needImport && (
        <div className="flex flex-wrap items-center gap-2 border-b border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <FileUp size={16} />ยังไม่มีข้อมูลจากไฟล์ Excel ปี 2569 ในเว็บ
          <button disabled={!!importing} onClick={() => void runImport()} className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-md bg-amber-600 px-3 font-bold text-white disabled:opacity-70">
            {importing ? <><Loader2 size={14} className="animate-spin" />{importing}</> : 'นำเข้าข้อมูล 1 ม.ค. – 12 ธ.ค. 2569'}
          </button>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-auto p-2 sm:p-3">
        {/^\d{4}-\d{2}$/.test(active) && <MonthSheet key={active} ym={active} canEdit={canEdit} onStatus={onStatus} />}
        {cfgs[active] && <RecordSheet key={active} cfg={cfgs[active]} canEdit={canEdit} onStatus={onStatus} />}
        {active === 'contacts' && (
          <table className="ob-grid max-w-4xl">
            <tbody>
              {(CONTACTS as string[][]).map(([a, b], i) => (
                <tr key={i}>
                  <td className="w-48 align-top font-bold" style={{ background: a ? '#FFEAFD' : undefined }}>{a}</td>
                  <td className="!whitespace-pre-wrap">{b}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* sheet tabs along the bottom, like Excel */}
      <div className="flex items-stretch border-t border-slate-300 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
        <button aria-label="แท็บก่อนหน้า" onClick={() => bar.current?.scrollBy({ left: -240, behavior: 'smooth' })} className="px-1.5 text-slate-500 hover:text-slate-900"><ChevronLeft size={18} /></button>
        <div ref={bar} role="tablist" aria-label="แท็บชีต" className="flex min-w-0 flex-1 overflow-x-auto [scrollbar-width:none]">
          {tabs.map((t) => {
            const on = t.key === active, isNow = t.key === today.slice(0, 7);
            return (
              <button key={t.key} role="tab" aria-selected={on} onClick={() => setTab(t.key)}
                className={`relative shrink-0 border-r border-slate-300 px-3.5 py-2 text-sm font-semibold dark:border-slate-700 ${on ? 'bg-white text-emerald-700 shadow-[inset_0_-3px_0_#047857] dark:bg-slate-900 dark:text-emerald-400' : 'text-slate-600 hover:bg-white/60 dark:text-slate-300'}`}>
                {t.label}{isNow && <span className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-emerald-500 align-middle" />}
              </button>
            );
          })}
          {canEdit && (
            <button title="เพิ่มชีตเดือนถัดไป" aria-label="เพิ่มชีตเดือนถัดไป" onClick={() => { if (window.confirm(`เพิ่มชีต ${monthName(next)}?`)) { addNext(); setTab(next); } }}
              className="flex shrink-0 items-center gap-1 px-3 text-sm font-semibold text-slate-500 hover:bg-white/60 hover:text-emerald-700"><Plus size={16} /><span className="hidden sm:inline">เดือนใหม่</span></button>
          )}
        </div>
        <button aria-label="แท็บถัดไป" onClick={() => bar.current?.scrollBy({ left: 240, behavior: 'smooth' })} className="px-1.5 text-slate-500 hover:text-slate-900"><ChevronRight size={18} /></button>
      </div>
    </div>
  );
}
