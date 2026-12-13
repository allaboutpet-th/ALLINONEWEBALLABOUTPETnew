import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, FileUp, Loader2, TriangleAlert } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { bangkokToday } from '@/lib/timezone';
import { TH_MONTH_LONG, daysIn } from '@/modules/ordercenter/book/model';
import { BRANCHES, ONLINE, ach, branchTotal, coTotal, platformTotal, type Vals } from './config';

/**
 * รายงานยอดขาย V.2 — the sales workbook "2.รายงานยอดขาย ปี 2569" inside the web: a sheet per month with a row per day
 * (six branches + online shops of All About Pet and Buddy) and the "ยอดขายรวม" sheet that adds the months up.
 * Type the numbers; totals, Ach % and averages are worked out like the Excel formulas. Everything saves by itself.
 */

const YEAR = 2026;
const THB = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const fmt = (n: number) => (n ? THB.format(n) : '');
const pct = (n: number) => (n ? `${n.toFixed(1)}%` : '');
const ym = (m: number) => `${YEAR}-${String(m).padStart(2, '0')}`;
const TH_SHORT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const missingTable = (m: string) => /sales_v2_days|does not exist|schema cache/i.test(m);
const friendly = (m: string) => /failed to fetch/i.test(m) ? 'เชื่อมต่อฐานข้อมูลไม่ได้ ลองใหม่อีกครั้ง' : missingTable(m) ? 'ยังไม่มีตาราง — ให้แอดมินรัน SQL ไฟล์ 20261213150000_sales_v2.sql ก่อน' : m;
const LS = 'aap:salesv2-tab';
type Save = { kind: 'idle' | 'saving' | 'saved' | 'error'; text?: string };

const sum = (rows: (Vals | undefined)[]): Vals => {
  const t: Vals = {};
  for (const r of rows) if (r) for (const [k, v] of Object.entries(r)) t[k] = (t[k] ?? 0) + v;
  return t;
};

/** a number cell: shows 12,345 and turns into plain digits while typing; Enter goes down like Excel */
function Num({ v, on, r, c }: { v: number; on: (n: number) => void; r: number; c: string }) {
  return (
    <input key={v} inputMode="decimal" defaultValue={fmt(v)} data-r={r} data-c={c} aria-label={`${c} แถว ${r + 1}`}
      onFocus={(e) => { e.currentTarget.value = v ? String(v) : ''; e.currentTarget.select(); }}
      onBlur={(e) => { const n = Number(e.currentTarget.value.replace(/[^\d.-]/g, '')) || 0; if (n !== v) on(n); else e.currentTarget.value = fmt(v); }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') { e.currentTarget.value = fmt(v); e.currentTarget.blur(); return; }
        if (e.key !== 'Enter' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        e.preventDefault();
        const next = document.querySelector<HTMLInputElement>(`input[data-r="${e.key === 'ArrowUp' ? r - 1 : r + 1}"][data-c="${c}"]`);
        if (next) next.focus(); else e.currentTarget.blur();
      }}
      className="w-full min-w-[68px] bg-transparent px-1 py-0.5 text-right tabular-nums outline-none focus:bg-white focus:ring-2 focus:ring-emerald-600" />
  );
}

const TH = ({ children, span, rows, bg = '#D9EAD3', sticky }: { children?: React.ReactNode; span?: number; rows?: number; bg?: string; sticky?: boolean }) => (
  <th colSpan={span} rowSpan={rows} style={{ background: bg }} className={sticky ? 'sticky left-0 z-20' : ''}>{children}</th>
);
const calc = 'bg-slate-50 text-right tabular-nums text-slate-700 dark:bg-slate-800';
const HEAD = { branch: '#FFE599', a: '#F9CB9C', b: '#B4A7D6', sub: '#FFF2CC' };

export function SalesV2() {
  const { user } = useAuth();
  const today = bangkokToday();
  const [days, setDays] = useState<Record<string, Vals>>({});
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [save, setSave] = useState<Save>({ kind: 'idle' });
  const [needImport, setNeedImport] = useState(false);
  const [importing, setImporting] = useState('');
  const [tick, setTick] = useState(0);
  const [tab, setTab] = useState(() => { try { const t = localStorage.getItem(LS); if (t) return t; } catch { /* private mode */ } return today.startsWith(String(YEAR)) ? today.slice(5, 7) : 'sum'; });
  useEffect(() => { try { localStorage.setItem(LS, tab); } catch { /* private mode */ } }, [tab]);
  const latest = useRef(days);
  latest.current = days;
  const timers = useRef(new Map<string, number>());

  useEffect(() => {
    let off = false; setLoading(true);
    void supabase.from('sales_v2_days').select('day, vals').gte('day', `${YEAR}-01-01`).lte('day', `${YEAR}-12-31`).then(({ data, error }) => {
      if (off) return;
      if (error) { setErr(friendly(error.message)); setLoading(false); return; }
      setErr('');
      const m: Record<string, Vals> = {};
      for (const r of (data ?? []) as { day: string; vals: Vals }[]) m[r.day] = r.vals ?? {};
      setDays(m); setNeedImport(Object.keys(m).length < 200); setLoading(false);
    });
    return () => { off = true; };
  }, [tick]);

  const flush = useCallback(async (day: string) => {
    setSave({ kind: 'saving' });
    const { error } = await supabase.from('sales_v2_days').upsert({ day, vals: latest.current[day] ?? {}, updated_by: user?.id ?? null, updated_at: new Date().toISOString() }, { onConflict: 'day' });
    setSave(error ? { kind: 'error', text: friendly(error.message) } : { kind: 'saved' });
  }, [user?.id]);
  const setVal = useCallback((day: string, key: string, n: number) => {
    setDays((cur) => {
      const v = { ...(cur[day] ?? {}) };
      if (n) v[key] = n; else delete v[key];
      return { ...cur, [day]: v };
    });
    window.clearTimeout(timers.current.get(day));
    timers.current.set(day, window.setTimeout(() => { timers.current.delete(day); void flush(day); }, 600));
  }, [flush]);
  useEffect(() => { const t = timers.current; return () => { for (const [d, h] of t) { window.clearTimeout(h); void flush(d); } t.clear(); }; }, [flush]);

  const runImport = async () => {
    if (!window.confirm('นำข้อมูลจากไฟล์ Excel "รายงานยอดขาย ปี 2569" (ม.ค.–ธ.ค.) เข้าเว็บ?\nวันที่มีข้อมูลในเว็บอยู่แล้วจะไม่ถูกเขียนทับ')) return;
    try {
      setImporting('กำลังโหลดไฟล์…');
      const seed = (await import('./seed.json')).default as { d: string; v: Vals }[];
      for (let i = 0; i < seed.length; i += 60) {
        const { error } = await supabase.from('sales_v2_days').upsert(seed.slice(i, i + 60).map((x) => ({ day: x.d, vals: x.v, updated_by: user?.id ?? null })), { onConflict: 'day', ignoreDuplicates: true });
        if (error) throw error;
        setImporting(`นำเข้า ${Math.min(i + 60, seed.length)}/${seed.length} วัน`);
      }
      setTick((t) => t + 1);
    } catch (e) { setSave({ kind: 'error', text: `นำเข้าไม่สำเร็จ: ${friendly(e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e))}` }); }
    finally { setImporting(''); }
  };

  const tabs = useMemo(() => [{ key: 'sum', label: `ยอดขายรวม ${YEAR + 543}` }, ...TH_SHORT.map((l, i) => ({ key: String(i + 1).padStart(2, '0'), label: TH_MONTH_LONG[i] ?? l }))], []);
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => { bar.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }, [tab, loading]);

  return (
    <div className="flex h-[calc(100dvh-210px)] min-h-[480px] flex-col overflow-hidden rounded-xl bg-white ring-1 ring-slate-300 dark:bg-slate-900 dark:ring-slate-700 lg:h-[calc(100dvh-150px)] lg:min-h-[520px]">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-300 bg-emerald-700 px-3 py-2 text-white">
        <span className="text-[15px] font-black sm:text-base">2.รายงานยอดขาย_ปี_{YEAR + 543}</span>
        <span className="rounded bg-white/15 px-2 py-0.5 text-sm font-bold">{tabs.find((t) => t.key === tab)?.label}</span>
        <span className="ml-auto flex items-center gap-1.5 text-sm">
          {save.kind === 'saving' && <><Loader2 size={14} className="animate-spin" />กำลังบันทึก…</>}
          {save.kind === 'saved' && <><Check size={14} />บันทึกแล้ว</>}
          {save.kind === 'error' && <span className="flex items-center gap-1 rounded bg-red-600 px-2 py-0.5"><TriangleAlert size={14} />{save.text}</span>}
        </span>
      </div>
      {needImport && !err && (
        <div className="flex flex-wrap items-center gap-2 border-b border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <FileUp size={16} />ยังไม่มีข้อมูลจากไฟล์ Excel รายงานยอดขายปี {YEAR + 543} ในเว็บ
          <button disabled={!!importing} onClick={() => void runImport()} className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-md bg-amber-600 px-3 font-bold text-white disabled:opacity-70">
            {importing ? <><Loader2 size={14} className="animate-spin" />{importing}</> : `นำเข้าข้อมูล ม.ค.–ธ.ค. ${YEAR + 543}`}
          </button>
        </div>
      )}
      {err && <p className="m-2 flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700"><TriangleAlert size={15} />{err}<button onClick={() => setTick((t) => t + 1)} className="ml-auto rounded bg-red-600 px-2 py-0.5 text-white">ลองใหม่</button></p>}

      <div className="min-h-0 flex-1 overflow-auto">
        {loading ? <div className="flex items-center justify-center gap-2 py-20 text-slate-500"><Loader2 className="animate-spin" size={18} />กำลังโหลด…</div>
          : tab === 'sum' ? <Summary days={days} />
          : <Month m={Number(tab)} days={days} today={today} setVal={setVal} />}
      </div>

      <div className="flex items-stretch border-t border-slate-300 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
        <div ref={bar} role="tablist" aria-label="ชีต" className="flex min-w-0 flex-1 overflow-x-auto [scrollbar-width:none]">
          {tabs.map((t) => {
            const on = t.key === tab, now = t.key === today.slice(5, 7) && today.startsWith(String(YEAR));
            return (
              <button key={t.key} role="tab" aria-selected={on} onClick={() => setTab(t.key)}
                className={`shrink-0 border-r border-slate-300 px-3.5 py-2 text-sm font-semibold dark:border-slate-700 ${on ? 'bg-white text-emerald-700 shadow-[inset_0_-3px_0_#047857] dark:bg-slate-900 dark:text-emerald-400' : 'text-slate-600 hover:bg-white/60 dark:text-slate-300'}`}>
                {t.label}{now && <span className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-emerald-500 align-middle" />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** one month sheet: a row per day, like the file */
function Month({ m, days, today, setVal }: { m: number; days: Record<string, Vals>; today: string; setVal: (d: string, k: string, n: number) => void }) {
  const list = useMemo(() => Array.from({ length: daysIn(ym(m)) }, (_, i) => `${ym(m)}-${String(i + 1).padStart(2, '0')}`), [m]);
  const total = useMemo(() => sum(list.map((d) => days[d])), [list, days]);
  const dowOf = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();
  const keys: string[] = [];
  return (
    <table className="ob-grid ob-tight min-w-max">
      <thead className="sticky top-0 z-10">
        <tr>
          <TH rows={3} sticky>วันที่</TH>
          {BRANCHES.map((b) => <TH key={b.id} span={b.bills ? 8 : 6} bg={HEAD.branch}>{b.name}</TH>)}
          {ONLINE.map((c) => <TH key={c.id} span={c.platforms.reduce((n, p) => n + p.shops.length + (p.extra ? 1 : 0), 0) + 1} bg={c.id === 'a' ? HEAD.a : HEAD.b}>{c.name}</TH>)}
        </tr>
        <tr>
          {BRANCHES.map((b) => <Fragment key={b.id}><TH rows={2} bg={HEAD.sub}>Target</TH><TH span={b.bills ? 3 : 3} bg={HEAD.sub}>Actual</TH>{b.bills && <><TH rows={2} bg={HEAD.sub}>จำนวนบิล</TH><TH rows={2} bg={HEAD.sub}>เฉลี่ย/บิล</TH></>}<TH rows={2} bg={HEAD.sub}>Total</TH><TH rows={2} bg={HEAD.sub}>Ach %</TH></Fragment>)}
          {ONLINE.map((c) => <Fragment key={c.id}>{c.platforms.map((p) => <TH key={p.id} span={p.shops.length + (p.extra ? 1 : 0)} bg={c.id === 'a' ? '#FCE5CD' : '#D9D2E9'}>{p.name}</TH>)}<TH rows={2} bg={c.id === 'a' ? '#FCE5CD' : '#D9D2E9'}>รวม</TH></Fragment>)}
        </tr>
        <tr>
          {BRANCHES.map((b) => <Fragment key={b.id}><TH bg={HEAD.sub}>Store</TH><TH bg={HEAD.sub}>Line</TH><TH bg={HEAD.sub}>Online</TH></Fragment>)}
          {ONLINE.map((c) => c.platforms.map((p) => <Fragment key={`${c.id}${p.id}`}>{p.shops.map((s) => <TH key={s.key} bg="#FFF2CC">{s.name}</TH>)}{p.extra && <TH bg="#FFF2CC">{p.extra.name}</TH>}</Fragment>))}
        </tr>
      </thead>
      <tbody>
        {list.map((d, r) => {
          const v = days[d], dow = dowOf(d), isToday = d === today;
          const bg = isToday ? '#FFEAFD' : dow === 0 ? '#FDECEA' : dow === 6 ? '#EEF2FF' : undefined;
          return (
            <tr key={d} style={bg ? { background: bg } : undefined}>
              <td className="sticky left-0 z-[5] whitespace-nowrap bg-inherit px-2 font-bold" style={{ background: bg ?? '#fff' }}>{Number(d.slice(8))} {TH_SHORT[m - 1]}{isToday && <span className="ml-1 rounded bg-[var(--brand)] px-1 text-[10px] text-white">วันนี้</span>}</td>
              {BRANCHES.map((b) => {
                const t = branchTotal(v, b.id), tg = v?.[`${b.id}.t`] ?? 0, bills = v?.[`${b.id}.n`] ?? 0;
                return (
                  <Fragment key={b.id}>
                    {(['t', 's', 'l', 'o'] as const).map((k) => <td key={k} className="p-0"><Num v={v?.[`${b.id}.${k}`] ?? 0} r={r} c={`${b.id}.${k}`} on={(n) => setVal(d, `${b.id}.${k}`, n)} /></td>)}
                    {b.bills && <><td className="p-0"><Num v={bills} r={r} c={`${b.id}.n`} on={(n) => setVal(d, `${b.id}.n`, n)} /></td><td className={calc}>{bills ? fmt(Math.round((((v?.[`${b.id}.s`] ?? 0) + (v?.[`${b.id}.l`] ?? 0)) / bills) * 100) / 100) : ''}</td></>}
                    <td className={`${calc} font-bold`}>{fmt(t)}</td>
                    <td className={calc} style={t && tg ? { color: ach(t, tg) >= 100 ? '#15803d' : ach(t, tg) < 70 ? '#b91c1c' : undefined } : undefined}>{tg ? pct(ach(t, tg)) : ''}</td>
                  </Fragment>
                );
              })}
              {ONLINE.map((c) => <Fragment key={c.id}>{c.platforms.map((p) => <Fragment key={p.id}>
                {p.shops.map((s) => { keys.push(s.key); return <td key={s.key} className="p-0"><Num v={v?.[s.key] ?? 0} r={r} c={s.key} on={(n) => setVal(d, s.key, n)} /></td>; })}
                {p.extra && <td className={calc}>{fmt(v?.[p.extra.from] ?? 0)}</td>}
              </Fragment>)}<td className={`${calc} font-bold`}>{fmt(coTotal(v, c))}</td></Fragment>)}
            </tr>
          );
        })}
        <tr className="sticky bottom-0 z-10 font-black" style={{ background: '#D9EAD3' }}>
          <td className="sticky left-0 z-20 px-2" style={{ background: '#D9EAD3' }}>Total</td>
          {BRANCHES.map((b) => {
            const t = branchTotal(total, b.id), tg = total[`${b.id}.t`] ?? 0, bills = total[`${b.id}.n`] ?? 0;
            return (
              <Fragment key={b.id}>
                {(['t', 's', 'l', 'o'] as const).map((k) => <td key={k} className="px-1 text-right tabular-nums">{fmt(total[`${b.id}.${k}`] ?? 0)}</td>)}
                {b.bills && <><td className="px-1 text-right tabular-nums">{fmt(bills)}</td><td className="px-1 text-right tabular-nums">{bills ? fmt(Math.round((((total[`${b.id}.s`] ?? 0) + (total[`${b.id}.l`] ?? 0)) / bills) * 100) / 100) : ''}</td></>}
                <td className="px-1 text-right tabular-nums">{fmt(t)}</td><td className="px-1 text-right tabular-nums">{tg ? pct(ach(t, tg)) : ''}</td>
              </Fragment>
            );
          })}
          {ONLINE.map((c) => <Fragment key={c.id}>{c.platforms.map((p) => <Fragment key={p.id}>{p.shops.map((s) => <td key={s.key} className="px-1 text-right tabular-nums">{fmt(total[s.key] ?? 0)}</td>)}{p.extra && <td className="px-1 text-right tabular-nums">{fmt(total[p.extra.from] ?? 0)}</td>}</Fragment>)}<td className="px-1 text-right tabular-nums">{fmt(coTotal(total, c))}</td></Fragment>)}
        </tr>
      </tbody>
    </table>
  );
}

/** the "ยอดขายรวม" sheet: each month added up from its sheet, plus the whole year */
function Summary({ days }: { days: Record<string, Vals> }) {
  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => sum(Object.entries(days).filter(([d]) => d.startsWith(ym(i + 1))).map(([, v]) => v))), [days]);
  const year = useMemo(() => sum(months), [months]);
  const rows: { label: string; v: Vals; strong?: boolean }[] = [...months.map((v, i) => ({ label: TH_MONTH_LONG[i], v })), { label: 'Total Year', v: year, strong: true }];
  return (
    <table className="ob-grid min-w-max">
      <thead className="sticky top-0 z-10">
        <tr>
          <TH rows={2} sticky>เดือน</TH>
          {BRANCHES.map((b) => <TH key={b.id} span={6} bg={HEAD.branch}>{b.name}</TH>)}
          {ONLINE.map((c) => <TH key={c.id} span={c.platforms.reduce((n, p) => n + p.shops.length, 0) + 1} bg={c.id === 'a' ? HEAD.a : HEAD.b}>{c.name}</TH>)}
        </tr>
        <tr>
          {BRANCHES.map((b) => <Fragment key={b.id}>{['Target', 'Store', 'Line', 'Online', 'Total', 'Ach %'].map((h) => <TH key={h} bg={HEAD.sub}>{h}</TH>)}</Fragment>)}
          {ONLINE.map((c) => <Fragment key={c.id}>{c.platforms.flatMap((p) => p.shops.map((s) => <TH key={s.key} bg="#FFF2CC">{p.id === 'sh' ? 'SP·' : ''}{s.name}</TH>))}<TH bg="#FFF2CC">รวม</TH></Fragment>)}
        </tr>
      </thead>
      <tbody>
        {rows.map(({ label, v, strong }) => (
          <tr key={label} className={strong ? 'font-black' : ''} style={strong ? { background: '#D9EAD3' } : undefined}>
            <td className="sticky left-0 z-[5] whitespace-nowrap px-2 font-bold" style={{ background: strong ? '#D9EAD3' : '#fff' }}>{label}</td>
            {BRANCHES.map((b) => {
              const t = branchTotal(v, b.id), tg = v[`${b.id}.t`] ?? 0;
              return <Fragment key={b.id}>{[tg, v[`${b.id}.s`] ?? 0, v[`${b.id}.l`] ?? 0, v[`${b.id}.o`] ?? 0, t].map((x, i) => <td key={i} className="px-1.5 text-right tabular-nums">{fmt(x)}</td>)}<td className={`px-1.5 text-right tabular-nums ${tg && t ? (ach(t, tg) >= 100 ? 'text-emerald-700' : ach(t, tg) < 70 ? 'text-red-700' : '') : ''}`}>{tg && t ? pct(ach(t, tg)) : ''}</td></Fragment>;
            })}
            {ONLINE.map((c) => <Fragment key={c.id}>{c.platforms.flatMap((p) => p.shops.map((s) => <td key={s.key} className="px-1.5 text-right tabular-nums">{fmt(v[s.key] ?? 0)}</td>))}<td className="px-1.5 text-right font-bold tabular-nums">{fmt(coTotal(v, c))}</td></Fragment>)}
          </tr>
        ))}
        <tr><td colSpan={2} className="border-0 pt-2 text-xs text-slate-500">แยกตามแพลตฟอร์ม (ทั้งปี)</td></tr>
        <tr>
          <td colSpan={14} className="border-0 p-0">
            <div className="flex flex-wrap gap-2 py-1">
              {ONLINE.flatMap((c) => c.platforms.map((p) => <span key={`${c.id}${p.id}`} className="rounded-full bg-white px-3 py-1 text-xs font-bold ring-1 ring-slate-300">{c.id === 'a' ? 'All About' : 'Buddy'} {p.name} <b className="tabular-nums text-emerald-700">{fmt(platformTotal(year, p))}</b></span>))}
            </div>
          </td>
        </tr>
      </tbody>
    </table>
  );
}
