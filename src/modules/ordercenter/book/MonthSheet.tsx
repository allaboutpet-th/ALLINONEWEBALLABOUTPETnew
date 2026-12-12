import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { bangkokToday } from '@/lib/timezone';
import type { DailyOrderLog } from '../types';
import { ALLABOUT, BUDDY, PINK, blankFrom, carrierCount, dayList, dayTotal, defaultDay, monthName, platColor, rowSum, tableSum, thDay, type Day } from './model';

type Status = { kind: 'idle' | 'saving' | 'saved' | 'error'; text?: string };
type Patch = (fn: (d: Day) => Day) => void;

const fromLog = (l: DailyOrderLog): Day & { auto: boolean } => {
  const pd = (l.platform_data ?? {}) as { sections?: Day['sections']; auto?: boolean };
  return { id: l.id, date: l.log_date, sections: pd.sections ?? [], carriers: l.carrier_list ?? [], printChecks: l.print_checks ?? [], auto: !!pd.auto };
};
const nowStamp = () => new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Bangkok' }).replace(' ', 'T');
const showStamp = (s: string) => {
  if (!s) return '';
  const d = new Date(/T\d/.test(s) && !/[zZ+]/.test(s.slice(19)) ? `${s.slice(0, 19)}+07:00` : s);
  return Number.isNaN(d.getTime()) ? s : d.toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
};

/**
 * One month tab of the order workbook: the month summary on top, then a block per day exactly like the file
 * (store × carrier counts with their totals, carrier pickups, print checks). Every cell saves by itself.
 */
export function MonthSheet({ ym, canEdit, onStatus }: { ym: string; canEdit: boolean; onStatus: (s: Status) => void }) {
  const { user, activeBranch } = useAuth();
  const [days, setDays] = useState<Record<string, Day & { auto: boolean }>>({});
  const [loading, setLoading] = useState(true);
  const timers = useRef(new Map<string, number>());
  const latest = useRef(days);
  latest.current = days;
  const today = bangkokToday();

  useEffect(() => {
    let off = false;
    setLoading(true);
    (async () => {
      const list = dayList(ym);
      const [{ data: rows, error }, { data: prev }] = await Promise.all([
        supabase.from('oc_daily_order_logs').select('*').gte('log_date', list[0]).lte('log_date', list[list.length - 1]).order('updated_at'),
        supabase.from('oc_daily_order_logs').select('*').lt('log_date', list[0]).order('log_date', { ascending: false }).limit(1),
      ]);
      if (off) return;
      if (error) onStatus({ kind: 'error', text: error.message });
      const saved = new Map<string, Day & { auto: boolean }>();
      for (const r of (rows ?? []) as DailyOrderLog[]) saved.set(r.log_date, fromLog(r)); // newest wins
      // A day that was never saved copies the layout of the closest earlier day (new stores / carriers carry on).
      let base: Day = prev?.[0] ? fromLog(prev[0] as DailyOrderLog) : defaultDay(list[0]);
      if (!base.sections.length) base = defaultDay(list[0]);
      const out: Record<string, Day & { auto: boolean }> = {};
      for (const d of list) {
        const s = saved.get(d);
        if (s && s.sections.length) { out[d] = s; base = s; } else out[d] = { ...blankFrom(base, d), id: s?.id ?? null, auto: true };
      }
      setDays(out);
      setLoading(false);
    })();
    return () => { off = true; };
  }, [ym]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = useCallback(async (date: string) => {
    const d = latest.current[date];
    if (!d) return;
    onStatus({ kind: 'saving' });
    const carriers = d.carriers.map((c) => { const n = d.auto ? carrierCount(d, c.name) : null; return n === null ? c : { ...c, count: n }; });
    const payload = {
      log_date: date, title: 'ศูนย์คัดแยกออเดอร์', total_orders: dayTotal(d),
      platform_data: { sections: d.sections, auto: d.auto } as unknown as Record<string, unknown>,
      carrier_list: carriers, print_checks: d.printChecks, updated_at: new Date().toISOString(),
    };
    const res = d.id
      ? await supabase.from('oc_daily_order_logs').update(payload).eq('id', d.id).select('id')
      : await supabase.from('oc_daily_order_logs').insert({ ...payload, branch_id: activeBranch?.id ?? null, created_by: user?.id ?? null }).select('id');
    if (res.error || !res.data?.length) {
      onStatus({ kind: 'error', text: res.error?.message ?? 'บันทึกไม่ได้ (บัญชีนี้ไม่มีสิทธิ์แก้แถวนี้ — ให้แอดมินรัน SQL 20261212170000_order_book.sql)' });
      return;
    }
    const id = (res.data[0] as { id: string }).id;
    if (!d.id) setDays((m) => ({ ...m, [date]: { ...m[date], id } }));
    onStatus({ kind: 'saved' });
  }, [activeBranch?.id, user?.id, onStatus]);

  const patchers = useMemo(() => {
    const m: Record<string, Patch> = {};
    for (const d of dayList(ym)) m[d] = (fn) => {
      setDays((all) => ({ ...all, [d]: { ...(fn(all[d]) as Day & { auto: boolean }), auto: all[d].auto } }));
      const t = timers.current.get(d);
      if (t) window.clearTimeout(t);
      timers.current.set(d, window.setTimeout(() => { timers.current.delete(d); void save(d); }, 700));
    };
    return m;
  }, [ym, save]);
  // flush pending saves when leaving the tab
  useEffect(() => () => { for (const [d, t] of timers.current) { window.clearTimeout(t); void save(d); } timers.current.clear(); }, [ym, save]);

  const list = dayList(ym);
  const summary = useMemo(() => {
    const plat = new Map<string, Map<string, number>>();
    for (const d of Object.values(days)) for (const s of d.sections) {
      const m = plat.get(s.name) ?? new Map<string, number>();
      for (const t of s.tables) for (const x of t.data.stores) m.set(x.name, (m.get(x.name) ?? 0) + rowSum(x.counts));
      plat.set(s.name, m);
    }
    let all = 0, a = 0, b = 0;
    for (const m of plat.values()) for (const [n, v] of m) { all += v; const k = n.trim().toLowerCase(); if (ALLABOUT.includes(k)) a += v; else if (BUDDY.includes(k)) b += v; }
    return { plat, all, a, b };
  }, [days]);

  if (loading) return <div className="flex items-center justify-center gap-2 py-20 text-[var(--ink-3)]"><Loader2 className="animate-spin" size={18} />กำลังโหลด {monthName(ym)}…</div>;

  const go = (d: string) => document.getElementById(`ob-${d}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return (
    <div className="space-y-6">
      {/* month report (rows 1–21 of the file) */}
      <div className="flex flex-wrap items-start gap-6">
        <table className="ob-grid">
          <thead>
            <tr><th colSpan={3} style={{ background: '#FFEAFD' }} className="text-left">แบบฟอร์มบันทึกออเดอร์ส่งออกรายวัน · รายงานรวมสรุปประจำเดือน {monthName(ym)}</th></tr>
            <tr style={{ background: PINK }}><th>แพลตฟอร์ม</th><th>ร้านค้า</th><th>จำนวนออเดอร์</th></tr>
          </thead>
          <tbody>
            {[...summary.plat].map(([p, m]) => [...m].map(([n, v], i) => (
              <tr key={`${p}-${n}`}>
                {i === 0 && <td rowSpan={m.size} className="font-bold" style={{ background: PINK }}>{p}</td>}
                <td style={{ background: '#FFEAFD' }}>{n}</td><td className="text-right tabular-nums" style={{ background: '#FFEAFD' }}>{v.toLocaleString()}</td>
              </tr>
            )))}
          </tbody>
        </table>
        <table className="ob-grid">
          <tbody>
            <tr><th style={{ background: PINK }}>Allabout</th><td className="w-28 text-right text-lg font-black tabular-nums" style={{ background: '#FFEAFD' }}>{summary.a.toLocaleString()}</td></tr>
            <tr><th style={{ background: PINK }}>Buddy</th><td className="text-right text-lg font-black tabular-nums" style={{ background: '#FFEAFD' }}>{summary.b.toLocaleString()}</td></tr>
            <tr><th style={{ background: PINK }}>รวมทั้งเดือน</th><td className="text-right text-lg font-black tabular-nums" style={{ background: '#FFEAFD' }}>{summary.all.toLocaleString()}</td></tr>
          </tbody>
        </table>
      </div>

      {/* jump to a day */}
      <div className="sticky top-0 z-20 -mx-2 flex gap-1 overflow-x-auto bg-white/95 px-2 py-1.5 backdrop-blur dark:bg-slate-900/95">
        {list.map((d) => {
          const t = dayTotal(days[d]);
          return (
            <button key={d} onClick={() => go(d)} title={thDay(d)}
              className={`min-w-[38px] shrink-0 rounded-md px-1.5 py-1 text-center text-xs font-bold ring-1 ring-inset ${d === today ? 'bg-[var(--brand)] text-white ring-[var(--brand)]' : t ? 'bg-[#FFEAFD] text-slate-800 ring-[#FFA6C8]' : 'bg-white text-slate-400 ring-slate-200 dark:bg-slate-800'}`}>
              {Number(d.slice(8))}<span className="block text-[9px] font-semibold opacity-80">{t || '–'}</span>
            </button>
          );
        })}
      </div>

      {list.map((d) => <DayBlock key={d} day={days[d]} today={d === today} canEdit={canEdit} patch={patchers[d]} />)}
    </div>
  );
}

const NumCell = ({ v, on, canEdit, bg, label }: { v: number; on: (n: number) => void; canEdit: boolean; bg: string; label: string }) => (
  <td style={{ background: bg }} className="!p-0">
    {canEdit ? (
      <input inputMode="numeric" aria-label={label} defaultValue={v || ''} key={v}
        onFocus={(e) => e.currentTarget.select()}
        onBlur={(e) => { const n = Number(e.currentTarget.value.replace(/[^\d.-]/g, '')) || 0; if (n !== v) on(n); }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
          e.preventDefault();
          const td = e.currentTarget.closest('td')!, tr = td.parentElement as HTMLTableRowElement, col = [...tr.children].indexOf(td);
          let row = (e.key === 'ArrowUp' ? tr.previousElementSibling : tr.nextElementSibling) as HTMLTableRowElement | null;
          while (row && !row.children[col]?.querySelector('input')) row = (e.key === 'ArrowUp' ? row.previousElementSibling : row.nextElementSibling) as HTMLTableRowElement | null;
          (row?.children[col]?.querySelector('input') as HTMLInputElement | null ?? e.currentTarget)[row ? 'focus' : 'blur']();
        }}
        size={3} className="h-8 w-full min-w-[56px] border-0 bg-transparent px-2 text-right text-sm tabular-nums text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-emerald-600" />
    ) : <span className="block px-2 text-right tabular-nums">{v || ''}</span>}
  </td>
);

const DayBlock = memo(function DayBlock({ day, today, canEdit, patch }: { day: Day & { auto: boolean }; today: boolean; canEdit: boolean; patch: Patch }) {
  const total = dayTotal(day);
  const setCount = (si: number, ti: number, xi: number, ci: number, n: number) => patch((d) => ({
    ...d, sections: d.sections.map((s, a) => a !== si ? s : { ...s, tables: s.tables.map((t, b) => b !== ti ? t : { ...t, data: { ...t.data, stores: t.data.stores.map((x, c) => c !== xi ? x : { ...x, counts: x.counts.map((v, k) => k === ci ? n : v) }) } }) }),
  }));
  return (
    <section id={`ob-${day.date}`} className={`scroll-mt-24 rounded-sm ${today ? 'outline outline-2 outline-offset-4 outline-[var(--brand)]' : ''}`}>
      <div className="flex flex-wrap items-start gap-4 xl:flex-nowrap">
        <div className="shrink-0">
          <table className="ob-grid">
            <tbody>
              <tr><th style={{ background: PINK }} className="w-40 text-left">วันที่</th></tr>
              <tr><td style={{ background: '#FFEAFD' }} className="font-bold">{thDay(day.date)}{today && <span className="ml-2 rounded bg-[var(--brand)] px-1.5 text-[11px] text-white">วันนี้</span>}</td></tr>
            </tbody>
          </table>
          {day.sections.map((s, si) => {
            // one block per platform, its name in one tall cell down the left like the file
            const c = platColor(s.name);
            const cols = Math.max(...s.tables.map((t) => t.data.carriers.length));
            const span = s.tables.reduce((a, t) => a + 2 + t.data.stores.length, 0);
            const pad = (n: number, el: (k: number) => JSX.Element) => Array.from({ length: cols - n }, (_, k) => el(k));
            return (
              <table key={si} className="ob-grid -mt-px">
                <tbody>
                  {s.tables.map((t, ti) => {
                    const sum = tableSum(t);
                    const title = /^ขนส่ง$/.test(t.name) || t.data.carriers.length === 1 ? '' : t.name;
                    return [
                      <tr key={`h${ti}`} style={{ background: c.head }}>
                        {ti === 0 && <th rowSpan={span} className="w-24 text-lg" style={{ background: c.head }}>{s.name}</th>}
                        <th rowSpan={2} className="w-32">ร้านค้า</th>
                        <th colSpan={cols} className="text-[12px]">{title || (t.data.carriers.length === 1 ? t.name : 'ขนส่ง')}</th>
                        <th rowSpan={2} className="w-20 text-[11px]">รวมออเดอร์ร้าน</th>
                        <th rowSpan={2} className="w-28 text-[11px]">{s.name} {t.name.replace(/[\d.:\-]+น?\.?$/, '').trim()} รวม</th>
                      </tr>,
                      <tr key={`c${ti}`} style={{ background: c.head }}>
                        {t.data.carriers.map((n, k) => <th key={k} className="w-[96px] min-w-[80px] text-[11px]">{n}</th>)}
                        {pad(t.data.carriers.length, (k) => <th key={`p${k}`} className="w-[96px]" />)}
                      </tr>,
                      ...t.data.stores.map((x, xi) => (
                        <tr key={x.id}>
                          <td style={{ background: c.head }} className="text-center font-semibold">{x.name}</td>
                          {x.counts.map((v, ci) => <NumCell key={ci} v={v} bg={c.cell} canEdit={canEdit} label={`${day.date} ${s.name} ${x.name} ${t.data.carriers[ci]}`} on={(n) => setCount(si, ti, xi, ci, n)} />)}
                          {pad(x.counts.length, (k) => <td key={`p${k}`} style={{ background: '#999' }} />)}
                          <td style={{ background: c.head }} className="text-right font-bold tabular-nums">{rowSum(x.counts)}</td>
                          {xi === 0 && <td rowSpan={t.data.stores.length} style={{ background: c.head }} className="text-center align-middle text-lg font-black tabular-nums">{sum}</td>}
                        </tr>
                      )),
                    ];
                  })}
                </tbody>
              </table>
            );
          })}
        </div>

        {/* right-hand panel: order total, carriers picked up, print checks */}
        <div className="shrink-0 space-y-3">
          <table className="ob-grid">
            <tbody>
              <tr><th style={{ background: '#FFEAFD' }}>ออเดอร์รวมทั้งหมด</th></tr>
              <tr><td className="py-2 text-center text-3xl font-black tabular-nums" style={{ background: '#FFEAFD' }}>{total.toLocaleString()}</td></tr>
            </tbody>
          </table>
          <table className="ob-grid">
            <thead><tr style={{ background: PINK }}><th className="text-left">ขนส่ง</th><th>จำนวนออเดอร์</th><th>ขนส่งเข้ารับแล้ว</th></tr></thead>
            <tbody>
              {day.carriers.map((c, i) => {
                const auto = day.auto ? carrierCount(day, c.name) : null;
                const n = auto ?? c.count;
                return (
                  <tr key={c.id} style={{ background: c.picked_up ? '#DCFCE7' : n ? '#FFF7ED' : undefined }}>
                    <td className="min-w-[170px] font-semibold">{c.name}</td>
                    {auto !== null || !canEdit
                      ? <td className="text-right font-bold tabular-nums" title={auto !== null ? 'คำนวณจากตารางร้านค้า' : undefined}>{n}</td>
                      : <NumCell v={c.count} bg="transparent" canEdit label={`${day.date} ${c.name}`} on={(v) => patch((d) => ({ ...d, carriers: d.carriers.map((x, k) => k === i ? { ...x, count: v } : x) }))} />}
                    <td className="text-center">
                      <input type="checkbox" disabled={!canEdit} checked={c.picked_up} aria-label={`${c.name} เข้ารับแล้ว`}
                        onChange={(e) => { const on = e.currentTarget.checked; patch((d) => ({ ...d, carriers: d.carriers.map((x, k) => k === i ? { ...x, picked_up: on } : x) })); }}
                        className="h-5 w-5 accent-emerald-600" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <table className="ob-grid">
            <thead><tr style={{ background: PINK }}><th colSpan={4} className="text-left">การตรวจเช็คการปริ้นงาน</th></tr></thead>
            <tbody>
              {day.printChecks.map((p, i) => {
                const set = (v: Partial<typeof p>) => patch((d) => ({ ...d, printChecks: d.printChecks.map((x, k) => k === i ? { ...x, ...v } : x) }));
                return (
                  <tr key={p.id} style={{ background: p.done ? '#DCFCE7' : PINK }}>
                    <td className="font-semibold">{p.label}</td>
                    <td className="text-xs tabular-nums">{showStamp(p.timestamp)}</td>
                    <td className="!p-0">
                      <select disabled={!canEdit} value={p.done ? 'ดำเนินการแล้ว' : ''} aria-label={`${p.label} สถานะ`}
                        onChange={(e) => { const done = !!e.currentTarget.value; set({ done, timestamp: done ? (p.timestamp || nowStamp()) : '' }); }}
                        className="h-8 border-0 bg-transparent py-0 pl-2 pr-7 text-sm">
                        <option value="">—</option><option value="ดำเนินการแล้ว">ดำเนินการแล้ว</option>
                      </select>
                    </td>
                    <td className="!p-0">
                      <input disabled={!canEdit} defaultValue={p.responsible} key={p.responsible} placeholder="ผู้รับผิดชอบ" aria-label={`${p.label} ผู้รับผิดชอบ`}
                        onBlur={(e) => { const v = e.currentTarget.value.trim(); if (v !== p.responsible) set({ responsible: v }); }}
                        className="h-8 w-24 border-0 bg-transparent px-2 text-sm outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-emerald-600" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
});
