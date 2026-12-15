import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Pencil, ArrowDown, ArrowUp, CheckCheck, Columns3, Download, Layers, Loader2, RefreshCw, Search, X } from 'lucide-react';
import { utils, writeFile } from 'xlsx';
import { supabase } from '@/lib/supabase';
import { Modal } from '@/components/ui';
import { baht, num, useStock } from './parts';
import { CopySku } from './StockSheet';
import { BILL_PARTNERS, type BillPartner } from './scan/channels';
import { partnerId } from './scan/scanDb';

interface Bill {
  id: string; created_at: string; product_sku: string | null; product_name: string | null; lot_label: string | null;
  quantity: number; unit_price: number; total_amount: number; branch_id: string | null; bill_status: string; is_billed: boolean; billed_at: string | null;
}
type St = 'all' | 'unpaid' | 'paid';
/** Year-month in local (Thai) time, so 00:30 on the 1st is not counted in the previous month. */
const ym = (d: string) => { const t = new Date(d); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}`; };
/** Day in local (Thai) time as YYYY-MM-DD, to compare with the date pickers. */
const ymd = (d: string) => { const t = new Date(d); return `${ym(d)}-${String(t.getDate()).padStart(2, '0')}`; };
const LS = 'aap:buddy';
const COLS = [['#', '#'], ['date', 'วันที่'], ['sku', 'SKU'], ['name', 'ชื่อสินค้า'], ['lot', 'ล็อต'], ['qty', 'จำนวน'], ['price', 'ราคา'], ['value', 'มูลค่า'], ['ym', 'ปีเดือน'], ['branch', 'สาขา'], ['tick', 'ติ๊ก ✓'], ['status', 'สถานะบิล']] as const;
type ColKey = (typeof COLS)[number][0];
const COL_LS = 'aap:buddy:cols';
const loadCols = (): { order: ColKey[]; hidden: ColKey[] } => {
  try { const o = JSON.parse(localStorage.getItem(COL_LS) || '{}'); const all = COLS.map((c) => c[0]) as ColKey[]; const order = [...(o.order ?? []).filter((k: ColKey) => all.includes(k)), ...all.filter((k) => !(o.order ?? []).includes(k))]; return { order, hidden: (o.hidden ?? []).filter((k: ColKey) => all.includes(k)) }; } catch { return { order: COLS.map((c) => c[0]), hidden: [] }; }
};
/** One line of the table: one bill, or (merged) every bill of the same product name added together. */
interface Line { key: string; ids: string[]; n: number; date: string; sku: string; name: string; lot: string; qty: number; price: number; value: number; branch: string | null; paid: boolean }

/**
 * Credit sales waiting for a bill, like the "Buddy" / "Nikke" sheets: one row per withdrawal, tick when billed.
 * Buddy = ขายบัดดี้รอวางบิล (กม.9) · Nikke = ขายNikkeรอวางบิล (เอกมัย). Rows are partner_bills of that partner.
 */
export function BuddySheet() {
  const { branchList, canEdit, demo, items } = useStock();
  const saved = (() => { try { return JSON.parse(localStorage.getItem(LS) || '{}') as { st?: St; month?: string; branch?: string; who?: BillPartner }; } catch { return {}; } })();
  const [who, setWho] = useState<BillPartner>(saved.who === 'nike' ? 'nike' : 'buddy');
  const P = BILL_PARTNERS[who];
  const [bills, setBills] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const dq = useDeferredValue(q);
  const [st, setSt] = useState<St>(saved.st ?? 'unpaid');
  const [month, setMonth] = useState(saved.month ?? '');
  const [branch, setBranch] = useState(saved.branch ?? '');
  const [company, setCompany] = useState('');
  const [merge, setMerge] = useState(() => { try { return localStorage.getItem('aap:buddy:merge') !== '0'; } catch { return true; } });
  const [cols, setCols] = useState(loadCols);
  const [colMenu, setColMenu] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [limit, setLimit] = useState(300);

  useEffect(() => { try { localStorage.setItem(COL_LS, JSON.stringify(cols)); localStorage.setItem('aap:buddy:merge', merge ? '1' : '0'); } catch { /* private mode */ } }, [cols, merge]);
  useEffect(() => { try { localStorage.setItem(LS, JSON.stringify({ st, month, branch, who })); } catch { /* private mode */ } }, [st, month, branch, who]);

  const load = useCallback(async () => {
    setLoading(true); setErr('');
    try {
      const pid = demo ? null : await partnerId(who);
      // One simple filter per query (an OR across two columns can't use an index and timed out), then merge.
      const filters: [string, string][] = who === 'buddy' ? [['withdraw_type', 'buddy_credit']] : [['partner', 'nike']];
      if (pid) filters.push(['partner_id', pid]);
      const byId = new Map<string, Bill>();
      for (const [col, val] of filters) {
        for (let from = 0; ; from += 1000) {
          const { data, error } = await supabase.from('partner_bills').select('id, created_at, product_sku, product_name, lot_label, quantity, unit_price, total_amount, branch_id, bill_status, is_billed, billed_at')
            .eq(col, val).order('created_at', { ascending: true }).order('id').range(from, from + 999);
          if (error) throw new Error(error.message);
          for (const r of (data ?? []) as Bill[]) byId.set(r.id, r);
          if (!data || data.length < 1000) break;
        }
      }
      const out = [...byId.values()].sort((x, y) => x.created_at.localeCompare(y.created_at));
      setBills(out);
    } catch (e) { setErr(e instanceof Error ? e.message : 'โหลดไม่สำเร็จ'); } finally { setLoading(false); }
  }, [demo, who]);
  useEffect(() => { load(); }, [load]);

  const brandOf = useMemo(() => { const m = new Map<string, string>(); for (const i of items) for (const c of [i.sku, i.barcode]) if (c) m.set(c.trim(), i.brand || 'ไม่ระบุบริษัท'); return m; }, [items]);
  const paid = (b: Bill) => b.bill_status === 'paid' || b.is_billed;
  const months = useMemo(() => [...new Set(bills.map((b) => ym(b.created_at)))].sort().reverse(), [bills]);
  const shown = useMemo(() => {
    const t = dq.trim().toLowerCase();
    return bills.filter((b) => (st === 'all' || (st === 'paid') === paid(b)) && (!month || ym(b.created_at) === month) && (!branch || b.branch_id === branch)
      && (!company || (brandOf.get((b.product_sku ?? '').trim()) ?? 'ไม่ระบุบริษัท') === company)
      && (!from || ymd(b.created_at) >= from) && (!to || ymd(b.created_at) <= to)
      && (!t || `${b.product_sku} ${b.product_name}`.toLowerCase().includes(t)));
  }, [bills, dq, st, month, branch, from, to, company, brandOf]);
  const companies = useMemo(() => [...new Set(bills.map((b) => brandOf.get((b.product_sku ?? '').trim()) ?? 'ไม่ระบุบริษัท'))].sort((a, b) => a.localeCompare(b, 'th')), [bills, brandOf]);
  const lines = useMemo<Line[]>(() => {
    const one = (b: Bill): Line => ({ key: b.id, ids: [b.id], n: 1, date: b.created_at, sku: b.product_sku ?? '', name: b.product_name ?? '', lot: b.lot_label === 'old' ? 'เก่า' : b.lot_label === 'new' ? 'ใหม่' : '', qty: b.quantity, price: Number(b.unit_price), value: Number(b.total_amount), branch: b.branch_id, paid: paid(b) });
    if (!merge) return shown.map(one);
    const m = new Map<string, Line>();
    for (const b of shown) {
      const k = (b.product_name || b.product_sku || '').trim().toLowerCase(), x = one(b), c = m.get(k);
      if (!c) { m.set(k, x); continue; }
      c.ids.push(b.id); c.n++; c.qty += x.qty; c.value += x.value; c.paid = c.paid && x.paid; if (x.date > c.date) c.date = x.date; if (c.lot !== x.lot) c.lot = ''; if (c.branch !== x.branch) c.branch = null;
    }
    return [...m.values()].map((l) => ({ ...l, price: l.qty ? l.value / l.qty : l.price }));
  }, [shown, merge]);
  const sum = useMemo(() => ({ n: shown.length, qty: shown.reduce((s, b) => s + b.quantity, 0), value: shown.reduce((s, b) => s + Number(b.total_amount), 0) }), [shown]);
  const monthly = useMemo(() => Array.from({ length: 12 }, (_, i) => {
    const key = `${year}-${String(i + 1).padStart(2, '0')}`;
    const mine = bills.filter((b) => ym(b.created_at) === key && (!branch || b.branch_id === branch));
    return { key, qty: mine.reduce((s, b) => s + b.quantity, 0), value: mine.reduce((s, b) => s + Number(b.total_amount), 0), open: mine.filter((b) => !paid(b)).reduce((s, b) => s + Number(b.total_amount), 0) };
  }), [bills, year, branch]);

  const setPaid = async (ids: string[], v: boolean) => {
    setBusy((s) => new Set([...s, ...ids]));
    const patch = v ? { bill_status: 'paid', is_billed: true, billed_at: new Date().toISOString() } : { bill_status: 'unpaid', is_billed: false, billed_at: null };
    for (let i = 0; i < ids.length; i += 200) {
      const chunk = ids.slice(i, i + 200);
      const { error } = demo ? { error: null } : await supabase.from('partner_bills').update(patch).in('id', chunk);
      if (error) { setErr(error.message); break; }
      setBills((bs) => bs.map((b) => (chunk.includes(b.id) ? { ...b, ...patch } : b)));
    }
    setBusy((s) => { const n = new Set(s); ids.forEach((x) => n.delete(x)); return n; });
  };

  const [editLine, setEditLine] = useState<Line | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  /** Fix a wrong quantity on a bill: total = quantity × unit price. */
  const saveQty = async (b: Bill) => {
    const q = Math.round(Number(drafts[b.id]));
    if (!Number.isFinite(q) || q < 0 || q === b.quantity) return;
    const patch = { quantity: q, total_amount: Math.round(q * Number(b.unit_price) * 100) / 100 };
    setBusy((x) => new Set([...x, b.id]));
    const { error } = demo ? { error: null } : await supabase.from('partner_bills').update(patch).eq('id', b.id);
    if (error) setErr(error.message); else { setErr(''); setBills((bs) => bs.map((x) => (x.id === b.id ? { ...x, ...patch } : x))); }
    setBusy((x) => { const n = new Set(x); n.delete(b.id); return n; });
  };
  const bname = (id: string | null) => branchList.find((b) => b.id === id)?.name ?? '—';
  const exportXlsx = () => {
    const ws = utils.json_to_sheet(shown.map((b, i) => ({
      '#': i + 1, วันที่: new Date(b.created_at).toLocaleDateString('th-TH'), SKU: b.product_sku, ชื่อสินค้า: b.product_name, ล็อต: b.lot_label === 'old' ? 'เก่า' : 'ใหม่',
      จำนวน: b.quantity, ราคา: Number(b.unit_price), มูลค่า: Number(b.total_amount), ปีเดือน: ym(b.created_at), สาขา: bname(b.branch_id), สถานะบิล: paid(b) ? 'วางบิลแล้ว' : `${P.label} รอวางบิล`,
    })));
    const wb = utils.book_new(); utils.book_append_sheet(wb, ws, P.label); writeFile(wb, `${P.label}-${from || to ? `${from || '…'}_${to || '…'}` : month || 'ทั้งหมด'}.xlsx`);
  };
  const sel = 'h-10 rounded-xl border-0 bg-[var(--bg)] text-sm font-semibold text-[var(--ink)] ring-1 ring-inset ring-[var(--line)]';
  const vis = cols.order.filter((k) => !cols.hidden.includes(k));
  const openIds = shown.filter((b) => !paid(b)).map((b) => b.id);

  return (
    <div className="space-y-3 pb-8">
      <div className="rounded-2xl bg-[#2F855A] px-4 py-3 text-white shadow-sm">
        <div className="mb-2 inline-flex rounded-xl bg-white/15 p-1" role="radiogroup" aria-label="คู่ค้า">
          {(Object.keys(BILL_PARTNERS) as BillPartner[]).map((k) => (
            <button key={k} role="radio" aria-checked={who === k} onClick={() => { setWho(k); setMonth(''); }}
              className={`min-h-[36px] rounded-lg px-4 text-sm font-bold transition ${who === k ? 'bg-white text-[#2F855A]' : 'text-white/85 hover:text-white'}`}>{BILL_PARTNERS[k].label}</button>
          ))}
        </div>
        <p className="text-lg font-black">{P.label} — รายการเบิกออกที่เลือก "{P.channel}" (ขึ้นอัตโนมัติ)</p>
        <p className="text-sm text-white/85">ติ๊ก ✓ เมื่อวางบิลแล้ว · ข้อมูลเดียวกับ บริการลูกค้า → บิลคู่ค้า</p>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-[var(--surface)] p-3 ring-1 ring-inset ring-[var(--line)]">
        <label className="flex min-w-0 flex-1 basis-56 items-center gap-2 rounded-xl bg-[var(--bg)] px-3 ring-1 ring-inset ring-[var(--line)]">
          <Search size={17} className="text-[var(--ink-3)]" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหา SKU / ชื่อสินค้า" aria-label="ค้นหา" className="h-10 min-w-0 flex-1 border-0 bg-transparent p-0 text-sm [box-shadow:none!important] focus:ring-0" />
          {q && <button onClick={() => setQ('')} aria-label="ล้าง"><X size={15} className="text-[var(--ink-3)]" /></button>}
        </label>
        <select value={month} onChange={(e) => setMonth(e.target.value)} aria-label="เดือน" className={sel}>
          <option value="">ทุกเดือน</option>{months.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
        <div className="flex items-center gap-1.5 rounded-xl bg-[var(--bg)] px-2 ring-1 ring-inset ring-[var(--line)]" role="group" aria-label="ช่วงวันที่">
          <span className="text-xs font-semibold text-[var(--ink-3)]">วันที่</span>
          <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} aria-label="จากวันที่" className="h-10 w-[130px] border-0 bg-transparent px-1 text-sm font-semibold [box-shadow:none!important]" />
          <span className="text-[var(--ink-3)]">–</span>
          <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} aria-label="ถึงวันที่" className="h-10 w-[130px] border-0 bg-transparent px-1 text-sm font-semibold [box-shadow:none!important]" />
          {(from || to) && <button onClick={() => { setFrom(''); setTo(''); }} aria-label="ล้างช่วงวันที่" className="grid h-7 w-7 place-items-center rounded-full text-[var(--ink-3)] hover:bg-[var(--surface)]"><X size={14} /></button>}
        </div>
        <select value={company} onChange={(e) => setCompany(e.target.value)} aria-label="บริษัท" className={`${sel} max-w-[190px]`}>
          <option value="">ทุกบริษัท</option>{companies.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select value={branch} onChange={(e) => setBranch(e.target.value)} aria-label="สาขา" className={sel}>
          <option value="">ทุกสาขา</option>{branchList.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <div className="flex rounded-xl bg-[var(--bg)] p-0.5 ring-1 ring-inset ring-[var(--line)]">
          {([['unpaid', 'รอวางบิล'], ['paid', 'วางบิลแล้ว'], ['all', 'ทั้งหมด']] as const).map(([k, l]) => (
            <button key={k} onClick={() => setSt(k)} aria-pressed={st === k} className={`min-h-[36px] rounded-lg px-3 text-sm font-bold ${st === k ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm' : 'text-[var(--ink-3)]'}`}>{l}</button>
          ))}
        </div>
        <span className="ml-auto flex items-center gap-1">
          <button onClick={() => setMerge((v) => !v)} aria-pressed={merge} title="รวมสินค้าชื่อเดียวกันเป็นบรรทัดเดียว (จำนวนและมูลค่ารวมกัน)" className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold ${merge ? 'bg-[#2F855A] text-white' : 'text-[var(--ink-2)] hover:bg-[var(--bg)]'}`}><Layers size={15} />รวมชื่อเดียวกัน</button>
          <span className="relative">
            <button onClick={() => setColMenu((v) => !v)} aria-expanded={colMenu} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold text-[var(--ink-2)] hover:bg-[var(--bg)]"><Columns3 size={15} />คอลัมน์</button>
            {colMenu && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setColMenu(false)} />
                <ul className="absolute right-0 z-50 mt-1 w-56 overflow-hidden rounded-2xl bg-[var(--surface)] py-1 shadow-xl ring-1 ring-[var(--line)]">
                  {cols.order.map((k, n) => (
                    <li key={k} className="flex items-center gap-1 px-2 py-1">
                      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-sm"><input type="checkbox" checked={!cols.hidden.includes(k)} onChange={() => setCols((c) => ({ ...c, hidden: c.hidden.includes(k) ? c.hidden.filter((x) => x !== k) : [...c.hidden, k] }))} className="h-4 w-4" />{COLS.find((c) => c[0] === k)![1]}</label>
                      <button disabled={n === 0} onClick={() => setCols((c) => { const o = [...c.order]; [o[n - 1], o[n]] = [o[n], o[n - 1]]; return { ...c, order: o }; })} aria-label="เลื่อนไปซ้าย" className="grid h-7 w-7 place-items-center rounded-md text-[var(--ink-3)] hover:bg-[var(--bg)] disabled:opacity-30"><ArrowUp size={14} /></button>
                      <button disabled={n === cols.order.length - 1} onClick={() => setCols((c) => { const o = [...c.order]; [o[n + 1], o[n]] = [o[n], o[n + 1]]; return { ...c, order: o }; })} aria-label="เลื่อนไปขวา" className="grid h-7 w-7 place-items-center rounded-md text-[var(--ink-3)] hover:bg-[var(--bg)] disabled:opacity-30"><ArrowDown size={14} /></button>
                    </li>
                  ))}
                  <li className="border-t border-[var(--line)] px-3 py-1.5"><button onClick={() => setCols({ order: COLS.map((c) => c[0]), hidden: [] })} className="text-xs font-semibold text-[var(--brand-600)]">คืนค่าเริ่มต้น</button></li>
                </ul>
              </>
            )}
          </span>
          <button onClick={load} aria-label="โหลดใหม่" className="grid h-10 w-10 place-items-center rounded-lg text-[var(--ink-3)] hover:bg-[var(--bg)]"><RefreshCw size={16} className={loading ? 'animate-spin' : ''} /></button>
          <button onClick={exportXlsx} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold text-[var(--ink-2)] hover:bg-[var(--bg)]"><Download size={15} />Excel</button>
          {canEdit && openIds.length > 0 && <button onClick={() => { if (window.confirm(`ติ๊กวางบิลแล้ว ${openIds.length} รายการที่กรองอยู่?`)) setPaid(openIds, true); }}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#2F855A] px-3 text-sm font-semibold text-white"><CheckCheck size={15} />ติ๊กทั้งหมดที่กรอง ({num(openIds.length)})</button>}
        </span>
      </div>

      {err && <p className="rounded-xl bg-red-500/10 p-3 text-sm text-[var(--danger)]">{err}</p>}

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-3">
          <div className="grid grid-cols-3 gap-2">
            {[['จำนวนรายการ', num(sum.n)], ['จำนวนชิ้นรวม', num(sum.qty)], ['มูลค่ารวม (บาท)', baht(Math.round(sum.value))]].map(([k, v]) => (
              <div key={k} className="rounded-2xl bg-emerald-500/5 px-3 py-2 text-center ring-1 ring-inset ring-emerald-500/20">
                <p className="text-xs text-[var(--ink-3)]">{k}</p><p className="num text-2xl font-black text-[#276749] dark:text-emerald-300">{v}</p>
              </div>
            ))}
          </div>
          <div className="overflow-hidden rounded-2xl bg-[var(--surface)] ring-1 ring-inset ring-[var(--line)]">
            <div className="max-h-[calc(100dvh-260px)] overflow-auto">
              <table className="w-full min-w-[640px] border-separate border-spacing-0 text-sm">
                <thead className="sticky top-0 z-10 text-xs font-bold text-white">
                  <tr>{vis.map((k) => <th key={k} className="bg-[#2F855A] px-2 py-2.5 text-left">{COLS.find((c) => c[0] === k)![1]}</th>)}</tr>
                </thead>
                <tbody className="num">
                  {loading && !bills.length && <tr><td colSpan={vis.length} className="py-10 text-center"><Loader2 className="mx-auto animate-spin text-[var(--ink-3)]" /></td></tr>}
                  {!loading && lines.length === 0 && <tr><td colSpan={vis.length} className="py-10 text-center text-[var(--ink-3)]">ไม่มีรายการ{st === 'unpaid' ? 'ที่รอวางบิล' : ''}</td></tr>}
                  {lines.slice(0, limit).map((l, i) => {
                    const on = l.paid, td = 'border-b border-[var(--line)] px-2 py-1.5', working = l.ids.some((x) => busy.has(x));
                    const cell: Record<ColKey, React.ReactNode> = {
                      '#': <td key="#" className={`${td} text-[var(--ink-3)]`}>{i + 1}</td>,
                      date: <td key="date" className={`${td} whitespace-nowrap`}>{new Date(l.date).toLocaleDateString('th-TH', { day: '2-digit', month: '2-digit', year: 'numeric' })}</td>,
                      sku: <td key="sku" className={`${td} text-xs`}><CopySku code={l.sku} className="text-xs" /></td>,
                      name: <td key="name" className={`${td} font-semibold text-[var(--ink)]`}>{l.name}{l.n > 1 && <span className="ml-1.5 rounded-full bg-[var(--bg)] px-1.5 py-px text-[10px] font-bold text-[var(--ink-3)] ring-1 ring-inset ring-[var(--line)]" title="รวมจากหลายรายการ">×{l.n} รายการ</span>}</td>,
                      lot: <td key="lot" className={td}>{l.lot}</td>,
                      qty: <td key="qty" className={`${td} text-center font-bold`}>
                        {canEdit ? <button onClick={() => { setEditLine(l); setDrafts(Object.fromEntries(bills.filter((b) => l.ids.includes(b.id)).map((b) => [b.id, String(b.quantity)]))); }} title="แก้จำนวน" className="inline-flex items-center gap-1 rounded px-1 hover:bg-[var(--bg)]">{num(l.qty)}<Pencil size={11} className="text-[var(--ink-3)]" /></button> : num(l.qty)}
                      </td>,
                      price: <td key="price" className={`${td} text-right`}>{num(Math.round(l.price * 100) / 100)}</td>,
                      value: <td key="value" className={`${td} text-right font-semibold`}>{num(l.value)}</td>,
                      ym: <td key="ym" className={`${td} whitespace-nowrap`}>{ym(l.date)}</td>,
                      branch: <td key="branch" className={td}>{l.branch ? bname(l.branch) : 'หลายสาขา'}</td>,
                      tick: <td key="tick" className={`${td} text-center`}>
                        {working ? <Loader2 size={16} className="mx-auto animate-spin text-[var(--ink-3)]" />
                          : <input type="checkbox" checked={on} disabled={!canEdit} onChange={(e) => setPaid(l.ids, e.target.checked)} aria-label={`วางบิลแล้ว ${l.name}`} className="h-5 w-5 rounded text-[#2F855A]" />}
                      </td>,
                      status: <td key="status" className={td}><span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-bold ${on ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-amber-400/25 text-amber-800 dark:text-amber-200'}`}>{on ? 'วางบิลแล้ว' : `${P.label} รอวางบิล`}</span></td>,
                    };
                    return <tr key={l.key} className={on ? 'bg-emerald-500/5' : i % 2 ? 'bg-[var(--bg)]' : ''}>{vis.map((k) => cell[k])}</tr>;
                  })}
                </tbody>
              </table>
              {lines.length > limit && <button onClick={() => setLimit((l) => l + 500)} className="w-full py-3 text-sm font-semibold text-[var(--brand-600)]">แสดงเพิ่ม ({num(lines.length - limit)})</button>}
            </div>
          </div>
        </div>

        <aside className="self-start overflow-hidden rounded-2xl bg-[var(--surface)] ring-1 ring-inset ring-[var(--line)]">
          <div className="flex items-center justify-between bg-[#2F855A] px-3 py-2 text-sm font-bold text-white">
            สรุป {P.label} รายเดือน
            <select value={year} onChange={(e) => setYear(e.target.value)} aria-label="ปี" className="h-8 rounded-lg border-0 bg-yellow-300 py-0 text-sm font-bold text-black">
              {[...new Set([String(new Date().getFullYear()), ...months.map((m) => m.slice(0, 4))])].sort().reverse().map((y) => <option key={y}>{y}</option>)}
            </select>
          </div>
          <table className="num w-full text-sm">
            <thead className="bg-[var(--bg)] text-xs text-[var(--ink-3)]"><tr><th className="px-3 py-1.5 text-left">เดือน</th><th className="px-2 text-right">ชิ้น</th><th className="px-2 text-right">มูลค่า</th><th className="px-3 text-right">ค้างวางบิล</th></tr></thead>
            <tbody>
              {monthly.map((m) => (
                <tr key={m.key} onClick={() => setMonth(m.key === month ? '' : m.key)} className={`cursor-pointer border-t border-[var(--line)] hover:bg-[var(--bg)] ${m.key === month ? 'bg-emerald-500/10' : ''}`}>
                  <td className="px-3 py-1.5 font-semibold">{m.key}</td>
                  <td className="px-2 text-right">{m.qty ? num(m.qty) : '—'}</td>
                  <td className="px-2 text-right">{m.value ? num(Math.round(m.value)) : '—'}</td>
                  <td className={`px-3 text-right font-bold ${m.open ? 'text-amber-600' : 'text-[var(--ink-3)]'}`}>{m.open ? num(Math.round(m.open)) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </aside>
      </div>
      <Modal open={!!editLine} onClose={() => setEditLine(null)} title="แก้จำนวน" subtitle={editLine?.name}>
        <div className="space-y-2">
          {bills.filter((b) => editLine?.ids.includes(b.id)).sort((a, b) => b.quantity - a.quantity || b.created_at.localeCompare(a.created_at)).map((b) => (
            <div key={b.id} className="flex items-center gap-2 rounded-xl bg-[var(--bg)] px-3 py-2 text-sm">
              <span className="min-w-0 flex-1"><span className="block">{new Date(b.created_at).toLocaleDateString('th-TH', { day: '2-digit', month: '2-digit', year: 'numeric' })} · {bname(b.branch_id)}</span><span className="text-xs text-[var(--ink-3)]">ราคา {num(Number(b.unit_price))} · มูลค่า {num(Number(b.total_amount))}</span></span>
              <input inputMode="numeric" value={drafts[b.id] ?? ''} onChange={(e) => setDrafts((d) => ({ ...d, [b.id]: e.target.value.replace(/[^\d]/g, '') }))} onKeyDown={(e) => { if (e.key === 'Enter') void saveQty(b); }}
                className="input-field h-10 w-24 text-center font-bold" aria-label="จำนวน" />
              <button disabled={busy.has(b.id) || Number(drafts[b.id]) === b.quantity || drafts[b.id] === ''} onClick={() => void saveQty(b)}
                className="h-10 rounded-lg bg-[#2F855A] px-3 text-sm font-bold text-white disabled:opacity-40">{busy.has(b.id) ? '…' : 'บันทึก'}</button>
            </div>
          ))}
          <p className="text-xs text-[var(--ink-3)]">เรียงจำนวนมากสุดขึ้นก่อน (บิลที่ผิดปกติจะอยู่บนสุด) · แก้ทีละรายการได้ มูลค่าจะคำนวณใหม่ = จำนวน × ราคา</p>
        </div>
      </Modal>
    </div>
  );
}
