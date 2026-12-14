import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FullscreenButton } from '@/modules/ordercenter/book/FullscreenButton';
import { Check, FileUp, Loader2, Palette, Plus, Trash2, TriangleAlert } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { bangkokToday } from '@/lib/timezone';
import { SheetTabs } from '@/modules/ordercenter/book/SheetTabs';
import { useMonthTabs } from '@/modules/ordercenter/book/months';
import { monthName, TH_MONTH_LONG } from '@/modules/ordercenter/book/model';

/**
 * แพลนยิงแอด LINE OA — the monthly ad calendar from the Excel file: one sheet per month, Monday–Sunday weeks, a note per day
 * and whether the ad was already sent ("ยิงแอดแล้ว") or is waiting ("รอยิงแอด"), plus the My Shop coupon list and a note for the month.
 */
interface Day { day: string; note: string; status: '' | 'fb' | 'wait' | 'done'; color: string }
interface Coupon { id: string; month: string; shop: string; pos: number; coupon: string; period: string }
const SHOPS = ['ร้าน All abou pet', 'ร้าน All abou pet จุฬา', 'Super Dog', 'บัดดี้'];
const WEEK = ['จันทร์', 'อังคาร', 'พุธ', 'พฤหัส', 'ศุกร์', 'เสาร์', 'อาทิตย์'];
// same colours as the Excel file: each weekday has its own colour; the status bar under a day is coloured by status
const DAY_BG = ['#FFF2CC', '#FFC9DE', '#B8E2D0', '#F9CB9C', '#C9DAF8', '#D9D2E9', '#F4CCCC'];
const PALETTE = ['#FFFFFF', '#FFF2CC', '#FFC9DE', '#B8E2D0', '#F9CB9C', '#C9DAF8', '#D9D2E9', '#F4CCCC', '#FFE599', '#A4E0F5', '#D9EAD3', '#E6B8AF'];
const ST: Record<Day['status'], { label: string; bg: string; fg: string }> = {
  '': { label: 'ยังไม่ยิง', bg: 'rgba(255,255,255,.55)', fg: '#94a3b8' },
  fb: { label: 'ลงเฟสบุ๊ค', bg: '#1155CC', fg: '#fff' },
  wait: { label: 'รอยิงแอด', bg: '#22D3EE', fg: '#083344' },
  done: { label: 'ยิงแอดแล้ว', bg: '#B6D7A8', fg: '#14532d' },
};
const NEXT: Record<Day['status'], Day['status']> = { '': 'fb', fb: 'wait', wait: 'done', done: '' };
const iso = (d: Date) => d.toISOString().slice(0, 10);
const missing = (m: string) => /ad_plan|does not exist|schema cache/i.test(m);
const friendly = (m: string) => /failed to fetch/i.test(m) ? 'เชื่อมต่อฐานข้อมูลไม่ได้ ลองใหม่อีกครั้ง' : missing(m) ? 'ยังไม่มีตาราง — ให้แอดมินรัน SQL ไฟล์ 20261213190000_ad_plan.sql และ 20261213200000_ad_plan_colors.sql ก่อน' : m;

/** Monday-first weeks that cover the month. */
function weeksOf(ym: string): string[][] {
  const y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7));
  const first = new Date(Date.UTC(y, m - 1, 1)), last = new Date(Date.UTC(y, m, 0));
  const start = new Date(first); start.setUTCDate(1 - ((first.getUTCDay() + 6) % 7));
  const out: string[][] = [];
  for (const d = new Date(start); d <= last; d.setUTCDate(d.getUTCDate() + 7)) out.push(Array.from({ length: 7 }, (_, i) => { const x = new Date(d); x.setUTCDate(d.getUTCDate() + i); return iso(x); }));
  return out;
}

export function AdPlan() {
  const { access, user } = useAuth();
  const canEdit = access.online === 'full';
  const today = bangkokToday();
  const { months, next, addNext } = useMonthTabs('2025-01', today, 'ad_plan_days', 'day', 'aap:adplan:months');
  const [active, setActive] = useState(today.slice(0, 7));
  const [days, setDays] = useState<Record<string, Day>>({});
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [note, setNote] = useState('');
  const [empty, setEmpty] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [saved, setSaved] = useState(false);
  const [pick, setPick] = useState('');
  const weeks = useMemo(() => weeksOf(active), [active]);
  const noteTimer = useRef<number>();

  const flash = () => { setSaved(true); window.setTimeout(() => setSaved(false), 1500); };
  const fail = (m: string) => setErr(friendly(m));

  const load = useCallback(async () => {
    setErr('');
    const from = weeks[0][0], to = weeks[weeks.length - 1][6];
    const [d, c, n, cnt] = await Promise.all([
      supabase.from('ad_plan_days').select('day, note, status, color').gte('day', from).lte('day', to),
      supabase.from('ad_plan_coupons').select('id, month, shop, pos, coupon, period').eq('month', active).order('pos'),
      supabase.from('ad_plan_notes').select('note').eq('month', active).maybeSingle(),
      supabase.from('ad_plan_days').select('day', { count: 'exact', head: true }),
    ]);
    const e = d.error ?? c.error ?? n.error ?? cnt.error;
    if (e) { fail(e.message); return; }
    setDays(Object.fromEntries(((d.data ?? []) as Day[]).map((x) => [x.day, x])));
    setCoupons((c.data ?? []) as Coupon[]);
    setNote((n.data as { note: string } | null)?.note ?? '');
    setEmpty((cnt.count ?? 0) === 0);
  }, [active, weeks]);
  useEffect(() => { void load(); }, [load]);

  const saveDay = async (day: string, patch: Partial<Day>) => {
    const cur = days[day] ?? { day, note: '', status: '' as const, color: '' };
    const row = { ...cur, ...patch };
    setDays((p) => ({ ...p, [day]: row }));
    const r = !row.note.trim() && !row.status && !row.color
      ? await supabase.from('ad_plan_days').delete().eq('day', day)
      : await supabase.from('ad_plan_days').upsert({ day, note: row.note, status: row.status, color: row.color, updated_by: user?.id ?? null, updated_at: new Date().toISOString() });
    if (r.error) fail(r.error.message); else { setErr(''); flash(); }
  };
  const saveCoupon = async (c: Coupon) => {
    const r = await supabase.from('ad_plan_coupons').upsert({ ...c, updated_by: user?.id ?? null, updated_at: new Date().toISOString() });
    if (r.error) fail(r.error.message); else flash();
  };
  const patchCoupon = (id: string, p: Partial<Coupon>) => setCoupons((l) => l.map((c) => (c.id === id ? { ...c, ...p } : c)));
  const addCoupon = async (shop: string) => {
    const pos = coupons.filter((c) => c.shop === shop).reduce((m, c) => Math.max(m, c.pos + 1), 0);
    const row: Coupon = { id: crypto.randomUUID(), month: active, shop, pos, coupon: '', period: '' };
    setCoupons((l) => [...l, row]); await saveCoupon(row);
  };
  const delCoupon = async (id: string) => {
    setCoupons((l) => l.filter((c) => c.id !== id));
    const r = await supabase.from('ad_plan_coupons').delete().eq('id', id);
    if (r.error) fail(r.error.message); else flash();
  };
  const saveNote = (v: string) => {
    setNote(v);
    window.clearTimeout(noteTimer.current);
    noteTimer.current = window.setTimeout(() => {
      void supabase.from('ad_plan_notes').upsert({ month: active, note: v, updated_by: user?.id ?? null, updated_at: new Date().toISOString() }).then(({ error }) => { if (error) fail(error.message); else flash(); });
    }, 700);
  };

  const runImport = async () => {
    if (!window.confirm('นำเข้าแพลนยิงแอดจากไฟล์ Excel (ม.ค. 2568 – ม.ค. 2570)?')) return;
    setBusy('กำลังนำเข้า…');
    try {
      const seed = (await import('./seed.json')).default as unknown as { days: [string, string, string][]; coupons: [string, string, number, string, string][]; notes: [string, string][] };
      const by = user?.id ?? null;
      const put = async (table: string, rows: object[], conflict?: string) => {
        for (let i = 0; i < rows.length; i += 400) {
          const { error } = await supabase.from(table).upsert(rows.slice(i, i + 400), conflict ? { onConflict: conflict } : undefined);
          if (error) throw new Error(error.message);
        }
      };
      await put('ad_plan_days', seed.days.map(([day, n, status]) => ({ day, note: n, status, updated_by: by })), 'day');
      await put('ad_plan_coupons', seed.coupons.map(([month, shop, pos, coupon, period]) => ({ month, shop, pos, coupon, period, updated_by: by })));
      await put('ad_plan_notes', seed.notes.map(([month, n]) => ({ month, note: n, updated_by: by })), 'month');
      await load();
    } catch (e) { fail(e instanceof Error ? e.message : String(e)); }
    setBusy('');
  };

  const tabs = months.map((m) => ({ key: m, label: monthName(m), now: m === today.slice(0, 7) }));
  const ymNum = Number(active.slice(5, 7));
  const doneCount = Object.values(days).filter((d) => d.day.startsWith(active) && d.status === 'done').length;

  return (
    <div data-sheet-root className="flex min-h-[calc(100dvh-190px)] flex-col rounded-lg border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900">
      <div className="flex flex-wrap items-center gap-2 bg-emerald-800 px-3 py-2 text-white">
        <FullscreenButton variant="bar" />
        <span className="text-[15px] font-black sm:text-base">แพลนยิงแอด LINE OA</span>
        <span className="rounded bg-white/15 px-2 py-0.5 text-sm font-bold">เดือน{TH_MONTH_LONG[ymNum - 1]} {Number(active.slice(0, 4)) + 543}</span>
        <span className="text-sm opacity-90">ยิงแล้ว {doneCount} วัน</span>
        <span className="ml-auto flex items-center gap-1.5 text-sm">
          {saved && <><Check size={14} />บันทึกแล้ว</>}
          {err && <span className="flex items-center gap-1 rounded bg-red-600 px-2 py-0.5"><TriangleAlert size={14} />{err}</span>}
          {!canEdit && <span className="rounded bg-white/15 px-2 py-0.5">ดูอย่างเดียว</span>}
        </span>
      </div>
      {empty && canEdit && !err && (
        <div className="flex flex-wrap items-center gap-2 border-b border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <FileUp size={16} />ยังไม่มีข้อมูลแพลนยิงแอดในเว็บ
          <button disabled={!!busy} onClick={() => void runImport()} className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-md bg-amber-600 px-3 font-bold text-white disabled:opacity-70">
            {busy ? <><Loader2 size={14} className="animate-spin" />{busy}</> : 'นำเข้าจากไฟล์ Excel'}
          </button>
        </div>
      )}

      <div className="flex-1 space-y-4 p-2 sm:p-3">
        <div className="hidden grid-cols-7 gap-1 text-center text-xs font-bold text-slate-600 lg:grid">
          {WEEK.map((w, i) => <div key={w} className="rounded py-1 text-slate-800" style={{ background: DAY_BG[i] }}>{w}</div>)}
        </div>
        {weeks.map((wk) => (
          <div key={wk[0]} className="grid gap-1 sm:grid-cols-2 lg:grid-cols-7">
            {wk.map((d, i) => {
              const inMonth = d.startsWith(active), row = days[d] ?? { day: d, note: '', status: '' as const, color: '' }, bg = row.color || DAY_BG[i];
              if (!inMonth && !row.note && !row.status && !row.color) return <div key={d} className="hidden rounded bg-slate-50 lg:block dark:bg-slate-800/40" />;
              return (
                <div key={d} className={`flex min-h-[7.5rem] flex-col rounded border p-1.5 text-slate-900 ${d === today ? 'border-emerald-500 ring-1 ring-emerald-500' : 'border-slate-200 dark:border-slate-700'} ${inMonth ? '' : 'opacity-60'}`} style={{ background: bg }}>
                  <div className="mb-1 flex items-center gap-1.5 text-xs">
                    <span className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1 font-black ${d === today ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'}`}>{Number(d.slice(8))}</span>
                    <span className="text-slate-500 lg:hidden">{WEEK[i]}</span>
                    {!inMonth && <span className="text-slate-500">{TH_MONTH_LONG[Number(d.slice(5, 7)) - 1]}</span>}
                    {canEdit && <button onClick={() => setPick(pick === d ? '' : d)} title="เลือกสีของวันนี้" aria-label={`เลือกสีวันที่ ${Number(d.slice(8))}`} className="ml-auto rounded p-1 text-slate-500 hover:bg-white/70"><Palette size={14} /></button>}
                  </div>
                  {pick === d && (
                    <div className="mb-1 flex flex-wrap items-center gap-1 rounded bg-white/80 p-1">
                      {PALETTE.map((c) => <button key={c} aria-label={`สี ${c}`} onClick={() => { setPick(''); void saveDay(d, { color: c === DAY_BG[i] ? '' : c }); }} className="h-5 w-5 rounded border border-slate-300" style={{ background: c }} />)}
                      <button onClick={() => { setPick(''); void saveDay(d, { color: '' }); }} className="rounded px-1 text-[11px] font-bold text-slate-600 hover:bg-slate-100">สีตามวัน</button>
                    </div>
                  )}
                  <textarea key={`${d}:${row.note}`} defaultValue={row.note} disabled={!canEdit} rows={3} placeholder={canEdit ? 'โปร / คอนเทนต์ที่จะยิง' : ''}
                    onBlur={(e) => { if (e.target.value !== row.note) void saveDay(d, { note: e.target.value }); }}
                    className="min-h-14 w-full flex-1 resize-y rounded border border-transparent bg-transparent p-1 text-center text-[13px] leading-snug outline-none hover:border-slate-200 focus:border-emerald-400 focus:bg-white disabled:resize-none dark:focus:bg-slate-800" />
                  <button disabled={!canEdit} onClick={() => void saveDay(d, { status: NEXT[row.status] })} title="กดเพื่อเปลี่ยนสถานะ"
                    className="mt-1 h-7 rounded border border-black/10 text-xs font-bold" style={{ background: ST[row.status].bg, color: ST[row.status].fg }}>{ST[row.status].label}</button>
                </div>
              );
            })}
          </div>
        ))}

        <section className="rounded-lg border border-slate-200 dark:border-slate-700">
          <h3 className="rounded-t-lg bg-slate-100 px-3 py-1.5 text-sm font-black dark:bg-slate-800">คูปองส่วนลด My Shop</h3>
          <div className="grid gap-3 p-2 sm:grid-cols-2 xl:grid-cols-4">
            {SHOPS.map((shop) => {
              const list = coupons.filter((c) => c.shop === shop);
              return (
                <div key={shop} className="rounded border border-slate-200 p-2 dark:border-slate-700">
                  <div className="mb-1 flex items-center text-sm font-bold">{shop}
                    {canEdit && <button onClick={() => void addCoupon(shop)} aria-label={`เพิ่มคูปอง ${shop}`} className="ml-auto rounded p-1 text-emerald-700 hover:bg-emerald-50"><Plus size={16} /></button>}
                  </div>
                  {list.length === 0 && <p className="text-xs text-slate-400">ไม่มีคูปอง</p>}
                  {list.map((c) => (
                    <div key={c.id} className="mb-1 flex items-center gap-1">
                      <input value={c.coupon} disabled={!canEdit} placeholder="คูปอง" aria-label="คูปองส่วนลด" onChange={(e) => patchCoupon(c.id, { coupon: e.target.value })} onBlur={() => void saveCoupon(c)}
                        className="h-8 min-w-0 flex-1 rounded border border-slate-200 px-1.5 text-[13px] dark:bg-slate-800" />
                      <input value={c.period} disabled={!canEdit} placeholder="ระยะเวลา" aria-label="ระยะเวลา" onChange={(e) => patchCoupon(c.id, { period: e.target.value })} onBlur={() => void saveCoupon(c)}
                        className="h-8 w-24 rounded border border-slate-200 px-1.5 text-[13px] dark:bg-slate-800" />
                      {canEdit && <button onClick={() => void delCoupon(c.id)} aria-label="ลบคูปอง" className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 size={14} /></button>}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </section>

        <section>
          <h3 className="mb-1 text-sm font-black">บันทึกประจำเดือน</h3>
          <textarea value={note} disabled={!canEdit} rows={4} onChange={(e) => saveNote(e.target.value)} placeholder="หมายเหตุ / กิจกรรมของเดือนนี้"
            className="w-full rounded border border-slate-200 p-2 text-sm dark:bg-slate-800" />
        </section>
      </div>

      <div className="sticky bottom-[calc(env(safe-area-inset-bottom)+76px)] z-30 mt-auto rounded-b-lg border-t-2 border-slate-300 bg-white lg:bottom-0 md:-mb-8 dark:border-slate-600 dark:bg-slate-900">
      <SheetTabs storeKey="adplan" tabs={tabs} active={active} onPick={setActive}>
        {canEdit && (
          <button title="เพิ่มชีตเดือนถัดไป" aria-label="เพิ่มชีตเดือนถัดไป" onClick={() => { if (window.confirm(`เพิ่มชีต ${monthName(next)}?`)) { addNext(); setActive(next); } }}
            className="flex shrink-0 items-center gap-1 px-3 text-sm font-semibold text-slate-500 hover:bg-white/60 hover:text-emerald-700"><Plus size={16} /><span className="hidden sm:inline">เดือนใหม่</span></button>
        )}
      </SheetTabs>
      </div>
    </div>
  );
}
