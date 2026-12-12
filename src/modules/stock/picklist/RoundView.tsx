import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, Camera, Check, ClipboardList, ListChecks, Minus, PackageCheck, Plus, Printer, ScanLine, Search, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { brandColor, num } from '../parts';
import { usePickEnv } from './env';
import { PLATFORM_LABEL, type Platform } from './parse';
import { build, isTrial, metaGet, patchRound, type Meta, type OrderLog, type PackOrder, type Patch, type PickProduct, type Round, type Short, type Who } from './model';
import { printPack, printPick } from './print';
import { CameraScan } from './CameraScan';
import { ZoomImg } from './Zoom';
import { qtyOf, type SItem } from '../data';
import { auditSet } from '../scan/scanDb';

type Mode = 'pick' | 'pack';
type Filter = 'all' | 'todo' | 'short';
const PLAT_COLOR: Record<Platform, string> = { shopee: '#EE4D2D', lazada: '#1A1AB0', tiktok: '#111827', unknown: '#6B7280' };
export const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, '').replace(/^0+(?=\d)/, '');
const hhmm = (iso?: string | null) => (iso ? new Date(iso).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
const uniq = (a: string[]) => [...new Set(a.filter(Boolean))];

export function PlatChip({ p }: { p: Platform }) {
  return <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold text-white" style={{ background: PLAT_COLOR[p] }}>{PLATFORM_LABEL[p]}</span>;
}

/** The product picture cut from the PDF (a coloured letter tile when the PDF had no picture). */
function Pic({ p, size }: { p: PickProduct; size: number }) {
  if (p.photo) return <ZoomImg src={p.photo} className="rounded-2xl bg-white object-contain ring-1 ring-inset ring-[var(--line)]" style={{ width: size, height: size }}
    caption={<><p className="text-lg font-extrabold">{p.name}</p>{p.variation && <p className="mt-1 inline-block rounded-lg bg-yellow-200 px-3 py-1 text-xl font-black text-yellow-950">{p.variation}</p>}<p className="num mt-1 text-lg font-bold">SKU {p.sku || '—'} · ต้องหยิบ {p.qty}</p></>} />;
  const col = brandColor(p.name);
  return <span aria-hidden className="grid shrink-0 place-items-center rounded-2xl font-black" style={{ width: size, height: size, fontSize: size * 0.38, color: col, background: `linear-gradient(145deg, ${col}26, ${col}0d)` }}>{p.name.charAt(0).toUpperCase()}</span>;
}
/** Product name as in the PDF: the cut-out picture of it when there is one (Thai text from PDFs can come out wrong), else the text. */
function PName({ p, big }: { p: PickProduct; big?: boolean }) {
  return p.nameImg ? <img src={p.nameImg.url} alt={p.name} className="block max-w-full mix-blend-multiply dark:rounded dark:bg-white dark:mix-blend-normal" style={{ width: Math.min(p.nameImg.width * (big ? 0.78 : 0.68), 380) }} />
    : <p className={`${big ? 'text-[17px]' : 'text-[16px]'} font-extrabold leading-snug text-[var(--ink)]`}>{p.name}</p>;
}

/** The option that was sold (Shopee 'ตัวเลือก' / variation). It decides which item to take off the shelf, so it is shown big and highlighted. */
function Variant({ v, n }: { v: string; n?: number }) {
  if (!v.trim() || /^[-–—]+$/.test(v.trim())) return null;
  return <p className="mt-1.5 inline-block max-w-full rounded-lg bg-yellow-200 px-2.5 py-1 text-[16px] font-bold leading-snug text-yellow-950 ring-1 ring-yellow-500">{v}{n != null && <span className="num ml-2 font-extrabold">× {n}</span>}</p>;
}

function Step({ v, max, on, off }: { v: number; max: number; on: (n: number) => void; off?: boolean }) {
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <button disabled={v <= 0 || off} onClick={() => on(v - 1)} aria-label="ลด" className="grid h-11 w-11 place-items-center rounded-xl bg-[var(--bg)] text-[var(--ink-2)] ring-1 ring-inset ring-[var(--line)] disabled:opacity-40"><Minus size={18} /></button>
      <button disabled={v >= max || off} onClick={() => on(v + 1)} aria-label="เพิ่ม" className="grid h-11 w-11 place-items-center rounded-xl bg-[var(--brand)] text-white disabled:opacity-40"><Plus size={18} /></button>
      <button disabled={v >= max || off} onClick={() => on(max)} aria-label="ครบ" className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-500/15 text-emerald-700 disabled:opacity-40"><Check size={18} /></button>
    </div>
  );
}

interface State { picked: Record<string, number>; packed: Record<string, number>; meta: Meta; status: Round['status'] }
const withMeta = (m: Meta, p: Meta) => { const n = { ...m }; for (const [k, v] of Object.entries(p)) { if (v === null) delete n[k]; else n[k] = v; } return n; };

/** One round: pick by SKU, check packing by order. Everything done is logged (who, when), shortages are flagged, stock that does not match can be fixed on the spot. */
export function RoundView({ round, canEdit, onBack, onChange }: {
  round: Round; canEdit: boolean; onBack: () => void; onChange: (r: Round) => void;
}) {
  const { items, branchList, userName } = usePickEnv();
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
  const [shorting, setShorting] = useState<PickProduct | null>(null);
  const [orderKey, setOrderKey] = useState('');
  const [chan, setChan] = useState<'' | Platform>('');
  const [ostat, setOstat] = useState<'' | 'pending' | 'done'>('');
  const scanBox = useRef<HTMLInputElement>(null);
  const [cam, setCam] = useState(false);
  const { products, orders } = useMemo(() => build(round.lines), [round.lines]);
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
  // The stock product a picked line is (same SKU / barcode), so a shortage can also fix what the web thinks is on the shelf.
  const stockOf = (p: PickProduct): SItem | null => { const mine = norm(p.sku); return mine ? items.find((i) => [i.sku, i.barcode].some((x) => x && norm(x) === mine)) ?? null : null; };
  const fixStock = async (p: PickProduct, item: SItem, target: number) => {
    const branch = round.branch_id; if (!branch) return;
    const before = qtyOf(item, branch);
    try {
      const { data } = await supabase.auth.getUser();
      await auditSet(item, branch, target, data.user?.id ?? null);
      commit({ meta: { [`a:${p.key}`]: { by: me, at: new Date().toISOString(), from: before, to: target } } }, 'pick');
      setFlash({ ok: true, msg: `ปรับสต๊อกเว็บ ${item.name}: ${before} → ${target}` });
    } catch (e) { setFlash({ ok: false, msg: `ปรับสต๊อกไม่สำเร็จ: ${e instanceof Error ? e.message : ''}` }); }
  };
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

  // A scanned code matches the SKU in the PDF, or a stock product whose SKU / barcode is that SKU.
  const matchProduct = (p: PickProduct, code: string) => {
    const c = norm(code), mine = norm(p.sku);
    if (mine && mine === c) return true;
    return !!mine && items.some((i) => [i.sku, i.barcode].some((x) => x && norm(x) === c) && [i.sku, i.barcode].some((x) => x && norm(x) === mine));
  };
  const onScan = (raw?: string): { ok: boolean; msg: string } => {
    const code = (raw ?? scan).trim(); setScan('');
    let res = { ok: false, msg: '' };
    const ok = (msg: string) => { res = { ok: true, msg }; setFlash(res); }, bad = (msg: string) => { res = { ok: false, msg }; setFlash(res); return res; };
    if (!code) return res;
    if (mode === 'pick') {
      const p = products.find((x) => matchProduct(x, code));
      if (!p) return bad(`ไม่พบ "${code}" ในรอบนี้`);
      const c = got(p);
      if (c >= p.qty) return bad(`${p.name} หยิบครบแล้ว (${p.qty})`);
      setPick(p, c + 1); ok(`${p.name} · ${c + 1}/${p.qty}`);
    } else {
      const o = orders.find((x) => x.key === orderKey);
      if (!o) return bad('เลือกออเดอร์ก่อน');
      const it = [...o.items.values()].find((i) => { const p = byKey.get(i.key); return p && matchProduct(p, code); });
      if (!it) return bad(`ไม่พบ "${code}" ในออเดอร์ ${o.id}`);
      const c = st.packed[pkey(o, it.key)] ?? 0;
      if (c >= it.qty) return bad('สินค้านี้ครบแล้วในออเดอร์นี้');
      setPack(o, it.key, c + 1); const p = byKey.get(it.key); ok(`${p?.name} · ${c + 1}/${it.qty}`);
    }
    return res;
  };

  // ---------- numbers ----------
  const totalQty = products.reduce((s, p) => s + p.qty, 0);
  const gotQty = products.reduce((s, p) => s + Math.min(p.qty, got(p)), 0);
  const shortQty = products.reduce((s, p) => s + (isShort(st, p.key) ? p.qty - Math.min(p.qty, got(p)) : 0), 0);
  const doneOrders = orders.filter((o) => orderOk(st, o)).length;
    const shortN = products.filter((p) => isShort(st, p.key)).length;
  const shown = products.filter((p) => {
    if (filter === 'short' && !isShort(st, p.key)) return false;
    if (filter === 'todo' && resolved(st, p)) return false;
    const t = q.trim().toLowerCase();
    return !t || [p.name, p.sku, p.variation].some((x) => x?.toLowerCase().includes(t));
  });
  const shownOrders = orders.filter((o) => (!chan || o.platform === chan) && (!ostat || (ostat === 'done') === orderOk(st, o)) && (!q.trim() || o.id.toLowerCase().includes(q.trim().toLowerCase())));
  const activeOrder = orders.find((o) => o.key === orderKey) ?? null;
  const snap = (): Round => ({ ...round, ...st });
  const doPrint = (f: () => boolean) => { if (!f()) setFlash({ ok: false, msg: 'เบราว์เซอร์บล็อกหน้าต่างพิมพ์ ให้อนุญาต pop-up' }); };
  const pickWho = metaGet<Who>(st.meta, 'pick'), packWho = metaGet<Who>(st.meta, 'pack');

  return (
    <div className="space-y-4">
      {trial && <p className="rounded-xl bg-violet-500/10 px-3 py-2 text-sm font-semibold text-violet-800 dark:text-violet-200">โหมดทดลอง: ใช้สินค้าจริงจากสต๊อกมาทำตัวอย่าง ยอดหยิบ บันทึกงาน และการแก้สต๊อกไม่ถูกบันทึกจริง กดกลับเมื่อเลิกลองได้เลย</p>}
      <header className="grid min-w-0 gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
        <div className="min-w-0 space-y-2">
          <button type="button" onClick={onBack} className="inline-flex min-h-[44px] items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-[var(--ink-2)] ring-1 ring-inset ring-[var(--line)] hover:bg-[var(--surface)]"><ArrowLeft size={16} className="shrink-0" aria-hidden />รอบทั้งหมด</button>
          <h2 className="break-words text-xl font-extrabold leading-snug text-[var(--ink)]">{round.name}</h2>
          <ul className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-[var(--ink-2)]">
            <li className="max-w-full break-words">{branchName}</li>
            <li>{products.length} SKU</li>
            <li>{orders.length} ออเดอร์</li>
          </ul>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <button type="button" onClick={() => doPrint(() => printPick(snap(), products, branchName, totalQty, orders.length))} className="inline-flex min-h-[44px] min-w-0 items-center justify-center gap-2 rounded-xl bg-[var(--surface)] px-2 py-2 text-center text-sm font-semibold text-[var(--ink)] ring-1 ring-inset ring-[var(--line)] sm:px-3"><Printer size={16} className="shrink-0" aria-hidden /><span>ใบหยิบ</span></button>
          <button type="button" onClick={() => doPrint(() => printPack(snap(), products, orders, branchName))} className="inline-flex min-h-[44px] min-w-0 items-center justify-center gap-2 rounded-xl bg-[var(--surface)] px-2 py-2 text-center text-sm font-semibold text-[var(--ink)] ring-1 ring-inset ring-[var(--line)] sm:px-3"><Printer size={16} className="shrink-0" aria-hidden /><span>ใบตรวจแพ็ก</span></button>
        </div>
      </header>

      <div className="rounded-2xl bg-[var(--surface)] p-3 ring-1 ring-[var(--line)]">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm"><span className="font-bold text-[var(--ink)]">หยิบแล้ว {num(gotQty)}/{num(totalQty)} ชิ้น{shortQty > 0 && <span className="ml-2 rounded-full bg-[var(--danger)] px-2 py-0.5 text-xs font-extrabold text-white">ขาด {shortQty}</span>}</span><span className="text-[var(--ink-2)]">ตรวจแพ็ก {doneOrders}/{orders.length} ออเดอร์</span></div>
        <div className="h-2.5 overflow-hidden rounded-full bg-[var(--bg)]"><div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${totalQty ? (gotQty / totalQty) * 100 : 0}%` }} /></div>
        <p className="mt-1.5 text-xs text-[var(--ink-3)]">{pickWho ? `หยิบ: ${pickWho.by.join(', ')} · ${hhmm(pickWho.start)}${pickWho.done ? ` → ${hhmm(pickWho.done)}` : ''}` : 'ยังไม่เริ่มหยิบ'}{packWho && ` · ตรวจ: ${packWho.by.join(', ')}`}{st.status === 'done' && ' · รอบเสร็จแล้ว'}</p>
      </div>

      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-[var(--surface)] p-1 ring-1 ring-inset ring-[var(--line)]">
        {([['pick', 'หยิบรวมตาม SKU', ListChecks], ['pack', 'ตรวจแพ็กตามออเดอร์', PackageCheck]] as const).map(([k, label, Icon]) => (
          <button key={k} onClick={() => { setMode(k); scanBox.current?.focus(); }} className={`flex min-h-[44px] items-center justify-center gap-2 rounded-xl text-sm font-bold ${mode === k ? 'bg-[var(--brand-50)] text-[var(--brand-600)]' : 'text-[var(--ink-3)]'}`}><Icon size={17} />{label}</button>
        ))}
      </div>

      <div className="space-y-2">
        <div className="flex min-w-0 items-stretch gap-2">
          <label className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2 rounded-xl bg-[var(--surface)] px-2 ring-1 ring-inset ring-[var(--line)] focus-within:ring-2 focus-within:ring-[var(--brand)] sm:px-3">
            <ScanLine size={18} className="shrink-0 text-[var(--brand-600)]" aria-hidden />
            <input ref={scanBox} value={scan} onChange={(e) => setScan(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onScan(); } }}
              aria-label={mode === 'pick' ? 'สแกนบาร์โค้ดหรือ SKU เพื่อนับหยิบ' : 'สแกนบาร์โค้ดเพื่อตรวจแพ็ก'}
              placeholder={mode === 'pack' && !activeOrder ? 'เลือกออเดอร์ก่อน' : 'บาร์โค้ด / SKU'}
              className="min-w-0 w-full flex-1 border-0 bg-transparent p-0 text-base !shadow-none !outline-none focus:ring-0" />
          </label>
          <button type="button" onClick={() => setCam(true)} aria-label="สแกนด้วยกล้อง" className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-[var(--brand)] px-3 text-sm font-bold text-white"><Camera size={16} aria-hidden />กล้อง</button>
        </div>
        {cam && <CameraScan title={mode === 'pick' ? 'สแกนเพื่อนับหยิบ' : `สแกนตรวจแพ็ก${activeOrder ? ' ' + activeOrder.id : ''}`} onClose={() => setCam(false)} onCode={(c) => onScan(c)} />}
        {flash && <p className={`rounded-xl px-3 py-2 text-sm font-semibold ${flash.ok ? 'bg-emerald-500/10 text-emerald-700' : 'bg-[var(--danger)]/10 text-[var(--danger)]'}`}>{flash.msg}</p>}
        <label className="flex h-11 items-center gap-2 rounded-xl bg-[var(--surface)] px-3 ring-1 ring-inset ring-[var(--line)]"><Search size={18} className="text-[var(--ink-3)]" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={mode === 'pick' ? 'ค้นหาชื่อ / SKU' : 'ค้นหาเลขออเดอร์'} className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[15px] !shadow-none !outline-none focus:ring-0" />
          {q && <button onClick={() => setQ('')} aria-label="ล้าง"><X size={16} className="text-[var(--ink-3)]" /></button>}
        </label>
      </div>

      {mode === 'pick' && (<>
        <div className="flex flex-wrap gap-1.5">
          {([['all', 'ทั้งหมด'], ['todo', 'ยังหยิบไม่ครบ'], ['short', `ของขาด${shortN ? ` (${shortN})` : ''}`]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setFilter(k)} className={`min-h-[44px] rounded-full px-3 py-2 text-sm font-semibold ${filter === k ? 'bg-[var(--brand)] text-white' : 'bg-[var(--surface)] text-[var(--ink-2)] ring-1 ring-inset ring-[var(--line)]'}`}>{l}</button>
          ))}
        </div>
        <ul className="space-y-3">
          {shown.map((p) => {
            const g = got(p), sh = metaGet<Short>(st.meta, `s:${p.key}`), done = g >= p.qty;
            return (
              <li key={p.key} className={`rounded-3xl p-3 ring-1 ${sh ? 'bg-[var(--danger)]/[0.06] ring-[var(--danger)]/40' : done ? 'bg-emerald-500/[0.07] ring-emerald-500/30' : 'bg-[var(--surface)] ring-[var(--line)]'}`}>
                <div className="flex items-start gap-3">
                  <Pic p={p} size={84} />
                  <div className="min-w-0 flex-1">
                    <PName p={p} big />
                    <div><Variant v={p.variation} n={p.qty} /></div>
                    <p className="num mt-1 break-all text-[16px] font-bold tracking-wide text-[var(--brand-600)]">SKU {p.sku || '—'}</p>
                    <div className="mt-1 flex flex-wrap gap-1">{[...p.platforms].map((pl) => <PlatChip key={pl} p={pl} />)}</div>
                  </div>
                </div>
                {sh && <p className="mt-2 rounded-xl bg-[var(--danger)]/10 px-3 py-1.5 text-xs text-[var(--danger)]"><b>หมายเหตุ:</b> {sh.note || '—'} · {sh.by} {hhmm(sh.at)}</p>}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-3">
                  <div><p className="num text-2xl font-black leading-none text-[var(--ink)]">{g}<span className="text-base font-bold text-[var(--ink-2)]">/{p.qty}</span></p>
                    {sh ? <p className="mt-1 rounded-full bg-[var(--danger)] px-2 py-0.5 text-xs font-extrabold text-white">ขาด {p.qty - Math.min(g, p.qty)}</p> : <p className="mt-1 text-xs font-semibold text-[var(--ink-2)]">{done ? 'ครบแล้ว' : `เหลือ ${p.qty - g}`}</p>}</div>
                  <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
                    {canEdit && !done && <button onClick={() => setShorting(p)} className="inline-flex h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-bold text-[var(--danger)] ring-1 ring-inset ring-[var(--danger)]/50"><AlertTriangle size={16} />{sh ? 'แก้ของขาด' : 'ของไม่พอ'}</button>}
                    <Step v={g} max={p.qty} on={(n) => setPick(p, n)} off={!canEdit} />
                  </div>
                </div>
                <details className="mt-2 min-w-0 break-words text-xs text-[var(--ink-2)]"><summary className="min-h-[44px] cursor-pointer py-3 font-semibold">ออเดอร์ ({p.orders.size})</summary>
                  <ul className="space-y-0.5">{[...p.orders].map(([l, n]) => <li key={l}>{l} × {n}</li>)}</ul></details>
              </li>
            );
          })}
          {shown.length === 0 && <li className="rounded-2xl bg-[var(--surface)] p-8 text-center text-sm text-[var(--ink-3)] ring-1 ring-[var(--line)]">ไม่มีรายการ</li>}
        </ul>
      </>)}

      {mode === 'pack' && (
        <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <select value={chan} onChange={(e) => setChan(e.target.value as '' | Platform)} aria-label="ช่องทาง" className="h-11 w-full min-w-0 rounded-xl bg-[var(--surface)] px-2 text-base ring-1 ring-inset ring-[var(--line)]"><option value="">ทุกช่องทาง</option>{(['shopee', 'lazada', 'tiktok', 'unknown'] as Platform[]).map((p) => <option key={p} value={p}>{PLATFORM_LABEL[p]}</option>)}</select>
              <select value={ostat} onChange={(e) => setOstat(e.target.value as '' | 'pending' | 'done')} aria-label="สถานะ" className="h-11 w-full min-w-0 rounded-xl bg-[var(--surface)] px-2 text-base ring-1 ring-inset ring-[var(--line)]"><option value="">ทุกสถานะ</option><option value="pending">ยังไม่ครบ</option><option value="done">ตรวจครบ</option></select>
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
                  <div className="flex flex-wrap items-center gap-2"><PlatChip p={o.platform} /><span className="num min-w-0 break-words text-lg font-extrabold text-[var(--ink)]">{o.id}</span>
                    {log && <span className="text-xs text-[var(--ink-3)]">ตรวจโดย {log.by} · {hhmm(log.at)}{log.short ? ' (ปิดแบบของขาด)' : ''}</span>}</div>
                  {o.review && <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-sm font-semibold text-amber-800">ออเดอร์นี้ใน PDF มีแต่ยอดรวมหลายออเดอร์ ต้องเทียบจำนวนกับ PDF เอง</p>}
                  <ul className="space-y-2">
                    {[...o.items.values()].map((it) => {
                      const p = byKey.get(it.key)!, g = st.packed[pkey(o, it.key)] ?? 0, sh = metaGet<Short>(st.meta, `s:${it.key}`);
                      return (
                        <li key={it.key} className={`rounded-2xl p-3 ring-1 ${sh ? 'bg-[var(--danger)]/[0.06] ring-[var(--danger)]/40' : g >= it.qty ? 'bg-emerald-500/[0.07] ring-emerald-500/30' : 'bg-[var(--surface)] ring-[var(--line)]'}`}>
                          <div className="flex items-start gap-3">
                            <Pic p={p} size={88} />
                            <div className="min-w-0 flex-1"><PName p={p} /><div><Variant v={p.variation} n={it.qty} /></div><p className="num mt-1 break-all text-[15px] font-bold text-[var(--brand-600)]">SKU {p.sku || '—'}</p></div>
                          </div>
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] pt-3">
                            <p className="num text-3xl font-black leading-none text-[var(--ink)]">{g}<span className="text-lg text-[var(--ink-3)]">/{it.qty}</span></p>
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

      {shorting && <ShortDialog p={shorting} got={got(shorting)} short={metaGet<Short>(st.meta, `s:${shorting.key}`)}
        stock={trial || !round.branch_id ? null : stockOf(shorting)} branch={round.branch_id ?? ''} branchName={branchName}
        onClose={() => setShorting(null)} onSave={(n, note, fix) => { const it = stockOf(shorting); if (fix != null && it && !trial) fixStock(shorting, it, fix); saveShort(shorting, n, note); }} onClear={() => clearShort(shorting)} />}
    </div>
  );
}

function ShortDialog({ p, got, short, stock, branch, branchName, onClose, onSave, onClear }: {
  p: PickProduct; got: number; short: Short | null; stock: SItem | null; branch: string; branchName: string;
  onClose: () => void; onSave: (n: number, note: string, fix: number | null) => void; onClear: () => void;
}) {
  const webQty = stock ? qtyOf(stock, branch) : 0;
  const [fix, setFix] = useState(false);
  const [real, setReal] = useState('');
  const [n, setN] = useState(String(Math.min(got, p.qty - 1 < 0 ? 0 : p.qty - 1)));
  const [note, setNote] = useState(short?.note ?? '');
  const nn = Math.max(0, Math.min(p.qty - 1, Math.floor(Number(n) || 0)));
  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-black/40 p-3 sm:place-items-center" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="max-h-[92vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-3xl bg-[var(--surface)] p-4 shadow-2xl">
        <div className="flex items-start justify-between gap-2"><div><p className="font-extrabold text-[var(--ink)]">ของไม่พอ</p><p className="text-sm text-[var(--ink-2)]">{p.name} · ต้องหยิบ {p.qty}</p></div>
          <button onClick={onClose} aria-label="ปิด" className="grid h-9 w-9 place-items-center rounded-full hover:bg-[var(--bg)]"><X size={18} /></button></div>

        <div className="space-y-2">
          <p className="text-sm font-bold text-[var(--ink)]">หยิบได้จริงน้อยกว่าที่ต้องการ</p>
          <label className="flex flex-wrap items-center gap-2 text-sm text-[var(--ink-2)]">หยิบได้จริง<input type="number" inputMode="numeric" min={0} max={p.qty - 1} value={n} onChange={(e) => setN(e.target.value)} className="num h-11 w-24 rounded-xl bg-[var(--bg)] px-3 text-lg font-bold ring-1 ring-inset ring-[var(--line)]" />จาก {p.qty} <b className="text-[var(--danger)]">ขาด {p.qty - nn}</b></label>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="หมายเหตุ เช่น ของหมดชั้น / ของเสียหาย / หาไม่เจอ" className="w-full rounded-xl bg-[var(--bg)] p-3 text-[15px] ring-1 ring-inset ring-[var(--line)]" />
          {stock && (
            <div className={`space-y-2 rounded-xl p-3 ring-1 ring-inset ${fix ? 'bg-[var(--danger)]/5 ring-[var(--danger)]/40' : 'ring-[var(--line)]'}`}>
              <label className="flex cursor-pointer items-start gap-2.5 text-sm"><input type="checkbox" checked={fix} onChange={(e) => setFix(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--danger)]" />
                <span><b className="text-[var(--ink)]">ของจริงขาด แต่ในเว็บยังมี</b> — ปรับสต๊อกในเว็บให้ตรงของจริง<span className="block text-xs text-[var(--ink-3)]">ในเว็บ{branchName ? ` (${branchName})` : ''} ตอนนี้มี <b className="num">{webQty}</b> ชิ้น</span></span></label>
              {fix && <label className="flex flex-wrap items-center gap-2 text-sm text-[var(--ink-2)]">ของจริงบนชั้นมีทั้งหมด<input type="number" inputMode="numeric" min={0} value={real === '' ? String(nn) : real} onChange={(e) => setReal(e.target.value)} className="num h-11 w-24 rounded-xl bg-[var(--bg)] px-3 text-lg font-bold ring-1 ring-inset ring-[var(--line)]" />ชิ้น (ก่อนหยิบ)</label>}
            </div>
          )}
          <div className="flex flex-wrap gap-2"><button onClick={() => onSave(nn, note.trim(), fix ? Math.max(0, Math.floor(Number(real === '' ? nn : real) || 0)) : null)} className="min-h-[44px] flex-1 rounded-xl bg-[var(--danger)] font-bold text-white">บันทึกของขาด</button>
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
  return (
    <details className="rounded-2xl bg-[var(--surface)] p-3 ring-1 ring-[var(--line)]">
      <summary className="flex cursor-pointer items-center gap-2 text-sm font-bold text-[var(--ink)]"><ClipboardList size={16} />บันทึกงาน ({branchName})</summary>
      <div className="mt-3 space-y-3 text-sm text-[var(--ink-2)]">
        <p><b>ผู้หยิบ:</b> {pick ? `${pick.by.join(', ')} · เริ่ม ${hhmm(pick.start)} · เสร็จ ${hhmm(pick.done)}` : 'ยังไม่เริ่ม'}</p>
        <p><b>ผู้ตรวจแพ็ก:</b> {pack ? `${pack.by.join(', ')} · เริ่ม ${hhmm(pack.start)} · เสร็จ ${hhmm(pack.done)}` : 'ยังไม่เริ่ม'}</p>
        {oLogs.length > 0 && <div><p className="mb-1 font-bold">ออเดอร์ที่ตรวจแล้ว ({oLogs.length})</p><ul className="space-y-0.5 text-xs">{oLogs.map(({ o, l }) => <li key={o.key}><span className="num">{o.id}</span> · {PLATFORM_LABEL[o.platform]} · {l!.by} · {hhmm(l!.at)}{l!.short && <b className="text-[var(--danger)]"> · ของขาด</b>}</li>)}</ul></div>}
        {shorts.length > 0 && <div><p className="mb-1 font-bold text-[var(--danger)]">ของขาด ({shorts.length})</p><ul className="space-y-0.5 text-xs">{shorts.map(({ p, s }) => <li key={p.key}>{p.name} · ขาด {p.qty - Math.min(p.qty, st.picked[p.key] ?? 0)} · {s!.note || '—'} · {s!.by} {hhmm(s!.at)}</li>)}</ul></div>}
      </div>
    </details>
  );
}
