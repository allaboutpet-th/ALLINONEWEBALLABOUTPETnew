import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { SheetListMenu } from '@/modules/ordercenter/book/SheetListMenu';
import { FullscreenButton } from '@/modules/ordercenter/book/FullscreenButton';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ImagePlus, ArrowDownToLine, ArrowUpToLine, Building2, Check, ChevronDown, ChevronLeft, ChevronRight, Columns3, Copy, Download, Eye, EyeOff, FileSpreadsheet, History, ImageDown, LayoutGrid, Loader2, PackagePlus, Pencil, ArrowLeftRight, GripVertical, Layers, MoveHorizontal, Palette, Power, Rows3, Search, SlidersHorizontal, X } from 'lucide-react';
import { utils, writeFile } from 'xlsx';
import { DndContext, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, rectSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { PLATS, ZERO_ONLINE, priceOf, qtyOf, search, setPricesDb, valueOf, type SItem } from './data';
import { Thumb, baht, num, useStock } from './parts';
import { PALETTE, boxText, cellsOf, hasCells, useNotes } from './notes';
import { parseExp } from './noteDate';
import { NegCallout } from './scan/NegCallout';
import { ProductDetail } from './ProductDetail';
import { ImageFinder } from './ImageFinder';
import { FormulaTool } from './FormulaTool';
import { baseName, sizeOf } from './sizes';
import { usePackColor } from './packColor';
import { sheetCompanyColor, sheetFormulaColor, sheetFormulaOf, sheetOrdOf, sheetProductColor, tabResolver, sheetMainOf, sheetMainColor, sheetKeyOf } from './sheetColors';

import { FixCompanies } from './FixCompanies';
import { sheetRank } from './companyOrder';
import { HistoryImport } from './HistoryImport';
import { TIERS, tierUi, useSalesTiers, type Tier } from './salesClass';
import { NEG_BLOCKED, applyParts, auditSet, loadSheetUrls, postSheet, type StockRow } from './scan/scanDb';

type Status = 'all' | 'neg' | 'out' | 'low' | 'ok' | 'off';
type Sort = 'name' | 'low' | 'high';
type Layout = 'rows' | 'cards';
const STATUS: { key: Status; label: string; color: string }[] = [
  { key: 'all', label: 'ทั้งหมด', color: 'var(--ink-2)' },
  { key: 'neg', label: 'ติดลบ', color: '#B91C1C' },
  { key: 'out', label: 'หมด', color: '#DC2626' },
  { key: 'low', label: 'ใกล้หมด', color: '#D97706' },
  { key: 'ok', label: 'มีของ', color: '#15803D' },
  { key: 'off', label: 'ปิดใช้งาน', color: '#64748B' },
];
const LS = 'aap:stocksheet';
const fab = 'grid h-11 w-11 place-items-center rounded-full bg-[var(--surface)]/95 text-[var(--ink-2)] shadow-lg ring-1 ring-[var(--line)] backdrop-blur transition hover:text-[var(--ink)]';
const load = () => { try { return JSON.parse(localStorage.getItem(LS) || '{}') as Partial<{ status: Status; company: string; view: string; prices: boolean; showBox: boolean; sort: Sort; layout: Layout; hide: string[] }>; } catch { return {}; } };

const statusOf = (i: SItem, b: string | null): Exclude<Status, 'all' | 'off'> => {
  const q = qtyOf(i, b);
  return q < 0 ? 'neg' : q === 0 ? 'out' : i.min > 0 && q <= i.min ? 'low' : 'ok';
};

/**
 * Stock as a spreadsheet: one row per product, grouped by company, a column per branch.
 * Click a number to change it: branch count = audit (also sent to the Google Sheet), prices and minimum save at once.
 */
export function StockSheet() {
  const { items, branchList, demo, canEdit, mutate, edit, quickEdit } = useStock();
  const { user } = useAuth();
  const saved = useRef(load()).current;
  const [q, setQ] = useState('');
  const dq = useDeferredValue(q);
  const [status, setStatus] = useState<Status>(saved.status ?? 'all');
  const [company, setCompany] = useState(saved.company ?? '');
  const [view, setView] = useState(saved.view ?? ''); // '' = every branch
  const [prices, setPrices] = useState(saved.prices ?? window.innerWidth >= 640);
  const [showBox, setShowBox] = useState(saved.showBox ?? true);
  const sort = 'name' as Sort; // quantity sorting gave way to the formula filter
  const [formula, setFormula] = useState(''); // '' = every formula (สูตร)
  // columns hidden like Excel's hide-column (kept per device): sku, cost, store, shopee, lazada, tiktok, b:<branch>, total, min, status
  const [hide, setHide] = useState<string[]>(saved.hide ?? []);
  const sh = useMemo(() => { const h = new Set(hide); return (k: string) => !h.has(k); }, [hide]);
  const [layout, setLayout] = useState<Layout>(saved.layout ?? 'rows');
  const [tierSel, setTierSel] = useState<'' | Tier>('');
  const [tools, setTools] = useState(false);
  const tiers = useSalesTiers(true);
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [limit, setLimit] = useState(120);
  const [toast, setToast] = useState<{ ok: boolean; msg: string } | null>(null);
  const [negBlocked, setNegBlocked] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [finding, setFinding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [formulaTool, setFormulaTool] = useState(false);
  const [arrange, setArrange] = useState(false);
  const [drag, setDrag] = useState<string | null>(null);
  // hold a card (a short press on a phone) and drag it; the others slide aside to make room
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }));
  const [arranging, setArranging] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const noImg = useMemo(() => items.filter((i) => !i.image).length, [items]);
  const opened = items.find((x) => x.id === openId) ?? null;
  const urls = useRef({ out: '', in: '' });
  const { userName } = useStock();
  const notesApi = useNotes();
  const isOff = (id: string) => !!notesApi?.off(id);
  const more = useRef<HTMLDivElement>(null);

  useEffect(() => { try { localStorage.setItem(LS, JSON.stringify({ status, company, view, prices, showBox, sort, layout, hide })); } catch { /* private mode */ } }, [status, company, view, prices, showBox, sort, layout, hide]);
  useEffect(() => { loadSheetUrls().then((u) => { urls.current = u; }).catch(() => {}); }, []);
  useEffect(() => { setLimit(120); }, [dq, status, company, view, sort, tierSel, formula]);
  useEffect(() => { setFormula(''); }, [company]);
  useEffect(() => { if (toast) { const t = window.setTimeout(() => setToast(null), 3500); return () => window.clearTimeout(t); } }, [toast]);

  const vb = view || null;
  // Company = the sheet tab (names exactly like the tabs at the bottom of the sheet); products not in the sheet follow their old company's tab.
  const coOf = useMemo(() => { const tab = tabResolver(items); return (i: SItem) => tab(i) || i.brand || 'ไม่ระบุบริษัท'; }, [items]);
  const companies = useMemo(() => [...new Set(items.map(coOf))].sort((a, b) => sheetRank(a) - sheetRank(b) || a.localeCompare(b, 'th')), [items]);
  const coCount = useMemo(() => { const m = new Map<string, number>(); for (const i of items) { const k = coOf(i); m.set(k, (m.get(k) ?? 0) + 1); } return m; }, [items]);
  /** A company's colour: the one staff picked, else one of the palette colours chosen from its name so neighbours differ. */
  // Header names come from the sheet; the shop can show its own name instead (saved shop-wide, blank = back to the sheet's).
  const nameOf = (co: string, h: string) => notesApi?.colorOf(`nm:${co}|${h}`) || h;
  const rename = (co: string, h: string) => {
    const v = window.prompt(`ชื่อหัวข้อ (ชื่อในชีต: ${h})\nเว้นว่าง = ใช้ชื่อตามชีต`, nameOf(co, h));
    if (v === null || !notesApi) return;
    notesApi.setColor(`nm:${co}|${h}`, v.trim() === h ? '' : v.trim()).catch((e) => window.alert(/row-level security/.test(String(e?.message ?? e)) ? 'บันทึกไม่สำเร็จ: บัญชีนี้ยังไม่มีสิทธิ์ — ให้แอดมินรัน SQL ไฟล์ 20261212150000_stock_colors_policy.sql หนึ่งครั้ง' : `บันทึกไม่สำเร็จ: ${e?.message ?? e}`));
  };
  const coColor = (n: string) => notesApi?.colorOf(`co:${n}`) || sheetCompanyColor(n) || BLOCK_COLORS[[...n].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 8];
  const base = useMemo(() => (dq.trim() ? search(items, dq) : items).filter((i) => !company || coOf(i) === company), [items, dq, company]);
  const counts = useMemo(() => {
    const c: Record<Status, number> = { all: base.length, neg: 0, out: 0, low: 0, ok: 0, off: 0 };
    for (const i of base) { if (notesApi?.off(i.id)) c.off++; else c[statusOf(i, vb)]++; }
    return c;
  }, [base, vb, notesApi]);
  const tierCounts = useMemo(() => {
    const c: Record<Tier, number> = { best: 0, mid: 0, dead: 0 };
    for (const i of base) { const t = tiers.tier(i.id, vb, qtyOf(i, vb)); if (t) c[t]++; }
    return c;
  }, [base, tiers, vb]);
  // the formula (สูตร) a product sits under: the sheet's, else the one staff typed on its card
  const formOf = (i: SItem) => sheetFormulaOf([i.barcode, i.sku]) || (notesApi?.box(i.id).formula ?? '').trim();
  const formulas = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of base) { const f = formOf(i); if (f) m.set(f, Math.min(m.get(f) ?? Infinity, sheetOrdOf([i.barcode, i.sku]) ?? Infinity)); }
    return [...m].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0], 'th')).map(([f]) => f);
  }, [base, notesApi]);
  const shown = useMemo(() => {
    const list = base.filter((i) => (!formula || formOf(i) === formula) && (status === 'all' || (status === 'off' ? isOff(i.id) : !isOff(i.id) && statusOf(i, vb) === status)) && (!tierSel || tiers.tier(i.id, vb, qtyOf(i, vb)) === tierSel));
    if (sort !== 'name') list.sort((a, b) => (sort === 'low' ? qtyOf(a, vb) - qtyOf(b, vb) : qtyOf(b, vb) - qtyOf(a, vb)));
    return list;
  }, [base, status, sort, vb, tierSel, tiers, notesApi, formula]);
  // Group by company (searching keeps best matches first inside each group).
  const groups = useMemo(() => {
    const m = new Map<string, SItem[]>();
    for (const i of shown) { const k = coOf(i); (m.get(k) ?? m.set(k, []).get(k)!).push(i); }
    const keys = [...m.keys()];
    if (!dq.trim() && sort === 'name') keys.sort((a, b) => sheetRank(a) - sheetRank(b) || a.localeCompare(b, 'th'));
    // small → large inside a company (by the size in the name), unless the shop dragged them into its own order
    const sortRows = !dq.trim() && sort === 'name';
    const ordOf = (i: SItem) => notesApi?.box(i.id).ord ?? null;
    const posOf = (i: SItem) => notesApi?.box(i.id).pos ?? null;
    const cmp = (a: SItem, b: SItem) => {
      // where the shop dragged a card wins; cards never dragged follow in the sheet's order
      const pa = posOf(a), pb = posOf(b);
      if (pa != null && pb != null) return pa - pb;
      if (pa != null) return -1;
      if (pb != null) return 1;
      // products in the sheet keep the sheet's order and come first; the rest follow
      const sa = sheetOrdOf([a.barcode, a.sku]), sb = sheetOrdOf([b.barcode, b.sku]);
      if (sa != null && sb != null) return sa - sb;
      if (sa != null) return -1;
      if (sb != null) return 1;
      const oa = ordOf(a), ob = ordOf(b);
      if (oa != null && ob != null) return oa - ob;
      if (oa != null) return -1;
      if (ob != null) return 1;
      return baseName(a.name).localeCompare(baseName(b.name), 'th') || sizeOf(a.name) - sizeOf(b.name) || a.name.localeCompare(b.name, 'th');
    };
    return keys.map((k) => ({ name: k, rows: sortRows ? [...m.get(k)!].sort(cmp) : m.get(k)! }));
  }, [shown, dq, sort, notesApi]);
  const totals = useMemo(() => ({ qty: shown.reduce((s, i) => s + qtyOf(i, vb), 0), value: shown.reduce((s, i) => s + valueOf(i, vb), 0) }), [shown, vb]);

  // ---------- quick moves: top / bottom / a company, and sideways in the table ----------
  const tableRef = useRef<HTMLDivElement>(null);
  const [goto, setGoto] = useState<number | 'end' | null>(null);
  const [jumpOpen, setJumpOpen] = useState(false);
  const [fixing, setFixing] = useState(false);
  const jump = (gi: number) => {
    const before = groups.slice(0, gi).reduce((t, g) => t + g.rows.length + 1, 0);
    setLimit((l) => Math.max(l, before + 80)); setGoto(gi); setJumpOpen(false);
  };
  const toTop = () => { window.scrollTo({ top: 0, behavior: 'smooth' }); tableRef.current?.scrollTo({ top: 0, behavior: 'smooth' }); };
  const toEnd = () => { setLimit(shown.length + groups.length + 10); setGoto('end'); };
  useEffect(() => {
    if (goto === null) return;
    const t = window.setTimeout(() => {
      if (goto === 'end') {
        window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' });
        const el = tableRef.current; if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
      } else document.getElementById(`stk-grp-${goto}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setGoto(null);
    }, 60);
    return () => window.clearTimeout(t);
  }, [goto, limit]);
  const side = (d: number) => tableRef.current?.scrollBy({ left: d, behavior: 'smooth' });

  // Render rows a batch at a time; more appear while scrolling.
  useEffect(() => {
    const el = more.current; if (!el) return;
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting) setLimit((l) => l + 150); }, { rootMargin: '600px' });
    io.observe(el); return () => io.disconnect();
  });

  // ---------- arranging: drag (or ◀ ▶) a card to a place, onto a company header to move it there ----------
  /** Put `id` before `beforeId` (or last) in `company`; the company's products get places 1..n, the formula follows the neighbour. */
  const place = async (id: string, company: string, beforeId: string | null) => {
    if (!notesApi || arranging || id === beforeId) return;
    const moved = items.find((x) => x.id === id); if (!moved) return;
    const g = groups.find((x) => x.name === company), others = (g?.rows ?? []).filter((x) => x.id !== id);
    const at = beforeId ? others.findIndex((x) => x.id === beforeId) : -1;
    const list = [...others]; list.splice(at < 0 ? list.length : at, 0, moved);
    const neighbour = beforeId ? others[at] : others[others.length - 1];
    const formula = neighbour ? notesApi.box(neighbour.id).formula : notesApi.box(id).formula;
    setArranging(true);
    try {
      if (coOf(moved) !== company) await quickEdit([id], { brand: company === 'ไม่ระบุบริษัท' ? '' : company });
      await Promise.all(list.map((x, n) => notesApi.saveBox(x.id, { ...notesApi.box(x.id), pos: n + 1, formula: x.id === id ? formula : notesApi.box(x.id).formula })));
      setToast({ ok: true, msg: `ย้าย ${moved.name} แล้ว${coOf(moved) !== company ? ` ไปบริษัท ${company}` : ''}` });
    } catch (e) { setToast({ ok: false, msg: e instanceof Error ? e.message : 'ย้ายไม่สำเร็จ' }); } finally { setArranging(false); setDrag(null); }
  };
  const nudge = (company: string, i: SItem, d: -1 | 1) => {
    const rows = groups.find((x) => x.name === company)?.rows ?? [], k = rows.findIndex((x) => x.id === i.id), t = rows[k + d];
    if (!t) return;
    return d < 0 ? place(i.id, company, t.id) : place(i.id, company, rows[k + 2]?.id ?? null);
  };

  // ---------- saving ----------
  const audit = async (item: SItem, branch: string, target: number) => {
    const before = qtyOf(item, branch);
    if (target === before) return;
    const bname = branchList.find((b) => b.id === branch)?.name ?? '';
    if (demo) {
      mutate((it) => it.map((x) => x.id !== item.id ? x : { ...x, lots: (() => { const ls = [...x.lots]; const k = ls.findIndex((l) => l.branch_id === branch); if (k >= 0) ls[k] = { ...ls[k], qty: ls[k].qty + target - before }; else if (ls[0]) ls.push({ ...ls[0], id: `local-${Date.now()}`, branch_id: branch, qty: target }); return ls; })() }));
      return setToast({ ok: true, msg: `ออดิต ${bname}: ${before} → ${target} (ตัวอย่าง)` });
    }
    const { diff, parts } = await auditSet(item, branch, target, user?.id ?? null);
    mutate((it) => applyParts(it, item.id, diff > 0 ? 'in' : 'out', parts, 1));
    setToast({ ok: true, msg: `ออดิต ${item.name} · ${bname}: ${before} → ${target} (${diff > 0 ? '+' : ''}${diff})` });
    const url = diff > 0 ? urls.current.in : urls.current.out;
    if (url) {
      postSheet(url, { act: 'set', ts: Date.now(), branch: bname, ch: diff > 0 ? 'ออดิตปรับสต๊อก' : 'ปรับสต๊อก', lot: '', sku: item.sku || item.barcode, qty: Math.abs(diff), user: userName })
        .catch((e) => setToast({ ok: false, msg: `บันทึกในเว็บแล้ว แต่ส่งชีตไม่สำเร็จ: ${e instanceof Error ? e.message : ''}` }));
    }
  };
  /** Write every product's web count, per branch, over the stock file's ยอดคงเหลือ (Apps Script v8). */
  const syncSheet = async () => {
    const url = (urls.current.out || urls.current.in).trim();
    if (!url) return setToast({ ok: false, msg: 'ยังไม่ได้เชื่อมชีต (หน้า ยิงสินค้า → ⚙)' });
    if (!window.confirm('เขียนยอดคงเหลือทุกสินค้า ทุกสาขา จากเว็บ ทับชีต "ยอดคงเหลือ" ในไฟล์สต๊อก?\nยอดในชีตจะเท่ากับในเว็บตอนนี้')) return;
    setSyncing(true);
    try {
      const ping = await postSheet(url, { act: 'ping' });
      if (!((ping.version ?? 0) >= 8)) throw new Error('ชีตยังใช้โค้ด Apps Script เก่า: วางโค้ด v8 → ตั้งค่าครั้งแรก → ทำให้ใช้งานได้เวอร์ชันใหม่');
      const rows: StockRow[] = items.filter((i) => i.sku || i.barcode).map((i) => ({
        sku: i.sku || i.barcode, alt: i.sku && i.barcode && i.barcode !== i.sku ? i.barcode : '',
        qty: Object.fromEntries(branchList.map((b) => [b.name, qtyOf(i, b.id)])),
      }));
      const r = await postSheet(url, { act: 'syncStock', rows });
      const extra = [r.missing ? `ไม่มีในชีต สินค้า ${num(r.missing)} ตัว (เช่น ${(r.missingSample ?? []).slice(0, 3).join(', ')})` : '', r.unknownBranch?.length ? `สาขาที่ไฟล์สต๊อกไม่มี: ${r.unknownBranch.join(', ')}` : ''].filter(Boolean).join(' · ');
      setToast({ ok: !extra, msg: `ส่งยอดลงชีตแล้ว ${num(r.updated ?? 0)} สินค้า (เปลี่ยน ${num(r.changed ?? 0)} ช่อง)${extra ? ` · ${extra}` : ''}` });
    } catch (e) { setToast({ ok: false, msg: e instanceof Error ? e.message : 'ส่งยอดไม่สำเร็จ' }); } finally { setSyncing(false); }
  };
  const setPrice = async (item: SItem, key: 'cost' | 'store' | 'shopee' | 'lazada' | 'tiktok', v: number) => {
    if (key === 'store' || key === 'cost') {
      if (!demo) await setPricesDb([item.id], key === 'store' ? { store: v } : { cost: v });
      mutate((it) => it.map((x) => x.id !== item.id ? x : { ...x, lots: x.lots.map((l) => ({ ...l, [key]: v })) }));
    } else {
      if (!demo) await setPricesDb([item.id], { online: { [key]: v } });
      mutate((it) => it.map((x) => x.id !== item.id ? x : { ...x, lots: x.lots.map((l) => ({ ...l, online: { ...l.online, [key]: v } })) }));
    }
  };
  const setMin = (item: SItem, v: number) => quickEdit([item.id], { min: v });
  const run = (p: Promise<unknown>) => p.catch((e) => {
    const m = e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ';
    if (m === NEG_BLOCKED) setNegBlocked(true);
    setToast({ ok: false, msg: m });
    throw e;
  });

  const exportXlsx = () => {
    const rows = shown.map((i) => {
      const p = priceOf(i);
      return {
        บริษัท: coOf(i), SKU: i.sku || i.barcode, ชื่อสินค้า: i.name, ทุน: p.cost, หน้าร้าน: p.store, Shopee: p.online.shopee, Lazada: p.online.lazada, TikTok: p.online.tiktok,
        ...Object.fromEntries(branchList.map((b) => [b.name, qtyOf(i, b.id)])), รวม: qtyOf(i, null), ขั้นต่ำ: i.min, มูลค่าทุน: Math.round(valueOf(i, null)),
      };
    });
    const ws = utils.json_to_sheet(rows), wb = utils.book_new();
    utils.book_append_sheet(wb, ws, 'สต๊อก');
    writeFile(wb, `สต๊อก-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  let budget = limit;
  const cols = 2 + (sh('sku') ? 1 : 0) + (prices ? ['cost', 'store', 'shopee', 'lazada', 'tiktok'].filter(sh).length : 0) + branchList.filter((b) => sh(`b:${b.id}`)).length + ['total', 'min', 'status'].filter(sh).length;
  const colList: [string, string][] = [['sku', 'SKU'], ['cost', 'ทุน'], ['store', 'หน้าร้าน'], ['shopee', 'Shopee'], ['lazada', 'Lazada'], ['tiktok', 'TikTok'], ...branchList.map((b): [string, string] => [`b:${b.id}`, `สาขา ${b.name}`]), ['total', 'รวม'], ['min', 'ขั้นต่ำ'], ['status', 'สถานะ']];

  return (
    <div className="flex min-h-[calc(100dvh-135px)] flex-col gap-2">
      {/* Toolbar: the search row stays under the pinned tabs (57px header + 60px tabs + gap) while scrolling */}
      <div className="sticky top-[calc(env(safe-area-inset-top)+117px)] z-30 rounded-2xl bg-[var(--surface)] p-2 shadow-sm ring-1 ring-inset ring-[var(--line)]">
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex min-w-0 flex-1 basis-64 items-center gap-2 rounded-xl bg-[var(--bg)] px-3 ring-1 ring-inset ring-[var(--line)] focus-within:ring-2 focus-within:ring-[var(--brand)]">
            <Search size={18} className="shrink-0 text-[var(--ink-3)]" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหา ชื่อ / SKU / บาร์โค้ด / บริษัท" aria-label="ค้นหาสินค้า"
              className="h-11 min-w-0 flex-1 border-0 bg-transparent p-0 text-[15px] text-[var(--ink)] [box-shadow:none!important] focus:ring-0" />
            {q && <button onClick={() => setQ('')} aria-label="ล้างคำค้น" className="text-[var(--ink-3)]"><X size={16} /></button>}
          </label>
          {/* phone: the three pickers share one row so the pinned bar stays short */}
          <div className="grid w-full grid-cols-3 gap-1.5 sm:flex sm:w-auto sm:flex-1 sm:gap-2">
          <select value={view} onChange={(e) => setView(e.target.value)} aria-label="ดูสาขา" className="h-10 min-w-0 truncate pl-2 pr-7 text-xs sm:h-11 sm:pl-3 sm:text-sm flex-1 basis-32 rounded-xl border-0 bg-[var(--bg)] text-sm font-semibold text-[var(--ink)] ring-1 ring-inset ring-[var(--line)] sm:flex-none">
            <option value="">ดูทุกสาขา</option>
            {branchList.map((b) => <option key={b.id} value={b.id}>สาขา {b.name}</option>)}
          </select>
          <select value={formulas.includes(formula) ? formula : ''} onChange={(e) => setFormula(e.target.value)} aria-label="กรองตามสูตร" className="h-10 min-w-0 truncate pl-2 pr-7 text-xs sm:h-11 sm:pl-3 sm:text-sm flex-1 basis-32 rounded-xl border-0 bg-[var(--bg)] text-sm font-semibold text-[var(--ink)] ring-1 ring-inset ring-[var(--line)] sm:flex-none">
            <option value="">ทุกสูตร</option>
            {formulas.map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
          <ColumnPicker list={colList} hide={hide} setHide={setHide} />
          </div>
        </div>
      </div>
      <div className="rounded-2xl bg-[var(--surface)] p-3 ring-1 ring-inset ring-[var(--line)]">
        <div className="flex flex-wrap items-center gap-1.5">
          {STATUS.map((s) => (
            <button key={s.key} onClick={() => setStatus(s.key)} aria-pressed={status === s.key}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-3 text-sm font-semibold transition ${status === s.key ? 'text-white shadow-sm' : 'bg-[var(--bg)] text-[var(--ink-2)] hover:text-[var(--ink)]'}`}
              style={status === s.key ? { background: s.key === 'all' ? 'var(--ink)' : s.color } : undefined}>
              {s.label}<span className={`num rounded-full px-1.5 text-xs ${status === s.key ? 'bg-white/25' : 'bg-[var(--surface)]'}`}>{num(counts[s.key])}</span>
            </button>
          ))}
          <select value={tierSel} onChange={(e) => setTierSel(e.target.value as '' | Tier)} aria-label="ยอดขาย" title="ขายดี = ยิงออก 15 ครั้งขึ้นไปใน 30 วัน · ปานกลาง = มียิงออกใน 2 เดือน · ค้างคลัง = ไม่มียิงออกเลย 2 เดือน (ไม่นับขายบัดดี้/Nikke/โอน/ออดิต)"
            className={`h-9 rounded-full border-0 pl-3 pr-7 text-sm font-semibold ring-1 ring-inset ${tierSel ? 'text-white ring-0' : 'bg-[var(--bg)] text-[var(--ink-2)] ring-[var(--line)]'}`} style={tierSel ? { background: tierUi(tierSel).color } : undefined}>
            <option value="">ยอดขาย: ทั้งหมด</option>
            {TIERS.map((t) => <option key={t.key} value={t.key}>{t.label} ({tiers.ready ? num(tierCounts[t.key]) : '…'})</option>)}
          </select>
          <button onClick={() => setTools((v) => !v)} aria-expanded={tools} className="ml-auto inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[var(--bg)] px-3 text-sm font-semibold text-[var(--ink-2)] sm:hidden"><SlidersHorizontal size={15} />เครื่องมือ</button>
          <span className={`${tools ? 'flex' : 'hidden sm:flex'} w-full flex-wrap items-center gap-1 sm:ml-auto sm:w-auto`}>
            <span className="mr-1 inline-flex rounded-xl bg-[var(--bg)] p-0.5 ring-1 ring-inset ring-[var(--line)]" role="radiogroup" aria-label="มุมมอง">
              {([['rows', 'แถว', Rows3], ['cards', 'ภาพใหญ่', LayoutGrid]] as const).map(([k, label, Icon]) => (
                <button key={k} role="radio" aria-checked={layout === k} onClick={() => setLayout(k)}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 text-sm font-bold transition ${layout === k ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm' : 'text-[var(--ink-3)] hover:text-[var(--ink)]'}`}>
                  <Icon size={15} />{label}
                </button>
              ))}
            </span>
            {layout === 'cards' && <button onClick={() => setShowBox((v) => !v)} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold text-[var(--ink-2)] hover:bg-[var(--bg)]">
              {showBox ? <EyeOff size={15} /> : <Eye size={15} />}{showBox ? 'ซ่อนขนาดกล่อง' : 'แสดงขนาดกล่อง'}
            </button>}
            <button onClick={() => setPrices((v) => !v)} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold text-[var(--ink-2)] hover:bg-[var(--bg)]">
              {prices ? <EyeOff size={15} /> : <Eye size={15} />}{prices ? 'ซ่อนราคา' : 'แสดงราคา'}
            </button>
            <button onClick={exportXlsx} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold text-[var(--ink-2)] hover:bg-[var(--bg)]"><Download size={15} />Excel</button>
            {canEdit && !demo && <button onClick={syncSheet} disabled={syncing} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold text-[var(--ink-2)] hover:bg-[var(--bg)] disabled:opacity-60">{syncing ? <Loader2 size={15} className="animate-spin" /> : <FileSpreadsheet size={15} />}ส่งยอดลงชีต</button>}
            {false && canEdit && notesApi && layout === 'cards' && <button onClick={() => setFormulaTool(true)} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold text-[var(--ink-2)] hover:bg-[var(--bg)]"><Layers size={15} />จัดสูตร</button>}
            {canEdit && notesApi && layout === 'cards' && <button onClick={() => setArrange((v) => !v)} className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold ${arrange ? 'bg-sky-600 text-white' : 'text-[var(--ink-2)] hover:bg-[var(--bg)]'}`}><GripVertical size={15} />{arrange ? 'เสร็จ' : 'ลากจัดเรียง'}</button>}
            {canEdit && <button onClick={() => setFixing(true)} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold text-[var(--ink-2)] hover:bg-[var(--bg)]"><Layers size={15} />จัดตามชีต</button>}
            {canEdit && <button onClick={() => setImporting(true)} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold text-[var(--ink-2)] hover:bg-[var(--bg)]"><History size={15} />นำเข้าประวัติ</button>}
            {canEdit && noImg > 0 && <button onClick={() => setFinding(true)} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold text-[var(--ink-2)] hover:bg-[var(--bg)]"><ImageDown size={15} />หารูป ({num(noImg)})</button>}
            {canEdit && <button onClick={() => edit(null)} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[var(--brand)] px-3 text-sm font-semibold text-white"><PackagePlus size={15} />เพิ่มสินค้า</button>}
          </span>
        </div>
      </div>

      {formulaTool && <FormulaTool onClose={() => setFormulaTool(false)} />}
      {negBlocked && <NegCallout onClose={() => setNegBlocked(false)} />}

      {/* Summary */}
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-0.5 sm:mx-0 sm:grid sm:grid-cols-4 sm:overflow-visible sm:px-0 [&>div]:min-w-[132px] [&>div]:flex-1 sm:[&>div]:min-w-0">
        {[['รายการ', num(shown.length)], ['คงเหลือรวม', `${num(totals.qty)} ชิ้น`], ['มูลค่าทุน', baht(Math.round(totals.value))], ['ติดลบ / หมด', `${num(counts.neg)} / ${num(counts.out)}`]].map(([k, v]) => (
          <div key={k} className="rounded-2xl bg-[var(--surface)] px-3 py-2 ring-1 ring-inset ring-[var(--line)]">
            <p className="text-xs font-semibold text-[var(--ink-3)]">{k}</p><p className="num truncate text-lg font-black text-[var(--ink)]">{v}</p>
          </div>
        ))}
      </div>

      {canEdit && <p className="flex items-center gap-1.5 px-1 text-xs text-[var(--ink-3)]"><Pencil size={12} />แตะตัวเลขเพื่อแก้ · ช่องสาขา = ออดิตยอดจริง (ส่งลงชีตด้วย{urls.current.in ? '' : ' เมื่อเชื่อมชีตแล้ว'}) · Enter บันทึก · Esc ยกเลิก</p>}

      {/* Sheet */}
      {layout === 'cards' ? (
        <div className="space-y-4">
          {groups.length === 0 && <p className="rounded-2xl bg-[var(--surface)] px-4 py-14 text-center text-[var(--ink-3)] ring-1 ring-inset ring-[var(--line)]">ไม่พบสินค้าที่ตรงกับตัวกรอง</p>}
          {groups.map((g) => {
            if (budget <= 0) return null;
            const isClosed = closed.has(g.name);
            const rows = isClosed ? [] : g.rows.slice(0, Math.max(0, budget));
            budget -= rows.length + 1;
            return (
              <section key={g.name} id={`stk-grp-${groups.indexOf(g)}`} className="scroll-mt-[210px]">
                <div onDragOver={(e) => { if (drag) e.preventDefault(); }} onDrop={(e) => { e.preventDefault(); if (drag) place(drag, g.name, null); }}>
                <BlockHeader color={coColor(g.name)} canPick={canEdit && !!notesApi} onPick={(c) => notesApi?.setColor(`co:${g.name}`, c)}>
                  <button onClick={() => setClosed((st) => { const n = new Set(st); if (n.has(g.name)) n.delete(g.name); else n.add(g.name); return n; })} className="flex min-w-0 flex-1 items-center gap-2 py-2.5 pl-4 text-left text-base font-black">
                    <ChevronDown size={18} className={`shrink-0 transition-transform ${isClosed ? '-rotate-90' : ''}`} /><span className="truncate">บริษัท {g.name}</span>
                    <span className="num ml-auto shrink-0 text-sm font-semibold opacity-85">{g.rows.length} รายการ · {num(g.rows.reduce((t, i) => t + qtyOf(i, vb), 0))} ชิ้น</span>
                  </button>
                </BlockHeader>
                </div>
                {rows.length > 0 && (() => {
                  // One flowing row of cards and formula blocks (like the sheet): a formula's sizes sit together under one coloured header,
                  // and the next card or block continues on the same line whenever there is room.
                  // Formulas come from the sheet's headers. A product the sheet doesn't have (e.g. just added) can be put into one of
                  // this company's sheet formulas by hand; it then sits after the sheet's sizes, under the same main header.
                  const sheetForms = new Map<string, string>();
                  for (const i of rows) { const f = sheetFormulaOf([i.barcode, i.sku]); if (f && !sheetForms.has(f)) sheetForms.set(f, sheetMainOf([i.barcode, i.sku])); }
                  const inSheet = (i: SItem) => !!sheetKeyOf([i.barcode, i.sku]);
                  const fOf = (i: SItem) => { if (inSheet(i)) return sheetFormulaOf([i.barcode, i.sku]); const f = (notesApi?.box(i.id).formula ?? '').trim(); return sheetForms.has(f) ? f : ''; };
                  // Main headers (e.g. "PFT CARE DOG") split the company like the sheet; formula headers sit side by side inside each.
                  const mains: { m: string; rows: SItem[] }[] = [];
                  for (const i of rows) { const m = sheetMainOf([i.barcode, i.sku]) || sheetForms.get(fOf(i)) || ''; const last = mains.find((x) => x.m === m); if (last) last.rows.push(i); else mains.push({ m, rows: [i] }); }
                  const flowOf = (part: SItem[]) => {
                    const members = new Map<string, SItem[]>();
                    for (const i of part) { const f = fOf(i); if (f) (members.get(f) ?? members.set(f, []).get(f)!).push(i); }
                    const flow: ({ one: SItem } | { f: string; list: SItem[] })[] = [], seen = new Set<string>();
                    for (const i of part) { const f = fOf(i); if (!f) flow.push({ one: i }); else if (!seen.has(f)) { seen.add(f); flow.push({ f, list: members.get(f)! }); } }
                    return flow;
                  };
                  const cardBox = (i: SItem) => (
                    <SortCard key={i.id} id={i.id} on={arrange && !arranging}>
                      <Card i={i} prices={prices} sh={sh} showBox={showBox} branches={branchList} view={view} canEdit={canEdit}
                        forms={!inSheet(i) && notesApi && sheetForms.size ? [...sheetForms.keys()] : undefined} formula={fOf(i)}
                        onFormula={(f) => notesApi && run(notesApi.saveBox(i.id, { ...notesApi.box(i.id), formula: f }))}
                        onAudit={(b, v) => run(audit(i, b, v))} onEdit={() => edit(i)} onOpen={() => setOpenId(i.id)} tier={tiers.tier(i.id, vb, qtyOf(i, vb))} />
                      {arrange && (
                        <div className="absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-1 px-1.5 py-1.5 text-white shadow-lg" style={{ background: '#1E293B' }}>
                          <button onClick={() => nudge(g.name, i, -1)} aria-label="เลื่อนไปก่อนหน้า" className="grid h-8 w-8 place-items-center rounded-lg hover:brightness-125" style={{ background: '#475569' }}><ChevronLeft size={18} /></button>
                          <span className="flex min-w-0 items-center text-[11px] font-bold"><GripVertical size={16} className="shrink-0" /></span>
                          <select value="" onChange={(e) => e.target.value && place(i.id, e.target.value, null)} aria-label="ย้ายไปบริษัทอื่น" className="h-8 w-[76px] rounded-lg border-0 px-1.5 py-0 text-[11px] font-bold text-white" style={{ background: '#475569' }}>
                            <option value="" className="text-black">ย้ายไป…</option>
                            {companies.filter((c) => c !== g.name).map((c) => <option key={c} value={c} className="text-black">{c}</option>)}
                          </select>
                          <button onClick={() => nudge(g.name, i, 1)} aria-label="เลื่อนไปถัดไป" className="grid h-8 w-8 place-items-center rounded-lg hover:brightness-125" style={{ background: '#475569' }}><ChevronRight size={18} /></button>
                        </div>
                      )}
                    </SortCard>
                  );
                  // Like the sheet: every card the same size on one even grid; a formula is a coloured bar across the row, its sizes right under it.
                  const dropped = ({ active, over }: DragEndEvent) => {
                    if (!over || active.id === over.id) return;
                    const ai = rows.findIndex((x) => x.id === active.id), oi = rows.findIndex((x) => x.id === over.id);
                    if (ai < 0 || oi < 0) return;
                    place(String(active.id), g.name, ai > oi ? String(over.id) : rows[oi + 1]?.id ?? null);
                  };
                  return <DndContext key="dnd" sensors={sensors} collisionDetection={closestCenter} onDragEnd={dropped}>{mains.map(({ m, rows: part }, mk) => {
                    const flow = flowOf(part);
                    const singles = flow.filter((x): x is { one: SItem } => 'one' in x), groupsF = flow.filter((x): x is { f: string; list: SItem[] } => 'f' in x);
                    return (
                      <div key={m || '-'} className="mb-3">
                        {m && <div className="mb-2 flex items-center justify-center gap-1.5 rounded-lg border-2 border-slate-800/80 py-1.5 text-center text-lg font-black text-slate-900" style={{ background: sheetMainColor(g.name, m) || '#FFFF00' }}>{nameOf(g.name, m)}{canEdit && notesApi && <button onClick={() => rename(g.name, m)} title="เปลี่ยนชื่อหัวข้อ" aria-label="เปลี่ยนชื่อหัวข้อ" className="grid h-7 w-7 place-items-center rounded-md opacity-60 hover:bg-black/10 hover:opacity-100"><Pencil size={14} /></button>}</div>}
                        <FormulaFlow singles={singles.map((x) => x.one)} groups={groupsF} card={cardBox} tail={canEdit && mk === mains.length - 1 ? <NewCard brand={g.name === 'ไม่ระบุบริษัท' ? '' : g.name} /> : undefined} header={(x) => (
                          <BlockHeader small color={sheetFormulaColor(g.name, x.f) || notesApi?.colorOf(`fm:${g.name}|${x.f}`) || '#B4A7D6'} canPick={canEdit && !!notesApi && !sheetFormulaColor(g.name, x.f)} onPick={(c) => notesApi?.setColor(`fm:${g.name}|${x.f}`, c)}>
                            <p className="flex min-w-0 flex-1 items-center justify-center gap-2 py-1.5 pl-3 text-base font-black text-slate-900"><span className="truncate">{nameOf(g.name, x.f)}</span>{canEdit && notesApi && <button onClick={() => rename(g.name, x.f)} title="เปลี่ยนชื่อหัวสูตร" aria-label="เปลี่ยนชื่อหัวสูตร" className="grid h-6 w-6 shrink-0 place-items-center rounded-md opacity-60 hover:bg-black/10 hover:opacity-100"><Pencil size={13} /></button>}<span className="num shrink-0 text-xs font-semibold opacity-75">{x.list.length} ขนาด · {num(x.list.reduce((t, i) => t + qtyOf(i, vb), 0))} ชิ้น</span></p>
                          </BlockHeader>
                        )} />
                      </div>
                    );
                  })}</DndContext>;
                })()}
              </section>
            );
          })}
          {shown.length > limit && <div ref={more} className="flex items-center justify-center gap-2 py-6 text-sm text-[var(--ink-3)]"><Loader2 size={16} className="animate-spin" />กำลังโหลดเพิ่ม…</div>}
        </div>
      ) : (
      <div className="overflow-hidden rounded-2xl bg-[var(--surface)] ring-1 ring-inset ring-[var(--line)]">
        <div ref={tableRef} className="max-h-[calc(100dvh-210px)] overflow-auto overscroll-contain [scrollbar-width:auto]">
          <table className="w-full min-w-max border-separate border-spacing-0 text-sm">
            <thead className="sticky top-0 z-20">
              <tr className="text-xs font-bold text-white">
                <th className="sticky left-0 z-10 bg-[#F97316] px-2 py-2.5 text-left" colSpan={2}>สินค้า</th>
                {sh('sku') && <th className="hidden bg-[#F97316] px-2 text-left sm:table-cell">SKU</th>}
                {prices && <>
                  {sh('cost') && <th className="bg-[#7C3AED] px-2 text-right">ทุน</th>}
                  {sh('store') && <th className="bg-[#7C3AED] px-2 text-right">หน้าร้าน</th>}
                  {(['shopee', 'lazada', 'tiktok'] as const).filter(sh).map((k) => { const p = PLATS.find((x) => x.key === k)!; return <th key={k} className="px-2 text-right" style={{ background: p.color }}>{p.label}</th>; })}
                </>}
                {branchList.filter((b) => sh(`b:${b.id}`)).map((b) => <th key={b.id} className={`px-2 text-center ${view === b.id ? 'bg-[#0F766E]' : 'bg-[#334155]'}`}>{b.name}</th>)}
                {sh('total') && <th className="bg-[#111827] px-2 text-center">รวม</th>}
                {sh('min') && <th className="bg-[#111827] px-2 text-center">ขั้นต่ำ</th>}
                {sh('status') && <th className="bg-[#111827] px-2 text-center">สถานะ</th>}
              </tr>
            </thead>
            <tbody>
              {groups.length === 0 && <tr><td colSpan={cols} className="px-4 py-14 text-center text-[var(--ink-3)]">ไม่พบสินค้าที่ตรงกับตัวกรอง</td></tr>}
              {groups.map((g) => {
                if (budget <= 0) return null;
                const isClosed = closed.has(g.name);
                const rows = isClosed ? [] : g.rows.slice(0, Math.max(0, budget));
                budget -= rows.length + 1;
                return [
                  <tr key={`g-${g.name}`} id={`stk-grp-${groups.indexOf(g)}`} className="scroll-mt-10">
                    <td colSpan={cols} className="border-b border-[var(--line)] bg-[#EDE9FE] p-0 dark:bg-[#2E1065]">
                      <button onClick={() => setClosed((s) => { const n = new Set(s); if (n.has(g.name)) n.delete(g.name); else n.add(g.name); return n; })}
                        className="sticky left-0 flex items-center gap-2 px-3 py-2 text-left text-sm font-black text-[#4C1D95] dark:text-[#DDD6FE]">
                        <ChevronDown size={16} className={`transition-transform ${isClosed ? '-rotate-90' : ''}`} />บริษัท {g.name}
                        <span className="num font-semibold opacity-70">· {g.rows.length} รายการ · {num(g.rows.reduce((s, i) => s + qtyOf(i, vb), 0))} ชิ้น</span>
                      </button>
                    </td>
                  </tr>,
                  ...rows.map((i, n) => <Row key={i.id} i={i} zebra={n % 2 === 1} prices={prices} sh={sh} branches={branchList} view={view} canEdit={canEdit}
                    onAudit={(b, v) => run(audit(i, b, v))} onPrice={(k, v) => run(setPrice(i, k, v))} onMin={(v) => run(setMin(i, v))} onEdit={() => edit(i)} onOpen={() => setOpenId(i.id)} tier={tiers.tier(i.id, vb, qtyOf(i, vb))} />),
                ];
              })}
            </tbody>
          </table>
          {shown.length > limit && <div ref={more} className="flex items-center justify-center gap-2 py-6 text-sm text-[var(--ink-3)]"><Loader2 size={16} className="animate-spin" />กำลังโหลดเพิ่ม…</div>}
        </div>
      </div>
      )}

      {/* Quick moves: a floating column at the bottom right (above the phone's bottom bar) */}
      <div className="fixed bottom-[calc(env(safe-area-inset-bottom)+92px)] right-3 z-40 flex flex-col items-end gap-1.5 lg:bottom-6 lg:right-6">
        {layout === 'rows' && (
          <div className="flex gap-1.5">
            <button onClick={() => side(-400)} aria-label="เลื่อนซ้าย" title="เลื่อนตารางไปซ้าย" className={fab}><ChevronLeft size={20} /></button>
            <button onClick={() => side(400)} aria-label="เลื่อนขวา" title="เลื่อนตารางไปขวา" className={fab}><ChevronRight size={20} /></button>
          </div>
        )}
      </div>

      <CompanyTabs companies={companies} counts={coCount} total={items.length} value={company} onPick={setCompany} colorOf={coColor} />

      {fixing && <FixCompanies onClose={() => setFixing(false)} />}
      {finding && <ImageFinder onClose={() => setFinding(false)} />}
      {importing && <HistoryImport onClose={() => setImporting(false)} />}
      {opened && <ProductDetail item={opened} onClose={() => setOpenId(null)} onEdit={canEdit ? () => { setOpenId(null); edit(opened); } : undefined} />}

      <AnimatePresence>
        {toast && (
          <motion.div initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }}
            className={`fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+84px)] z-50 mx-auto flex max-w-lg items-center gap-2 rounded-2xl px-4 py-3 text-sm font-semibold text-white shadow-xl lg:bottom-6 ${toast.ok ? 'bg-[#15803D]' : 'bg-[#B91C1C]'}`}>
            {toast.ok ? <FileSpreadsheet size={17} className="shrink-0" /> : <X size={17} className="shrink-0" />}<span className="min-w-0 flex-1">{toast.msg}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

type PriceKey = 'cost' | 'store' | 'shopee' | 'lazada' | 'tiktok';

/** "!" when a branch has a หมายเหตุ for this product (only the viewed branch when one is picked); tap to read or edit. */
function NoteFlag({ i, view, branches }: { i: SItem; view: string; branches: { id: string; name: string }[] }) {
  const notes = useNotes();
  if (!notes) return null;
  const on = notes.noted(i.id).filter((b) => !view || b === view);
  if (!on.length) return null;
  return (
    <button onClick={() => notes.open(i)} title={on.map((b) => `${branches.find((x) => x.id === b)?.name}: ${notes.get(i.id, b).note}`).join('\n')} aria-label="ดูหมายเหตุ"
      className="grid h-6 min-w-6 shrink-0 place-items-center rounded-full bg-amber-400 px-1 text-xs font-black text-white">!{on.length > 1 ? on.length : ''}</button>
  );
}

/** SKU you can tap to copy (shows "คัดลอกแล้ว" for a moment). */
export function CopySku({ code, className = '' }: { code: string; className?: string }) {
  const [done, setDone] = useState(false);
  if (!code) return null;
  const copy = async () => {
    try { await navigator.clipboard.writeText(code); } catch {
      const t = document.createElement('textarea'); t.value = code; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove();
    }
    setDone(true); window.setTimeout(() => setDone(false), 1200);
  };
  return (
    <button type="button" onClick={copy} title="กดเพื่อคัดลอก SKU" aria-label={`คัดลอก SKU ${code}`}
      className={`num group/sku inline-flex max-w-full items-center gap-1 truncate rounded px-1 py-0.5 text-left hover:bg-[var(--bg)] ${done ? 'text-emerald-600' : 'text-[var(--ink-3)] hover:text-[var(--ink)]'} ${className}`}>
      {done ? <><Check size={12} className="shrink-0" />คัดลอกแล้ว</> : <><span className="truncate">{code}</span><Copy size={11} className="shrink-0 opacity-0 group-hover/sku:opacity-100" /></>}
    </button>
  );
}

type Sh = (k: string) => boolean;
function Row({ i, zebra, prices, sh, branches, view, canEdit, onAudit, onPrice, onMin, onEdit, onOpen, tier }: {
  i: SItem; zebra: boolean; prices: boolean; sh: Sh; branches: { id: string; name: string }[]; view: string; canEdit: boolean;
  onAudit: (b: string, v: number) => Promise<unknown>; onPrice: (k: PriceKey, v: number) => Promise<unknown>; onMin: (v: number) => Promise<unknown>; onEdit: () => void; onOpen: () => void; tier: Tier | null;
}) {
  const p = priceOf(i);
  const total = qtyOf(i, null);
  const st = statusOf(i, view || null);
  const stUi = STATUS.find((s) => s.key === st)!;
  const rowNotes = useNotes(), offRow = rowNotes?.off(i.id) ?? null;
  const bg = zebra ? 'bg-[var(--bg)]' : 'bg-[var(--surface)]';
  const td = `border-b border-r border-[var(--line)] ${bg}`;
  return (
    <tr className={`group ${offRow ? 'opacity-50 grayscale' : ''}`}>
      <td className={`sticky left-0 z-[5] w-[52px] ${td} border-r-0 px-1.5 py-1`}><button onClick={onOpen} aria-label={`ดูรายละเอียด ${i.name}`}><Thumb item={i} size={40} className="!rounded-lg" /></button></td>
      <td className={`sticky left-[52px] z-[5] ${td} w-[150px] max-w-[150px] px-2 py-1 sm:w-auto sm:max-w-[300px]`}>
        <div className="flex items-center gap-1">
          <div className="min-w-0 sm:min-w-[150px]"><button onClick={onOpen} className="text-left hover:underline"><span className="line-clamp-2 text-[13px] font-semibold leading-snug text-[var(--ink)]">{i.name}</span></button>{offRow && <span className="block text-[10px] font-bold text-slate-600">⛔ ปิดใช้งาน{offRow.reason ? `: ${offRow.reason}` : ''}</span>}<CopySku code={i.sku || i.barcode} className="text-[10px] sm:hidden" /></div>
          <NoteFlag i={i} view={view} branches={branches} />
          {tier && <span title={tierUi(tier).label} className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: tierUi(tier).color }} />}
        {canEdit && rowNotes && <button onClick={() => rowNotes.openOff(i)} aria-label={offRow ? `เปิดใช้งาน ${i.name}` : `ปิดใช้งาน ${i.name}`} title={offRow ? 'เปิดใช้งานอีกครั้ง' : 'ปิดใช้งานสินค้า'} className={`shrink-0 rounded-md p-1 ${offRow ? 'text-emerald-600' : 'text-[var(--ink-3)] opacity-0 group-hover:opacity-100 focus:opacity-100'} hover:bg-[var(--bg)]`}><Power size={13} /></button>}
        {canEdit && <button onClick={onEdit} aria-label={`แก้ไข ${i.name}`} className="ml-auto shrink-0 rounded-md p-1 text-[var(--ink-3)] opacity-0 hover:bg-[var(--bg)] hover:text-[var(--ink)] group-hover:opacity-100 focus:opacity-100"><Pencil size={13} /></button>}
        </div>
      </td>
      {sh('sku') && <td className={`${td} hidden whitespace-nowrap px-1 sm:table-cell`}><CopySku code={i.sku || i.barcode} className="text-xs" /></td>}
      {prices && <>
        {sh('cost') && <Cell td={td} value={p.cost} money canEdit={canEdit} onSave={(v) => onPrice('cost', v)} />}
        {sh('store') && <Cell td={td} value={p.store} money canEdit={canEdit} onSave={(v) => onPrice('store', v)} bold />}
        {sh('shopee') && <Cell td={td} value={p.online.shopee} money canEdit={canEdit} onSave={(v) => onPrice('shopee', v)} />}
        {sh('lazada') && <Cell td={td} value={p.online.lazada} money canEdit={canEdit} onSave={(v) => onPrice('lazada', v)} />}
        {sh('tiktok') && <Cell td={td} value={p.online.tiktok} money canEdit={canEdit} onSave={(v) => onPrice('tiktok', v)} />}
      </>}
      {branches.filter((b) => sh(`b:${b.id}`)).map((b) => <Cell key={b.id} td={`${td} ${view === b.id ? '!bg-teal-500/10' : ''}`} value={qtyOf(i, b.id)} qty canEdit={canEdit} allowNeg onSave={(v) => onAudit(b.id, v)} />)}
      {sh('total') && <td className={`${td} num px-2 text-center text-[15px] font-black ${total < 0 ? 'text-[#B91C1C]' : total === 0 ? 'text-[var(--ink-3)]' : 'text-[var(--ink)]'}`}>{num(total)}</td>}
      {sh('min') && <Cell td={td} value={i.min} canEdit={canEdit} onSave={onMin} small />}
      {sh('status') && <td className={`${td} border-r-0 px-2 text-center`}>
        <span className="inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ color: stUi.color, background: `color-mix(in srgb, ${stUi.color} 12%, transparent)` }}>{stUi.label}</span>
      </td>}
    </tr>
  );
}

/** Big-picture card: large photo, prices, one box per branch (tap a number to audit). */
/**
 * Big-picture card, laid out like the stock sheet's cards: photo · name · SKU · ทุน | ร้าน · S L T · big count ·
 * count per branch (tap to audit) · status and the next lot to expire. Colour follows the status so empty/negative stand out.
 */
function Card({ i, prices, sh, showBox, branches, view, canEdit, onAudit, onEdit, onOpen, tier, forms, formula, onFormula }: {
  forms?: string[]; formula?: string; onFormula?: (f: string) => unknown;
  i: SItem; prices: boolean; sh: Sh; showBox: boolean; branches: { id: string; name: string }[]; view: string; canEdit: boolean;
  onAudit: (b: string, v: number) => Promise<unknown>; onEdit: () => void; onOpen: () => void; tier: Tier | null;
}) {
  const p = priceOf(i);
  const vb = view || null;
  const total = qtyOf(i, vb);
  const st = statusOf(i, vb), stUi = STATUS.find((s) => s.key === st)!;
  const label = st === 'out' ? 'สินค้าหมด' : st === 'neg' ? 'ติดลบ' : st === 'low' ? 'ใกล้หมด' : 'มีของ';
  const m = (v: number) => (v ? v.toLocaleString('th-TH', { maximumFractionDigits: 2 }) : '—');
  // Hand-written card cells (หมายเหตุ and the two bottom cells): the viewed branch, else the first branch that has any.
  const notes = useNotes();
  const bn = (bid: string) => branches.find((b) => b.id === bid)?.name ?? '';
  const withNote = notes ? (vb ? [vb] : branches.map((b) => b.id)).filter((bid) => { const n = notes.get(i.id, bid); return hasCells(n); }) : [];
  const shownNote = withNote[0] ? notes!.get(i.id, withNote[0]) : null;
  const flagged = notes ? notes.noted(i.id).filter((bid) => !vb || bid === vb) : [];
  const box = notes ? boxText(notes.box(i.id)) : '';
  const expDays = shownNote?.exp ? Math.ceil((new Date(shownNote.exp).getTime() - Date.now()) / 864e5) : null;
  const off = notes?.off(i.id) ?? null;
  const auto = usePackColor(i.image);
  const manual = notes?.colorOf(`pk:${i.id}`) || '';
  const sheetC = sheetProductColor([i.barcode, i.sku]);
  const pack = manual || sheetC || auto; // staff pick › the Google Sheet's own cell colour › detected from the photo
  const expCls = expDays !== null && expDays <= 30 ? 'font-semibold text-[var(--danger)]' : expDays !== null && expDays <= 90 ? 'font-semibold text-amber-600' : '';
  // The product colour covers its data like the sheet; text flips black/white so it always reads clearly.
  const fill = pack ? (manual || sheetC ? pack : `color-mix(in srgb, ${pack} 62%, white)`) : '#CBD5E1';
  const ink = '#111827'; // always black text, like the sheet
  const soft = 'rgba(17,24,39,.8)';
  const line = 'border-slate-800/80 dark:border-slate-400/50';
  return (
    <article className={`group flex h-full w-full flex-col overflow-hidden border-2 bg-[var(--surface)] shadow-sm transition hover:shadow-lg ${line} ${off ? '[&_img]:grayscale' : ''}`}>
      {/* top: photo | name · SKU · price (like the sheet's first rows) */}
      <div className={`grid h-[128px] grid-cols-[44%_1fr] ${off ? 'opacity-60' : ''}`}>
        <div className="relative h-full overflow-hidden bg-white">
          <button onClick={onOpen} aria-label={`ดูรายละเอียด ${i.name}`} className="absolute inset-1 block"><Thumb item={i} size={160} className="!h-full !w-full !rounded-none !ring-0 !text-5xl" /></button>
        </div>
        <div className="flex min-w-0 flex-col justify-center gap-0.5 px-2 py-1.5 text-center" style={{ background: off ? undefined : fill, color: off ? undefined : ink }}>
          <button onClick={onOpen} className="w-full"><h3 title={i.name} className="line-clamp-3 text-[13px] font-extrabold leading-tight hover:underline">{i.name}</h3></button>
          {prices && (
            <div className="num leading-tight">
              {sh('store') && <p className="text-[24px] font-black">{m(p.store)}{p.store ? <span className="text-base">.-</span> : null}</p>}
              {sh('cost') && <p className="text-[10px] font-semibold" style={{ color: soft }}>ทุน {m(p.cost)}</p>}
              <p className="flex justify-center gap-1.5 text-[10px] font-bold" style={{ color: soft }}>{sh('shopee') && <span>S {m(p.online.shopee)}</span>}{sh('lazada') && <span>L {m(p.online.lazada)}</span>}{sh('tiktok') && <span>T {m(p.online.tiktok)}</span>}</p>
            </div>
          )}
        </div>
      </div>
      {/* SKU bar · badges on the left, tools on the right (kept off the photo) */}
      <div className={`flex min-h-[36px] items-center gap-1 border-t-2 bg-amber-200 px-1 py-0.5 text-slate-900 ${line}`}>
        <span className="flex min-w-0 flex-1 justify-center"><CopySku code={i.sku || i.barcode} className="!max-w-none !overflow-visible !px-0.5 !text-[14px] !font-black !tracking-tight !text-slate-900 [&_span]:!overflow-visible" /></span>
        {canEdit && (
          <span className="flex shrink-0 items-center gap-0.5">
            {notes && <PackPicker value={manual} auto={auto} onPick={(c) => notes.setColor(`pk:${i.id}`, c).catch((e) => window.alert(/row-level security/.test(String(e instanceof Error ? e.message : e)) ? 'บันทึกสีไม่สำเร็จ: บัญชีนี้ยังไม่มีสิทธิ์บันทึกสี — ให้แอดมินรัน SQL ไฟล์ 20261212150000_stock_colors_policy.sql หนึ่งครั้ง' : `บันทึกสีไม่สำเร็จ: ${e instanceof Error ? e.message : e}`))} />}
            {forms && onFormula && (
              <label title="ใส่เข้าสูตร" className={`relative grid h-7 w-7 cursor-pointer place-items-center rounded-md hover:bg-black/10 ${formula ? 'text-[var(--brand)]' : ''}`}>
                <Layers size={16} />
                <select value={formula ?? ''} onChange={(e) => onFormula(e.target.value)} aria-label={`ใส่ ${i.name} เข้าสูตร`} className="absolute inset-0 cursor-pointer opacity-0">
                  <option value="">ไม่อยู่ในสูตร</option>
                  {forms.map((f) => <option key={f} value={f}>{f}</option>)}
                </select>
              </label>
            )}
            <button onClick={onEdit} aria-label={`แก้ไข ${i.name}`} title="แก้ไขสินค้า" className="grid h-7 w-7 place-items-center rounded-md hover:bg-black/10"><Pencil size={16} /></button>
            {notes && <button onClick={() => notes.openOff(i)} aria-label={off ? `เปิดใช้งาน ${i.name}` : `ปิดใช้งาน ${i.name}`} title={off ? 'เปิดใช้งานอีกครั้ง' : 'ปิดใช้งานสินค้า'} className={`grid h-7 w-7 place-items-center rounded-md ring-1 ring-inset hover:brightness-95 ${off ? 'bg-emerald-600 text-white ring-emerald-700' : 'bg-white text-red-600 ring-red-300'}`}><Power size={16} strokeWidth={2.75} /></button>}
          </span>
        )}
      </div>

      {/* the big count, filled with the product colour */}
      <div className={`relative flex h-[84px] flex-col items-center justify-center border-t-2 text-center ${line}`} style={{ background: off ? undefined : fill }}>
        {/* sales tier / disabled, in the corner so the SKU bar keeps the whole code */}
        {off ? <span className="absolute right-1.5 top-1.5 rounded bg-slate-600 px-1.5 text-[10px] font-black text-white">ปิด</span>
          : tier && <span className="absolute right-1.5 top-1.5 rounded px-1.5 text-[10px] font-black text-white" style={{ background: tierUi(tier).color }}>{tierUi(tier).short}</span>}
        {flagged.length > 0 && (
          <button onClick={() => notes?.open(i)} title={flagged.map((bid) => `${bn(bid)}: ${notes!.get(i.id, bid).note}`).join('\n')} aria-label="ดูหมายเหตุ"
            className="absolute left-1.5 top-1.5 grid h-6 min-w-6 place-items-center rounded-full bg-amber-400 px-1 text-xs font-black text-white shadow">!{flagged.length > 1 ? flagged.length : ''}</button>
        )}
        {off && <p className="mb-1 max-w-[92%] truncate rounded bg-slate-700 px-2 py-0.5 text-[11px] font-bold text-white" title={off.reason}>ปิดใช้งาน{off.reason ? ` · ${off.reason}` : ''}</p>}
        <p className={`num font-black leading-none ${off ? 'text-[40px]' : 'text-[56px]'}`} style={{ color: off || st === 'ok' || st === 'low' ? (off ? '#0B1B6B' : ink) : stUi.color, textShadow: !off && st !== 'ok' && st !== 'low' ? '0 0 3px #fff, 0 0 6px #fff' : undefined }}>{num(total)}</p>
        {!off && st !== 'ok' && <p className="mt-0.5 rounded bg-white/90 px-1.5 text-[11px] font-black" style={{ color: stUi.color }}>{label}</p>}
        {vb && <p className="text-[10px] font-semibold" style={{ color: off ? undefined : soft }}>สาขา {branches.find((b) => b.id === vb)?.name ?? ''}</p>}
      </div>

      {/* per branch, tap to audit (the sheet's cream row) */}
      <div className={`grid border-t-2 bg-[#FFF2CC] text-slate-900 ${line}`} style={{ gridTemplateColumns: `repeat(${Math.max(1, branches.filter((b) => sh(`b:${b.id}`)).length)}, minmax(0, 1fr))` }}>
        {branches.filter((b) => sh(`b:${b.id}`)).map((b, k) => {
          const q = qtyOf(i, b.id);
          return (
            <div key={b.id} className={`text-center ${k ? `border-l ${line}` : ''} ${view === b.id ? 'bg-teal-400/40' : ''}`}>
              <p className="truncate px-0.5 pt-0.5 text-[9px] font-bold opacity-70" title={b.name}>{b.name}</p>
              <div className={q < 0 ? 'text-[#B91C1C]' : q === 0 ? 'opacity-50' : ''}><Cell tag="div" td="" label={`${i.name} · สาขา ${b.name}`} value={q} qty canEdit={canEdit} allowNeg onSave={(v) => onAudit(b.id, v)} /></div>
            </div>
          );
        })}
      </div>

      {/* the two bottom rows of hand-written cells (lot, EXP …) · tap to edit */}
      <button onClick={() => notes?.open(i)} title={withNote.map((bid) => `${bn(bid)}: ${cellsOf(notes!.get(i.id, bid)).map((t) => t || '-').join(' | ')}`).join('\n')}
        className={`mt-auto grid grid-cols-2 border-t-2 bg-white text-[12px] font-bold text-slate-900 hover:brightness-95 ${line}`}>
        {[0, 1, 2, 3].map((k) => {
          const t = shownNote ? cellsOf(shownNote)[k] : '', col = shownNote?.colors[k] ?? '', d = t ? parseExp(t) : null, dd = d ? Math.ceil((new Date(d).getTime() - Date.now()) / 864e5) : null;
          return (
            <span key={k} className={`flex min-h-[28px] items-center justify-center truncate px-1 py-0.5 text-center ${k % 2 ? '' : `border-r ${line}`} ${k > 1 ? `border-t ${line}` : ''} ${dd !== null && dd <= 30 ? 'text-[var(--danger)]' : dd !== null && dd <= 90 ? 'text-amber-700' : ''}`}
              style={col ? { background: col, color: dd !== null && dd <= 30 ? '#B91C1C' : '#111827' } : undefined}>
              <span className="truncate">{k === 0 && shownNote && !vb ? <b className="opacity-60">{bn(withNote[0])} </b> : null}{t || (!shownNote && k === 0 ? <span className="font-normal opacity-40">+ โน้ต / ล็อต</span> : '\u00a0')}{k === 3 && withNote.length > 1 ? <span className="opacity-60"> +{withNote.length - 1}</span> : null}</span>
            </span>
          );
        })}
      </button>
      {showBox && box && <p className={`border-t-2 bg-white px-1 py-0.5 text-center text-[10px] font-semibold text-slate-600 ${line}`}>📦 {box}</p>}
    </article>
  );
}

/** A number cell that turns into an input on click. Enter saves, Esc cancels. */
function Cell({ td, value, onSave, canEdit, money, qty, bold, small, allowNeg, tag = 'td', label }: {
  label?: string; td: string; value: number; onSave: (v: number) => Promise<unknown>; canEdit: boolean; money?: boolean; qty?: boolean; bold?: boolean; small?: boolean; allowNeg?: boolean; tag?: 'td' | 'div';
}) {
  const Tag = tag;
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState('');
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<'ok' | 'err' | null>(null);
  useEffect(() => { if (flash) { const t = window.setTimeout(() => setFlash(null), 900); return () => window.clearTimeout(t); } }, [flash]);
  const save = async () => {
    setEditing(false);
    const n = Number(v);
    if (v.trim() === '' || !Number.isFinite(n) || n === value || (!allowNeg && n < 0)) return;
    setBusy(true);
    try { await onSave(qty ? Math.round(n) : n); setFlash('ok'); } catch { setFlash('err'); } finally { setBusy(false); }
  };
  const color = qty ? (value < 0 ? 'text-[#B91C1C]' : value === 0 ? 'text-[var(--ink-3)]' : 'text-[var(--ink)]') : value ? 'text-[var(--ink)]' : 'text-[var(--ink-3)]';
  const text = money ? (value ? value.toLocaleString('th-TH', { maximumFractionDigits: 2 }) : '—') : num(value);
  // On the big cards the cell is tiny: edit in a roomy box instead of squeezing an input into it.
  if (editing && tag === 'div') {
    return createPortal(
      <div className="fixed inset-0 z-[80] grid place-items-center bg-black/40 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) { setV(String(value)); setEditing(false); } }}>
        <div className="w-full max-w-xs rounded-3xl bg-[var(--surface)] p-5 shadow-2xl ring-1 ring-[var(--line)]">
          {label && <p className="mb-1 line-clamp-2 text-sm font-semibold text-[var(--ink-2)]">{label}</p>}
          <p className="mb-2 text-xs text-[var(--ink-3)]">ตอนนี้ <b className="num text-[var(--ink)]">{num(value)}</b> · พิมพ์ยอดจริงที่นับได้</p>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setV(String((Number(v) || 0) - 1))} aria-label="ลด" className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-[var(--bg)] text-2xl font-black ring-1 ring-inset ring-[var(--line)] active:scale-95">−</button>
            <input autoFocus type="number" inputMode="numeric" value={v} onChange={(e) => setV(e.target.value)} onFocus={(e) => e.currentTarget.select()}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } if (e.key === 'Escape') { setV(String(value)); setEditing(false); } }}
              className="num h-14 min-w-0 flex-1 rounded-2xl border-0 bg-[var(--bg)] text-center text-3xl font-black text-[var(--ink)] ring-2 ring-[var(--brand)] [box-shadow:none!important]" />
            <button type="button" onClick={() => setV(String((Number(v) || 0) + 1))} aria-label="เพิ่ม" className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-[var(--bg)] text-2xl font-black ring-1 ring-inset ring-[var(--line)] active:scale-95">+</button>
          </div>
          <div className="mt-4 flex gap-2">
            <button type="button" onClick={() => { setV(String(value)); setEditing(false); }} className="h-12 flex-1 rounded-xl font-semibold text-[var(--ink-2)] ring-1 ring-inset ring-[var(--line)]">ยกเลิก</button>
            <button type="button" onClick={save} className="h-12 flex-1 rounded-xl bg-[var(--brand)] font-bold text-white">บันทึก</button>
          </div>
        </div>
      </div>, document.body);
  }
  return (
    <Tag className={`${td} p-0 ${flash === 'ok' ? '!bg-emerald-500/15' : flash === 'err' ? '!bg-red-500/15' : ''} transition-colors`}>
      {editing ? (
        <input autoFocus type="number" inputMode={allowNeg ? 'text' : 'decimal'} value={v} onChange={(e) => setV(e.target.value)} onBlur={save}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); (e.target as HTMLInputElement).blur(); } if (e.key === 'Escape') { setV(String(value)); setEditing(false); } }}
          className={`num h-10 ${tag === 'div' ? 'w-full text-center' : 'w-[84px]'} border-0 bg-white px-2 text-right text-sm font-bold text-[var(--ink)] [box-shadow:inset_0_0_0_2px_var(--brand)!important] dark:bg-black/30`} />
      ) : (
        <button disabled={!canEdit || busy} onClick={() => { setV(String(value)); setEditing(true); }}
          className={`num flex h-10 w-full ${tag === 'div' ? 'min-w-0 text-lg' : 'min-w-[64px]'} items-center ${qty ? 'justify-center text-[15px] font-black' : 'justify-end px-2'} ${bold ? 'font-bold' : ''} ${small ? 'text-xs' : ''} ${color} enabled:hover:bg-[var(--brand-50)] disabled:cursor-default`}>
          {busy ? <Loader2 size={14} className="animate-spin text-[var(--ink-3)]" /> : text}
        </button>
      )}
    </Tag>
  );
}

/** Readable text colour for a background. */
const inkOn = (hex: string) => { const n = parseInt(hex.slice(1), 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255; return (r * 299 + g * 587 + b * 114) / 1000 > 160 ? '#111827' : '#FFFFFF'; };
const BLOCK_COLORS = ['#8E7CC3', '#6AA84F', '#3D85C6', '#E69138', '#CC4125', '#C27BA0', '#45818E', '#F1C232', '#666666', '#B4A7D6'];

/** A coloured header bar (company or formula block). Staff can change its colour; saved for everyone. */
function BlockHeader({ color, canPick, onPick, small, children }: { color: string; canPick: boolean; onPick: (c: string) => unknown; small?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`relative mb-2 flex items-center rounded-xl shadow-sm ${small ? 'mb-1.5' : ''}`} style={{ background: color, color: inkOn(color) }}>
      {children}
      {canPick && (
        <button onClick={() => setOpen((v) => !v)} aria-label="เปลี่ยนสีบล็อก" title="เปลี่ยนสี" className="mx-1.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-black/15 hover:bg-black/25"><Palette size={15} /></button>
      )}
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-1 top-full z-50 mt-1 flex max-w-[260px] flex-wrap gap-1.5 rounded-xl bg-[var(--surface)] p-2 shadow-xl ring-1 ring-[var(--line)]">
            {BLOCK_COLORS.map((c) => <button key={c} aria-label={`สี ${c}`} onClick={() => { setOpen(false); onPick(c); }} className={`h-7 w-7 rounded-full ring-1 ring-black/15 ${c === color ? 'ring-2 ring-[var(--ink)]' : ''}`} style={{ background: c }} />)}
            <button onClick={() => { setOpen(false); onPick(''); }} className="rounded-full bg-[var(--bg)] px-2.5 text-xs font-semibold text-[var(--ink-2)]">ค่าเริ่มต้น</button>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Cards on an even grid like the sheet. A formula takes as many columns as it has sizes (its header just as wide),
 * so small formulas sit side by side instead of each leaving a mostly empty row.
 */
/** An empty card drawn like the others, at the end of a company: type the name and SKU right in it, tap the photo to add one,
 *  tap the price for a small cost / selling-price popup, then save. The company is the one it sits in. */
function NewCard({ brand }: { brand: string }) {
  const { saveProduct } = useStock();
  const [name, setName] = useState(''), [sku, setSku] = useState(''), [image, setImage] = useState('');
  const [cost, setCost] = useState(''), [store, setStore] = useState('');
  const [pop, setPop] = useState(false), [busy, setBusy] = useState(''), [err, setErr] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const line = 'border-slate-400/80';
  const upload = async (f: File) => {
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) return setErr('รูปต้องเป็น JPG / PNG / WebP');
    if (f.size > 5 * 1048576) return setErr('รูปต้องไม่เกิน 5MB');
    setBusy('img'); setErr('');
    try {
      const path = `products/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${f.name.split('.').pop()?.toLowerCase() || 'jpg'}`;
      const { error } = await supabase.storage.from('product-images').upload(path, f, { cacheControl: '3600', upsert: false });
      if (error) throw error;
      setImage(supabase.storage.from('product-images').getPublicUrl(path).data.publicUrl);
    } catch (e) { setErr(e instanceof Error ? e.message : 'อัปโหลดรูปไม่สำเร็จ'); } finally { setBusy(''); }
  };
  const save = async () => {
    if (!name.trim()) return setErr('พิมพ์ชื่อสินค้าก่อน');
    setBusy('save'); setErr('');
    try {
      const code = sku.trim();
      await saveProduct(null, { name: name.trim(), brand, category: '', sku: code, barcode: /^\d{8,14}$/.test(code) ? code : '', image, unit: 'piece', min: 0, cost: Number(cost) || 0, store: Number(store) || 0, online: ZERO_ONLINE });
      setName(''); setSku(''); setImage(''); setCost(''); setStore('');
    } catch (e) { setErr(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ'); } finally { setBusy(''); }
  };
  const filled = !!(name || sku || image || cost || store);
  return (
    <article className={`relative flex flex-col border-2 bg-[var(--surface)] ${filled ? 'border-solid border-slate-800/80' : `border-dashed ${line}`}`}>
      <div className="grid h-[128px] grid-cols-[44%_1fr]">
        <button onClick={() => file.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files?.[0]; if (f) upload(f); }} title="แตะหรือลากรูปมาวางเพื่ออัปโหลด" className={`relative grid place-items-center overflow-hidden border-r-2 border-dashed bg-white text-slate-400 hover:text-[var(--brand)] ${line}`}>
          {image ? <img src={image} alt="" className="absolute inset-1 h-[calc(100%-8px)] w-[calc(100%-8px)] object-contain" />
            : busy === 'img' ? <Loader2 className="animate-spin" /> : <span className="flex flex-col items-center gap-1 text-[11px] font-bold"><ImagePlus size={26} />ใส่รูป</span>}
        </button>
        <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ''; }} />
        <div className="relative flex min-w-0 flex-col items-center justify-center gap-1 px-1.5 py-1.5 text-center">
          <textarea value={name} onChange={(e) => setName(e.target.value)} rows={3} placeholder="พิมพ์ชื่อสินค้า" aria-label="ชื่อสินค้าใหม่"
            className="w-full resize-none border-0 bg-transparent p-0 text-center text-[13px] font-extrabold leading-tight text-[var(--ink)] placeholder:font-semibold placeholder:text-slate-400 focus:outline-none focus:ring-0 [box-shadow:none!important]" />
          <button onClick={() => setPop((v) => !v)} className="num rounded-md px-1.5 text-[20px] font-black text-[var(--ink)] hover:bg-black/5">
            {store ? <>{Number(store).toLocaleString('th-TH')}<span className="text-sm">.-</span></> : <span className="text-xs font-bold text-slate-400">+ ใส่ราคา</span>}
          </button>
          {cost && <span className="num text-[10px] font-semibold text-[var(--ink-3)]">ทุน {Number(cost).toLocaleString('th-TH')}</span>}
          {pop && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setPop(false)} />
              <div className="absolute right-1 top-full z-50 w-44 space-y-1.5 rounded-xl bg-[var(--surface)] p-2.5 text-left shadow-xl ring-1 ring-[var(--line)]">
                <label className="block text-[11px] font-bold text-[var(--ink-2)]">ทุน<input autoFocus type="number" inputMode="decimal" min={0} value={cost} onChange={(e) => setCost(e.target.value)} className="num mt-0.5 h-9 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2 text-sm text-[var(--ink)]" /></label>
                <label className="block text-[11px] font-bold text-[var(--ink-2)]">ราคาขาย<input type="number" inputMode="decimal" min={0} value={store} onChange={(e) => setStore(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && setPop(false)} className="num mt-0.5 h-9 w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2 text-sm text-[var(--ink)]" /></label>
                <button onClick={() => setPop(false)} className="h-8 w-full rounded-lg bg-[var(--brand)] text-xs font-bold text-white">ตกลง</button>
              </div>
            </>
          )}
        </div>
      </div>
      <div className={`flex min-h-[36px] items-center border-t-2 border-dashed bg-amber-200/70 px-1 ${line}`}>
        <input value={sku} onChange={(e) => setSku(e.target.value)} placeholder="SKU / บาร์โค้ด" aria-label="SKU หรือบาร์โค้ด"
          className="num h-8 w-full border-0 bg-transparent text-center text-[15px] font-black text-slate-900 placeholder:font-semibold placeholder:text-slate-500 focus:outline-none focus:ring-0 [box-shadow:none!important]" />
      </div>
      <div className={`flex flex-1 flex-col items-center justify-center gap-1.5 border-t-2 border-dashed p-2 ${line}`}>
        {filled ? (
          <>
            <button onClick={save} disabled={!!busy} className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--brand)] px-4 text-sm font-bold text-white disabled:opacity-50">{busy === 'save' ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}บันทึกสินค้า</button>
            <button onClick={() => { setName(''); setSku(''); setImage(''); setCost(''); setStore(''); setErr(''); }} className="text-xs font-semibold text-[var(--ink-3)] hover:underline">ล้าง</button>
          </>
        ) : <span className="flex flex-col items-center gap-1 text-sm font-black text-slate-400"><PackagePlus size={28} />เพิ่มสินค้าใหม่</span>}
        {err && <p className="text-center text-xs font-semibold text-[var(--danger)]">{err}</p>}
      </div>
    </article>
  );
}

/** One card that can be picked up and dragged while arranging; the cover stops taps reaching the card's own buttons. */
function SortCard({ id, on, children }: { id: string; on: boolean; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id, disabled: !on });
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition, zIndex: isDragging ? 40 : undefined }} className={`relative flex ${isDragging ? 'scale-[1.03] opacity-90 shadow-2xl' : ''}`}>
      {children}
      {on && <div {...attributes} {...listeners} aria-label="ลากเพื่อย้าย" className={`absolute inset-0 z-10 rounded-xl border-2 border-dashed border-sky-500/70 ${isDragging ? 'cursor-grabbing bg-sky-400/10' : 'cursor-grab hover:bg-sky-400/10'}`} />}
    </div>
  );
}

function FormulaFlow({ singles, groups, card, header, tail }: { tail?: React.ReactNode; singles: SItem[]; groups: { f: string; list: SItem[] }[]; card: (i: SItem) => React.ReactNode; header: (g: { f: string; list: SItem[] }) => React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [cols, setCols] = useState(4);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const fit = () => setCols(Math.max(1, Math.floor((el.clientWidth + 8) / (236 + 8))));
    fit(); const ro = new ResizeObserver(fit); ro.observe(el); return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} className="space-y-2">
      {singles.length > 0 && <div className="grid items-stretch gap-2" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}><SortableContext items={singles.map((i) => i.id)} strategy={rectSortingStrategy}>{singles.map((i) => card(i))}</SortableContext></div>}
      {groups.length > 0 && <div className="grid items-stretch gap-2" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {groups.map((g) => {
        const span = Math.min(g.list.length, cols);
        return (
          <div key={`f-${g.f}`} className="flex flex-col" style={{ gridColumn: `span ${span} / span ${span}` }}>
            {header(g)}
            <div className="grid flex-1 items-stretch gap-2" style={{ gridTemplateColumns: `repeat(${span}, minmax(0, 1fr))` }}><SortableContext items={g.list.map((i) => i.id)} strategy={rectSortingStrategy}>{g.list.map((i) => card(i))}</SortableContext></div>
          </div>
        );
      })}
      </div>}
      {tail && <div className="grid items-stretch gap-2" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>{tail}</div>}
    </div>
  );
}

/** Pick a card's colour by hand (overrides the colour read from the photo); "อัตโนมัติ" goes back to the detected one. */
function PackPicker({ value, auto, onPick }: { value: string; auto: string | null; onPick: (c: string) => void }) {
  const btn = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const show = () => { const r = btn.current!.getBoundingClientRect(); setAt({ x: Math.min(r.left, window.innerWidth - 250), y: r.top > 200 ? r.top - 8 : r.bottom + 8 }); };
  const up = (at?.y ?? 0) < (btn.current?.getBoundingClientRect().top ?? 0);
  return (
    <>
      <button ref={btn} onClick={() => (at ? setAt(null) : show())} aria-label="เลือกสีการ์ด" title="เลือกสีการ์ด (ถ้าไม่เลือก ระบบตรวจสีจากรูปให้เอง)"
        className="grid h-6 w-6 place-items-center rounded hover:bg-black/10">
        <span className="grid h-4 w-4 place-items-center rounded-full ring-1 ring-black/30" style={{ background: value || auto || '#fff' }}><Palette size={9} className="text-black/60" /></span>
      </button>
      {at && createPortal(
        <>
          <div className="fixed inset-0 z-[70]" onClick={() => setAt(null)} />
          <div className="fixed z-[71] w-[236px] rounded-xl bg-[var(--surface)] p-2.5 shadow-xl ring-1 ring-[var(--line)]" style={{ left: at.x, top: at.y, transform: up ? 'translateY(-100%)' : undefined }}>
            <p className="mb-1.5 text-xs font-bold text-[var(--ink-2)]">สีการ์ด</p>
            <div className="flex flex-wrap gap-1.5">
              {PALETTE.filter(Boolean).concat(['#F97316', '#EF4444', '#22C55E', '#3B82F6', '#A855F7', '#14B8A6', '#78716C']).map((c) => (
                <button key={c} aria-label={`สี ${c}`} onClick={() => { setAt(null); onPick(c); }} className={`h-7 w-7 rounded-full ring-1 ring-black/15 ${c === value ? 'ring-2 ring-[var(--ink)]' : ''}`} style={{ background: c }} />
              ))}
              <label className="grid h-7 w-7 cursor-pointer place-items-center rounded-full bg-[conic-gradient(red,yellow,lime,cyan,blue,magenta,red)] ring-1 ring-black/15" title="เลือกสีอื่น">
                <input type="color" value={value || auto || '#f97316'} onChange={(e) => onPick(e.target.value)} className="sr-only" />
              </label>
            </div>
            <button onClick={() => { setAt(null); onPick(''); }} className={`mt-2 w-full rounded-lg px-2 py-1.5 text-xs font-bold ${value ? 'bg-[var(--bg)] text-[var(--ink-2)]' : 'bg-[var(--brand-50)] text-[var(--brand)]'}`}>อัตโนมัติ (ตรวจจากรูป){!value ? ' ✓' : ''}</button>
          </div>
        </>, document.body)}
    </>
  );
}

/** Excel-style sheet tabs pinned to the bottom: first "ทั้งหมด", then one coloured tab per company. A tab shows only that company. */
function CompanyTabs({ companies, counts, total, value, onPick, colorOf }: { companies: string[]; counts: Map<string, number>; total: number; value: string; onPick: (c: string) => void; colorOf: (n: string) => string }) {
  const box = useRef<HTMLDivElement>(null);
  const by = (d: number) => {
    const el = box.current; if (!el) return;
    const from = el.scrollLeft, t0 = performance.now();
    const step = (t: number) => { const k = Math.min(1, (t - t0) / 180); el.scrollLeft = from + d * (1 - (1 - k) * (1 - k)); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  };
  useEffect(() => { box.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }, [value]);
  const arrow = 'grid h-10 w-9 shrink-0 place-items-center bg-[var(--surface)] text-[var(--ink-2)] hover:bg-[var(--bg)]';
  return (
    <div className="sticky bottom-[calc(env(safe-area-inset-bottom)+76px)] z-30 -mx-1.5 mt-auto border-t-2 border-[var(--line)] bg-[var(--surface)] lg:-mx-2 lg:bottom-0">
      <div className="flex items-stretch">
        <SheetListMenu active={value} onPick={onPick} items={[{ key: '', label: 'ทั้งหมด', count: total }, ...companies.map((c) => ({ key: c, label: c, count: counts.get(c) ?? 0, color: colorOf(c) }))]} />
        <button onClick={() => by(-400)} aria-label="เลื่อนซ้าย" className={arrow}><ChevronLeft size={18} /></button>
        <div ref={box} role="tablist" aria-label="เลือกบริษัท" className="flex min-w-0 flex-1 items-stretch overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {[{ name: '', label: 'ทั้งหมด', n: total, color: '#334155' }, ...companies.map((c) => ({ name: c, label: c, n: counts.get(c) ?? 0, color: colorOf(c) }))].map((t) => {
            const on = value === t.name;
            return (
              <button key={t.name || 'all'} role="tab" aria-selected={on} onClick={() => onPick(t.name)}
                className="flex h-10 shrink-0 items-center gap-1.5 border-r border-[var(--line)] px-3.5 text-sm"
                style={on ? { background: t.color, color: inkOn(t.color), fontWeight: 800 } : { background: `color-mix(in srgb, ${t.color} 16%, var(--surface))`, color: 'var(--ink)', borderTop: `3px solid ${t.color}`, fontWeight: 600 }}>
                <span className="max-w-[180px] truncate">{t.label}</span><span className="num text-[11px] opacity-70">{t.n}</span>
              </button>
            );
          })}
        </div>
        <button onClick={() => by(400)} aria-label="เลื่อนขวา" className={arrow}><ChevronRight size={18} /></button>
        <FullscreenButton className="flex shrink-0 items-center gap-1 border-l border-[var(--line)] px-2.5 text-sm font-semibold text-[var(--ink-2)] hover:bg-[var(--bg)]" />
      </div>
    </div>
  );
}

/** Show / hide columns like Excel's hide-column: tick to show, untick to hide. Remembered on this device. */
function ColumnPicker({ list, hide, setHide }: { list: [string, string][]; hide: string[]; setHide: (h: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);
  const n = list.filter(([k]) => hide.includes(k)).length;
  const flip = (k: string) => setHide(hide.includes(k) ? hide.filter((x) => x !== k) : [...hide, k]);
  return (
    <div ref={ref} className="relative min-w-0 flex-1 basis-32 sm:flex-none">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="inline-flex h-10 w-full items-center justify-center gap-1.5 truncate rounded-xl bg-[var(--bg)] px-2 text-xs font-semibold text-[var(--ink)] ring-1 ring-inset ring-[var(--line)] sm:h-11 sm:px-3 sm:text-sm">
        <Columns3 size={15} className="shrink-0" />{n ? `ซ่อน ${n} ช่อง` : 'ช่องที่แสดง'}
      </button>
      {open && (
        <div className="absolute right-0 top-full z-40 mt-1 w-56 rounded-xl bg-[var(--surface)] p-1.5 shadow-xl ring-1 ring-[var(--line)]">
          <div className="max-h-[60vh] overflow-auto">
            {list.map(([k, label]) => (
              <label key={k} className="flex min-h-[36px] cursor-pointer items-center gap-2 rounded-lg px-2 text-sm text-[var(--ink)] hover:bg-[var(--bg)]">
                <input type="checkbox" checked={!hide.includes(k)} onChange={() => flip(k)} className="h-4 w-4 rounded" />{label}
              </label>
            ))}
          </div>
          {n > 0 && <button type="button" onClick={() => setHide([])} className="mt-1 w-full rounded-lg py-1.5 text-sm font-semibold text-[var(--brand)] hover:bg-[var(--bg)]">แสดงทุกช่อง</button>}
        </div>
      )}
    </div>
  );
}
