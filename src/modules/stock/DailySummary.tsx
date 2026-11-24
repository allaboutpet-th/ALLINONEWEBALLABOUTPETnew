import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowDownRight, ArrowUpRight, ChevronLeft, ChevronRight, Flame, Loader2, PackageX, RefreshCw, TrendingUp } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Thumb, baht, num, useStock } from './parts';
import { qtyOf, valueOf } from './data';
import { useNotes } from './notes';
import { TIERS, fetchSales, tierUi, useSalesTiers, type SaleRow, type Tier } from './salesClass';
import { OUT_CHANNELS } from './scan/channels';
import { parseReason } from './scan/reason';

interface Move { id: string; created_at: string; created_by: string | null; branch_id: string; product_id: string; movement_type: string; quantity: number; unit_price: number | null; total_amount: number | null; reason: string | null }

/** Midnight-to-midnight of a day in local (Thai) time, as ISO strings. */
const dayRange = (d: string) => { const from = new Date(`${d}T00:00:00`); const to = new Date(from); to.setDate(to.getDate() + 1); return [from.toISOString(), to.toISOString()] as const; };
const today = () => { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
const shift = (d: string, n: number) => { const t = new Date(`${d}T12:00:00`); t.setDate(t.getDate() + n); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };

type Mode = 'day' | 'today' | '7d' | '30d' | 'cmp';
const MODES: { key: Mode; label: string }[] = [{ key: 'today', label: 'วันนี้' }, { key: '7d', label: '7 วัน' }, { key: '30d', label: '1 เดือน' }, { key: 'cmp', label: 'เทียบเดือนก่อน' }, { key: 'day', label: 'เลือกวัน' }];
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** [from, to) of the chosen period, plus the matching earlier period when comparing (this month so far vs the same days of last month). */
function rangeOf(mode: Mode, day: string) {
  const t = today(), end = (d: string) => dayRange(d)[1];
  if (mode === 'day') return { from: dayRange(day)[0], to: dayRange(day)[1], prev: null, label: '' };
  if (mode === 'today') return { from: dayRange(t)[0], to: end(t), prev: null, label: '' };
  if (mode === '7d') return { from: dayRange(shift(t, -6))[0], to: end(t), prev: null, label: '' };
  if (mode === '30d') return { from: dayRange(shift(t, -29))[0], to: end(t), prev: null, label: '' };
  const now = new Date(), first = new Date(now.getFullYear(), now.getMonth(), 1), pf = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const pe = new Date(pf); pe.setDate(Math.min(now.getDate(), new Date(now.getFullYear(), now.getMonth(), 0).getDate()) + 1);
  return { from: first.toISOString(), to: end(t), prev: { from: pf.toISOString(), to: pe.toISOString() }, label: `${first.toLocaleDateString('th-TH', { month: 'long' })} เทียบ ${pf.toLocaleDateString('th-TH', { month: 'long' })} (ช่วงวันเดียวกัน)` };
}

interface Agg { out: number; outBaht: number; in: number; cancel: number; cancelPcs: number }
const blank = (): Agg => ({ out: 0, outBaht: 0, in: 0, cancel: 0, cancelPcs: 0 });

/**
 * One day of scanning: pieces out (and baht), pieces in, and cancels, by person, by counter and by channel.
 * Counts scans made on the web and in the sheets; imported history is left out.
 */
export function DailySummary() {
  const { branchList, demo } = useStock();
  const [day, setDay] = useState(today());
  const [mode, setMode] = useState<Mode>('today');
  const range = useMemo(() => rangeOf(mode, day), [mode, day]);
  const [branch, setBranch] = useState('');
  const [rows, setRows] = useState<Move[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    if (demo) return;
    setBusy(true); setErr('');
    try {
      const { from, to } = range;
      const out: Move[] = [];
      for (let k = 0; ; k += 1000) {
        let q = supabase.from('stock_movements').select('id, created_at, created_by, branch_id, product_id, movement_type, quantity, unit_price, total_amount, reason')
          .in('movement_type', ['withdraw', 'receive']).gte('created_at', from).lt('created_at', to).order('created_at').range(k, k + 999);
        if (branch) q = q.eq('branch_id', branch);
        const { data, error } = await q;
        if (error) throw new Error(error.message);
        out.push(...((data ?? []) as Move[]));
        if (!data || data.length < 1000) break;
      }
      const scans = out.filter((m) => !(m.reason ?? '').includes('นำเข้า['));
      setRows(scans);
      const ids = [...new Set(scans.map((m) => m.created_by).filter((x): x is string => !!x))];
      if (ids.length) {
        const { data: ps } = await supabase.from('profiles').select('id, full_name, nickname').in('id', ids);
        setNames(Object.fromEntries(((ps ?? []) as { id: string; full_name: string | null; nickname: string | null }[]).map((p) => [p.id, p.nickname || p.full_name || ''])));
      }
    } catch (e) { setErr(e instanceof Error ? e.message : 'โหลดไม่สำเร็จ'); } finally { setBusy(false); }
  }, [range, branch, demo]);
  useEffect(() => { load(); }, [load]);

  const sum = useMemo(() => {
    const total = blank(), people = new Map<string, Agg>(), counters = new Map<string, Agg>(), chans = new Map<string, Agg>();
    const add = (map: Map<string, Agg>, k: string, f: (a: Agg) => void) => { const a = map.get(k) ?? blank(); f(a); map.set(k, a); };
    for (const m of rows) {
      const p = parseReason(m.reason), isOut = m.movement_type === 'withdraw';
      const who = p.who || (m.created_by && names[m.created_by]) || 'ไม่ทราบ';
      const counter = `${branchList.find((b) => b.id === m.branch_id)?.name ?? ''} · ${p.counter || (p.viaSheet ? 'ชีต' : 'หน้าร้าน')}`;
      const ch = p.ch || '(ไม่ระบุ)';
      const f = (a: Agg) => {
        if (p.cancelled) { a.cancel++; a.cancelPcs += p.cancelled; return; }
        if (isOut) { a.out += m.quantity; a.outBaht += Number(m.total_amount ?? 0); } else a.in += m.quantity;
      };
      f(total); add(people, who, f); add(counters, counter, f); add(chans, `${isOut ? 'out' : 'in'}|${ch}`, f);
    }
    const sort = (m: Map<string, Agg>) => [...m.entries()].sort((a, b) => b[1].out + b[1].in - (a[1].out + a[1].in));
    return { total, people: sort(people), counters: sort(counters), chans: sort(chans) };
  }, [rows, names, branchList]);

  const th = 'px-3 py-2 text-left text-xs font-bold text-[var(--ink-3)]', td = 'px-3 py-2 border-t border-[var(--line)]';
  const Table = ({ title, list, label }: { title: string; list: [string, Agg][]; label: (k: string) => React.ReactNode }) => (
    <section className="overflow-hidden rounded-2xl bg-[var(--surface)] ring-1 ring-inset ring-[var(--line)]">
      <p className="border-b border-[var(--line)] px-4 py-2.5 text-sm font-bold text-[var(--ink)]">{title}</p>
      {list.length === 0 ? <p className="px-4 py-6 text-center text-sm text-[var(--ink-3)]">ยังไม่มีรายการ</p> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-sm">
            <thead><tr><th className={th}></th><th className={`${th} text-right`}>เบิกออก (ชิ้น)</th><th className={`${th} text-right`}>ยอดขาย</th><th className={`${th} text-right`}>รับเข้า (ชิ้น)</th><th className={`${th} text-right`}>ยกเลิก</th></tr></thead>
            <tbody>
              {list.map(([k, a]) => (
                <tr key={k}>
                  <td className={`${td} font-semibold text-[var(--ink)]`}>{label(k)}</td>
                  <td className={`${td} num text-right font-bold text-[#DC2626]`}>{a.out ? num(a.out) : '—'}</td>
                  <td className={`${td} num text-right`}>{a.outBaht ? baht(a.outBaht) : '—'}</td>
                  <td className={`${td} num text-right font-bold text-[#16A34A]`}>{a.in ? num(a.in) : '—'}</td>
                  <td className={`${td} num text-right text-[var(--ink-3)]`}>{a.cancel ? `${num(a.cancel)} (${num(a.cancelPcs)} ชิ้น)` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );

  const nice = new Date(`${day}T12:00:00`).toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return (
    <div className="space-y-3 pb-8">
      <div className="space-y-2 rounded-2xl bg-[var(--surface)] p-3 ring-1 ring-inset ring-[var(--line)]">
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5" role="tablist" aria-label="ช่วงเวลา">
          {MODES.map((m) => (
            <button key={m.key} role="tab" aria-selected={mode === m.key} onClick={() => setMode(m.key)}
              className={`min-h-[38px] shrink-0 rounded-full px-4 text-sm font-bold transition ${mode === m.key ? 'bg-[var(--ink)] text-[var(--surface)] shadow' : 'bg-[var(--bg)] text-[var(--ink-2)] hover:text-[var(--ink)]'}`}>{m.label}</button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {mode === 'day' && <>
            <button onClick={() => setDay(shift(day, -1))} aria-label="วันก่อน" className="grid h-10 w-10 place-items-center rounded-xl hover:bg-[var(--bg)]"><ChevronLeft size={18} /></button>
            <input type="date" value={day} max={today()} onChange={(e) => e.target.value && setDay(e.target.value)} aria-label="วันที่" className="h-10 rounded-xl border-0 bg-[var(--bg)] text-sm font-semibold ring-1 ring-inset ring-[var(--line)]" />
            <button onClick={() => setDay(shift(day, 1))} disabled={day >= today()} aria-label="วันถัดไป" className="grid h-10 w-10 place-items-center rounded-xl hover:bg-[var(--bg)] disabled:opacity-40"><ChevronRight size={18} /></button>
          </>}
          <select value={branch} onChange={(e) => setBranch(e.target.value)} aria-label="สาขา" className="h-10 rounded-xl border-0 bg-[var(--bg)] text-sm font-semibold ring-1 ring-inset ring-[var(--line)]">
            <option value="">ทุกสาขา</option>
            {branchList.map((b) => <option key={b.id} value={b.id}>สาขา {b.name}</option>)}
          </select>
          <p className="min-w-0 flex-1 truncate text-sm text-[var(--ink-3)] sm:text-right">{range.label || (mode === 'day' ? nice : MODES.find((m) => m.key === mode)?.label)}</p>
          <button onClick={load} aria-label="โหลดใหม่" className="grid h-10 w-10 place-items-center rounded-xl text-[var(--ink-3)] hover:bg-[var(--bg)]">{busy ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}</button>
        </div>
      </div>
      {demo && <p className="rounded-xl bg-[var(--bg)] p-3 text-sm text-[var(--ink-3)]">โหมดตัวอย่างไม่มีสรุป</p>}
      {err && <p className="rounded-xl bg-red-500/10 p-3 text-sm text-[var(--danger)]">{err}</p>}

      {!demo && <SalesInsight range={range} branch={branch} compare={mode === 'cmp'} />}

      <p className="px-1 pt-1 text-sm font-bold text-[var(--ink-2)]">การยิงสินค้า (ทุกช่องทาง รวมบัดดี้/Nikke/โอน)</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ['เบิกออก', `${num(sum.total.out)} ชิ้น`, '#DC2626'],
          ['ยอดขาย (เบิกออก)', baht(sum.total.outBaht), 'var(--ink)'],
          ['รับเข้า', `${num(sum.total.in)} ชิ้น`, '#16A34A'],
          ['ยกเลิก', `${num(sum.total.cancel)} รายการ · ${num(sum.total.cancelPcs)} ชิ้น`, 'var(--ink-3)'],
        ].map(([k, v, c]) => (
          <div key={k} className="rounded-2xl bg-[var(--surface)] p-3 ring-1 ring-inset ring-[var(--line)]">
            <p className="text-xs text-[var(--ink-3)]">{k}</p>
            <p className="num mt-0.5 text-xl font-bold" style={{ color: c }}>{v}</p>
          </div>
        ))}
      </div>

      <Table title="แยกตามคนยิง" list={sum.people} label={(k) => k} />
      <Table title="แยกตามเคาต์เตอร์" list={sum.counters} label={(k) => k} />
      <Table title="แยกตามช่องทาง" list={sum.chans} label={(k) => {
        const [t, name] = k.split('|'); const c = OUT_CHANNELS.find((x) => x.name === name);
        return <span className="inline-flex items-center gap-1.5"><span className={`text-[11px] font-bold ${t === 'out' ? 'text-[#DC2626]' : 'text-[#16A34A]'}`}>{t === 'out' ? 'ออก' : 'เข้า'}</span><span className="rounded px-1.5 py-px text-xs font-bold" style={c ? { background: c.bg, color: c.fg } : undefined}>{name}</span></span>;
      }} />
      <p className="px-1 text-xs text-[var(--ink-3)]">นับรายการที่ยิงในเว็บและที่ดึงมาจากชีต (ไม่นับประวัติที่นำเข้าจากไฟล์) · เคาต์เตอร์ของรายการเก่าที่ยังไม่ได้เก็บชื่อเคาต์เตอร์จะนับเป็น "หน้าร้าน"</p>
    </div>
  );
}


// ---------- ยอดขายและสินค้าขายดี ----------

const pct = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 100) : a ? 100 : 0);
const Delta = ({ a, b }: { a: number; b: number }) => {
  const d = pct(a, b), up = d >= 0;
  return <span className={`inline-flex items-center text-xs font-bold ${up ? 'text-[#16A34A]' : 'text-[#DC2626]'}`}>{up ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}{Math.abs(d)}%</span>;
};
interface PS { shots: number; qty: number; baht: number }
const group = (rows: SaleRow[], branch: string) => {
  const m = new Map<string, PS>();
  for (const r of rows) { if (branch && r.branch_id !== branch) continue; const p = m.get(r.product_id) ?? { shots: 0, qty: 0, baht: 0 }; p.shots++; p.qty += r.quantity; p.baht += r.total_amount; m.set(r.product_id, p); }
  return m;
};

/**
 * Real sales only (out for money: no transfers, audits, freebies, cancelled scans, and nothing sold to Buddy / Nikke).
 * Tiers: ขายดี = 15+ scans out in 30 days · ปานกลาง = some out in 2 months · ค้างคลัง = stock but none out in 2 months.
 */
function SalesInsight({ range, branch, compare }: { range: { from: string; to: string; prev: { from: string; to: string } | null }; branch: string; compare: boolean }) {
  const { items, branchList } = useStock();
  const tiers = useSalesTiers(true);
  const notes = useNotes();
  const [cur, setCur] = useState<SaleRow[] | null>(null);
  const [prev, setPrev] = useState<SaleRow[] | null>(null);
  const [err, setErr] = useState('');
  const [tierSel, setTierSel] = useState<'' | Tier>('');
  const [sort, setSort] = useState<'baht' | 'qty' | 'shots'>('baht');
  const [company, setCompany] = useState('');
  const [limit, setLimit] = useState(25);
  useEffect(() => {
    let live = true; setCur(null); setPrev(null); setErr('');
    fetchSales(range.from, range.to).then((r) => live && setCur(r)).catch((e) => live && setErr(e.message));
    if (range.prev) fetchSales(range.prev.from, range.prev.to).then((r) => live && setPrev(r)).catch(() => {});
    return () => { live = false; };
  }, [range]);
  useEffect(() => { setLimit(25); }, [tierSel, sort, company, branch, range]);

  const vb = branch || null;
  const A = useMemo(() => group(cur ?? [], branch), [cur, branch]);
  const B = useMemo(() => group(prev ?? [], branch), [prev, branch]);
  const tot = (m: Map<string, PS>) => { let shots = 0, qty = 0, baht = 0; for (const p of m.values()) { shots += p.shots; qty += p.qty; baht += p.baht; } return { shots, qty, baht, kinds: m.size }; };
  const ta = tot(A), tb = tot(B);

  const info = useMemo(() => items.filter((i) => !notes?.off(i.id)).map((i) => ({ i, stock: qtyOf(i, vb), tier: tiers.tier(i.id, vb, qtyOf(i, vb)), s30: tiers.sales(i.id, vb) })), [items, tiers, vb, notes]);
  const tierCount = useMemo(() => { const c: Record<Tier, number> = { best: 0, mid: 0, dead: 0 }; for (const x of info) if (x.tier) c[x.tier]++; return c; }, [info]);
  const deadValue = useMemo(() => info.filter((x) => x.tier === 'dead').reduce((t, x) => t + valueOf(x.i, vb), 0), [info, vb]);
  // best sellers that will run out within a week at the 30-day pace
  const hot = useMemo(() => info.filter((x) => x.tier === 'best').map((x) => ({ ...x, left: x.s30.qty30 ? Math.max(0, x.stock) / (x.s30.qty30 / 30) : Infinity })).filter((x) => x.left < 7).sort((a, b) => a.left - b.left), [info]);

  const companies = useMemo(() => [...new Set(items.map((i) => i.brand || 'ไม่ระบุบริษัท'))].sort((a, b) => a.localeCompare(b, 'th')), [items]);
  const list = useMemo(() => {
    const rows = info.filter((x) => (!company || (x.i.brand || 'ไม่ระบุบริษัท') === company) && (!tierSel || x.tier === tierSel))
      .filter((x) => tierSel === 'dead' || A.has(x.i.id) || (tierSel && !!x.tier && !cur))
      .map((x) => ({ ...x, a: A.get(x.i.id) ?? { shots: 0, qty: 0, baht: 0 }, b: B.get(x.i.id) ?? { shots: 0, qty: 0, baht: 0 } }));
    return rows.sort((x, y) => (tierSel === 'dead' ? valueOf(y.i, vb) - valueOf(x.i, vb) : y.a[sort] - x.a[sort]));
  }, [info, A, B, tierSel, sort, company, cur, vb]);

  const kpi: [string, string, React.ReactNode, string][] = [
    ['ยอดขาย', baht(ta.baht), compare ? <Delta a={ta.baht} b={tb.baht} /> : null, 'var(--ink)'],
    ['จำนวนที่ขาย', `${num(ta.qty)} ชิ้น`, compare ? <Delta a={ta.qty} b={tb.qty} /> : null, '#DC2626'],
    ['ครั้งที่ยิงออก', `${num(ta.shots)} ครั้ง`, compare ? <Delta a={ta.shots} b={tb.shots} /> : null, 'var(--ink-2)'],
    ['สินค้าที่ขายได้', `${num(ta.kinds)} รายการ`, compare ? <Delta a={ta.kinds} b={tb.kinds} /> : null, '#16A34A'],
  ];
  const loading = !cur && !err;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {kpi.map(([k, v, d, c]) => (
          <div key={k} className="relative overflow-hidden rounded-2xl bg-[var(--surface)] p-3 ring-1 ring-inset ring-[var(--line)]">
            <span aria-hidden className="absolute inset-y-0 left-0 w-1" style={{ background: c }} />
            <p className="text-xs font-semibold text-[var(--ink-3)]">{k}</p>
            <p className="num mt-0.5 truncate text-xl font-black" style={{ color: c }}>{loading ? '…' : v}</p>
            {compare && prev && <p className="num mt-0.5 flex items-center gap-1 text-[11px] text-[var(--ink-3)]">{d}เดือนก่อน {k === 'ยอดขาย' ? baht(tb.baht) : k === 'จำนวนที่ขาย' ? num(tb.qty) : k === 'ครั้งที่ยิงออก' ? num(tb.shots) : num(tb.kinds)}</p>}
          </div>
        ))}
      </div>
      {err && <p className="rounded-xl bg-red-500/10 p-3 text-sm text-[var(--danger)]">{err}</p>}

      {/* tiers */}
      <div className="grid grid-cols-3 gap-2">
        {TIERS.map((t) => {
          const on = tierSel === t.key;
          return (
            <button key={t.key} onClick={() => setTierSel(on ? '' : t.key)} aria-pressed={on} title={t.hint}
              className={`relative overflow-hidden rounded-2xl p-3 text-left ring-1 ring-inset transition active:scale-[.98] ${on ? 'text-white shadow-lg ring-0' : 'bg-[var(--surface)] ring-[var(--line)] hover:shadow-md'}`} style={on ? { background: t.color } : undefined}>
              <span className="flex items-center gap-1 text-xs font-bold" style={on ? undefined : { color: t.color }}>{t.key === 'best' ? <Flame size={14} /> : t.key === 'dead' ? <PackageX size={14} /> : <TrendingUp size={14} />}{t.label}</span>
              <span className="num mt-0.5 block text-2xl font-black leading-none">{tiers.ready ? num(tierCount[t.key]) : '…'}</span>
              <span className={`mt-1 block text-[10px] leading-tight ${on ? 'text-white/85' : 'text-[var(--ink-3)]'}`}>{t.key === 'dead' ? (tiers.ready ? `ทุน ${baht(Math.round(deadValue))}` : '') : t.hint}</span>
            </button>
          );
        })}
      </div>

      {/* alerts */}
      {tiers.ready && (hot.length > 0 || tierCount.dead > 0) && (
        <div className="space-y-2">
          {hot.length > 0 && (
            <div className="rounded-2xl bg-red-500/10 p-3 ring-1 ring-inset ring-red-500/25">
              <p className="flex items-center gap-1.5 text-sm font-bold text-[#B91C1C]"><AlertTriangle size={15} />ขายดีแต่ของใกล้หมด {hot.length} รายการ (พอขายไม่ถึง 7 วัน) · ควรสั่งด่วน</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {hot.slice(0, 8).map((x) => <span key={x.i.id} className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-[var(--surface)] py-0.5 pl-0.5 pr-2.5 text-xs ring-1 ring-red-500/20"><Thumb item={x.i} size={22} className="!rounded-full" /><span className="truncate font-semibold">{x.i.name}</span><b className="num text-[#B91C1C]">เหลือ {num(x.stock)}</b></span>)}
                {hot.length > 8 && <span className="px-1 text-xs text-[var(--ink-3)]">+{hot.length - 8} (ดูในหน้า "วางแผน")</span>}
              </div>
            </div>
          )}
        </div>
      )}

      {/* product ranking */}
      <section className="overflow-hidden rounded-2xl bg-[var(--surface)] ring-1 ring-inset ring-[var(--line)]">
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--line)] px-3 py-2.5">
          <p className="text-sm font-bold text-[var(--ink)]">{tierSel === 'dead' ? 'สินค้าค้างคลัง (เรียงตามมูลค่าทุน)' : 'อันดับสินค้า'}</p>
          <select value={tierSel} onChange={(e) => setTierSel(e.target.value as '' | Tier)} aria-label="ระดับ" className="h-9 rounded-lg border-0 bg-[var(--bg)] text-xs font-semibold ring-1 ring-inset ring-[var(--line)]"><option value="">ทุกระดับ</option>{TIERS.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</select>
          <select value={company} onChange={(e) => setCompany(e.target.value)} aria-label="บริษัท" className="h-9 max-w-[150px] rounded-lg border-0 bg-[var(--bg)] text-xs font-semibold ring-1 ring-inset ring-[var(--line)]"><option value="">ทุกบริษัท</option>{companies.map((c) => <option key={c} value={c}>{c}</option>)}</select>
          {tierSel !== 'dead' && <select value={sort} onChange={(e) => setSort(e.target.value as 'baht' | 'qty' | 'shots')} aria-label="เรียง" className="h-9 rounded-lg border-0 bg-[var(--bg)] text-xs font-semibold ring-1 ring-inset ring-[var(--line)]"><option value="baht">เรียงตามยอดเงิน</option><option value="qty">เรียงตามจำนวนชิ้น</option><option value="shots">เรียงตามครั้งที่ยิง</option></select>}
        </div>
        <ul className="divide-y divide-[var(--line)]">
          {list.slice(0, limit).map((x, n) => (
            <li key={x.i.id} className="flex items-center gap-2.5 px-3 py-2">
              <span className="num w-5 shrink-0 text-center text-xs font-bold text-[var(--ink-3)]">{n + 1}</span>
              <Thumb item={x.i} size={40} className="!rounded-lg" />
              <span className="min-w-0 flex-1">
                <span className="line-clamp-1 text-[13px] font-semibold text-[var(--ink)]">{x.i.name}</span>
                <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-[var(--ink-3)]">
                  {x.tier && <b className="rounded-full px-1.5 py-px text-[10px] text-white" style={{ background: tierUi(x.tier).color }}>{tierUi(x.tier).label}</b>}
                  <span className="num">{x.i.sku || x.i.barcode}</span><span className="num">คงเหลือ {num(x.stock)}</span>
                </span>
              </span>
              <span className="shrink-0 text-right">
                {tierSel === 'dead'
                  ? <><span className="num block text-sm font-black text-[#DC2626]">{baht(Math.round(valueOf(x.i, vb)))}</span><span className="num block text-[11px] text-[var(--ink-3)]">{num(x.stock)} ชิ้น ค้าง</span></>
                  : <><span className="num block text-sm font-black text-[var(--ink)]">{baht(x.a.baht)}</span><span className="num flex items-center justify-end gap-1 text-[11px] text-[var(--ink-3)]">{num(x.a.qty)} ชิ้น · {num(x.a.shots)} ครั้ง{compare && prev ? <Delta a={x.a.qty} b={x.b.qty} /> : null}</span></>}
              </span>
            </li>
          ))}
          {list.length === 0 && <li className="px-4 py-8 text-center text-sm text-[var(--ink-3)]">{loading ? 'กำลังโหลด…' : 'ไม่มีรายการ'}</li>}
        </ul>
        {list.length > limit && <button onClick={() => setLimit((l) => l + 50)} className="w-full border-t border-[var(--line)] py-2.5 text-sm font-semibold text-[var(--brand-600)] hover:bg-[var(--bg)]">ดูเพิ่ม ({num(list.length - limit)})</button>}
      </section>
      <p className="px-1 text-xs text-[var(--ink-3)]">ยอดขายนับเฉพาะการยิงออกที่เป็นเงินจริง · ไม่นับขายบัดดี้ / Nikke, โอนระหว่างสาขา, ออดิต, ของแถม (0 บาท) และรายการที่ยกเลิก · {branchList.length ? 'เลือกสาขาด้านบนเพื่อดูแยกสาขา' : ''}</p>
    </div>
  );
}
