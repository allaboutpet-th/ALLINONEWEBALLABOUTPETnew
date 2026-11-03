import { useState, useEffect, useCallback, useRef } from 'react';
import { motion } from 'framer-motion';
import { CountUp } from '@/modules/dashboard/exec';
import { bangkokToday } from '@/lib/timezone';
import { Plus, X, Save, Check, Sheet, RefreshCw, ExternalLink, ChevronLeft, ChevronRight, CalendarDays } from 'lucide-react';
import { loadSheetMonth, monthTab, ORDER_SHEET_URL } from '../sheetImport';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import type { DailyOrderLog, PlatformSection, CarrierEntry, PrintCheck } from '../types';

const PLATFORM_BORDER_HEX: Record<string, string> = {
  'bg-orange-500': '#F97316',
  'bg-teal-500': '#14B8A6',
  'bg-slate-800': '#1E293B',
  'bg-green-500': '#22C55E',
};

const PLATFORM_SECTIONS: PlatformSection[] = [
  {
    name: 'Shopee', color: 'bg-orange-500',
    tables: [
      {
        name: 'Pick Up (09.00-13.00)',
        data: {
          carriers: ['SPX Express', 'J&T Express', 'Flash Express', 'Express Delivery (SHP Food) 09.00-12.00น.', 'Express Delivery (SPX) 09.00-12.00น.'],
          stores: [
            { id: 's1', name: 'Super', counts: [0, 0, 0, 0, 0] },
            { id: 's2', name: 'Smart', counts: [0, 0, 0, 0, 0] },
            { id: 's3', name: 'Best', counts: [0, 0, 0, 0, 0] },
            { id: 's4', name: 'Mong', counts: [0, 0, 0, 0, 0] },
            { id: 's5', name: '236', counts: [0, 0, 0, 0, 0] },
            { id: 's6', name: 'Doggie', counts: [0, 0, 0, 0, 0] },
            { id: 's7', name: 'Good_health', counts: [0, 0, 0, 0, 0] },
            { id: 's8', name: 'Long_doo_pet', counts: [0, 0, 0, 0, 0] },
            { id: 's9', name: 'Zoo_world', counts: [0, 0, 0, 0, 0] },
            { id: 's10', name: 'Pantang shopee', counts: [0, 0, 0, 0, 0] },
          ],
        },
      },
      {
        name: 'Drop Off / ส่งด่วน ตัดรอบ 16.50น.',
        data: {
          carriers: ['SPX Express', 'J&T Express', 'Flash Express', 'Express Delivery (SHP Food) 13.00-16.50น.'],
          stores: [
            { id: 's1', name: 'Super', counts: [0, 0, 0, 0] },
            { id: 's2', name: 'Smart', counts: [0, 0, 0, 0] },
            { id: 's3', name: 'Best', counts: [0, 0, 0, 0] },
            { id: 's4', name: 'Mong', counts: [0, 0, 0, 0] },
            { id: 's5', name: '236', counts: [0, 0, 0, 0] },
            { id: 's6', name: 'Doggie', counts: [0, 0, 0, 0] },
            { id: 's7', name: 'Good_health', counts: [0, 0, 0, 0] },
            { id: 's8', name: 'Long_doo_pet', counts: [0, 0, 0, 0] },
            { id: 's9', name: 'Zoo_world', counts: [0, 0, 0, 0] },
            { id: 's10', name: 'Pantang shopee', counts: [0, 0, 0, 0] },
          ],
        },
      },
    ],
  },
  {
    name: 'Lazada', color: 'bg-teal-500',
    tables: [{
      name: 'ขนส่ง',
      data: {
        carriers: ['LEX Express', 'Flash Express', 'คุณมุก LEX', 'คุณมุก Flash'],
        stores: [
          { id: 's1', name: 'Smart048', counts: [0, 0, 0, 0] },
          { id: 's2', name: 'Little pet house', counts: [0, 0, 0, 0] },
          { id: 's3', name: 'Small Paws', counts: [0, 0, 0, 0] },
          { id: 's4', name: 'Pantang Lazada', counts: [0, 0, 0, 0] },
        ],
      },
    }],
  },
  {
    name: 'Tiktok', color: 'bg-slate-800',
    tables: [
      {
        name: 'Pick Up',
        data: {
          carriers: ['J&T Express', 'Flash Express', 'ไปรษณีย์', 'คุณมุก J&T'],
          stores: [
            { id: 's1', name: 'AllaboutPet TT', counts: [0, 0, 0, 0] },
            { id: 's2', name: 'Pantang TT', counts: [0, 0, 0, 0] },
          ],
        },
      },
      {
        name: 'Drop Off',
        data: {
          carriers: ['J&T Express', 'Flash Express', 'Best Express', 'คุณมุก J&T'],
          stores: [
            { id: 's1', name: 'Nami Pet TT', counts: [0, 0, 0, 0] },
          ],
        },
      },
    ],
  },
  {
    name: 'Line OA', color: 'bg-green-500',
    tables: [{
      name: 'Flash Express (Pick Up)',
      data: {
        carriers: ['Flash Express'],
        stores: [
          { id: 's1', name: 'Allabou Line OA', counts: [0] },
          { id: 's2', name: 'งานซ่อม all', counts: [0] },
          { id: 's3', name: 'งานซ่อม buddy', counts: [0] },
        ],
      },
    }],
  },
];

const DEFAULT_CARRIERS: CarrierEntry[] = [
  { id: 'c1', name: 'ส่งด่วน เช้า', count: 0, picked_up: false },
  { id: 'c2', name: 'ส่งด่วน บ่าย', count: 0, picked_up: false },
  { id: 'c3', name: 'J&T Express (Drop Off)', count: 0, picked_up: false },
  { id: 'c4', name: 'LEX Express (Pick Up)', count: 0, picked_up: false },
  { id: 'c5', name: 'Flash Express (Pick Up)', count: 0, picked_up: false },
  { id: 'c6', name: 'SPX Express (Pick Up)', count: 0, picked_up: false },
];

const DEFAULT_PRINT_CHECKS: PrintCheck[] = [
  { id: 'p1', label: 'ปริ้นออเดอร์ รอบเช้า', timestamp: '', done: false, responsible: '' },
  { id: 'p2', label: 'เวลาตรวจนับออเดอร์', timestamp: '', done: false, responsible: '' },
  { id: 'p3', label: 'ปริ้นออเดอร์ รอบ 11.00 น.', timestamp: '', done: false, responsible: '' },
  { id: 'p4', label: 'ปริ้นออเดอร์ รอบบ่าย', timestamp: '', done: false, responsible: '' },
];

function deepClone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v));
}

function computeTotal(sections: PlatformSection[]): number {
  let total = 0;
  for (const section of sections) {
    for (const table of section.tables) {
      for (const store of table.data.stores) {
        total += store.counts.reduce((s, c) => s + (c || 0), 0);
      }
    }
  }
  return total;
}

const shiftDay = (ymd: string, n: number) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
/** Monday-start week containing ymd. */
const weekOf = (ymd: string) => { const dow0 = (new Date(`${ymd}T12:00:00Z`).getUTCDay() + 6) % 7; return Array.from({ length: 7 }, (_, i) => shiftDay(ymd, i - dow0)); };
const fmt = (ymd: string, o: Intl.DateTimeFormatOptions) => new Date(`${ymd}T12:00:00+07:00`).toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', ...o });
const thLong = (ymd: string) => fmt(ymd, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const thShort = (ymd: string) => fmt(ymd, { day: 'numeric', month: 'short' });
const dow = (ymd: string) => fmt(ymd, { weekday: 'short' });

export function DailyOrdersTab() {
  const today = bangkokToday();
  const { activeBranch, user } = useAuth();
  const [title, setTitle] = useState('ศูนย์คัดแยกออเดอร์');
  const [date, setDate] = useState(bangkokToday());
  const [sections, setSections] = useState<PlatformSection[]>(deepClone(PLATFORM_SECTIONS));
  const [carriers, setCarriers] = useState<CarrierEntry[]>(deepClone(DEFAULT_CARRIERS));
  const [printChecks, setPrintChecks] = useState<PrintCheck[]>(deepClone(DEFAULT_PRINT_CHECKS));
  const [history, setHistory] = useState<DailyOrderLog[]>([]);
  const [saving, setSaving] = useState(false);
  const [loadedLog, setLoadedLog] = useState<string | null>(null);
  const [sheetBusy, setSheetBusy] = useState<'' | 'day' | 'month'>('');
  const [sheetMsg, setSheetMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const loadHistory = useCallback(async () => {
    const { data } = await supabase.from('oc_daily_order_logs').select('*').order('log_date', { ascending: false });
    setHistory((data as DailyOrderLog[]) ?? []);
  }, []);

  useEffect(() => { void loadHistory(); }, [loadHistory]);

  const totalOrders = computeTotal(sections);

  const updateStoreCount = (secIdx: number, tblIdx: number, storeId: string, colIdx: number, value: number) => {
    setSections((prev) => prev.map((sec, si) => {
      if (si !== secIdx) return sec;
      return {
        ...sec,
        tables: sec.tables.map((tbl, ti) => {
          if (ti !== tblIdx) return tbl;
          return {
            ...tbl,
            data: {
              ...tbl.data,
              stores: tbl.data.stores.map((s) => s.id === storeId
                ? { ...s, counts: s.counts.map((c, ci) => ci === colIdx ? value : c) }
                : s),
            },
          };
        }),
      };
    }));
  };

  const updateStoreName = (secIdx: number, tblIdx: number, storeId: string, name: string) => {
    setSections((prev) => prev.map((sec, si) => si !== secIdx ? sec : {
      ...sec,
      tables: sec.tables.map((tbl, ti) => ti !== tblIdx ? tbl : {
        ...tbl,
        data: { ...tbl.data, stores: tbl.data.stores.map((s) => s.id === storeId ? { ...s, name } : s) },
      }),
    }));
  };

  const updateCarrierName = (secIdx: number, tblIdx: number, colIdx: number, name: string) => {
    setSections((prev) => prev.map((sec, si) => si !== secIdx ? sec : {
      ...sec,
      tables: sec.tables.map((tbl, ti) => ti !== tblIdx ? tbl : {
        ...tbl,
        data: { ...tbl.data, carriers: tbl.data.carriers.map((c, ci) => ci === colIdx ? name : c) },
      }),
    }));
  };

  const addStore = (secIdx: number, tblIdx: number) => {
    setSections((prev) => prev.map((sec, si) => si !== secIdx ? sec : {
      ...sec,
      tables: sec.tables.map((tbl, ti) => ti !== tblIdx ? tbl : {
        ...tbl,
        data: {
          ...tbl.data,
          stores: [...tbl.data.stores, { id: `s${Date.now()}`, name: 'ร้านใหม่', counts: new Array(tbl.data.carriers.length).fill(0) }],
        },
      }),
    }));
  };

  const addCarrier = (secIdx: number, tblIdx: number) => {
    setSections((prev) => prev.map((sec, si) => si !== secIdx ? sec : {
      ...sec,
      tables: sec.tables.map((tbl, ti) => ti !== tblIdx ? tbl : {
        ...tbl,
        data: {
          carriers: [...tbl.data.carriers, 'ขนส่งใหม่'],
          stores: tbl.data.stores.map((s) => ({ ...s, counts: [...s.counts, 0] })),
        },
      }),
    }));
  };

  const removeStore = (secIdx: number, tblIdx: number, storeId: string) => {
    setSections((prev) => prev.map((sec, si) => si !== secIdx ? sec : {
      ...sec,
      tables: sec.tables.map((tbl, ti) => {
        if (ti !== tblIdx) return tbl;
        if (tbl.data.stores.length <= 1) return tbl;
        return { ...tbl, data: { ...tbl.data, stores: tbl.data.stores.filter((s) => s.id !== storeId) } };
      }),
    }));
  };

  const saveLog = async () => {
    setSaving(true);
    const payload = {
      branch_id: activeBranch?.id ?? null,
      log_date: date,
      title,
      total_orders: totalOrders,
      platform_data: { sections } as unknown as Record<string, unknown>,
      carrier_list: carriers,
      print_checks: printChecks,
      created_by: user?.id ?? null,
    };

    if (loadedLog) {
      await supabase.from('oc_daily_order_logs').update({
        ...payload,
        updated_at: new Date().toISOString(),
      }).eq('id', loadedLog);
    } else {
      const { data } = await supabase.from('oc_daily_order_logs').insert(payload).select().single();
      if (data) setLoadedLog(data.id);
    }

    setSaving(false);
    void loadHistory();
  };

  // Pull one day from the Google Sheet into the form (still needs "บันทึก" to store it).
  const importDay = async () => {
    setSheetBusy('day'); setSheetMsg(null);
    try {
      const day = (await loadSheetMonth(date)).find((d) => d.date === date);
      if (!day || day.total === 0) { setSheetMsg({ ok: false, text: `ไม่พบออเดอร์ของวันที่ ${date} ในแท็บ "${monthTab(date)}"` }); return; }
      setSections(day.sections);
      if (day.carriers.length) setCarriers(day.carriers);
      if (day.printChecks.length) setPrintChecks(day.printChecks);
      setLoadedLog(history.find((h) => h.log_date === date)?.id ?? null);
      setSheetMsg({ ok: true, text: `ดึงข้อมูลวันที่ ${date} แล้ว ${day.total} ออเดอร์ ตรวจแล้วกด "บันทึก"` });
    } catch (e) {
      setSheetMsg({ ok: false, text: e instanceof Error ? e.message : 'ดึงข้อมูลไม่สำเร็จ' });
    } finally { setSheetBusy(''); }
  };

  // Save every day of the selected month that has orders; existing days are updated, not duplicated.
  const syncMonth = async () => {
    setSheetBusy('month'); setSheetMsg(null);
    try {
      const days = (await loadSheetMonth(date)).filter((d) => d.total > 0 && d.date.slice(0, 7) === date.slice(0, 7));
      let added = 0, updated = 0;
      for (const d of days) {
        const payload = {
          branch_id: activeBranch?.id ?? null, log_date: d.date, title, total_orders: d.total,
          platform_data: { sections: d.sections } as unknown as Record<string, unknown>,
          carrier_list: d.carriers, print_checks: d.printChecks, created_by: user?.id ?? null,
        };
        const existing = history.find((h) => h.log_date === d.date);
        const { error } = existing
          ? await supabase.from('oc_daily_order_logs').update({ ...payload, updated_at: new Date().toISOString() }).eq('id', existing.id)
          : await supabase.from('oc_daily_order_logs').insert(payload);
        if (error) throw new Error(`บันทึกวันที่ ${d.date} ไม่สำเร็จ: ${error.message}`);
        if (existing) updated++; else added++;
      }
      setSheetMsg({ ok: true, text: `ซิงก์ "${monthTab(date)}" แล้ว: เพิ่ม ${added} วัน · อัปเดต ${updated} วัน` });
      void loadHistory();
    } catch (e) {
      setSheetMsg({ ok: false, text: e instanceof Error ? e.message : 'ซิงก์ไม่สำเร็จ' });
    } finally { setSheetBusy(''); }
  };

  const pickDate = (d: string) => {
    const log = history.find((h) => h.log_date === d);
    setSheetMsg(null);
    if (log) { loadLog(log); return; }
    newLog();
    setDate(d);
  };

  // Open today's saved log (if any) once history arrives.
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current || !history.length) return;
    opened.current = true;
    const log = history.find((h) => h.log_date === date);
    if (log) loadLog(log);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once on first history load
  }, [history]);

  const loadLog = (log: DailyOrderLog) => {
    setLoadedLog(log.id);
    setTitle(log.title);
    setDate(log.log_date);
    const pd = log.platform_data as { sections?: PlatformSection[] };
    if (pd?.sections) setSections(pd.sections);
    setCarriers(log.carrier_list ?? deepClone(DEFAULT_CARRIERS));
    setPrintChecks(log.print_checks ?? deepClone(DEFAULT_PRINT_CHECKS));
  };

  const newLog = () => {
    setLoadedLog(null);
    setTitle('ศูนย์คัดแยกออเดอร์');
    setDate(new Date().toISOString().split('T')[0]);
    setSections(deepClone(PLATFORM_SECTIONS));
    setCarriers(deepClone(DEFAULT_CARRIERS));
    setPrintChecks(deepClone(DEFAULT_PRINT_CHECKS));
  };

  return (
    <div className="space-y-4">
      {/* Manifest hero */}
      <section className="relative overflow-hidden rounded-[28px] p-5 text-white shadow-[0_18px_44px_rgba(17,24,39,.22)] sm:p-6" style={{ background: 'radial-gradient(120% 140% at 100% 0%, var(--brand) 0%, transparent 55%), linear-gradient(160deg,#1A1F2B,#262C3A)' }}>
        <div className="pointer-events-none absolute right-6 top-0 h-full w-24 opacity-[.12]" style={{ backgroundImage: 'repeating-linear-gradient(90deg, transparent 0 2px, #fff 2px 3px, transparent 3px 5px, #fff 5px 7px)' }} />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <input value={title} onChange={(e) => setTitle(e.target.value)} aria-label="ชื่อบันทึก" className="w-full bg-transparent text-sm text-white/70 outline-none" />
            <p className="mt-1 text-[26px] font-extrabold leading-tight sm:text-[34px]">{thLong(date)}</p>
            <p className="mt-1 text-sm text-white/70">{loadedLog ? 'บันทึกไว้แล้ว · แก้ไขแล้วกดบันทึกได้' : 'ยังไม่ได้บันทึกวันนี้'}</p>
          </div>
          <div className="text-right">
            <p className="num text-[44px] font-extrabold leading-none sm:text-[56px]"><CountUp value={totalOrders} format={(n) => Math.round(n).toLocaleString('th-TH')} /></p>
            <p className="text-sm text-white/70">ออเดอร์ทั้งหมด</p>
          </div>
        </div>
      </section>

      {/* Day picker: week strip + any date */}
      <div className="m-card p-3 sm:p-4">
        <div className="flex items-center gap-2">
          <button onClick={() => pickDate(shiftDay(date, -7))} aria-label="สัปดาห์ก่อน" className="grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-[var(--bg)]"><ChevronLeft size={20} /></button>
          <div className="no-scrollbar grid flex-1 grid-cols-7 gap-1 overflow-x-auto">
            {weekOf(date).map((d) => {
              const log = history.find((h) => h.log_date === d);
              const on = d === date;
              return (
                <button key={d} onClick={() => pickDate(d)} aria-pressed={on}
                  className={`relative flex min-h-[64px] min-w-[44px] flex-col items-center justify-center rounded-2xl transition ${on ? 'text-white' : 'hover:bg-[var(--bg)]'}`}>
                  {on && <motion.span layoutId="oc-day" className="absolute inset-0 rounded-2xl shadow-[0_8px_18px_rgb(var(--brand-rgb)/.3)]" style={{ background: 'var(--brand-grad)' }} transition={{ type: 'spring', stiffness: 480, damping: 38 }} />}
                  <span className={`relative text-[11px] ${on ? 'text-white/80' : 'text-[var(--ink-3)]'}`}>{dow(d)}</span>
                  <span className={`num relative text-lg font-bold ${on ? '' : d === today ? 'text-[var(--brand)]' : 'text-[var(--ink)]'}`}>{Number(d.slice(8))}</span>
                  <span className={`num relative text-[11px] font-semibold ${on ? 'text-white' : log ? 'text-[var(--success)]' : 'text-[var(--ink-3)]'}`}>{log ? log.total_orders : '–'}</span>
                </button>
              );
            })}
          </div>
          <button onClick={() => pickDate(shiftDay(date, 7))} aria-label="สัปดาห์ถัดไป" className="grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-[var(--bg)]"><ChevronRight size={20} /></button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--line)] pt-3">
          <label className="flex min-h-[40px] items-center gap-2 rounded-full bg-[var(--bg)] px-3 text-sm text-[var(--ink-2)]">
            <CalendarDays size={16} />
            <input type="date" value={date} onChange={(e) => e.target.value && pickDate(e.target.value)} aria-label="เลือกวันที่" className="num bg-transparent outline-none" />
          </label>
          {date !== today && <button onClick={() => pickDate(today)} className="min-h-[40px] rounded-full px-3 text-sm font-semibold text-[var(--link)]">กลับไปวันนี้</button>}
          <button onClick={saveLog} disabled={saving} className="m-btn ml-auto min-h-[40px] px-4 text-sm disabled:opacity-50">
            <Save className="h-4 w-4" /> {saving ? 'กำลังบันทึก…' : loadedLog ? 'บันทึกการแก้ไข' : 'บันทึกวันนี้'}
          </button>
        </div>
      </div>

      {/* Google Sheet link: fill the form from the sheet instead of typing */}
      <div className="m-card flex flex-wrap items-center gap-2 p-3">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-green-500/10 text-[var(--success)]"><Sheet className="h-5 w-5" /></span>
        <div className="min-w-[12rem] flex-1">
          <p className="text-sm font-bold text-[var(--ink)]">ดึงจาก Google Sheet</p>
          <p className="text-xs text-[var(--ink-3)]">แท็บ "{monthTab(date)}" · ไม่ต้องกรอกซ้ำ</p>
        </div>
        <button onClick={importDay} disabled={!!sheetBusy} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[var(--success)] px-4 text-sm font-semibold text-white disabled:opacity-50">
          <RefreshCw className={`h-4 w-4 ${sheetBusy === 'day' ? 'animate-spin' : ''}`} /> ดึงวันที่เลือก
        </button>
        <button onClick={syncMonth} disabled={!!sheetBusy} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-4 text-sm font-semibold text-[var(--success)] shadow-[inset_0_0_0_1.5px_var(--success)] disabled:opacity-50">
          <RefreshCw className={`h-4 w-4 ${sheetBusy === 'month' ? 'animate-spin' : ''}`} /> ซิงก์ทั้งเดือน
        </button>
        <a href={ORDER_SHEET_URL} target="_blank" rel="noopener noreferrer" aria-label="เปิดไฟล์ Google Sheet" className="grid h-10 w-10 place-items-center rounded-full text-[var(--ink-3)] hover:bg-[var(--bg)]"><ExternalLink className="h-4 w-4" /></a>
        {sheetMsg && <p role="status" className={`w-full text-sm ${sheetMsg.ok ? 'text-[var(--success)]' : 'text-[var(--danger)]'}`}>{sheetMsg.text}</p>}
      </div>

      {/* Last 30 saved days: tap a bar to open that day */}
      {history.length > 0 && (() => {
        const days = Array.from({ length: 30 }, (_, i) => shiftDay(today, i - 29));
        const byDay = new Map(history.map((h) => [h.log_date, h.total_orders]));
        const max = Math.max(1, ...days.map((d) => byDay.get(d) ?? 0));
        const vals = days.map((d) => byDay.get(d) ?? 0).filter(Boolean);
        const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
        return (
          <div className="m-card p-4">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-[15px] font-bold text-[var(--ink)]">ย้อนหลัง 30 วัน</p>
              <p className="text-xs text-[var(--ink-3)]">เฉลี่ย <span className="num font-bold text-[var(--ink)]">{Math.round(avg)}</span> ออเดอร์/วัน · แตะแท่งเพื่อเปิดวันนั้น</p>
            </div>
            <div className="relative flex h-32 items-end gap-[3px]">
              {avg > 0 && <span className="pointer-events-none absolute inset-x-0 border-t border-dashed border-[var(--ink-3)]/40" style={{ bottom: `${(avg / max) * 100}%` }} />}
              {days.map((d, i) => {
                const v = byDay.get(d) ?? 0;
                const on = d === date;
                return (
                  <button key={d} onClick={() => pickDate(d)} title={`${thLong(d)}: ${v} ออเดอร์`} aria-label={`${thLong(d)} ${v} ออเดอร์`}
                    className="group relative flex h-full flex-1 items-end">
                    <motion.span initial={{ height: 0 }} animate={{ height: v ? `${Math.max(4, (v / max) * 100)}%` : '3px' }} transition={{ delay: i * 0.012, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                      className={`w-full rounded-t-md transition ${on ? '' : v ? 'opacity-60 group-hover:opacity-100' : 'bg-[var(--line)]'}`}
                      style={v ? { background: on ? 'var(--brand)' : 'var(--brand-grad)' } : undefined} />
                  </button>
                );
              })}
            </div>
            <div className="num mt-1 flex justify-between text-[11px] text-[var(--ink-3)]"><span>{thShort(days[0])}</span><span>{thShort(days[29])}</span></div>
          </div>
        );
      })()}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_300px]">
        {/* Main content: platform cards */}
        <div className="space-y-4">
          {sections.map((section, secIdx) => {
            const sectionTotal = computeTotal([section]);
            return (
              <div key={secIdx} className="rounded-xl border-l-4 bg-white dark:bg-surface-900" style={{ borderLeftColor: PLATFORM_BORDER_HEX[section.color] ?? '#94A3B8' }}>
                <div className={`flex items-center justify-between rounded-t-xl px-4 py-2 ${section.color} text-white`}>
                  <span className="font-semibold">{section.name}</span>
                  <span className="font-mono text-sm">{sectionTotal}</span>
                </div>
                <div className="space-y-3 p-3">
                  {section.tables.map((table, tblIdx) => (
                    <div key={tblIdx}>
                      <p className="mb-1 text-xs font-medium text-surface-500">{table.name}</p>
                      <div className="overflow-x-auto rounded-lg border border-surface-100 dark:border-surface-800">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b border-surface-100 bg-surface-50 dark:border-surface-800 dark:bg-surface-900/50">
                              <th className="w-8 px-2 py-1.5"></th>
                              <th className="sticky left-0 z-[1] min-w-[9.5rem] bg-[var(--bg)] px-2 py-1.5 text-left font-medium text-[var(--ink-3)]">ร้านค้า</th>
                              {table.data.carriers.map((carrier, ci) => (
                                <th key={ci} className="min-w-[112px] px-1 py-1.5 text-center align-top font-medium text-surface-400">
                                  <textarea
                                    rows={2}
                                    value={carrier}
                                    onChange={(e) => updateCarrierName(secIdx, tblIdx, ci, e.target.value)}
                                    aria-label="ชื่อขนส่ง"
                                    className="w-full resize-none bg-transparent text-center text-xs font-medium leading-tight text-[var(--ink-2)] outline-none focus:bg-[var(--bg)] rounded"
                                  />
                                </th>
                              ))}
                              <th className="px-2 py-1.5 text-right font-medium text-surface-400">รวม</th>
                            </tr>
                          </thead>
                          <tbody>
                            {table.data.stores.map((store) => {
                              const rowTotal = store.counts.reduce((s, c) => s + (c || 0), 0);
                              return (
                                <tr key={store.id} className="border-b border-surface-50 dark:border-surface-800/50">
                                  <td className="px-2 py-1">
                                    <button onClick={() => removeStore(secIdx, tblIdx, store.id)} className="text-surface-300 hover:text-red-500">
                                      <X className="h-3.5 w-3.5" />
                                    </button>
                                  </td>
                                  <td className="sticky left-0 z-[1] min-w-[9.5rem] bg-[var(--surface)] px-2 py-1">
                                    <input
                                      value={store.name}
                                      onChange={(e) => updateStoreName(secIdx, tblIdx, store.id, e.target.value)}
                                      className="w-full bg-transparent text-sm font-medium text-surface-700 dark:text-surface-300 outline-none focus:bg-surface-50 dark:focus:bg-surface-800 rounded"
                                    />
                                  </td>
                                  {store.counts.map((count, ci) => (
                                    <td key={ci} className="px-1 py-1 text-center">
                                      <input
                                        type="number"
                                        min={0}
                                        value={count}
                                        onChange={(e) => updateStoreCount(secIdx, tblIdx, store.id, ci, parseInt(e.target.value) || 0)}
                                        className="w-full bg-transparent px-1 py-1 text-center font-mono text-sm text-surface-700 dark:text-surface-300 outline-none focus:bg-surface-50 dark:focus:bg-surface-800 rounded"
                                      />
                                    </td>
                                  ))}
                                  <td className="px-2 py-1 text-right font-mono text-sm font-semibold text-primary-700">{rowTotal}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                      <div className="mt-1 flex gap-2">
                        <button onClick={() => addStore(secIdx, tblIdx)}
                          className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-primary-600 hover:bg-primary-50 dark:hover:bg-primary-900/20"
                        >
                          <Plus className="h-3 w-3" /> เพิ่มร้านค้า
                        </button>
                        <button onClick={() => addCarrier(secIdx, tblIdx)}
                          className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-primary-600 hover:bg-primary-50 dark:hover:bg-primary-900/20"
                        >
                          <Plus className="h-3 w-3" /> เพิ่มขนส่ง
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {/* Sidebar: stamp panel + carrier list + print checks */}
        <div className="space-y-4 lg:sticky lg:top-4 lg:self-start">
          {/* Stamp panel */}
          <div className="relative overflow-hidden rounded-xl bg-slate-800 px-4 py-6 text-center text-white">
            <p className="text-xs text-slate-400">ยอดรวมออเดอร์ทั้งหมด</p>
            <p className="my-2 font-mono text-5xl font-bold tracking-tight">{totalOrders}</p>
            <div className="mx-auto my-3 h-8 w-full max-w-[200px] opacity-30"
              style={{ backgroundImage: 'repeating-linear-gradient(90deg, transparent, transparent 2px, white 2px, white 3px, transparent 3px, transparent 5px, white 5px, white 7px, transparent 7px, transparent 9px, white 9px, white 10px)' }}
            />
            <p className="font-mono text-xs text-slate-400">{date}</p>
          </div>

          {/* Carrier list */}
          <div className="rounded-xl border border-surface-100 bg-white p-3 dark:border-surface-800 dark:bg-surface-900">
            <h4 className="mb-2 text-sm font-semibold text-surface-700 dark:text-surface-300">รายการยอดตามขนส่ง</h4>
            <div className="space-y-1">
              {carriers.map((c, i) => (
                <div key={c.id} className="flex items-center gap-2">
                  <input
                    value={c.name}
                    onChange={(e) => setCarriers(prev => prev.map((x, j) => j === i ? { ...x, name: e.target.value } : x))}
                    className="flex-1 bg-transparent text-sm text-surface-700 dark:text-surface-300 outline-none rounded focus:bg-surface-50 dark:focus:bg-surface-800 px-1 py-1"
                  />
                  <input
                    type="number"
                    min={0}
                    value={c.count}
                    onChange={(e) => setCarriers(prev => prev.map((x, j) => j === i ? { ...x, count: parseInt(e.target.value) || 0 } : x))}
                    className="w-16 bg-transparent text-right font-mono text-sm text-surface-700 dark:text-surface-300 outline-none focus:bg-surface-50 dark:focus:bg-surface-800 rounded px-1 py-1"
                  />
                  <button
                    onClick={() => setCarriers(prev => prev.map((x, j) => j === i ? { ...x, picked_up: !x.picked_up } : x))}
                    className={`flex h-7 w-7 items-center justify-center rounded transition ${
                      c.picked_up ? 'bg-green-100 text-green-600 dark:bg-green-900/40 dark:text-green-400' : 'bg-surface-100 text-surface-400 dark:bg-surface-800'
                    }`}
                  >
                    {c.picked_up && <Check className="h-4 w-4" />}
                  </button>
                  <button onClick={() => setCarriers(prev => prev.filter((_, j) => j !== i))} className="text-surface-300 hover:text-red-500">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <button onClick={() => setCarriers(prev => [...prev, { id: `c${Date.now()}`, name: 'ขนส่งใหม่', count: 0, picked_up: false }])}
              className="mt-2 flex items-center gap-1 text-xs text-primary-600 hover:text-primary-800"
            >
              <Plus className="h-3 w-3" /> เพิ่มขนส่ง
            </button>
          </div>

          {/* Print checks */}
          <div className="rounded-xl border border-surface-100 bg-white p-3 dark:border-surface-800 dark:bg-surface-900">
            <h4 className="mb-2 text-sm font-semibold text-surface-700 dark:text-surface-300">การตรวจเช็คการปริ้นงาน</h4>
            <div className="space-y-2">
              {printChecks.map((p, i) => (
                <div key={p.id} className="flex items-center gap-2">
                  <button
                    onClick={() => setPrintChecks(prev => prev.map((x, j) => j === i ? {
                      ...x,
                      done: !x.done,
                      timestamp: !x.done ? new Date().toLocaleString('th-TH') : '',
                    } : x))}
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded transition ${
                      p.done ? 'bg-green-100 text-green-600 dark:bg-green-900/40 dark:text-green-400' : 'bg-surface-100 text-surface-300 dark:bg-surface-800'
                    }`}
                  >
                    {p.done && <Check className="h-3.5 w-3.5" />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <input
                      value={p.label}
                      onChange={(e) => setPrintChecks(prev => prev.map((x, j) => j === i ? { ...x, label: e.target.value } : x))}
                      className="w-full bg-transparent text-sm text-surface-700 dark:text-surface-300 outline-none rounded focus:bg-surface-50 dark:focus:bg-surface-800 px-1 py-0.5"
                    />
                    {p.timestamp && <p className="font-mono text-[10px] text-surface-400">{p.timestamp}</p>}
                  </div>
                  <select
                    value={p.responsible}
                    onChange={(e) => setPrintChecks(prev => prev.map((x, j) => j === i ? { ...x, responsible: e.target.value } : x))}
                    className="rounded border border-surface-200 px-1 py-0.5 text-xs dark:border-surface-700 dark:bg-surface-800"
                  >
                    <option value="">—</option>
                    <option value="ที่กอย">ที่กอย</option>
                  </select>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
