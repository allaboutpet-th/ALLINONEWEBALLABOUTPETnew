import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, Check, ClipboardList, Link2, ListChecks, Minus, PackageCheck, Plus, Printer, ScanLine, Search, Wrench, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { FindProduct, Thumb, num, useStock } from '../parts';
import { qtyOf } from '../data';
import { applyParts, auditSet, loadSheetUrls, postSheet } from '../scan/scanDb';
import { PLATFORM_LABEL, type Platform } from './parse';
import { build, isTrial, metaGet, patchRound, type Fix, type Meta, type OrderLog, type PackOrder, type Patch, type PickProduct, type Round, type Short, type Who } from './model';
import { printPack, printPick } from './print';

type Mode = 'pick' | 'pack';
type Filter = 'all' | 'todo' | 'short' | 'unmatched';
const PLAT_COLOR: Record<Platform, string> = { shopee: '#EE4D2D', lazada: '#1A1AB0', tiktok: '#111827', unknown: '#6B7280' };
export const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, '').replace(/^0+(?=\d)/, '');
const hhmm = (iso?: string | null) => (iso ? new Date(iso).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
const uniq = (a: string[]) => [...new Set(a.filter(Boolean))];

export function PlatChip({ p }: { p: Platform }) {
  return <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold text-white" style={{ background: PLAT_COLOR[p] }}>{PLATFORM_LABEL[p]}</span>;
}

function Step({ v, max, on, off }: { v: number; max: number; on: (n: number) => void; off?: boolean }) {
  return (
    <div className="flex items-center gap-1.5">
      <button disabled={v <= 0 || off} onClick={() => on(v - 1)} aria-label="ลด" className="grid h-11 w-11 place-items-center rounded-xl bg-[var(--bg)] text-[var(--ink-2)] ring-1 ring-inset ring-[var(--line)] disabled:opacity-40"><Minus size={18} /></button>
      <button disabled={v >= max || off} onClick={() => on(v + 1)} aria-label="เพิ่ม" className="grid h-11 w-11 place-items-center rounded-xl bg-[var(--brand)] text-white disabled:opacity-40"><Plus size={18} /></button>
      <button disabled={v >= max || off} onClick={() => on(max)} aria-label="ครบ" className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-500/15 text-emerald-700 disabled:opacity-40"><Check size={18} /></button>
    </div>
  );
}

interface State { picked: Record<string, number>; packed: Record<string, number>; meta: Meta; status: Round['status'] }
const withMeta = (m: Meta, p: Meta) => { const n = { ...m }; for (const [k, v] of Object.entries(p)) { if (v === null) delete n[k]; else n[k] = v; } return n; };

/** One round: pick by SKU, check packing by order. Everything done is logged (who, when), shortages are flagged, stock that does not match can be fixed on the spot. */
export function RoundView({ round, links, canEdit, onBack, onBind, onChange }: {
  round: Round; links: Map<string, string>; canEdit: boolean; onBack: () => void;
  onBind: (p: PickProduct, itemId: string | null) => Promise<void>; onChange: (r: Round) => void;
}) {
  const { items, branchList, userName, mutate, demo } = useStock();
  const { user } = useAuth();
  const me = userName.replace(/^เว็บ:/, '');
  const trial = isTrial(round.id);
  const branchName = branchList.find((b) => b.id === round.branch_id)?.name ?? '';
  const [mode, setMode] = useState<Mode>('pick');
  const cur = useRef<State>({ picked: round.picked ?? {}, packed: round.packed ?? {}, meta: round.meta ?? {}, status: round.status });
  const [st, setSt] = useState<State>(cur.current);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [scan, setScan] = useState('');
  const [flash, setFlash] = useState<{ ok: boolean; msg: string } | null>(null);
  const [binding, setBinding] = useState<PickProduct | null>(null);
  const [shorting, setShorting] = useState<PickProduct | null>(null);
  const [orderKey, setOrderKey] = useState('');
  const [chan, setChan] = useState<'' | Platform>('');
  const [ostat, setOstat] = useState<'' | 'pending' | 'done'>('');
  const scanBox = useRef<HTMLInputElement>(null);
  const { products, orders } = useMemo(() => build(round.lines, items, links), [round.lines, items, links]);
  const byKey = useMemo(() => new Map(products.map((p) => [p.key, p])), [products]);

  // ---------- saving: changes are queued and merged key by key on the server, so two people never overwrite each other ----------
  const pend = useRef<Patch>({}); const timer = useRef<number>(); const inflight = useRef(false);
  const flush = async () => {
    if (inflight.current) { timer.current = window.setTimeout(flush, 300); return; }
    const send = pend.current; pend.current = {};
    if (!Object.keys(send).length) return;
    inflight.current = true;
    try {
      const row = await patchRound(round.id, send);
      if (row && !Object.keys(pend.current).length) { cur.current = { picked: row.picked, packed: row.packed, meta: row.meta ?? {}, status: row.status }; setSt(cur.current); onChange({ ...round, ...row }); }
    } catch (e) {
      const m = e instanceof Error ? e.message : '';
      setFlash({ ok: false, msg: /picklist_patch|meta/.test(m) ? 'ต้องรันไฟล์ SQL ใหม่ 20261207120000_picklist_log.sql ก่อน' : 'บันทึกไม่สำเร็จ ลองอีกครั้ง' });
      pend.current = { picked: { ...send.picked, ...pend.current.picked }, packed: { ...send.packed, ...pend.current.packed }, meta: { ...send.meta, ...pend.current.meta }, status: pend.current.status ?? send.status };
    } finally { inflight.current = false; }
  };
  const busy = () => inflight.current || Object.keys(pend.current).length > 0;

  const isShort = (s: State, k: string) => !!metaGet<Short>(s.meta, `s:${k}`);
  const resolved = (s: State, p: PickProduct) => (s.picked[p.key] ?? 0) >= p.qty || isShort(s, p.key);
  const orderOk = (s: State, o: PackOrder) => !o.review && ([...o.items.values()].every((it) => (s.packed[`${o.key}#${it.key}`] ?? 0) >= it.qty) || !!metaGet<OrderLog>(s.meta, `o:${o.key}`)?.short);
  const calc = (s: State): Round['status'] => (products.every((p) => resolved(s, p)) ? (orders.every((o) => o.review || orderOk(s, o)) ? 'done' : 'packing') : 'picking');

  /** Apply a change at once on screen, queue it for saving, and keep the work log (who/when) up to date. */
  const commit = (p: Patch, actor: 'pick' | 'pack' | null) => {
    const c = cur.current;
    const next: State = { picked: { ...c.picked, ...p.picked }, packed: { ...c.packed, ...p.packed }, meta: p.meta ? withMeta(c.meta, p.meta) : c.meta, status: c.status };
    const patch: Patch = { ...p, meta: { ...p.meta } };
    if (actor) {
      const prev = metaGet<Who>(next.meta, actor);
      const all = actor === 'pick' ? products.every((x) => resolved(next, x)) : orders.filter((o) => !o.review).every((o) => orderOk(next, o));
      const who: Who = { by: uniq([...(prev?.by ?? []), me]), start: prev?.start ?? new Date().toISOString(), done: all ? prev?.done ?? new Date().toISOString() : null };
      patch.meta![actor] = who; next.meta = withMeta(next.meta, { [actor]: who });
    }
    next.status = calc(next); patch.status = next.status;
    cur.current = next; setSt(next);
    onChange({ ...round, ...next });
    pend.current = { picked: { ...pend.current.picked, ...patch.picked }, packed: { ...pend.current.packed, ...patch.packed }, meta: { ...pend.current.meta, ...patch.meta }, status: patch.status };
    window.clearTimeout(timer.current); timer.current = window.setTimeout(flush, 400);
  };

  // Someone else changed this round: show it at once (never while our own changes are still on their way).
  useEffect(() => {
    if (trial) return;
    const ch = supabase.channel(`picklist-${round.id}`).on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'picklist_rounds', filter: `id=eq.${round.id}` }, (pl) => {
      if (busy()) return;
      const r = pl.new as Round;
      cur.current = { picked: r.picked, packed: r.packed, meta: r.meta ?? {}, status: r.status }; setSt(cur.current);
    }).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [round.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { window.clearTimeout(timer.current); flush(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- actions ----------
  const got = (p: PickProduct) => st.picked[p.key] ?? 0;
  const setPick = (p: PickProduct, n: number) => commit({ picked: { [p.key]: n }, meta: n >= p.qty && isShort(cur.current, p.key) ? { [`s:${p.key}`]: null } : undefined }, 'pick');
  const saveShort = (p: PickProduct, n: number, note: string) => { commit({ picked: { [p.key]: n }, meta: { [`s:${p.key}`]: { note, by: me, at: new Date().toISOString() } satisfies Short } }, 'pick'); setShorting(null); };
  const clearShort = (p: PickProduct) => { commit({ meta: { [`s:${p.key}`]: null } }, 'pick'); setShorting(null); };
  const pkey = (o: PackOrder, k: string) => `${o.key}#${k}`;
  const setPack = (o: PackOrder, k: string, n: number) => {
    const s = cur.current, packed = { ...s.packed, [pkey(o, k)]: n };
    const full = [...o.items.values()].every((it) => (packed[pkey(o, it.key)] ?? 0) >= it.qty);
    const log = metaGet<OrderLog>(s.meta, `o:${o.key}`);
    const meta: Meta = full ? (log && !log.short ? {} : { [`o:${o.key}`]: { by: me, at: new Date().toISOString() } satisfies OrderLog }) : (log && !log.short ? { [`o:${o.key}`]: null } : {});
    commit({ packed: { [pkey(o, k)]: n }, meta }, 'pack');
  };
  const closeShort = (o: PackOrder) => commit({ meta: { [`o:${o.key}`]: { by: me, at: new Date().toISOString(), short: true } satisfies OrderLog } }, 'pack');
  const reopen = (o: PackOrder) => commit({ meta: { [`o:${o.key}`]: null } }, 'pack');

  const fixStock = async (p: PickProduct, target: number) => {
    if (!p.item || !round.branch_id) return;
    const item = p.item, from = qtyOf(item, round.branch_id), at = new Date().toISOString();
    try {
      if (!trial && !demo) {
        const { diff, parts } = await auditSet(item, round.branch_id, target, user?.id ?? null);
        mutate((it) => applyParts(it, item.id, diff > 0 ? 'in' : 'out', parts, 1));
        if (diff) loadSheetUrls().then((u) => { const url = diff > 0 ? u.in : u.out; if (url) postSheet(url, { act: 'set', ts: Date.now(), branch: branchName, ch: diff > 0 ? 'ออดิตปรับสต๊อก' : 'ปรับสต๊อก', lot: '', sku: item.sku || item.barcode, qty: Math.abs(diff), user: userName }).catch(() => {}); }).catch(() => {});
      }
      commit({ meta: { [`a:${p.key}`]: { from, to: target, by: me, at } satisfies Fix } }, null);
      setFlash({ ok: true, msg: `แก้สต๊อก ${item.name}: ${from} → ${target}${trial ? ' (ทดลอง ไม่บันทึกจริง)' : ''}` });
    } catch (e) { setFlash({ ok: false, msg: e instanceof Error ? e.message : 'แก้สต๊อกไม่สำเร็จ' }); }
  };

  const matchProduct = (p: PickProduct, code: string) => { const c = norm(code); return [p.item?.sku, p.item?.barcode, p.sku].some((x) => x && norm(x) === c); };
  const onScan = () => {
    const code = scan.trim(); setScan('');
    if (!code) return;
    const ok = (msg: string) => setFlash({ ok: true, msg }), bad = (msg: string) => setFlash({ ok: false, msg });
    if (mode === 'pick') {
      const p = products.find((x) => matchProduct(x, code));
      if (!p) return bad(`ไม่พบ "${code}" ในรอบนี้`);
      const c = got(p);
      if (c >= p.qty) return bad(`${p.item?.name ?? p.name} หยิบครบแล้ว (${p.qty})`);
      setPick(p, c + 1); ok(`${p.item?.name ?? p.name} · ${c + 1}/${p.qty}`);
    } else {
      const o = orders.find((x) => x.key === orderKey);
      if (!o) return bad('เลือกออเดอร์ก่อน');
      const it = [...o.items.values()].find((i) => { const p = byKey.get(i.key); return p && matchProduct(p, code); });
      if (!it) return bad(`ไม่พบ "${code}" ในออเดอร์ ${o.id}`);
      const c = st.packed[pkey(o, it.key)] ?? 0;
      if (c >= it.qty) return bad('สินค้านี้ครบแล้วในออเดอร์นี้');
      setPack(o, it.key, c + 1); const p = byKey.get(it.key); ok(`${p?.item?.name ?? p?.name} · ${c + 1}/${it.qty}`);
    }
  };

  // ---------- numbers ----------
  const totalQty = products.reduce((s, p) => s + p.qty, 0);
  const gotQty = products.reduce((s, p) => s + Math.min(p.qty, got(p)), 0);
  const shortQty = products.reduce((s, p) => s + (isShort(st, p.key) ? p.qty - Math.min(p.qty, got(p)) : 0), 0);
  const doneOrders = orders.filter((o) => orderOk(st, o)).length;
  const unmatchedN = products.filter((p) => !p.item).length;
  const shortN = products.filter((p) => isShort(st, p.key)).length;
  const shown = products.filter((p) => {
    if (filter === 'unmatched' && p.item) return false;
    if (filter === 'short' && !isShort(st, p.key)) return false;
    if (filter === 'todo' && resolved(st, p)) return false;
    const t = q.trim().toLowerCase();
    return !t || [p.item?.name, p.name, p.item?.sku, p.item?.barcode, p.sku, p.item?.brand].some((x) => x?.toLowerCase().includes(t));
  });
  const shownOrders = orders.filter((o) => (!chan || o.platform === chan) && (!ostat || (ostat === 'done') === orderOk(st, o)) && (!q.trim() || o.id.toLowerCase().includes(q.trim().toLowerCase())));
  const activeOrder = orders.find((o) => o.key === orderKey) ?? null;
  const snap = (): Round => ({ ...round, ...st });
  const doPrint = (f: () => boolean) => { if (!f()) setFlash({ ok: false, msg: 'เบราว์เซอร์บล็อกหน้าต่างพิมพ์ ให้อนุญาต pop-up' }); };
  const pickWho = metaGet<Who>(st.meta, 'pick'), packWho = metaGet<Who>(st.meta, 'pack');

  return (
    <div className="space-y-4">
      {trial && <p className="rounded-xl bg-violet-500/10 px-3 py-2 text-sm font-semibold text-violet-800 dark:text-violet-200">โหมดทดลอง: ใช้สินค้าจริงจากสต๊อกมาทำตัวอย่าง ยอดหยิบ บันทึกงาน และการแก้สต๊อกไม่ถูกบันทึกจริง กดกลับเมื่อเลิกลองได้เลย</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={onBack} className="inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-[var(--ink-2)] ring-1 ring-inset ring-[var(--line)] hover:bg-[var(--surface)]"><ArrowLeft size={16} />รอบทั้งหมด</button>
        <div className="min-w-0 flex-1"><h2 className="truncate text-lg font-extrabold text-[var(--ink)]">{round.name}</h2>
          <p className="text-xs text-[var(--ink-3)]">{branchName} · {products.length} SKU · {orders.length} ออเดอร์</p></div>
        <button onClick={() => doPrint(() => printPick(snap(), products, branchName, totalQty, orders.length))} className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--surface)] px-3 text-sm font-semibold text-[var(--ink)] ring-1 ring-inset ring-[var(--line)]"><Printer size={16} />ใบหยิบ</button>
        <button onClick={() => doPrint(() => printPack(snap(), products, orders, branchName))} className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--surface)] px-3 text-sm font-semibold text-[var(--ink)] ring-1 ring-inset ring-[var(--line)]"><Printer size={16} />ใบตรวจแพ็ก</button>
      </div>

      <div className="rounded-2xl bg-[var(--surface)] p-3 ring-1 ring-[var(--line)]">
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-3 text-sm"><span className="font-bold text-[var(--ink)]">หยิบแล้ว {num(gotQty)}/{num(totalQty)} ชิ้น{shortQty > 0 && <span className="ml-2 rounded-full bg-[var(--danger)] px-2 py-0.5 text-xs font-extrabold text-white">ขาด {shortQty}</span>}</span><span className="text-[var(--ink-3)]">ตรวจแพ็ก {doneOrders}/{orders.length} ออเดอร์</span></div>
        <div className="h-2.5 overflow-hidden rounded-full bg-[var(--bg)]"><div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${totalQty ? (gotQty / totalQty) * 100 : 0}%` }} /></div>
        <p className="mt-1.5 text-xs text-[var(--ink-3)]">{pickWho ? `หยิบ: ${pickWho.by.join(', ')} · ${hhmm(pickWho.start)}${pickWho.done ? ` → ${hhmm(pickWho.done)}` : ''}` : 'ยังไม่เริ่มหยิบ'}{packWho && ` · ตรวจ: ${packWho.by.join(', ')}`}{st.status === 'done' && ' · รอบเสร็จแล้ว'}</p>
      </div>

      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-[var(--surface)] p-1 ring-1 ring-inset ring-[var(--line)]">
        {([['pick', 'หยิบรวมตาม SKU', ListChecks], ['pack', 'ตรวจแพ็กตามออเดอร์', PackageCheck]] as const).map(([k, label, Icon]) => (
          <button key={k} onClick={() => { setMode(k); scanBox.current?.focus(); }} className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl text-sm font-bold ${mode === k ? 'bg-[var(--brand-50)] text-[var(--brand-600)]' : 'text-[var(--ink-3)]'}`}><Icon size={17} />{label}</button>
        ))}
      </div>

      <div className="space-y-2">
        <label className="flex h-12 items-center gap-2 rounded-xl bg-[var(--surface)] px-3 ring-1 ring-inset ring-[var(--line)] focus-within:ring-2 focus-within:ring-[var(--brand)]">
          <ScanLine size={20} className="shrink-0 text-[var(--brand-600)]" />
          <input ref={scanBox} value={scan} onChange={(e) => setScan(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onScan(); } }}
            placeholder={mode === 'pick' ? 'สแกนบาร์โค้ด / SKU เพื่อนับหยิบ +1' : activeOrder ? `สแกนสินค้าของออเดอร์ ${activeOrder.id}` : 'เลือกออเดอร์ก่อน แล้วสแกนสินค้า'}
            className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[16px] !shadow-none !outline-none focus:ring-0" />
        </label>
        {flash && <p className={`rounded-xl px-3 py-2 text-sm font-semibold ${flash.ok ? 'bg-emerald-500/10 text-emerald-700' : 'bg-[var(--danger)]/10 text-[var(--danger)]'}`}>{flash.msg}</p>}
        <label className="flex h-11 items-center gap-2 rounded-xl bg-[var(--surface)] px-3 ring-1 ring-inset ring-[var(--line)]"><Search size={18} className="text-[var(--ink-3)]" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={mode === 'pick' ? 'ค้นหาชื่อ / SKU' : 'ค้นหาเลขออเดอร์'} className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[15px] !shadow-none !outline-none focus:ring-0" />
          {q && <button onClick={() => setQ('')} aria-label="ล้าง"><X size={16} className="text-[var(--ink-3)]" /></button>}
        </label>
      </div>

      {mode === 'pick' && (<>
        <div className="flex flex-wrap gap-1.5">
          {([['all', 'ทั้งหมด'], ['todo', 'ยังหยิบไม่ครบ'], ['short', `ของขาด${shortN ? ` (${shortN})` : ''}`], ['unmatched', `ไม่พบ SKU${unmatchedN ? ` (${unmatchedN})` : ''}`]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setFilter(k)} className={`h-9 rounded-full px-4 text-sm font-semibold ${filter === k ? 'bg-[var(--brand)] text-white' : 'bg-[var(--surface)] text-[var(--ink-2)] ring-1 ring-inset ring-[var(--line)]'}`}>{l}</button>
          ))}
        </div>
        {unmatchedN > 0 && filter !== 'unmatched' && <button onClick={() => setFilter('unmatched')} className="flex w-full items-center gap-2 rounded-xl bg-amber-500/10 px-3 py-2 text-left text-sm font-semibold text-amber-800 dark:text-amber-200"><AlertTriangle size={17} className="shrink-0" />{unmatchedN} รายการหา SKU ไม่เจอในสต๊อก กดดูและผูกสินค้า</button>}
        <ul className="space-y-3">
          {shown.map((p) => {
            const g = got(p), sh = metaGet<Short>(st.meta, `s:${p.key}`), done = g >= p.qty;
            return (
              <li key={p.key} className={`rounded-3xl p-3 ring-1 ${sh ? 'bg-[var(--danger)]/[0.06] ring-[var(--danger)]/40' : done ? 'bg-emerald-500/[0.07] ring-emerald-500/30' : p.item ? 'bg-[var(--surface)] ring-[var(--line)]' : 'bg-amber-500/[0.07] ring-amber-500/40'}`}>
                <div className="flex items-start gap-3">
                  <Thumb item={p.item ?? { name: p.name, brand: '', image: null }} size={72} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[17px] font-extrabold leading-snug text-[var(--ink)]">{p.item?.name ?? p.name}</p>
                    {p.item ? <p className="text-xs text-[var(--ink-3)]">{p.item.brand}{p.variation && ` · ${p.variation}`}</p>
                      : <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">ในใบหยิบ: {p.name}{p.variation && ` · ${p.variation}`}</p>}
                    <p className="num mt-0.5 text-[15px] font-bold tracking-wide text-[var(--brand-600)]">SKU {p.item?.sku || p.item?.barcode || p.sku || '—'}</p>
                    {p.item && p.sku && norm(p.sku) !== norm(p.item.sku || '') && <p className="num text-[11px] text-[var(--ink-3)]">รหัสในใบหยิบ: {p.sku}</p>}
                    <div className="mt-1 flex flex-wrap gap-1">{[...p.platforms].map((pl) => <PlatChip key={pl} p={pl} />)}</div>
                  </div>
                  <div className="shrink-0 text-right"><p className="num text-3xl font-black leading-none text-[var(--ink)]">{g}<span className="text-lg font-bold text-[var(--ink-3)]">/{p.qty}</span></p>
                    {sh ? <p className="mt-1 rounded-full bg-[var(--danger)] px-2 py-0.5 text-[11px] font-extrabold text-white">ขาด {p.qty - Math.min(g, p.qty)}</p> : <p className="mt-1 text-[11px] font-semibold text-[var(--ink-3)]">{done ? 'ครบแล้ว' : `เหลือ ${p.qty - g}`}</p>}</div>
                </div>
                {sh && <p className="mt-2 rounded-xl bg-[var(--danger)]/10 px-3 py-1.5 text-xs text-[var(--danger)]"><b>หมายเหตุ:</b> {sh.note || '—'} · {sh.by} {hhmm(sh.at)}</p>}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <details className="min-w-0 text-xs text-[var(--ink-3)]"><summary className="cursor-pointer font-semibold">ออเดอร์ ({p.orders.size})</summary>
                    <ul className="mt-1 space-y-0.5">{[...p.orders].map(([l, n]) => <li key={l}>{l} × {n}</li>)}</ul></details>
                  <div className="flex flex-wrap items-center gap-2">
                    {!p.item && canEdit && <button onClick={() => setBinding(p)} className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-amber-500 px-3 text-sm font-bold text-white"><Link2 size={16} />ผูกสินค้า</button>}
                    {canEdit && !done && <button onClick={() => setShorting(p)} className="inline-flex h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-bold text-[var(--danger)] ring-1 ring-inset ring-[var(--danger)]/50"><AlertTriangle size={16} />{sh ? 'แก้ของขาด' : 'ของไม่พอ'}</button>}
                    <Step v={g} max={p.qty} on={(n) => setPick(p, n)} off={!canEdit} />
                  </div>
                </div>
              </li>
            );
          })}
          {shown.length === 0 && <li className="rounded-2xl bg-[var(--surface)] p-8 text-center text-sm text-[var(--ink-3)] ring-1 ring-[var(--line)]">ไม่มีรายการ</li>}
        </ul>
      </>)}

      {mode === 'pack' && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,20rem)_1fr]">
          <div className="space-y-2">
            <div className="flex gap-1.5">
              <select value={chan} onChange={(e) => setChan(e.target.value as '' | Platform)} aria-label="ช่องทาง" className="h-10 flex-1 rounded-xl bg-[var(--surface)] px-2 text-sm ring-1 ring-inset ring-[var(--line)]"><option value="">ทุกช่องทาง</option>{(['shopee', 'lazada', 'tiktok', 'unknown'] as Platform[]).map((p) => <option key={p} value={p}>{PLATFORM_LABEL[p]}</option>)}</select>
              <select value={ostat} onChange={(e) => setOstat(e.target.value as '' | 'pending' | 'done')} aria-label="สถานะ" className="h-10 flex-1 rounded-xl bg-[var(--surface)] px-2 text-sm ring-1 ring-inset ring-[var(--line)]"><option value="">ทุกสถานะ</option><option value="pending">ยังไม่ครบ</option><option value="done">ตรวจครบ</option></select>
            </div>
            <ul className="max-h-[60vh] space-y-1.5 overflow-y-auto pr-1">
              {shownOrders.map((o) => {
                const d = orderOk(st, o), on = o.key === orderKey, log = metaGet<OrderLog>(st.meta, `o:${o.key}`);
                const g = [...o.items.values()].reduce((s, it) => s + Math.min(it.qty, st.packed[pkey(o, it.key)] ?? 0), 0), tot = [...o.items.values()].reduce((s, it) => s + it.qty, 0);
                return (
                  <li key={o.key}><button onClick={() => { setOrderKey(o.key); scanBox.current?.focus(); }}
                    className={`flex w-full items-center gap-2 rounded-2xl p-3 text-left ring-1 ${on ? 'bg-[var(--brand-50)] ring-[var(--brand)]' : d ? 'bg-emerald-500/[0.07] ring-emerald-500/30' : 'bg-[var(--surface)] ring-[var(--line)]'}`}>
                    <span className="min-w-0 flex-1"><span className="num block truncate text-sm font-bold text-[var(--ink)]">{o.id}</span><span className="flex items-center gap-1.5"><PlatChip p={o.platform} />{log && <span className="truncate text-[11px] text-[var(--ink-3)]">{log.by}{log.short ? ' · ของขาด' : ''}</span>}</span></span>
                    {o.review ? <span className="text-[11px] font-bold text-amber-700">เทียบ PDF</span> : <span className="num text-sm font-extrabold text-[var(--ink-2)]">{g}/{tot}</span>}
                    {d && <Check size={18} className="text-emerald-600" />}
                  </button></li>
                );
              })}
              {shownOrders.length === 0 && <li className="p-6 text-center text-sm text-[var(--ink-3)]">ไม่มีออเดอร์</li>}
            </ul>
          </div>
          <div>
            {!activeOrder ? <p className="rounded-2xl bg-[var(--surface)] p-10 text-center text-sm text-[var(--ink-3)] ring-1 ring-[var(--line)]">เลือกออเดอร์ทางซ้ายเพื่อเริ่มตรวจแพ็ก</p> : (() => {
              const o = activeOrder, log = metaGet<OrderLog>(st.meta, `o:${o.key}`);
              const anyShort = [...o.items.values()].some((it) => isShort(st, it.key));
              return (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2"><PlatChip p={o.platform} /><span className="num text-lg font-extrabold text-[var(--ink)]">{o.id}</span>
                    {log && <span className="text-xs text-[var(--ink-3)]">ตรวจโดย {log.by} · {hhmm(log.at)}{log.short ? ' (ปิดแบบของขาด)' : ''}</span>}</div>
                  {o.review && <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-sm font-semibold text-amber-800">ออเดอร์นี้ใน PDF มีแต่ยอดรวมหลายออเดอร์ ต้องเทียบจำนวนกับ PDF เอง</p>}
                  <ul className="space-y-2">
                    {[...o.items.values()].map((it) => {
                      const p = byKey.get(it.key)!, g = st.packed[pkey(o, it.key)] ?? 0, sh = metaGet<Short>(st.meta, `s:${it.key}`);
                      return (
                        <li key={it.key} className={`rounded-2xl p-3 ring-1 ${sh ? 'bg-[var(--danger)]/[0.06] ring-[var(--danger)]/40' : g >= it.qty ? 'bg-emerald-500/[0.07] ring-emerald-500/30' : 'bg-[var(--surface)] ring-[var(--line)]'}`}>
                          <div className="flex items-center gap-3">
                            <Thumb item={p.item ?? { name: p.name, brand: '', image: null }} size={60} />
                            <div className="min-w-0 flex-1"><p className="text-[16px] font-extrabold leading-snug text-[var(--ink)]">{p.item?.name ?? p.name}</p><p className="num text-sm font-bold text-[var(--brand-600)]">SKU {p.item?.sku || p.item?.barcode || p.sku || '—'}</p></div>
                            <p className="num shrink-0 text-2xl font-black text-[var(--ink)]">{g}<span className="text-base text-[var(--ink-3)]">/{it.qty}</span></p>
                            <Step v={g} max={it.qty} on={(n) => setPack(o, it.key, n)} off={!canEdit || o.review} />
                          </div>
                          {sh && <p className="mt-2 rounded-xl bg-[var(--danger)]/10 px-3 py-1.5 text-xs text-[var(--danger)]"><b>ของขาด:</b> หยิบได้ {st.picked[it.key] ?? 0} จาก {p.qty} (รวมทุกออเดอร์) · {sh.note || '—'} · {sh.by}</p>}
                        </li>
                      );
                    })}
                  </ul>
                  {canEdit && !o.review && anyShort && !log?.short && !orderOk(st, o) && <button onClick={() => closeShort(o)} className="h-11 w-full rounded-xl bg-[var(--danger)] font-bold text-white">ตรวจเสร็จ (ออเดอร์นี้มีของขาด)</button>}
                  {canEdit && log?.short && <button onClick={() => reopen(o)} className="text-sm font-semibold text-[var(--ink-3)] underline">เปิดตรวจออเดอร์นี้ใหม่</button>}
                </div>
              );
            })()}
          </div>
        </div>
      )}

      <WorkLog st={st} products={products} orders={orders} branchName={branchName} />

      {binding && (
        <div className="fixed inset-0 z-50 grid place-items-end bg-black/40 p-3 sm:place-items-center" onMouseDown={(e) => { if (e.target === e.currentTarget) setBinding(null); }}>
          <div className="w-full max-w-lg rounded-3xl bg-[var(--surface)] p-4 shadow-2xl">
            <div className="mb-3 flex items-start justify-between gap-2"><div><p className="font-extrabold text-[var(--ink)]">ผูกกับสินค้าในสต๊อก</p>
              <p className="text-sm text-[var(--ink-3)]">ในใบหยิบ: {binding.name}{binding.sku && ` · ${binding.sku}`}</p></div>
              <button onClick={() => setBinding(null)} aria-label="ปิด" className="grid h-9 w-9 place-items-center rounded-full hover:bg-[var(--bg)]"><X size={18} /></button></div>
            <FindProduct branch={null} autoFocus placeholder="ค้นหาสินค้าของเรา (ชื่อ / SKU / บาร์โค้ด)" onPick={async (i) => { await onBind(binding, i.id); setBinding(null); }} />
            <p className="mt-3 text-xs text-[var(--ink-3)]">ผูกแล้วระบบจำไว้ รอบต่อไปที่เจอรหัสนี้จะจับคู่ให้อัตโนมัติ</p>
          </div>
        </div>
      )}
      {shorting && <ShortDialog p={shorting} got={got(shorting)} short={metaGet<Short>(st.meta, `s:${shorting.key}`)} web={shorting.item && round.branch_id ? qtyOf(shorting.item, round.branch_id) : null}
        branchName={branchName} onClose={() => setShorting(null)} onSave={(n, note) => saveShort(shorting, n, note)} onClear={() => clearShort(shorting)} onFix={(t) => fixStock(shorting, t)} />}
    </div>
  );
}

function ShortDialog({ p, got, short, web, branchName, onClose, onSave, onClear, onFix }: {
  p: PickProduct; got: number; short: Short | null; web: number | null; branchName: string;
  onClose: () => void; onSave: (n: number, note: string) => void; onClear: () => void; onFix: (target: number) => Promise<void>;
}) {
  const [n, setN] = useState(String(Math.min(got, p.qty - 1 < 0 ? 0 : p.qty - 1)));
  const [note, setNote] = useState(short?.note ?? '');
  const [real, setReal] = useState(String(web ?? ''));
  const [busy, setBusy] = useState(false);
  const nn = Math.max(0, Math.min(p.qty - 1, Math.floor(Number(n) || 0)));
  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-black/40 p-3 sm:place-items-center" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="max-h-[92vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-3xl bg-[var(--surface)] p-4 shadow-2xl">
        <div className="flex items-start justify-between gap-2"><div><p className="font-extrabold text-[var(--ink)]">ของไม่พอ</p><p className="text-sm text-[var(--ink-2)]">{p.item?.name ?? p.name} · ต้องหยิบ {p.qty}</p></div>
          <button onClick={onClose} aria-label="ปิด" className="grid h-9 w-9 place-items-center rounded-full hover:bg-[var(--bg)]"><X size={18} /></button></div>

        {p.item && web !== null && (
          <div className="space-y-2 rounded-2xl bg-[var(--bg)] p-3">
            <p className="flex items-center gap-1.5 text-sm font-bold text-[var(--ink)]"><Wrench size={15} />ของจริงมีแต่ในเว็บไม่ตรง? แก้สต๊อกได้เลย</p>
            <p className="text-xs text-[var(--ink-3)]">ในเว็บ {branchName} ตอนนี้มี <b className="num text-[var(--ink)]">{web}</b> ชิ้น ใส่จำนวนที่นับได้จริง ระบบบันทึกเป็นออดิตปรับสต๊อก แล้วหยิบต่อได้เลย</p>
            <div className="flex gap-2"><input type="number" inputMode="numeric" min={0} value={real} onChange={(e) => setReal(e.target.value)} className="num h-11 w-28 rounded-xl bg-[var(--surface)] px-3 text-lg font-bold ring-1 ring-inset ring-[var(--line)]" />
              <button disabled={busy || real === '' || Number(real) < 0 || Number(real) === web} onClick={async () => { setBusy(true); await onFix(Math.floor(Number(real))); setBusy(false); }} className="h-11 flex-1 rounded-xl bg-[var(--brand)] font-bold text-white disabled:opacity-40">แก้สต๊อกให้ตรงของจริง</button></div>
          </div>
        )}

        <div className="space-y-2">
          <p className="text-sm font-bold text-[var(--ink)]">หยิบได้จริงน้อยกว่าที่ต้องการ</p>
          <label className="flex items-center gap-3 text-sm text-[var(--ink-2)]">หยิบได้จริง<input type="number" inputMode="numeric" min={0} max={p.qty - 1} value={n} onChange={(e) => setN(e.target.value)} className="num h-11 w-24 rounded-xl bg-[var(--bg)] px-3 text-lg font-bold ring-1 ring-inset ring-[var(--line)]" />จาก {p.qty} <b className="text-[var(--danger)]">ขาด {p.qty - nn}</b></label>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="หมายเหตุ เช่น ของหมดชั้น / ของเสียหาย / หาไม่เจอ" className="w-full rounded-xl bg-[var(--bg)] p-3 text-[15px] ring-1 ring-inset ring-[var(--line)]" />
          <div className="flex gap-2"><button onClick={() => onSave(nn, note.trim())} className="h-11 flex-1 rounded-xl bg-[var(--danger)] font-bold text-white">บันทึกของขาด</button>
            {short && <button onClick={onClear} className="h-11 rounded-xl px-4 font-semibold text-[var(--ink-2)] ring-1 ring-inset ring-[var(--line)]">ยกเลิกของขาด</button>}</div>
        </div>
      </div>
    </div>
  );
}

function WorkLog({ st, products, orders, branchName }: { st: State; products: PickProduct[]; orders: PackOrder[]; branchName: string }) {
  const pick = metaGet<Who>(st.meta, 'pick'), pack = metaGet<Who>(st.meta, 'pack');
  const oLogs = orders.map((o) => ({ o, l: metaGet<OrderLog>(st.meta, `o:${o.key}`) })).filter((x) => x.l).sort((a, b) => a.l!.at.localeCompare(b.l!.at));
  const shorts = products.map((p) => ({ p, s: metaGet<Short>(st.meta, `s:${p.key}`) })).filter((x) => x.s);
  const fixes = products.map((p) => ({ p, f: metaGet<Fix>(st.meta, `a:${p.key}`) })).filter((x) => x.f);
  return (
    <details className="rounded-2xl bg-[var(--surface)] p-3 ring-1 ring-[var(--line)]">
      <summary className="flex cursor-pointer items-center gap-2 text-sm font-bold text-[var(--ink)]"><ClipboardList size={16} />บันทึกงาน ({branchName})</summary>
      <div className="mt-3 space-y-3 text-sm text-[var(--ink-2)]">
        <p><b>ผู้หยิบ:</b> {pick ? `${pick.by.join(', ')} · เริ่ม ${hhmm(pick.start)} · เสร็จ ${hhmm(pick.done)}` : 'ยังไม่เริ่ม'}</p>
        <p><b>ผู้ตรวจแพ็ก:</b> {pack ? `${pack.by.join(', ')} · เริ่ม ${hhmm(pack.start)} · เสร็จ ${hhmm(pack.done)}` : 'ยังไม่เริ่ม'}</p>
        {oLogs.length > 0 && <div><p className="mb-1 font-bold">ออเดอร์ที่ตรวจแล้ว ({oLogs.length})</p><ul className="space-y-0.5 text-xs">{oLogs.map(({ o, l }) => <li key={o.key}><span className="num">{o.id}</span> · {PLATFORM_LABEL[o.platform]} · {l!.by} · {hhmm(l!.at)}{l!.short && <b className="text-[var(--danger)]"> · ของขาด</b>}</li>)}</ul></div>}
        {shorts.length > 0 && <div><p className="mb-1 font-bold text-[var(--danger)]">ของขาด ({shorts.length})</p><ul className="space-y-0.5 text-xs">{shorts.map(({ p, s }) => <li key={p.key}>{p.item?.name ?? p.name} · ขาด {p.qty - Math.min(p.qty, st.picked[p.key] ?? 0)} · {s!.note || '—'} · {s!.by} {hhmm(s!.at)}</li>)}</ul></div>}
        {fixes.length > 0 && <div><p className="mb-1 font-bold">แก้สต๊อกระหว่างหยิบ ({fixes.length})</p><ul className="space-y-0.5 text-xs">{fixes.map(({ p, f }) => <li key={p.key}>{p.item?.name ?? p.name} · {f!.from} → {f!.to} · {f!.by} {hhmm(f!.at)}</li>)}</ul></div>}
      </div>
    </details>
  );
}
