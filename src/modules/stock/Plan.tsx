import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, CalendarClock, Download, Loader2, PackageSearch, RefreshCw, Trash2, Truck } from 'lucide-react';
import { utils, writeFile } from 'xlsx';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { daysTo, qtyOf, type SItem } from './data';
import { ExpiryChip, FindProduct, Thumb, baht, num, useStock } from './parts';
import { applyParts, transferStock } from './scan/scanDb';
import { SQL_HINT, cellsOf, useNotes } from './notes';
import { TIERS, tierUi, useSalesTiers, type Tier } from './salesClass';

type Sub = 'reorder' | 'expiry' | 'transfer';
const SUBS: { key: Sub; label: string; icon: typeof Truck }[] = [
  { key: 'reorder', label: 'ต้องสั่งเพิ่ม', icon: PackageSearch },
  { key: 'expiry', label: 'ใกล้หมดอายุ', icon: CalendarClock },
  { key: 'transfer', label: 'โอนย้ายสาขา', icon: Truck },
];
const ls = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };

/** Planning: what to reorder, what expires soon, and moving stock between branches. */
export function Plan() {
  const [sub, setSubState] = useState<Sub>(() => (SUBS.some((s) => s.key === ls.get('aap:plan')) ? (ls.get('aap:plan') as Sub) : 'reorder'));
  const setSub = (s: Sub) => { setSubState(s); ls.set('aap:plan', s); };
  return (
    <div className="space-y-3 pb-8">
      <div role="tablist" className="inline-flex w-full gap-1 rounded-2xl bg-[var(--surface)] p-1 ring-1 ring-inset ring-[var(--line)] sm:w-auto">
        {SUBS.map((s) => (
          <button key={s.key} role="tab" aria-selected={sub === s.key} onClick={() => setSub(s.key)}
            className={`flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-bold transition sm:flex-none ${sub === s.key ? 'bg-[var(--ink)] text-[var(--surface)]' : 'text-[var(--ink-3)] hover:bg-[var(--bg)] hover:text-[var(--ink)]'}`}>
            <s.icon size={16} className="hidden sm:block" />{s.label}
          </button>
        ))}
      </div>
      {sub === 'reorder' && <Reorder />}
      {sub === 'expiry' && <Expiring />}
      {sub === 'transfer' && <Transfer />}
    </div>
  );
}

const card = 'rounded-2xl bg-[var(--surface)] ring-1 ring-inset ring-[var(--line)]';
const sel = 'h-10 rounded-xl border-0 bg-[var(--bg)] text-sm font-semibold ring-1 ring-inset ring-[var(--line)]';

// ---------- ต้องสั่งเพิ่ม ----------

/**
 * Sold (withdrawn, not transfers) in the last 30 days → average a day → enough for `cover` days, minus what is in stock.
 * Products with nothing sold are listed only when they are out of stock or below their minimum.
 */
function Reorder() {
  const { items, branchList, demo } = useStock();
  const [branch, setBranch] = useState('');
  const [cover, setCover] = useState(() => Number(ls.get('aap:plan:cover')) || 14);
  const [sold, setSold] = useState<Map<string, number> | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [company, setCompany] = useState('');
  const [tierSel, setTierSel] = useState<'' | Tier>('');
  const tiers = useSalesTiers(true);
  const notes = useNotes();

  const load = useCallback(async () => {
    if (demo) { setSold(new Map()); return; }
    setBusy(true); setErr('');
    try {
      const since = new Date(Date.now() - 30 * 864e5).toISOString(), m = new Map<string, number>();
      for (let k = 0; ; k += 1000) {
        let q = supabase.from('stock_movements').select('product_id, quantity').eq('movement_type', 'withdraw').neq('withdraw_type', 'transfer_to_branch').gte('created_at', since).order('id').range(k, k + 999);
        if (branch) q = q.eq('branch_id', branch);
        const { data, error } = await q;
        if (error) throw new Error(error.message);
        for (const r of (data ?? []) as { product_id: string; quantity: number }[]) m.set(r.product_id, (m.get(r.product_id) ?? 0) + Number(r.quantity || 0));
        if (!data || data.length < 1000) break;
      }
      setSold(m);
    } catch (e) { setErr(e instanceof Error ? e.message : 'โหลดยอดขายไม่สำเร็จ'); } finally { setBusy(false); }
  }, [branch, demo]);
  useEffect(() => { load(); }, [load]);

  const list = useMemo(() => {
    if (!sold) return [];
    return items.filter((i) => !notes?.off(i.id)).map((i) => {
      const s30 = sold.get(i.id) ?? 0, perDay = s30 / 30, stock = qtyOf(i, branch || null);
      const need = Math.max(0, Math.ceil(perDay * cover) - stock);
      const low = stock <= 0 || (i.min > 0 && stock <= i.min);
      const order = need || (s30 === 0 && low ? Math.max(i.min * 2 - stock, 0) : 0);
      const daysLeft = perDay > 0 ? Math.max(0, stock) / perDay : Infinity;
      return { i, s30, perDay, stock, order, daysLeft, low };
    }).filter((r) => r.order > 0 || (r.low && r.s30 > 0))  .filter((r) => !company || (r.i.brand || 'ไม่ระบุบริษัท') === company)
      .map((r) => ({ ...r, tier: tiers.tier(r.i.id, branch || null, r.stock) })).filter((r) => !tierSel || r.tier === tierSel)
      .sort((a, b) => (a.i.brand || '').localeCompare(b.i.brand || '', 'th') || a.daysLeft - b.daysLeft);
  }, [items, sold, branch, cover, company, tierSel, tiers, notes]);
  const companies = useMemo(() => [...new Set(list.map((r) => r.i.brand || 'ไม่ระบุบริษัท'))].sort((a, b) => a.localeCompare(b, 'th')), [list]);
  const cost = list.reduce((s, r) => s + r.order * (r.i.lots[r.i.lots.length - 1]?.cost ?? 0), 0);

  const exportXlsx = () => {
    const rows = list.map((r) => ({ บริษัท: r.i.brand, SKU: r.i.sku || r.i.barcode, ชื่อสินค้า: r.i.name, 'ขาย 30 วัน': r.s30, 'เฉลี่ย/วัน': Math.round(r.perDay * 10) / 10, คงเหลือ: r.stock, 'พอขายอีก (วัน)': Number.isFinite(r.daysLeft) ? Math.floor(r.daysLeft) : '', 'ควรสั่ง': r.order, 'ทุน/ชิ้น': r.i.lots[r.i.lots.length - 1]?.cost ?? 0 }));
    const ws = utils.json_to_sheet(rows), wb = utils.book_new(); utils.book_append_sheet(wb, ws, 'ใบสั่ง');
    writeFile(wb, `ใบสั่งสินค้า-${branchList.find((b) => b.id === branch)?.name ?? 'ทุกสาขา'}-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  return (
    <div className="space-y-3">
      <div className={`${card} flex flex-wrap items-center gap-2 p-3`}>
        <select value={branch} onChange={(e) => setBranch(e.target.value)} aria-label="สาขา" className={sel}>
          <option value="">ทุกสาขารวมกัน</option>{branchList.map((b) => <option key={b.id} value={b.id}>สาขา {b.name}</option>)}
        </select>
        <label className="flex items-center gap-1.5 text-sm text-[var(--ink-2)]">สั่งให้พอขาย
          <select value={cover} onChange={(e) => { setCover(Number(e.target.value)); ls.set('aap:plan:cover', e.target.value); }} className={sel}>
            {[7, 14, 21, 30, 45, 60].map((d) => <option key={d} value={d}>{d} วัน</option>)}
          </select>
        </label>
        <select value={company} onChange={(e) => setCompany(e.target.value)} aria-label="บริษัท" className={`${sel} max-w-[200px]`}>
          <option value="">ทุกบริษัท ({companies.length})</option>{companies.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select value={tierSel} onChange={(e) => setTierSel(e.target.value as '' | Tier)} aria-label="ระดับการขาย" className={sel}>
          <option value="">ทุกระดับการขาย</option>{TIERS.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
        </select>
        <span className="ml-auto flex items-center gap-1">
          <button onClick={load} aria-label="โหลดใหม่" className="grid h-10 w-10 place-items-center rounded-xl text-[var(--ink-3)] hover:bg-[var(--bg)]">{busy ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}</button>
          <button onClick={exportXlsx} disabled={!list.length} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--ink)] px-3 text-sm font-semibold text-[var(--surface)] disabled:opacity-40"><Download size={15} />ใบสั่ง (Excel)</button>
        </span>
      </div>
      {err && <p className="rounded-xl bg-red-500/10 p-3 text-sm text-[var(--danger)]">{err}</p>}
      <p className="px-1 text-sm text-[var(--ink-2)]">ควรสั่ง <b>{num(list.length)}</b> รายการ · ทุนประมาณ <b>{baht(cost)}</b> <span className="text-xs text-[var(--ink-3)]">(จากยอดเบิกออก 30 วันล่าสุด ไม่นับโอนย้าย · ไม่มียอดขายแต่หมด/ต่ำกว่าขั้นต่ำ = สั่งเท่าขั้นต่ำ×2)</span></p>
      <div className={`${card} overflow-x-auto`}>
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-[var(--bg)] text-xs text-[var(--ink-3)]"><tr>
            <th className="px-3 py-2 text-left">สินค้า</th><th className="px-2 text-right">ขาย 30 วัน</th><th className="px-2 text-right">เฉลี่ย/วัน</th><th className="px-2 text-right">คงเหลือ</th><th className="px-2 text-right">พอขายอีก</th><th className="px-3 text-right">ควรสั่ง</th>
          </tr></thead>
          <tbody>
            {list.slice(0, 500).map((r) => (
              <tr key={r.i.id} className="border-t border-[var(--line)]">
                <td className="px-3 py-2"><span className="flex items-center gap-2"><Thumb item={r.i} size={34} className="!rounded-lg" /><span className="min-w-0"><span className="line-clamp-1 font-semibold text-[var(--ink)]">{r.i.name}</span><span className="num flex items-center gap-1.5 text-[11px] text-[var(--ink-3)]">{r.tier && <b className="rounded-full px-1.5 py-px text-[10px] text-white" style={{ background: tierUi(r.tier).color }}>{tierUi(r.tier).label}</b>}{r.i.brand} · {r.i.sku || r.i.barcode}</span></span></span></td>
                <td className="num px-2 text-right">{num(r.s30)}</td>
                <td className="num px-2 text-right">{r.perDay ? r.perDay.toFixed(1) : '—'}</td>
                <td className={`num px-2 text-right font-bold ${r.stock <= 0 ? 'text-[var(--danger)]' : ''}`}>{num(r.stock)}</td>
                <td className={`num px-2 text-right ${r.daysLeft < 7 ? 'font-bold text-[var(--danger)]' : 'text-[var(--ink-2)]'}`}>{Number.isFinite(r.daysLeft) ? `${Math.floor(r.daysLeft)} วัน` : '—'}</td>
                <td className="num px-3 text-right text-base font-black text-[var(--brand-600)]">{num(r.order)}</td>
              </tr>
            ))}
            {!busy && sold && list.length === 0 && <tr><td colSpan={6} className="px-3 py-10 text-center text-[var(--ink-3)]">ไม่มีสินค้าที่ต้องสั่งตอนนี้ 🎉</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------- ใกล้หมดอายุ ----------

/** Products whose card EXP (per branch, hand-written) falls within N days or has passed, soonest first. Edit right here. */
function Expiring() {
  const { items, branchList, canEdit } = useStock();
  const notes = useNotes();
  const [days, setDays] = useState(() => Number(ls.get('aap:plan:days')) || 60);
  const [branch, setBranch] = useState('');
  const [onlyStock, setOnlyStock] = useState(true);
  const [err, setErr] = useState('');
  const rows = useMemo(() => !notes ? [] : items.flatMap((i) => branchList.filter((b) => !branch || b.id === branch).map((b) => ({ i, b, n: notes.get(i.id, b.id), q: qtyOf(i, b.id) }))
    .filter((r) => r.n.exp && daysTo(r.n.exp) <= days && (!onlyStock || r.q > 0)).map((r) => ({ ...r, d: daysTo(r.n.exp!) })))
    .sort((a, b) => a.d - b.d), [items, days, branch, branchList, notes, onlyStock]);
  const save = async (i: SItem, b: string, d: string) => {
    if (!notes) return;
    setErr('');
    try { await notes.save(i.id, b, { ...notes.get(i.id, b), exp: d || null }); } catch (e) { setErr(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ'); }
  };
  return (
    <div className="space-y-3">
      <div className={`${card} flex flex-wrap items-center gap-2 p-3`}>
        <label className="flex items-center gap-1.5 text-sm text-[var(--ink-2)]">หมดอายุภายใน
          <select value={days} onChange={(e) => { setDays(Number(e.target.value)); ls.set('aap:plan:days', e.target.value); }} className={sel}>
            {[30, 60, 90, 180, 365].map((d) => <option key={d} value={d}>{d} วัน</option>)}
          </select>
        </label>
        <select value={branch} onChange={(e) => setBranch(e.target.value)} aria-label="สาขา" className={sel}>
          <option value="">ทุกสาขา</option>{branchList.map((b) => <option key={b.id} value={b.id}>สาขา {b.name}</option>)}
        </select>
        <label className="flex items-center gap-1.5 text-sm text-[var(--ink-2)]"><input type="checkbox" checked={onlyStock} onChange={(e) => setOnlyStock(e.target.checked)} className="h-4 w-4 rounded" />เฉพาะที่ยังมีของ</label>
        <p className="ml-auto text-sm text-[var(--ink-2)]"><b>{num(rows.length)}</b> รายการ</p>
      </div>
      {notes?.missing && <p className="rounded-xl bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200">{SQL_HINT}</p>}
      {err && <p className="rounded-xl bg-red-500/10 p-3 text-sm text-[var(--danger)]">{err}</p>}
      <div className={`${card} divide-y divide-[var(--line)]`}>
        {rows.map(({ i, b, n, q, d }) => (
          <div key={`${i.id}:${b.id}`} className={`flex flex-wrap items-center gap-3 px-4 py-2.5 ${d < 0 ? 'bg-red-500/5' : ''}`}>
            <Thumb item={i} size={40} className="!rounded-xl" />
            <div className="min-w-0 flex-1 basis-48">
              <p className="line-clamp-1 text-sm font-semibold text-[var(--ink)]">{i.name}</p>
              <p className="num text-xs text-[var(--ink-3)]">{b.name} · {cellsOf(n).filter(Boolean).join(' | ') || '-'} · คงเหลือ <b className="text-[var(--ink)]">{num(q)}</b></p>
            </div>
            <ExpiryChip date={n.exp} />
            {canEdit && <input type="date" defaultValue={n.exp ?? ''} onChange={(e) => save(i, b.id, e.target.value)} aria-label="แก้วันหมดอายุ" className="h-9 rounded-lg border-0 bg-[var(--bg)] px-2 text-sm ring-1 ring-inset ring-[var(--line)]" />}
            <button onClick={() => notes?.open(i)} className="min-h-[36px] rounded-lg px-2 text-xs font-semibold text-[var(--brand-600)] hover:bg-[var(--bg)]">หมายเหตุ/ล็อต</button>
          </div>
        ))}
        {rows.length === 0 && <p className="px-4 py-10 text-center text-sm text-[var(--ink-3)]">ไม่มีสินค้าที่หมดอายุภายใน {days} วัน</p>}
      </div>
      <p className="px-1 text-xs text-[var(--ink-3)]">วันหมดอายุมาจากช่อง EXP ในการ์ดสินค้า (แยกตามสาขา) · ใส่ได้ที่การ์ด (ช่อง "+ ล็อต / EXP") หรือในหน้ารายละเอียดสินค้า</p>
    </div>
  );
}

// ---------- โอนย้ายสาขา ----------

interface Line { item: SItem; qty: number }
function Transfer() {
  const { branchList, canEdit, demo, mutate, userName } = useStock();
  const { user, activeBranch } = useAuth();
  const [from, setFrom] = useState(activeBranch?.id || branchList[0]?.id || '');
  const [to, setTo] = useState(branchList.find((b) => b.id !== (activeBranch?.id || branchList[0]?.id))?.id ?? '');
  const [lines, setLines] = useState<Line[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [recent, setRecent] = useState<{ id: string; created_at: string; product_id: string; quantity: number; reason: string | null; branch_id: string }[]>([]);
  const { items } = useStock();
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);

  const loadRecent = useCallback(async () => {
    if (demo) return;
    const { data } = await supabase.from('stock_movements').select('id, created_at, product_id, quantity, reason, branch_id').eq('withdraw_type', 'transfer_to_branch').order('created_at', { ascending: false }).limit(30);
    setRecent((data ?? []) as typeof recent);
  }, [demo]);
  useEffect(() => { loadRecent(); }, [loadRecent]);

  const add = (i: SItem) => setLines((ls0) => (ls0.some((l) => l.item.id === i.id) ? ls0.map((l) => (l.item.id === i.id ? { ...l, qty: l.qty + 1 } : l)) : [...ls0, { item: i, qty: 1 }]));
  const go = async () => {
    const f = branchList.find((b) => b.id === from), t = branchList.find((b) => b.id === to);
    if (!f || !t || f.id === t.id || !lines.length) return;
    if (!window.confirm(`โอน ${lines.length} รายการ (${num(lines.reduce((s, l) => s + l.qty, 0))} ชิ้น) จาก ${f.name} ไป ${t.name}?`)) return;
    setBusy(true); setMsg(null);
    try {
      if (demo) throw new Error('โหมดตัวอย่างโอนจริงไม่ได้');
      const r = await transferStock(lines.filter((l) => l.qty > 0), f, t, userName.replace(/^เว็บ:/, ''), user?.id ?? null);
      mutate((it) => r.moved.reduce((acc, m) => applyParts(applyParts(acc, m.item.id, 'out', m.taken, 1), m.item.id, 'in', m.put, 1), it));
      setLines([]);
      setMsg({ ok: !r.sheetErr.length, text: `โอนแล้ว ${num(r.moved.length)} รายการ${r.sheetErr.length ? ` · ลงชีตไม่สำเร็จ: ${r.sheetErr.join(', ')}` : ' · ลงชีตเบิกออก/รับเข้าแล้ว'}` });
      loadRecent();
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'โอนไม่สำเร็จ' }); } finally { setBusy(false); }
  };
  if (!canEdit) return <p className={`${card} p-6 text-center text-sm text-[var(--ink-3)]`}>ต้องมีสิทธิ์แก้สต๊อกจึงจะโอนย้ายได้</p>;
  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="space-y-3">
        <div className={`${card} flex flex-wrap items-center gap-2 p-3`}>
          <select value={from} onChange={(e) => setFrom(e.target.value)} aria-label="จากสาขา" className={`${sel} flex-1`}>{branchList.map((b) => <option key={b.id} value={b.id}>จาก {b.name}</option>)}</select>
          <ArrowRight size={18} className="shrink-0 text-[var(--ink-3)]" />
          <select value={to} onChange={(e) => setTo(e.target.value)} aria-label="ไปสาขา" className={`${sel} flex-1`}>{branchList.map((b) => <option key={b.id} value={b.id}>ไป {b.name}</option>)}</select>
        </div>
        <div className={`${card} p-3`}><FindProduct onPick={add} branch={from || null} keepOpen placeholder="ค้นหา / ยิงบาร์โค้ด สินค้าที่จะโอน" /></div>
        <div className={`${card} divide-y divide-[var(--line)]`}>
          {lines.map((l) => {
            const have = qtyOf(l.item, from);
            return (
              <div key={l.item.id} className="flex items-center gap-3 px-3 py-2">
                <Thumb item={l.item} size={36} className="!rounded-lg" />
                <div className="min-w-0 flex-1"><p className="line-clamp-1 text-sm font-semibold">{l.item.name}</p><p className={`num text-xs ${have < l.qty ? 'text-[var(--danger)]' : 'text-[var(--ink-3)]'}`}>มีที่สาขาต้นทาง {num(have)}</p></div>
                <input type="number" min={1} value={l.qty} onChange={(e) => setLines((x) => x.map((y) => (y.item.id === l.item.id ? { ...y, qty: Math.max(0, Math.floor(Number(e.target.value) || 0)) } : y)))}
                  aria-label="จำนวน" className="num h-9 w-20 rounded-lg border-0 bg-[var(--bg)] text-center font-bold ring-1 ring-inset ring-[var(--line)]" />
                <button onClick={() => setLines((x) => x.filter((y) => y.item.id !== l.item.id))} aria-label="เอาออก" className="grid h-9 w-9 place-items-center rounded-lg text-[var(--ink-3)] hover:text-[var(--danger)]"><Trash2 size={16} /></button>
              </div>
            );
          })}
          {!lines.length && <p className="px-4 py-8 text-center text-sm text-[var(--ink-3)]">เพิ่มสินค้าที่จะโอนจากช่องค้นหาด้านบน</p>}
        </div>
        {msg && <p className={`rounded-xl p-3 text-sm font-semibold ${msg.ok ? 'bg-emerald-500/10 text-emerald-700' : 'bg-red-500/10 text-[var(--danger)]'}`}>{msg.text}</p>}
        <button onClick={go} disabled={busy || !lines.length || from === to}
          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[var(--brand)] text-base font-bold text-white disabled:opacity-40">
          {busy ? <Loader2 size={18} className="animate-spin" /> : <Truck size={18} />}{from === to ? 'เลือกสาขาปลายทางให้ต่างกัน' : `โอน ${num(lines.reduce((s, l) => s + l.qty, 0))} ชิ้น`}
        </button>
        <p className="px-1 text-xs text-[var(--ink-3)]">โอนแล้ว: สาขาต้นทางเบิกออก "โอนไปสาขาอื่น" · สาขาปลายทางรับเข้า "โอนย้ายจากสาขาอื่น" · ลงชีตยิงทั้ง 2 ไฟล์ให้ด้วย</p>
      </div>
      <div className={`${card} self-start`}>
        <p className="border-b border-[var(--line)] px-4 py-2.5 text-sm font-bold">โอนล่าสุด</p>
        <ul className="max-h-[480px] divide-y divide-[var(--line)] overflow-auto">
          {recent.map((m) => {
            const i = byId.get(m.product_id), to2 = (m.reason ?? '').match(/ไป ([^·]+)/)?.[1]?.trim();
            const off = (m.reason ?? '').startsWith('ยกเลิก(');
            return (
              <li key={m.id} className={`px-4 py-2 text-sm ${off ? 'line-through opacity-50' : ''}`}>
                <p className="line-clamp-1 font-semibold">{i?.name ?? 'สินค้า'}</p>
                <p className="num text-xs text-[var(--ink-3)]">{new Date(m.created_at).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' })} · {branchList.find((b) => b.id === m.branch_id)?.name} → {to2 ?? '?'} · {num(off ? Number((m.reason ?? '').match(/\((\d+)\)/)?.[1] ?? 0) : m.quantity)} ชิ้น</p>
              </li>
            );
          })}
          {!recent.length && <li className="px-4 py-6 text-center text-sm text-[var(--ink-3)]">ยังไม่มี</li>}
        </ul>
      </div>
    </div>
  );
}
