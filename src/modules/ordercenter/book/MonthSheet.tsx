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
/** Stored stamp ⇄ the sheet's "12/12/2026, 8:43:43" (Bangkok time). */
const isoLocal = (s: string) => {
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s) && !/[zZ+]/.test(s.slice(19))) return s.slice(0, 19);
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('sv-SE', { timeZone: 'Asia/Bangkok' }).replace(' ', 'T');
};
const showStamp = (s: string) => {
  const m = s ? isoLocal(s).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):?(\d{2})?/) : null;
  return m ? `${+m[3]}/${+m[2]}/${m[1]}, ${+m[4]}:${m[5]}:${m[6] ?? '00'}` : s;
};
const readStamp = (v: string) => {
  const m = v.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4}),?\s*(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  const p = (n: string | number) => String(n).padStart(2, '0');
  return m ? `${m[3]}-${p(m[2])}-${p(m[1])}T${p(m[4])}:${m[5]}:${m[6] ?? '00'}` : null;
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

  const people = useMemo(() => [...new Set(Object.values(days).flatMap((d) => d.printChecks.map((p) => p.responsible.trim())).filter(Boolean))].sort(), [days]);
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

      <div className="space-y-8 overflow-x-auto pb-2">
        {list.map((d) => <DayBlock key={d} day={days[d]} today={d === today} canEdit={canEdit} patch={patchers[d]} people={people} />)}
      </div>
    </div>
  );
}

const NumCell = ({ v, on, canEdit, bg, label, span }: { v: number; on: (n: number) => void; canEdit: boolean; bg: string; label: string; span?: number }) => (
  <td style={{ background: bg }} colSpan={span} className="!p-0">
    {canEdit ? (
      <input inputMode="numeric" aria-label={label} defaultValue={v || ''} key={v} size={3}
        onFocus={(e) => e.currentTarget.select()}
        onBlur={(e) => { const n = Number(e.currentTarget.value.replace(/[^\d.-]/g, '')) || 0; if (n !== v) on(n); }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
          e.preventDefault();
          const td = e.currentTarget.closest('td')!, tr = td.parentElement as HTMLTableRowElement;
          const x = td.getBoundingClientRect().left + 4;
          let row = (e.key === 'ArrowUp' ? tr.previousElementSibling : tr.nextElementSibling) as HTMLTableRowElement | null;
          const hit = (r: HTMLTableRowElement) => [...r.querySelectorAll<HTMLInputElement>('td > input')].find((el) => { const b = el.parentElement!.getBoundingClientRect(); return b.left <= x && b.right > x; });
          while (row && !hit(row)) row = (e.key === 'ArrowUp' ? row.previousElementSibling : row.nextElementSibling) as HTMLTableRowElement | null;
          if (row) hit(row)!.focus(); else e.currentTarget.blur();
        }}
        className="h-[22px] w-full min-w-[44px] border-0 bg-transparent px-1.5 text-center text-[12px] tabular-nums text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-emerald-600" />
    ) : <span className="block px-1.5 text-center tabular-nums">{v || ''}</span>}
  </td>
);

// Row colours of the carrier list in the file (column K).
const CARRIER_COLOR: [RegExp, string][] = [
  [/^ส่งด่วน\s*(เช้า|บ่าย)/, '#BBFFCA'], [/^ส่งด่วน.*spx/i, '#A9DFE3'], [/^lex/i, '#E4FFFF'], [/^flash/i, '#FCFC95'], [/^spx/i, '#FF986D'],
  [/^คุณ/, '#E6BEFF'], [/^pantang spx/i, '#FF3E3E'], [/^pantang/i, '#8FA3FF'],
];
const carrierBg = (n: string) => CARRIER_COLOR.find(([re]) => re.test(n.trim()))?.[1] ?? PINK;

/** One day, laid out like the file: all platforms in one sheet on the left, totals · carriers · print checks on the right. */
const DayBlock = memo(function DayBlock({ day, today, canEdit, patch, people }: { day: Day & { auto: boolean }; today: boolean; canEdit: boolean; patch: Patch; people: string[] }) {
  const total = dayTotal(day);
  const cols = Math.max(1, ...day.sections.flatMap((s) => s.tables.map((t) => t.data.carriers.length)));
  const setCount = (si: number, ti: number, xi: number, ci: number, n: number) => patch((d) => ({
    ...d, sections: d.sections.map((s, a) => a !== si ? s : { ...s, tables: s.tables.map((t, b) => b !== ti ? t : { ...t, data: { ...t.data, stores: t.data.stores.map((x, c) => c !== xi ? x : { ...x, counts: x.counts.map((v, k) => k === ci ? n : v) }) } }) }),
  }));
  const setCheck = (i: number, v: Partial<Day['printChecks'][number]>) => patch((d) => ({ ...d, printChecks: d.printChecks.map((x, k) => k === i ? { ...x, ...v } : x) }));
  return (
    <section id={`ob-${day.date}`} className={`ob-day w-max scroll-mt-24 ${today ? 'outline outline-[3px] outline-offset-2 outline-[var(--brand)]' : ''}`}>
      {/* date bar across the whole day */}
      <div className="border border-b-0 border-slate-400 text-center" style={{ background: PINK }}>
        <p className="py-0.5 text-[15px] font-black">วันที่</p>
        <p className="border-t border-slate-400 py-0.5 text-[14px] font-black" style={{ background: '#FFEAFD' }}>{thDay(day.date)}{today && <span className="ml-2 rounded bg-[var(--brand)] px-1.5 text-[11px] text-white">วันนี้</span>}</p>
      </div>
      <div className="flex items-stretch">
        {/* every platform in one sheet; the platform name runs down its whole block */}
        <table className="ob-grid ob-tight">
          <tbody>
            {day.sections.map((s, si) => {
              const c = platColor(s.name);
              const span = s.tables.reduce((a, t) => a + 2 + t.data.stores.length, 0);
              const wide = Math.max(...s.tables.map((t) => t.data.carriers.length));
              return s.tables.map((t, ti) => {
                const n = t.data.carriers.length, one = n === 1;
                const fill = (k: number, head: boolean) => (head ? <th key={`p${k}`} /> : <td key={`p${k}`} style={{ background: n < wide ? '#999' : c.cell }} />);
                const pad = (head: boolean) => (one ? [] : Array.from({ length: cols - n }, (_, k) => fill(k, head)));
                return [
                  <tr key={`h${si}-${ti}`} style={{ background: c.head }}>
                    {ti === 0 && <th rowSpan={span} className="w-24 text-[15px]">{s.name}</th>}
                    <th rowSpan={2} className="w-28">ร้านค้า</th>
                    <th colSpan={cols}>{one ? t.name : /^ขนส่ง$/.test(t.name) ? 'ขนส่ง' : t.name}</th>
                    <th rowSpan={2} className="w-16">รวมออเดอร์ร้าน</th>
                    <th rowSpan={2} className="w-24">{s.name} {t.name.replace(/[\d.:\-]+น?\.?$/, '').replace(/^ขนส่ง$/, '').trim()} รวม</th>
                  </tr>,
                  <tr key={`c${si}-${ti}`} style={{ background: c.head }}>
                    {t.data.carriers.map((name, k) => <th key={k} colSpan={one ? cols : 1} className={`w-[92px] ${/delivery/i.test(name) ? (/spx\)/i.test(name) ? 'text-red-600' : 'text-blue-700') : ''}`}>{name}</th>)}
                    {pad(true)}
                  </tr>,
                  ...t.data.stores.map((x, xi) => (
                    <tr key={`${si}-${ti}-${x.id}`}>
                      <td style={{ background: c.head }} className="text-center font-bold">{x.name}</td>
                      {x.counts.map((v, ci) => <NumCell key={ci} v={v} span={one ? cols : undefined} bg={c.cell} canEdit={canEdit} label={`${day.date} ${s.name} ${x.name} ${t.data.carriers[ci]}`} on={(v2) => setCount(si, ti, xi, ci, v2)} />)}
                      {pad(false)}
                      <td style={{ background: c.cell }} className="text-center font-bold tabular-nums">{rowSum(x.counts)}</td>
                      {xi === 0 && <td rowSpan={t.data.stores.length} style={{ background: c.head }} className="text-center align-middle text-[22px] font-black tabular-nums">{tableSum(t)}</td>}
                    </tr>
                  )),
                ];
              });
            })}
          </tbody>
        </table>

        {/* right side, glued to the sheet like columns J–M */}
        <div className="flex flex-col border-y border-r border-slate-400" style={{ background: PINK }}>
          <div className="flex flex-1 items-stretch">
            <div className="flex w-40 flex-col border-r border-slate-400 text-center" style={{ background: '#FFEAFD' }}>
              <p className="border-b border-slate-400 px-2 py-3 text-[15px] font-black" style={{ background: PINK }}>ออเดอร์รวมทั้งหมด</p>
              <p className="grid flex-1 place-items-center text-[44px] font-black leading-none tabular-nums">{total.toLocaleString()}</p>
              <p className="border-t border-slate-400 py-3 text-[18px] font-black" style={{ background: PINK }}>ออเดอร์</p>
            </div>
            <table className="ob-grid ob-tight self-start">
              <thead><tr style={{ background: PINK }}><th className="w-44">ขนส่ง</th><th className="w-24">จำนวนออเดอร์</th><th className="w-16">ขนส่งเข้ารับแล้ว</th></tr></thead>
              <tbody>
                {day.carriers.map((c, i) => {
                  const auto = day.auto ? carrierCount(day, c.name) : null;
                  const bg = carrierBg(c.name);
                  return (
                    <tr key={c.id} style={{ background: bg }}>
                      <td className={`!whitespace-normal py-1.5 font-semibold ${/^ส่งด่วน/.test(c.name) ? 'text-blue-700' : ''}`}>{c.name}</td>
                      {auto !== null || !canEdit
                        ? <td className="text-center text-[15px] font-black tabular-nums" title={auto !== null ? 'คำนวณจากตารางร้านค้า' : undefined}>{auto ?? c.count}</td>
                        : <NumCell v={c.count} bg={bg} canEdit label={`${day.date} ${c.name}`} on={(v) => patch((d) => ({ ...d, carriers: d.carriers.map((x, k) => k === i ? { ...x, count: v } : x) }))} />}
                      <td className="text-center">
                        <input type="checkbox" disabled={!canEdit} checked={c.picked_up} aria-label={`${c.name} เข้ารับแล้ว`}
                          onChange={(e) => { const on = e.currentTarget.checked; patch((d) => ({ ...d, carriers: d.carriers.map((x, k) => k === i ? { ...x, picked_up: on } : x) })); }}
                          className="h-4 w-4 accent-emerald-600" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <table className="ob-grid w-full">
            <thead><tr><th colSpan={4} className="py-2.5 text-[20px]" style={{ background: PINK }}>การตรวจเช็คการปริ้นงาน</th></tr></thead>
            <tbody>
              {day.printChecks.map((p, i) => (
                <tr key={p.id} style={{ background: PINK }}>
                  <td className="!whitespace-normal !px-2 py-1.5 text-[12px] font-bold leading-tight">{p.label}</td>
                  <td className="!p-1">
                    <input disabled={!canEdit} defaultValue={showStamp(p.timestamp)} key={p.timestamp} placeholder="วัน/เดือน/ปี, ชม:นาที" aria-label={`${p.label} เวลา`}
                      onBlur={(e) => {
                        const v = e.currentTarget.value.trim();
                        const t = v ? readStamp(v) : '';
                        if (t === null) { e.currentTarget.value = showStamp(p.timestamp); return; }
                        if (t !== p.timestamp) setCheck(i, { timestamp: t });
                      }}
                      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                      className="h-7 w-[146px] rounded border border-slate-300 bg-white px-1.5 text-[12px] tabular-nums outline-none focus:ring-2 focus:ring-emerald-600" />
                  </td>
                  <td className="!p-1">
                    <select disabled={!canEdit} value={p.done ? 'ดำเนินการแล้ว' : ''} aria-label={`${p.label} สถานะ`}
                      onChange={(e) => { const done = !!e.currentTarget.value; setCheck(i, { done, timestamp: done ? (p.timestamp || nowStamp()) : '' }); }}
                      className={`h-7 w-[132px] rounded-full border-0 py-0 pl-2 pr-5 text-[12px] font-bold ${p.done ? 'bg-emerald-700 text-white' : 'bg-white text-slate-500'}`}>
                      <option value="">ยังไม่ทำ</option><option value="ดำเนินการแล้ว">ดำเนินการแล้ว</option>
                    </select>
                  </td>
                  <td className="!p-1">
                    <select disabled={!canEdit} value={p.responsible} aria-label={`${p.label} ผู้รับผิดชอบ`}
                      onChange={(e) => {
                        let v = e.currentTarget.value;
                        if (v === '__new') { v = (window.prompt('ชื่อผู้รับผิดชอบ') ?? '').trim(); if (!v) return; }
                        setCheck(i, { responsible: v });
                      }}
                      className="h-7 w-[84px] rounded border border-slate-300 bg-white py-0 pl-1.5 pr-5 text-[12px]">
                      <option value="">—</option>
                      {[...new Set([...people, p.responsible].filter(Boolean))].map((n) => <option key={n} value={n}>{n}</option>)}
                      <option value="__new">+ เพิ่มชื่อ…</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
});
