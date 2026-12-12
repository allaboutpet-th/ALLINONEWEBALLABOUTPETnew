import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { AddBtn, DayPicker, EditText, ask, uid } from './cells';
import { nowStamp, readStamp, showStamp } from './stamp';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { bangkokToday } from '@/lib/timezone';
import type { DailyOrderLog } from '../types';
import { ALLABOUT, BUDDY, PINK, blankFrom, carrierCount, dayList, dayTotal, defaultDay, monthName, platColor, rowSum, tableSum, thDay, type Day } from './model';

type Status = { kind: 'idle' | 'saving' | 'saved' | 'error'; text?: string };
/** Change one day; with `layout` the change is to the sheet itself (names, rows, columns) and later empty days follow it. */
type Patch = (fn: (d: Day) => Day, layout?: boolean) => void;

const fromLog = (l: DailyOrderLog): Day & { auto: boolean } => {
  const pd = (l.platform_data ?? {}) as { sections?: Day['sections']; auto?: boolean };
  return { id: l.id, date: l.log_date, sections: pd.sections ?? [], carriers: l.carrier_list ?? [], printChecks: l.print_checks ?? [], auto: !!pd.auto };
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
    for (const d of dayList(ym)) m[d] = (fn, layout) => {
      setDays((all) => {
        const next = { ...all, [d]: { ...(fn(all[d]) as Day & { auto: boolean }), auto: all[d].auto } };
        if (layout) for (const x of Object.keys(all)) if (x > d && !all[x].id && !dayTotal(all[x])) next[x] = { ...blankFrom(next[d], x), id: null, auto: true };
        return next;
      });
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

  const totals = useMemo(() => Object.fromEntries(Object.entries(days).map(([d, x]) => [d, dayTotal(x)])), [days]);
  // which day block is on screen, for the picker
  const [current, setCurrent] = useState(() => (today.slice(0, 7) === ym ? today : `${ym}-01`));
  useEffect(() => {
    if (loading) return;
    const io = new IntersectionObserver((es) => {
      const hit = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (hit) setCurrent(hit.target.id.slice(3));
    }, { rootMargin: '-25% 0px -65% 0px' });
    document.querySelectorAll('section.ob-day').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [loading, ym]);
  // open on today when this is the current month
  useEffect(() => { if (!loading && today.slice(0, 7) === ym) document.getElementById(`ob-${today}`)?.scrollIntoView({ block: 'start' }); }, [loading]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = useCallback((d: string) => { setCurrent(d); document.getElementById(`ob-${d}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, []);

  const people = useMemo(() => [...new Set(Object.values(days).flatMap((d) => d.printChecks.map((p) => p.responsible.trim())).filter(Boolean))].sort(), [days]);
  if (loading) return <div className="flex items-center justify-center gap-2 py-20 text-[var(--ink-3)]"><Loader2 className="animate-spin" size={18} />กำลังโหลด {monthName(ym)}…</div>;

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

      <DayPicker slotId="ob-day-slot" unit="ออเดอร์" ym={ym} list={list} totals={totals} today={today} current={current} onPick={go} />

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
  type Sec = Day['sections'][number];
  type Tab = Sec['tables'][number];
  const setCount = (si: number, ti: number, xi: number, ci: number, n: number) => patch((d) => ({
    ...d, sections: d.sections.map((s, a) => a !== si ? s : { ...s, tables: s.tables.map((t, b) => b !== ti ? t : { ...t, data: { ...t.data, stores: t.data.stores.map((x, c) => c !== xi ? x : { ...x, counts: x.counts.map((v, k) => k === ci ? n : v) }) } }) }),
  }));
  const setCheck = (i: number, v: Partial<Day['printChecks'][number]>) => patch((d) => ({ ...d, printChecks: d.printChecks.map((x, k) => k === i ? { ...x, ...v } : x) }));
  // ---- layout edits (names, rows, columns); later empty days of the month follow ----
  const editSec = (si: number, fn: (s: Sec) => Sec | null) => patch((d) => ({ ...d, sections: d.sections.flatMap((s, a) => { if (a !== si) return [s]; const r = fn(s); return r ? [r] : []; }) }), true);
  const editTab = (si: number, ti: number, fn: (t: Tab) => Tab | null) => editSec(si, (s) => { const tables = s.tables.flatMap((t, b) => { if (b !== ti) return [t]; const r = fn(t); return r ? [r] : []; }); return tables.length ? { ...s, tables } : null; });
  const newTable = (name: string, like?: Tab): Tab => ({ name, data: { carriers: like ? [...like.data.carriers] : ['ขนส่ง 1'], stores: (like?.data.stores ?? [{ id: '', name: 'ร้านใหม่', counts: [] }]).map((x) => ({ id: uid('s'), name: x.name, counts: Array((like?.data.carriers.length ?? 1)).fill(0) as number[] })) } });
  const addPlatform = () => { const n = ask('ชื่อแพลตฟอร์มใหม่ (เช่น Facebook)'); if (n) patch((d) => ({ ...d, sections: [...d.sections, { name: n, color: 'bg-slate-500', tables: [newTable('ขนส่ง')] }] }), true); };

  return (
    <section id={`ob-${day.date}`} className={`ob-day w-max scroll-mt-40 ${today ? 'outline outline-[3px] outline-offset-2 outline-[var(--brand)]' : ''}`}>
      {/* date bar across the whole day */}
      <div className="border border-b-0 border-slate-400 text-center" style={{ background: PINK }}>
        <p className="py-0.5 text-[15px] font-black">วันที่</p>
        <p className="border-t border-slate-400 py-0.5 text-[14px] font-black" style={{ background: '#FFEAFD' }}>{thDay(day.date)}{today && <span className="ml-2 rounded bg-[var(--brand)] px-1.5 text-[11px] text-white">วันนี้</span>}</p>
      </div>
      <div className="flex flex-col items-start xl:flex-row xl:items-stretch">
        {/* every platform in one sheet; the platform name runs down its whole block */}
        <div className="flex flex-col">
          <table className="ob-grid ob-tight">
            <tbody>
              {day.sections.map((s, si) => {
                const c = platColor(s.name);
                const span = s.tables.reduce((a, t) => a + 2 + t.data.stores.length + (canEdit ? 1 : 0), 0);
                const wide = Math.max(...s.tables.map((t) => t.data.carriers.length));
                return s.tables.map((t, ti) => {
                  const n = t.data.carriers.length, one = n === 1;
                  const fill = (k: number, head: boolean) => (head ? <th key={`p${k}`} /> : <td key={`p${k}`} style={{ background: n < wide ? '#999' : c.cell }} />);
                  const pad = (head: boolean) => (one ? [] : Array.from({ length: cols - n }, (_, k) => fill(k, head)));
                  return [
                    <tr key={`h${si}-${ti}`} style={{ background: c.head }}>
                      {ti === 0 && (
                        <th rowSpan={span} className="w-24 text-[15px]">
                          <EditText v={s.name} canEdit={canEdit} label="ชื่อแพลตฟอร์ม" on={(v) => editSec(si, (x) => ({ ...x, name: v }))} onRemove={() => editSec(si, () => null)} />
                          {canEdit && <AddBtn className="mt-2" onClick={() => { const nm = ask(`ชื่อตารางใหม่ของ ${s.name} (เช่น ( Drop OFF ))`); if (nm) editSec(si, (x) => ({ ...x, tables: [...x.tables, newTable(nm, x.tables[x.tables.length - 1])] })); }}>ตาราง</AddBtn>}
                        </th>
                      )}
                      <th rowSpan={2} className="w-28">ร้านค้า</th>
                      <th colSpan={cols}>
                        <span className="flex items-center justify-center gap-2">
                          <EditText v={t.name} canEdit={canEdit} label={`ชื่อตาราง ${s.name}`} on={(v) => editTab(si, ti, (x) => ({ ...x, name: v }))} onRemove={() => editTab(si, ti, () => null)} />
                          {canEdit && <AddBtn onClick={() => { const nm = ask('ชื่อขนส่งใหม่ (คอลัมน์)'); if (nm) editTab(si, ti, (x) => ({ ...x, data: { carriers: [...x.data.carriers, nm], stores: x.data.stores.map((y) => ({ ...y, counts: [...y.counts, 0] })) } })); }}>ขนส่ง</AddBtn>}
                        </span>
                      </th>
                      <th rowSpan={2} className="w-16">รวมออเดอร์ร้าน</th>
                      <th rowSpan={2} className="w-24">{s.name} {t.name.replace(/[\d.:-]+น?\.?$/, '').replace(/^ขนส่ง$/, '').trim()} รวม</th>
                    </tr>,
                    <tr key={`c${si}-${ti}`} style={{ background: c.head }}>
                      {t.data.carriers.map((name, k) => (
                        <th key={k} colSpan={one ? cols : 1} className={`w-[92px] ${/delivery/i.test(name) ? (/spx\)/i.test(name) ? 'text-red-600' : 'text-blue-700') : ''}`}>
                          <EditText v={name} canEdit={canEdit} label={`ชื่อขนส่ง ${t.name}`}
                            on={(v) => editTab(si, ti, (x) => ({ ...x, data: { ...x.data, carriers: x.data.carriers.map((q, j) => j === k ? v : q) } }))}
                            onRemove={n > 1 ? () => editTab(si, ti, (x) => ({ ...x, data: { carriers: x.data.carriers.filter((_, j) => j !== k), stores: x.data.stores.map((y) => ({ ...y, counts: y.counts.filter((_, j) => j !== k) })) } })) : undefined} />
                        </th>
                      ))}
                      {pad(true)}
                    </tr>,
                    ...t.data.stores.map((x, xi) => (
                      <tr key={`${si}-${ti}-${x.id}`}>
                        <td style={{ background: c.head }} className="text-center font-bold">
                          <EditText v={x.name} canEdit={canEdit} label={`ชื่อร้าน ${s.name}`}
                            on={(v) => editTab(si, ti, (q) => ({ ...q, data: { ...q.data, stores: q.data.stores.map((y, j) => j === xi ? { ...y, name: v } : y) } }))}
                            onRemove={t.data.stores.length > 1 ? () => editTab(si, ti, (q) => ({ ...q, data: { ...q.data, stores: q.data.stores.filter((_, j) => j !== xi) } })) : undefined} />
                        </td>
                        {x.counts.map((v, ci) => <NumCell key={ci} v={v} span={one ? cols : undefined} bg={c.cell} canEdit={canEdit} label={`${day.date} ${s.name} ${x.name} ${t.data.carriers[ci]}`} on={(v2) => setCount(si, ti, xi, ci, v2)} />)}
                        {pad(false)}
                        <td style={{ background: c.cell }} className="text-center font-bold tabular-nums">{rowSum(x.counts)}</td>
                        {xi === 0 && <td rowSpan={t.data.stores.length + (canEdit ? 1 : 0)} style={{ background: c.head }} className="text-center align-middle text-[22px] font-black tabular-nums">{tableSum(t)}</td>}
                      </tr>
                    )),
                    ...(canEdit ? [
                      <tr key={`a${si}-${ti}`}>
                        <td className="!py-0.5 text-center" style={{ background: c.cell }}>
                          <AddBtn onClick={() => { const nm = ask(`ชื่อร้านใหม่ใน ${s.name} ${t.name}`); if (nm) editTab(si, ti, (q) => ({ ...q, data: { ...q.data, stores: [...q.data.stores, { id: uid('s'), name: nm, counts: q.data.carriers.map(() => 0) }] } })); }}>ร้าน</AddBtn>
                        </td>
                        <td colSpan={cols + 1} style={{ background: c.cell }} />
                      </tr>,
                    ] : []),
                  ];
                });
              })}
            </tbody>
          </table>
          {canEdit && <div className="border-x border-b border-slate-400 bg-slate-50 p-1"><AddBtn onClick={addPlatform}>แพลตฟอร์ม</AddBtn></div>}
        </div>

        {/* right side, glued to the sheet like columns J–M */}
        <div className="mt-3 flex flex-col self-start border border-slate-400 xl:mt-0 xl:border-l-0" style={{ background: PINK }}>
          <div className="flex flex-col items-stretch sm:flex-row">
            <div className="flex flex-col border-b border-slate-400 text-center sm:w-40 sm:border-b-0 sm:border-r" style={{ background: '#FFEAFD' }}>
              <p className="border-b border-slate-400 px-2 py-3 text-[15px] font-black" style={{ background: PINK }}>ออเดอร์รวมทั้งหมด</p>
              <p className="grid flex-1 place-items-center py-2 text-[44px] font-black leading-none tabular-nums">{total.toLocaleString()}</p>
              <p className="border-t border-slate-400 py-3 text-[18px] font-black" style={{ background: PINK }}>ออเดอร์</p>
            </div>
            <table className="ob-grid ob-tight">
              <thead><tr style={{ background: PINK }}><th className="w-44">ขนส่ง</th><th className="w-24">จำนวนออเดอร์</th><th className="w-16">ขนส่งเข้ารับแล้ว</th></tr></thead>
              <tbody>
                {day.carriers.map((c, i) => {
                  const auto = day.auto ? carrierCount(day, c.name) : null;
                  const bg = carrierBg(c.name);
                  return (
                    <tr key={c.id} style={{ background: bg }}>
                      <td className={`!whitespace-normal py-1.5 font-semibold ${/^ส่งด่วน/.test(c.name) ? 'text-blue-700' : ''}`}>
                        <EditText v={c.name} canEdit={canEdit} label="ชื่อขนส่ง"
                          on={(v) => patch((d) => ({ ...d, carriers: d.carriers.map((x, k) => k === i ? { ...x, name: v } : x) }), true)}
                          onRemove={() => patch((d) => ({ ...d, carriers: d.carriers.filter((_, k) => k !== i) }), true)} />
                      </td>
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
                {canEdit && (
                  <tr style={{ background: '#FFEAFD' }}><td colSpan={3} className="!py-0.5">
                    <AddBtn onClick={() => { const nm = ask('ชื่อขนส่งใหม่'); if (nm) patch((d) => ({ ...d, carriers: [...d.carriers, { id: uid('c'), name: nm, count: 0, picked_up: false }] }), true); }}>ขนส่ง</AddBtn>
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>
          <table className="ob-grid w-full">
            <thead><tr><th colSpan={4} className="py-2.5 text-[20px]" style={{ background: PINK }}>การตรวจเช็คการปริ้นงาน</th></tr></thead>
            <tbody>
              {day.printChecks.map((p, i) => (
                <tr key={p.id} style={{ background: PINK }}>
                  <td className="!whitespace-normal !px-2 py-1.5 text-[12px] font-bold leading-tight">
                    <EditText v={p.label} canEdit={canEdit} label="ชื่อรายการตรวจ"
                      on={(v) => patch((d) => ({ ...d, printChecks: d.printChecks.map((x, k) => k === i ? { ...x, label: v } : x) }), true)}
                      onRemove={() => patch((d) => ({ ...d, printChecks: d.printChecks.filter((_, k) => k !== i) }), true)} />
                  </td>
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
              {canEdit && (
                <tr style={{ background: '#FFEAFD' }}><td colSpan={4} className="!py-0.5">
                  <AddBtn onClick={() => { const nm = ask('ชื่อรายการตรวจใหม่ (เช่น ปริ้นออเดอร์ รอบเย็น)'); if (nm) patch((d) => ({ ...d, printChecks: [...d.printChecks, { id: uid('p'), label: nm, timestamp: '', done: false, responsible: '' }] }), true); }}>รายการตรวจ</AddBtn>
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
});
