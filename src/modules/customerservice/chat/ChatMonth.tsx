import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { bangkokToday } from '@/lib/timezone';
import { dayList, monthName, thDay, TH_MONTH_LONG } from '@/modules/ordercenter/book/model';
import { AddBtn, DayPicker, EditText, ask } from '@/modules/ordercenter/book/cells';
import { isoLocal, nowStamp, readStamp } from '@/modules/ordercenter/book/stamp';
import { DATE_BG, blankGroups, defaultGroups, doneCount, groupColor, isEmpty, lateBy, rounds, type ChatDay, type Group, type Round } from './model';

export type Status = { kind: 'idle' | 'saving' | 'saved' | 'error'; text?: string };
/** Change one day; with `layout` the change is to the sheet itself (names, rows) and later empty days follow it. */
type Patch = (fn: (d: ChatDay) => ChatDay, layout?: boolean) => void;
type Row = { id: string; log_date: string; groups: Group[] };

const LAST_BY = 'aap:chat-by';
/** The day is in the block's header, so a round shows its time only ("9:43:09"). */
const showTime = (s: string) => { const m = s ? isoLocal(s).match(/T(\d{2}):(\d{2}):?(\d{2})?/) : null; return m ? `${+m[1]}:${m[2]}:${m[3] ?? '00'}` : ''; };
/** "9:43", "09.43", "9:43:09" (on `date`) or a full "12/12/2026, 9:43:09"; null when unreadable. */
const readTime = (v: string, date: string) => {
  const m = v.trim().match(/^(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?$/);
  if (m && +m[1] < 24 && +m[2] < 60) return `${date}T${m[1].padStart(2, '0')}:${m[2]}:${m[3] ?? '00'}`;
  return readStamp(v);
};
export const missingTable = (m: string) => /cs_chat_logs|does not exist|schema cache/i.test(m);
const SQL_HINT = ' — ให้แอดมินรัน SQL ไฟล์ 20261212190000_cs_chat_logs.sql หนึ่งครั้ง';

/** One month tab of the chat workbook: a block per day exactly like the file. Every cell saves by itself. */
export function ChatMonth({ ym, canEdit, onStatus }: { ym: string; canEdit: boolean; onStatus: (s: Status) => void }) {
  const { user } = useAuth();
  const [days, setDays] = useState<Record<string, ChatDay>>({});
  const [loading, setLoading] = useState(true);
  const timers = useRef(new Map<string, number>());
  const latest = useRef(days);
  latest.current = days;
  const today = bangkokToday();
  const list = useMemo(() => dayList(ym), [ym]);

  useEffect(() => {
    let off = false;
    setLoading(true);
    (async () => {
      const [{ data: rows, error }, { data: prev }] = await Promise.all([
        supabase.from('cs_chat_logs').select('id, log_date, groups').gte('log_date', list[0]).lte('log_date', list[list.length - 1]),
        supabase.from('cs_chat_logs').select('id, log_date, groups').lt('log_date', list[0]).order('log_date', { ascending: false }).limit(1),
      ]);
      if (off) return;
      if (error) onStatus({ kind: 'error', text: missingTable(error.message) ? `ยังไม่มีตารางบันทึกเวลาตอบแชท${SQL_HINT}` : error.message });
      const saved = new Map(((rows ?? []) as Row[]).map((r) => [r.log_date, r]));
      // a day never saved copies the layout of the closest earlier day (new stores / rounds carry on)
      let base: Group[] = (prev?.[0] as Row | undefined)?.groups ?? defaultGroups();
      if (!base.length) base = defaultGroups();
      const out: Record<string, ChatDay> = {};
      for (const d of list) {
        const s = saved.get(d);
        if (s && s.groups?.length) { out[d] = { id: s.id, date: d, groups: s.groups }; base = s.groups; } else out[d] = { id: s?.id ?? null, date: d, groups: blankGroups(base) };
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
    const { data, error } = await supabase.from('cs_chat_logs')
      .upsert({ log_date: date, groups: d.groups, updated_at: new Date().toISOString(), ...(d.id ? {} : { created_by: user?.id ?? null }) }, { onConflict: 'log_date' })
      .select('id');
    if (error || !data?.length) {
      const m = error?.message ?? 'บันทึกไม่ได้';
      onStatus({ kind: 'error', text: missingTable(m) || /row-level/i.test(m) ? `บันทึกไม่ได้${SQL_HINT}` : m });
      return;
    }
    const id = (data[0] as { id: string }).id;
    if (!d.id) setDays((m) => ({ ...m, [date]: { ...m[date], id } }));
    onStatus({ kind: 'saved' });
  }, [user?.id, onStatus]);

  const patchers = useMemo(() => {
    const m: Record<string, Patch> = {};
    for (const d of list) m[d] = (fn, layout) => {
      setDays((all) => {
        const next = { ...all, [d]: fn(all[d]) };
        if (layout) for (const x of Object.keys(all)) if (x > d && !all[x].id && isEmpty(all[x])) next[x] = { ...all[x], groups: blankGroups(next[d].groups) };
        return next;
      });
      const t = timers.current.get(d);
      if (t) window.clearTimeout(t);
      timers.current.set(d, window.setTimeout(() => { timers.current.delete(d); void save(d); }, 600));
    };
    return m;
  }, [list, save]);
  useEffect(() => () => { for (const [d, t] of timers.current) { window.clearTimeout(t); void save(d); } timers.current.clear(); }, [ym, save]);

  const totals = useMemo(() => Object.fromEntries(Object.entries(days).map(([d, x]) => [d, doneCount(x)])), [days]);
  const people = useMemo(() => [...new Set(Object.values(days).flatMap((d) => rounds(d).map((x) => x.by.trim())).filter(Boolean))].sort(), [days]);
  const month = useMemo(() => {
    let done = 0, all = 0, late = 0;
    const by = new Map<string, number>();
    for (const d of Object.values(days)) {
      if (d.date > today) continue;
      for (const x of rounds(d)) {
        all++;
        if (!x.done) continue;
        done++;
        if ((lateBy(x) ?? 0) > 60) late++;
        if (x.by.trim()) by.set(x.by.trim(), (by.get(x.by.trim()) ?? 0) + 1);
      }
    }
    return { done, all, late, by: [...by].sort((a, b) => b[1] - a[1]) };
  }, [days, today]);

  const [current, setCurrent] = useState(() => (today.slice(0, 7) === ym ? today : `${ym}-01`));
  useEffect(() => {
    if (loading) return;
    const io = new IntersectionObserver((es) => {
      const hit = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (hit) setCurrent(hit.target.id.slice(3));
    }, { rootMargin: '-25% 0px -65% 0px' });
    document.querySelectorAll('section.cb-day').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [loading, ym]);
  useEffect(() => { if (!loading && today.slice(0, 7) === ym) document.getElementById(`cb-${today}`)?.scrollIntoView({ block: 'start' }); }, [loading]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = useCallback((d: string) => { setCurrent(d); document.getElementById(`cb-${d}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, []);

  if (loading) return <div className="flex items-center justify-center gap-2 py-20 text-[var(--ink-3)]"><Loader2 className="animate-spin" size={18} />กำลังโหลด {monthName(ym)}…</div>;

  return (
    <div className="space-y-6">
      {/* title of the tab, rows 1–3 of the file */}
      <div className="flex flex-wrap items-stretch gap-3">
        <div className="border border-slate-400 text-center">
          <p className="px-6 py-1.5 text-[22px] font-black" style={{ background: '#FFE599' }}>บันทึกเวลาตอบแชทประจำเดือน</p>
          <p className="border-t border-slate-400 py-1 text-[18px] font-black text-red-600" style={{ background: '#FFF2CC' }}>เดือน {TH_MONTH_LONG[Number(ym.slice(5, 7)) - 1]} {Number(ym.slice(0, 4)) + 543}</p>
        </div>
        <div className="flex flex-col justify-center gap-1.5 rounded border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800">
          <p><b className="tabular-nums">{month.done.toLocaleString()}</b> / {month.all.toLocaleString()} รอบที่ทำแล้วถึงวันนี้ {month.late > 0 && <span className="ml-2 font-semibold text-amber-700">· ช้ากว่าแพลนเกิน 1 ชม. {month.late} รอบ</span>}</p>
          <p className="flex flex-wrap gap-1">{month.by.map(([n, c]) => <span key={n} className="rounded-full bg-white px-2 py-0.5 text-xs font-bold ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700">{n} <span className="tabular-nums text-emerald-700">{c}</span></span>)}</p>
        </div>
      </div>

      <DayPicker slotId="cb-day-slot" unit="รอบที่ทำแล้ว" ym={ym} list={list} totals={totals} today={today} current={current} onPick={go} />

      <div className="space-y-8 overflow-x-auto pb-2">
        {list.map((d) => <DayBlock key={d} day={days[d]} today={d === today} canEdit={canEdit} canTick patch={patchers[d]} people={people} />)}
      </div>
    </div>
  );
}

/** One day like the file: per store group, the chat rounds on the left, the stores and the promote rounds on the right. */
const DayBlock = memo(function DayBlock({ day, today, canEdit, canTick, patch, people }: { day: ChatDay; today: boolean; canEdit: boolean; canTick: boolean; patch: Patch; people: string[] }) {
  const editGroup = (gi: number, fn: (g: Group) => Group | null) => patch((d) => ({ ...d, groups: d.groups.flatMap((g, i) => { if (i !== gi) return [g]; const r = fn(g); return r ? [r] : []; }) }), true);
  const setRound = (gi: number, kind: 'chat' | 'promo', ri: number, v: Partial<Round>) =>
    patch((d) => ({ ...d, groups: d.groups.map((g, i) => i !== gi ? g : { ...g, [kind]: g[kind].map((x, k) => k === ri ? { ...x, ...v } : x) }) }));
  const tick = (gi: number, kind: 'chat' | 'promo', ri: number, x: Round, on: boolean) => {
    let by = x.by;
    if (on && !by) { try { by = localStorage.getItem(LAST_BY) ?? ''; } catch { /* private mode */ } }
    setRound(gi, kind, ri, on ? { done: true, time: x.time || nowStamp(), by } : { done: false, time: '' });
  };
  const addGroup = () => { const n = ask('ชื่อกลุ่มร้านค้าใหม่ (เช่น ร้านค้าสาขาใหม่)'); if (n) patch((d) => ({ ...d, groups: [...d.groups, { ...blankGroups([d.groups[d.groups.length - 1] ?? defaultGroups()[0]])[0], name: n, stores: [['Shopee', 'Lazada', '', 'TikTok'], ['1.', '', '', '']] }] }), true); };

  const roundTable = (g: Group, gi: number, kind: 'chat' | 'promo', bg: { head: string; row: string }) => {
    const list = g[kind];
    return (
      <table className="ob-grid">
        <thead>
          <tr style={{ background: bg.head }} className="text-[12px] sm:text-[14px]">
            <th className="w-[116px] sm:w-44">{kind === 'chat' ? 'แพลนเวลา' : 'แพลนเวลาโปรโมท'}</th>
            <th className="w-14 sm:w-20">{kind === 'chat' ? 'ตอบแล้ว' : 'โปรโมทแล้ว'}</th>
            <th className="w-[84px] sm:w-32">เวลา</th>
            <th className="w-[76px] sm:w-28">ผู้ดำเนินการ</th>
          </tr>
        </thead>
        <tbody>
          {list.map((x, ri) => {
            const late = lateBy(x);
            return (
              <tr key={ri} style={{ background: bg.row }}>
                <td className="font-semibold">
                  <EditText v={x.label} canEdit={canEdit} label={`${g.name} แพลนเวลา`}
                    on={(v) => editGroup(gi, (q) => ({ ...q, [kind]: q[kind].map((y, k) => k === ri ? { ...y, label: v } : y) }))}
                    onRemove={() => editGroup(gi, (q) => ({ ...q, [kind]: q[kind].filter((_, k) => k !== ri) }))} />
                </td>
                <td className="text-center">
                  <input type="checkbox" disabled={!canTick} checked={x.done} aria-label={`${g.name} ${x.label} ทำแล้ว`}
                    onChange={(e) => tick(gi, kind, ri, x, e.currentTarget.checked)} className="h-5 w-5 accent-emerald-700" />
                </td>
                <td className="!p-0.5">
                  {canTick ? (
                    <input defaultValue={showTime(x.time)} key={x.time} aria-label={`${x.label} เวลา`} placeholder={x.done ? '' : '—'}
                      title={late !== null && late > 60 ? `ช้ากว่าแพลน ${Math.floor(late / 60)} ชม. ${late % 60} นาที` : undefined}
                      onBlur={(e) => {
                        const v = e.currentTarget.value.trim();
                        const t = v ? readTime(v, day.date) : '';
                        if (t === null) { e.currentTarget.value = showTime(x.time); return; }
                        if (t !== x.time) setRound(gi, kind, ri, { time: t, done: !!t || x.done });
                      }}
                      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                      className={`h-8 w-full bg-transparent px-1.5 text-[12px] tabular-nums outline-none focus:bg-white focus:ring-2 focus:ring-emerald-600 ${late !== null && late > 60 ? 'font-bold text-red-600' : ''}`} />
                  ) : <span className={`px-1.5 text-[12px] tabular-nums ${late !== null && late > 60 ? 'font-bold text-red-600' : ''}`}>{showTime(x.time)}</span>}
                </td>
                <td className="!p-0.5">
                  <select disabled={!canTick} value={x.by} aria-label={`${x.label} ผู้ดำเนินการ`}
                    onChange={(e) => {
                      let v = e.currentTarget.value;
                      if (v === '__new') { v = ask('ชื่อผู้ดำเนินการ'); if (!v) return; }
                      if (v) { try { localStorage.setItem(LAST_BY, v); } catch { /* private mode */ } }
                      setRound(gi, kind, ri, { by: v });
                    }}
                    className="h-8 w-full rounded border-0 bg-transparent py-0 pl-1 pr-5 text-[12px] font-semibold focus:ring-2 focus:ring-emerald-600">
                    <option value="">—</option>
                    {[...new Set([...people, x.by].filter(Boolean))].map((n) => <option key={n} value={n}>{n}</option>)}
                    <option value="__new">+ เพิ่มชื่อ…</option>
                  </select>
                </td>
              </tr>
            );
          })}
          {canEdit && (
            <tr style={{ background: bg.row }}><td colSpan={4} className="!py-0.5">
              <AddBtn onClick={() => { const n = ask(kind === 'chat' ? 'แพลนเวลาใหม่ (เช่น 20.00น.-ตอบแชท)' : 'แพลนเวลาโปรโมทใหม่ (เช่น 20.00น.โปรโมท)'); if (n) editGroup(gi, (q) => ({ ...q, [kind]: [...q[kind], { label: n, done: false, time: '', by: '' }] })); }}>{kind === 'chat' ? 'รอบตอบแชท' : 'รอบโปรโมท'}</AddBtn>
            </td></tr>
          )}
        </tbody>
      </table>
    );
  };

  return (
    <section id={`cb-${day.date}`} className={`cb-day w-max scroll-mt-4 ${today ? 'outline outline-[3px] outline-offset-4 outline-[var(--brand)]' : ''}`}>
      <table className="ob-grid mb-3">
        <tbody>
          <tr style={{ background: DATE_BG }}><th className="w-44 text-[18px]">วันที่</th></tr>
          <tr style={{ background: DATE_BG }}><td className="text-center text-[16px] font-black">{thDay(day.date)}{today && <span className="ml-2 rounded bg-[var(--brand)] px-1.5 text-[11px] text-white">วันนี้</span>}</td></tr>
        </tbody>
      </table>
      <div className="space-y-4">
        {day.groups.map((g, gi) => {
          const c = groupColor(g.name, gi);
          const ncol = Math.max(1, ...g.stores.map((r) => r.length));
          return (
            <div key={gi} className="flex flex-col items-start gap-3 lg:flex-row lg:gap-4">
              <div>
                <div className="border border-b-0 border-slate-400 px-2 py-1.5 text-[18px] font-black sm:text-[20px]" style={{ background: c.head }}>
                  <EditText v={g.name} canEdit={canEdit} label="ชื่อกลุ่มร้านค้า" on={(v) => editGroup(gi, (q) => ({ ...q, name: v }))} onRemove={() => editGroup(gi, () => null)} />
                </div>
                {roundTable(g, gi, 'chat', c)}
              </div>
              <div className="space-y-3">
                <table className="ob-grid">
                  <tbody>
                    {g.stores.map((row, ri) => (
                      <tr key={ri} style={{ background: c.head }} className={ri === 0 ? 'text-[14px]' : 'text-[12px]'}>
                        {Array.from({ length: ncol }, (_, k) => (
                          <td key={k} className="w-24 font-bold sm:w-36">
                            <EditText v={row[k] ?? ''} canEdit={canEdit} label={`${g.name} ร้านค้า`}
                              on={(v) => editGroup(gi, (q) => ({ ...q, stores: q.stores.map((r2, a) => a !== ri ? r2 : Array.from({ length: ncol }, (_, b) => (b === k ? v : r2[b] ?? ''))) }))}
                              onRemove={() => editGroup(gi, (q) => ({ ...q, stores: q.stores.map((r2, a) => a !== ri ? r2 : r2.map((x, b) => (b === k ? '' : x))).filter((r2) => r2.some(Boolean)) }))} />
                          </td>
                        ))}
                      </tr>
                    ))}
                    {canEdit && (
                      <tr><td colSpan={ncol} className="!py-0.5">
                        <span className="flex gap-1">
                          <AddBtn onClick={() => editGroup(gi, (q) => ({ ...q, stores: [...q.stores, Array(ncol).fill('') as string[]] }))}>แถวร้าน</AddBtn>
                          <AddBtn onClick={() => editGroup(gi, (q) => ({ ...q, stores: q.stores.map((r2) => [...r2, ...Array(Math.max(0, ncol - r2.length)).fill(''), '']) }))}>คอลัมน์</AddBtn>
                        </span>
                      </td></tr>
                    )}
                  </tbody>
                </table>
                {roundTable(g, gi, 'promo', c)}
              </div>
            </div>
          );
        })}
        {canEdit && <AddBtn onClick={addGroup}>กลุ่มร้านค้า</AddBtn>}
      </div>
    </section>
  );
});
