import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, ArrowDownToLine, ArrowUpFromLine, Check, ChevronDown, FileSpreadsheet, Loader2, Minus, Plus, RotateCcw, ScanBarcode, Settings2, Trash2, Undo2, X } from 'lucide-react';
import { Button, Modal } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { fifo, lotsIn, qtyOf, receiveTarget, search, type SItem, type SLot } from './data';
import { Thumb, baht, ease, num, useStock } from './parts';
import { IN_CHANNELS, OUT_CHANNELS, channelsFor, countersFor, type Channel } from './scan/channels';
import { NegCallout } from './scan/NegCallout';
import { ScanHistory } from './scan/ScanHistory';
import { useNotes } from './notes';
import { ScanPanel } from './picklist/ScanPanel';
import { SHEET_CANCEL, useSheetSyncState } from './scan/sheetSync';
import { NEG_BLOCKED, scanActivity, applyParts, costOf, loadSheetUrls, postSheet, putIn, reverse, saveSheetUrls, takeOut, unitPrice, type Mode, type Part } from './scan/scanDb';

interface Line {
  key: string; ts: number; mode: Mode; branch: string; branchName: string; ch: Channel; lot: Lot; item: SItem;
  qty: number;          // what the screen shows
  done: number;         // what is saved in the database
  parts: Part[];
  state: 'saving' | 'ok' | 'error' | 'cancelled'; err?: string;
  sheet: 'off' | 'wait' | 'ok' | 'error'; sheetErr?: string; sheetQty: number;
}

/** Saved choices per counter of a branch. */
const lsKeys = (branch: string, n: number) => {
  const p = `aap:scan:${branch}:${n}`;
  return { mode: `${p}:mode`, ch: (m: Mode) => `${p}:ch:${m}`, lot: (m: Mode) => `${p}:lot:${m}` };
};
const LS_BRANCH = 'aap:scan:branch';
const LS_COUNTER = (branch: string) => `aap:scan:${branch}:counter`;
/** Digits-only code without leading zeros; other codes unchanged. */
const noZeros = (c: string) => (/^\d+$/.test(c) ? c.replace(/^0+(?=\d)/, '') : c);
const LOTS = ['ใหม่', 'เก่า'] as const;
type Lot = (typeof LOTS)[number];
const ls = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };

/** Short beep: high = saved, low = problem. Like a shop till. */
let audio: AudioContext | null = null;
function beep(ok: boolean) {
  try {
    audio ??= new AudioContext();
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = ok ? 1320 : 220; o.type = ok ? 'sine' : 'square';
    g.gain.setValueAtTime(0.08, audio.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + (ok ? 0.09 : 0.3));
    o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + (ok ? 0.1 : 0.32));
  } catch { /* no audio */ }
}

let seq = 0;

/**
 * Several people can scan at one branch at once, like checkout counters (กม.9: หน้าร้าน · Store · สแปร์ 1 · สแปร์ 2,
 * other branches: หน้าร้าน · สแปร์). Each counter has its own type (เบิกออก / รับเข้า), channel, lot and list, and
 * writes to its own scan sheet. Counters opened once stay mounted so they keep saving while another is in front.
 */
export function Scan() {
  const { branchList } = useStock();
  const { activeBranch } = useAuth();
  const [branch, setBranchState] = useState<string>(() => ls.get(LS_BRANCH) || activeBranch?.id || branchList[0]?.id || '');
  useEffect(() => { if (!branchList.some((b) => b.id === branch) && branchList[0]) setBranchState(branchList[0].id); }, [branchList, branch]);
  const nameOf = (b: string) => branchList.find((x) => x.id === b)?.name ?? '';
  const names = countersFor(nameOf(branch));
  const curOf = (b: string) => { const k = Number(ls.get(LS_COUNTER(b))); return k >= 1 ? k : 1; };
  const [cur, setCurState] = useState<number>(() => curOf(branch));
  const n = Math.min(cur, names.length);
  const setBranch = (b: string) => { setBranchState(b); ls.set(LS_BRANCH, b); setCurState(curOf(b)); };
  const setCur = (k: number) => { setCurState(k); ls.set(LS_COUNTER(branch), String(k)); };
  const key = `${branch}:${n}`;
  const [open, setOpen] = useState<string[]>([]);
  useEffect(() => { if (branch) setOpen((o) => (o.includes(key) ? o : [...o, key])); }, [key, branch]);
  const [info, setInfo] = useState<Record<string, CounterInfo>>({});
  const report = useCallback((k: string, v: CounterInfo) => setInfo((o) => (o[k] && o[k].count === v.count && o[k].mode === v.mode && o[k].saved === v.saved ? o : { ...o, [k]: v })), []);
  const front = info[key];
  const savedAll = Object.values(info).reduce((s, x) => s + x.saved, 0);

  // Sync with the Google Sheets runs for the whole stock page (Stock.tsx): cancels, sheet scans, stock push.
  const { sync, checkNow } = useSheetSyncState();
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-stretch gap-2">
        <select value={branch} onChange={(e) => setBranch(e.target.value)} aria-label="สาขา"
          className="h-[52px] min-w-[140px] flex-1 basis-36 rounded-2xl border-0 bg-[var(--surface)] pl-4 pr-9 text-base font-bold text-[var(--ink)] ring-1 ring-inset ring-[var(--line)] focus:ring-2 focus:ring-[var(--brand)] sm:flex-none">
          {branchList.map((b) => <option key={b.id} value={b.id}>สาขา {b.name}</option>)}
        </select>
        <div role="tablist" aria-label="เคาต์เตอร์" className="grid min-w-0 flex-[3] basis-72 gap-1 rounded-2xl bg-[var(--surface)] p-1 ring-1 ring-inset ring-[var(--line)]" style={{ gridTemplateColumns: `repeat(${names.length}, minmax(0, 1fr))` }}>
          {names.map((label, k) => {
            const on = k + 1 === n, i = info[`${branch}:${k + 1}`];
            return (
              <button key={label} role="tab" aria-selected={on} onClick={() => setCur(k + 1)}
                className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-1 text-sm font-bold transition ${on ? 'bg-[var(--ink)] text-[var(--surface)]' : 'text-[var(--ink-3)] hover:bg-[var(--bg)] hover:text-[var(--ink)]'}`}>
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: (i?.mode ?? 'out') === 'out' ? '#DC2626' : '#16A34A' }} />
                <span className="truncate">{label}</span>
                {!!i?.count && <span className={`num rounded-full px-1.5 text-[11px] ${on ? 'bg-white/20' : 'bg-[var(--bg)]'}`}>{i.count}</span>}
              </button>
            );
          })}
        </div>
      </div>
      {branch && <ScanPanel branch={branch} />}
      {open.map((k) => {
        const [b, c] = k.split(':');
        return <div key={k} hidden={k !== key}><Counter id={k} n={Number(c)} branch={b} label={countersFor(nameOf(b))[Number(c) - 1] ?? ''} active={k === key} report={report} /></div>;
      })}
      {branch && <ScanHistory mode={front?.mode ?? 'out'} branch={branch} refresh={savedAll + (sync?.bump ?? 0)} sync={sync} onCheck={checkNow} />}
    </div>
  );
}

/**
 * Scan station: scan → saved at once (web stock), then copied into the เบิกออก / รับเข้า Google Sheet.
 * In the box: barcode = add · a number (≤ 4 digits) = quantity of the last item · 0 = undo the last item.
 */
interface CounterInfo { count: number; mode: Mode; saved: number }

function Counter({ id, n, branch, label, active, report }: { id: string; n: number; branch: string; label: string; active: boolean; report: (k: string, v: CounterInfo) => void }) {
  const LS = useMemo(() => lsKeys(branch, n), [branch, n]);
  const { items, branchList, demo, canEdit, mutate, userName } = useStock();
  const notes = useNotes();
  const { user } = useAuth();
  const me = userName.replace(/^เว็บ:/, '');
  const [mode, setModeState] = useState<Mode>(() => (ls.get(LS.mode) === 'in' ? 'in' : 'out'));
  const bname = branchList.find((b) => b.id === branch)?.name ?? '';
  const chansOf = (m: Mode) => channelsFor(m === 'out' ? OUT_CHANNELS : IN_CHANNELS, bname);
  const chans = chansOf(mode);
  const [chName, setChName] = useState<string>(() => ls.get(LS.ch(mode)) || chans[0].name);
  const ch = chans.find((c) => c.name === chName) ?? chans[0];
  const lotOf = (m: Mode): Lot => (ls.get(LS.lot(m)) === 'เก่า' ? 'เก่า' : 'ใหม่');
  const [lot, setLot] = useState<Lot>(() => lotOf(mode));
  const [picking, setPicking] = useState(false);
  const [negBlocked, setNegBlocked] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const [text, setText] = useState('');
  const [flash, setFlash] = useState<{ ok: boolean; msg: string } | null>(null);
  const [urls, setUrls] = useState<{ out: string; in: string }>({ out: '', in: '' });
  const [setting, setSetting] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const linesRef = useRef<Line[]>([]);
  const itemsRef = useRef(items);
  const urlsRef = useRef(urls);
  const dbQ = useRef(Promise.resolve());
  const sheetQ = useRef(Promise.resolve());
  const timers = useRef(new Map<string, number>());
  itemsRef.current = items; urlsRef.current = urls;

  useEffect(() => { loadSheetUrls().then(setUrls).catch(() => {}); }, []);
  useEffect(() => { if (active) input.current?.focus(); }, [mode, chName, branch, active]);
  const scanned = lines.filter((l) => l.done > 0).length;
  // saved = total pieces saved so far, so the history below reloads after each save or undo.
  const saved = lines.reduce((s, l) => s + l.done, 0);
  useEffect(() => { report(id, { count: scanned, mode, saved }); }, [id, scanned, mode, saved, report]);

  const activeRef = useRef(active);
  activeRef.current = active;
  // A scanner types like a keyboard: whatever is focused, send keys to the scan box.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!activeRef.current) return;
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [contenteditable], [role=dialog]') || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key.length === 1) input.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const setMode = (m: Mode) => { setModeState(m); ls.set(LS.mode, m); setChName(ls.get(LS.ch(m)) || chansOf(m)[0].name); setLot(lotOf(m)); setPicking(false); };
  const pickCh = (c: Channel) => { setChName(c.name); ls.set(LS.ch(mode), c.name); setPicking(false); input.current?.focus(); };
  const pickLot = (x: Lot) => { setLot(x); ls.set(LS.lot(mode), x); input.current?.focus(); };

  const byCode = useMemo(() => {
    const m = new Map<string, SItem>();
    for (const i of items) for (const c of [i.barcode, i.sku]) { const k = (c || '').trim(); if (k) m.set(k, i); }
    // Scanners may add or drop leading zeros (052742339306 vs 52742339306): also file each code without them.
    for (const i of items) for (const c of [i.barcode, i.sku]) { const k = noZeros((c || '').trim()); if (k && !m.has(k)) m.set(k, i); }
    return m;
  }, [items]);
  const isDigits = /^\d+$/.test(text.trim());
  // While typing: digits → products whose barcode/SKU contains them (starts with first), words → name search.
  const hits = useMemo(() => {
    const t = text.trim();
    if (t.length < 2) return [];
    if (!/^\d+$/.test(t)) return search(items, t).slice(0, 6);
    const rank = (c: string) => (c.startsWith(t) ? 3 : c.endsWith(t) ? 2 : c.includes(t) ? 1 : 0);
    return items.map((i) => ({ i, r: Math.max(rank(i.barcode || ''), rank(i.sku || '')) })).filter((x) => x.r > 0)
      .sort((a, b) => b.r - a.r || (a.i.barcode || a.i.sku).length - (b.i.barcode || b.i.sku).length).slice(0, 6).map((x) => x.i);
  }, [items, text]);
  const [hi, setHi] = useState(-1);
  useEffect(() => setHi(-1), [text]);

  const commit = (next: Line[]) => { linesRef.current = next; setLines(next); };
  // A line cancelled in the sheet: show it as cancelled here too (stock was already put back).
  useEffect(() => {
    const on = (e: Event) => {
      const res = (e as CustomEvent<{ productId: string; mode: Mode; ts: number; branch: string }[]>).detail;
      const hit = (l: Line) => res.some((c) => c.productId === l.item.id && c.mode === l.mode && c.branch === l.branch && Math.floor(l.ts / 1000) * 1000 === c.ts);
      if (!linesRef.current.some(hit)) return;
      commit(linesRef.current.map((l) => (hit(l) ? { ...l, qty: 0, done: 0, parts: [], state: 'cancelled' as const, sheet: 'ok' as const, sheetQty: 0 } : l)));
    };
    window.addEventListener(SHEET_CANCEL, on);
    return () => window.removeEventListener(SHEET_CANCEL, on);
  }, []);
  const patch = (key: string, p: Partial<Line>) => commit(linesRef.current.map((l) => (l.key === key ? { ...l, ...p } : l)));
  const get = (key: string) => linesRef.current.find((l) => l.key === key);
  const show = (ok: boolean, msg: string) => { beep(ok); setFlash({ ok, msg }); };

  const editItems = (fn: (it: SItem[]) => SItem[]) => { itemsRef.current = fn(itemsRef.current); mutate(fn); };

  /** Demo: same lot rules, in memory only. */
  const demoParts = (l: Line, item: SItem, diff: number): Part[] => {
    if (l.mode === 'out') {
      const parts: Part[] = []; let left = diff;
      for (const lot of fifo(lotsIn(item, l.branch))) { if (left <= 0) break; const t = Math.min(left, lot.qty); parts.push({ lotId: lot.id, take: t, moveId: null }); left -= t; }
      const t = receiveTarget(item, l.branch);
      if (left > 0 && t) parts.push({ lotId: t.id, take: left, moveId: null });
      return parts;
    }
    const t = receiveTarget(item, l.branch);
    if (t) return [{ lotId: t.id, take: diff, moveId: null }];
    const id = `local-${Date.now()}`;
    const newLot: SLot = { id, branch_id: l.branch, name: 'ล็อตใหม่', qty: 0, cost: costOf(item), store: 0, online: { shopee: 0, tiktok: 0, lazada: 0, line: 0 }, expiry: null, created_at: new Date().toISOString() };
    return [{ lotId: id, take: diff, moveId: null, newLot }];
  };

  // ---------- sheet: copy the saved quantity into the Google Sheet ----------
  const syncSheet = useCallback((key: string) => {
    sheetQ.current = sheetQ.current.then(async () => {
      const l = get(key);
      if (!l || l.state === 'saving' || l.state === 'error') return;
      const url = l.mode === 'out' ? urlsRef.current.out : urlsRef.current.in;
      if (!url || demo) { patch(key, { sheet: 'off' }); return; }
      if (l.done === l.sheetQty) { patch(key, { sheet: l.done || l.sheetQty ? 'ok' : 'off' }); return; }
      const qty = l.done;
      try {
        await postSheet(url, qty > 0
          ? { act: 'set', ts: l.ts, counter: n, branch: l.branchName, ch: l.ch.name, lot: l.lot, sku: l.item.sku || l.item.barcode, qty, user: userName }
          : { act: 'cancel', ts: l.ts, counter: n, branch: l.branchName, sku: l.item.sku || l.item.barcode, user: userName });
        patch(key, { sheet: 'ok', sheetQty: qty, sheetErr: undefined });
      } catch (e) {
        patch(key, { sheet: 'error', sheetErr: e instanceof Error ? e.message : 'ส่งชีตไม่สำเร็จ' });
      }
    }).catch(() => {});
  }, [demo, userName]); // eslint-disable-line react-hooks/exhaustive-deps

  const laterSheet = (key: string, ms = 1200) => {
    const t = timers.current.get(key); if (t) window.clearTimeout(t);
    timers.current.set(key, window.setTimeout(() => { timers.current.delete(key); syncSheet(key); }, ms));
  };

  // ---------- database: bring "done" up/down to "qty", one change at a time ----------
  const syncDb = (key: string) => {
    scanActivity.at = Date.now();
    dbQ.current = dbQ.current.then(async () => {
      const l = get(key);
      if (!l) return;
      const item = itemsRef.current.find((i) => i.id === l.item.id) ?? l.item;
      const diff = l.qty - l.done;
      if (diff === 0) { patch(key, { state: l.done ? 'ok' : 'cancelled' }); laterSheet(key); return; }
      patch(key, { state: 'saving' });
      scanActivity.at = Date.now();
      try {
        if (diff > 0) {
          const parts = demo ? demoParts(l, item, diff)
            : l.mode === 'out' ? await takeOut(item, l.branch, diff, l.ch, l.lot, user?.id ?? null, { ts: l.ts, who: me, counter: label }) : await putIn(item, l.branch, diff, l.ch, l.lot, user?.id ?? null, { ts: l.ts, who: me, counter: label });
          editItems((it) => applyParts(it, item.id, l.mode, parts, 1));
          const cur = get(key)!;
          patch(key, { done: cur.done + diff, parts: [...cur.parts, ...parts], state: 'ok', err: undefined });
        } else {
          const undone = demo ? (() => { const out: { lotId: string; take: number }[] = []; let left = -diff; for (let i = l.parts.length - 1; i >= 0 && left > 0; i--) { const b = Math.min(left, l.parts[i].take); out.push({ lotId: l.parts[i].lotId, take: b }); left -= b; } return out; })()
            : await reverse(l.mode, l.parts, -diff, userName.replace(/^เว็บ:/, ''));
          editItems((it) => applyParts(it, item.id, l.mode, undone, -1));
          // drop the reversed pieces from the end of the parts list
          const parts = [...l.parts]; let left = -diff;
          while (left > 0 && parts.length) { const p = parts[parts.length - 1]; if (p.take <= left) { left -= p.take; parts.pop(); } else { parts[parts.length - 1] = { ...p, take: p.take - left }; left = 0; } }
          const cur = get(key)!;
          const done = cur.done + diff;
          patch(key, { done, parts, state: done ? 'ok' : 'cancelled', err: undefined });
        }
      } catch (e) {
        const cur = get(key)!;
        const msg = e instanceof Error ? e.message.replace(/^.*?: /, '') : 'บันทึกไม่สำเร็จ';
        patch(key, { qty: cur.done, state: cur.done ? 'ok' : 'error', err: msg });
        if (msg === NEG_BLOCKED) setNegBlocked(true);
        show(false, `${l.item.name}: ${msg}`);
        return;
      }
      laterSheet(key);
    }).catch(() => {});
  };

  const setQty = (key: string, qty: number) => {
    const l = get(key); if (!l || qty < 0) return;
    if (l.state === 'error' && l.done === 0) { commit(linesRef.current.filter((x) => x.key !== key)); return; }
    patch(key, { qty, state: 'saving' });
    syncDb(key);
  };

  const add = (item: SItem) => {
    if (!branch) return show(false, 'เลือกสาขาก่อน');
    const top = linesRef.current[0];
    // Same item scanned again right away: +1 on the same line (like a till).
    if (top && top.item.id === item.id && top.mode === mode && top.branch === branch && top.ch.name === ch.name && top.lot === lot && top.state !== 'cancelled' && !(top.state === 'error' && top.done === 0)) {
      setQty(top.key, top.qty + 1); show(true, `${item.name} × ${top.qty + 1}`); return;
    }
    const off = notes?.off(item.id);
    if (off && !window.confirm(`⚠ สินค้านี้ปิดใช้งานอยู่\n${item.name}\nเหตุผล: ${off.reason || 'ไม่ได้ระบุ'}\n\nยิงต่อหรือไม่?`)) return;
    const key = `s${Date.now()}-${++seq}`;
    const line: Line = {
      key, ts: Date.now(), mode, branch, branchName: branchList.find((b) => b.id === branch)?.name ?? '', ch, lot, item,
      qty: 1, done: 0, parts: [], state: 'saving', sheet: 'wait', sheetQty: 0,
    };
    commit([line, ...linesRef.current]);
    show(true, item.name);
    syncDb(key);
  };

  const onEnter = () => {
    const v = text.trim();
    setText('');
    if (!v) return;
    const top = linesRef.current.find((l) => l.state !== 'cancelled' && !(l.state === 'error' && l.done === 0));
    if (/^\d{1,4}$/.test(v)) {
      if (!top) return show(false, 'ยังไม่มีรายการให้แก้จำนวน');
      const n = Number(v);
      setQty(top.key, n);
      show(n > 0, n === 0 ? `ยกเลิก ${top.item.name}` : `${top.item.name} = ${n} ชิ้น`);
      return;
    }
    const hit = byCode.get(v) ?? byCode.get(noZeros(v));
    if (hit) return add(hit);
    const found = /^\d+$/.test(v) ? items.filter((i) => (i.barcode || '').includes(v) || (i.sku || '').includes(v)) : search(items, v);
    if (found.length === 1) return add(found[0]);
    show(false, found.length ? `เจอ ${found.length} ตัว เลือกจากรายการ` : `ไม่พบสินค้า "${v}"`);
    if (found.length) setText(v);
  };

  const hero = lines.find((l) => l.state !== 'cancelled' && !(l.state === 'error' && l.done === 0)) ?? null;
  const live = lines.filter((l) => l.done > 0);
  const sum = live.reduce((t, l) => {
    const unit = l.mode === 'out' ? unitPrice(l.item, l.ch) : costOf(l.item);
    const sales = unit * l.done, fee = l.mode === 'out' ? (sales * (l.ch.fee ?? 0)) / 100 : 0;
    return { pcs: t.pcs + l.done, sales: t.sales + sales, fee: t.fee + fee, cost: t.cost + costOf(l.item) * l.done };
  }, { pcs: 0, sales: 0, fee: 0, cost: 0 });
  const OUT = mode === 'out';
  const accent = OUT ? '#DC2626' : '#16A34A';
  const sheetOn = !!(OUT ? urls.out : urls.in);

  return (
    <div className="grid gap-4 pb-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-3">
        {/* Mode + branch */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="grid flex-1 basis-64 grid-cols-2 gap-1 rounded-2xl bg-[var(--surface)] p-1 ring-1 ring-inset ring-[var(--line)]">
            {(['out', 'in'] as const).map((m) => {
              const on = m === mode, c = m === 'out' ? '#DC2626' : '#16A34A';
              return (
                <button key={m} onClick={() => setMode(m)} aria-pressed={on}
                  className={`relative flex min-h-[48px] items-center justify-center gap-2 rounded-xl text-base font-bold transition-colors ${on ? 'text-white' : 'text-[var(--ink-3)] hover:text-[var(--ink)]'}`}>
                  {on && <motion.span layoutId={`scan-mode-${id}`} className="absolute inset-0 rounded-xl" style={{ background: c }} transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
                  <span className="relative flex items-center gap-2">{m === 'out' ? <ArrowUpFromLine size={18} /> : <ArrowDownToLine size={18} />}{m === 'out' ? 'เบิกออก' : 'รับเข้า'}</span>
                </button>
              );
            })}
          </div>
          <p className="hidden shrink-0 px-2 text-sm font-semibold text-[var(--ink-3)] sm:block">{bname} · <b className="text-[var(--ink)]">{label}</b></p>
        </div>

        {/* Channel + lot: one compact bar, remembered until changed */}
        <div className="rounded-2xl bg-[var(--surface)] p-2 ring-1 ring-inset ring-[var(--line)]">
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => setPicking((v) => !v)} aria-expanded={picking}
              className="flex min-h-[48px] min-w-0 flex-1 basis-56 items-center gap-3 rounded-xl px-2 text-left hover:bg-[var(--bg)]">
              <span className="shrink-0 text-xs font-bold text-[var(--ink-3)]">{OUT ? 'ช่องทาง' : 'ประเภท'}</span>
              <span className="truncate rounded-lg px-3 py-1.5 text-base font-black shadow-sm" style={{ background: ch.bg, color: ch.fg }}>{ch.name}</span>
              <span className="ml-auto flex shrink-0 items-center gap-1 text-sm font-semibold text-[var(--brand-600)]">เปลี่ยน<ChevronDown size={16} className={`transition-transform ${picking ? 'rotate-180' : ''}`} /></span>
            </button>
            <div className="flex shrink-0 items-center gap-1.5 rounded-xl bg-[var(--bg)] p-1" role="radiogroup" aria-label="ล็อต">
              <span className="px-1.5 text-xs font-bold text-[var(--ink-3)]">ล็อต</span>
              {LOTS.map((x) => (
                <button key={x} role="radio" aria-checked={lot === x} onClick={() => pickLot(x)}
                  className={`min-h-[40px] rounded-lg px-4 text-sm font-bold transition ${lot === x ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm ring-1 ring-inset ring-[var(--line)]' : 'text-[var(--ink-3)] hover:text-[var(--ink)]'}`}>{x}</button>
              ))}
            </div>
          </div>
          <AnimatePresence initial={false}>
            {picking && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.22, ease }} className="overflow-hidden">
                <div className="grid grid-cols-2 gap-1.5 p-1 pt-2 sm:grid-cols-4">
                  {chans.map((c) => {
                    const on = c.name === ch.name;
                    return (
                      <button key={c.name} onClick={() => pickCh(c)} aria-pressed={on}
                        className={`flex min-h-[40px] items-center justify-center gap-1 truncate rounded-lg px-2 text-sm font-bold transition ${on ? 'ring-2 ring-offset-2 ring-offset-[var(--surface)]' : 'opacity-80 hover:opacity-100'}`}
                        style={{ background: c.bg, color: c.fg, ['--tw-ring-color' as string]: accent }}>
                        {on && <Check size={14} className="shrink-0" />}<span className="truncate">{c.name}</span>
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Scan box */}
        <div className="relative">
          <div className="flex items-center gap-3 rounded-2xl bg-[var(--surface)] px-4 ring-2 transition-shadow focus-within:shadow-[0_0_0_6px_color-mix(in_srgb,var(--scan)_18%,transparent)]" style={{ ['--tw-ring-color' as string]: accent, ['--scan' as string]: accent }}>
            <ScanBarcode size={28} style={{ color: accent }} className="shrink-0" />
            <input ref={input} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => {
                if (e.key === 'ArrowDown' && hits.length) { e.preventDefault(); setHi((h) => Math.min(hits.length - 1, h + 1)); }
                if (e.key === 'ArrowUp' && hits.length) { e.preventDefault(); setHi((h) => Math.max(-1, h - 1)); }
                if (e.key === 'Enter') { e.preventDefault(); if (hi >= 0 && hits[hi]) { setText(''); add(hits[hi]); } else onEnter(); }
                if (e.key === 'Escape') setText('');
              }}
              autoFocus inputMode="search" autoComplete="off" spellCheck={false} aria-label="ยิงบาร์โค้ด"
              placeholder="ยิงบาร์โค้ด หรือพิมพ์ชื่อสินค้า"
              className="h-16 min-w-0 flex-1 !border-0 bg-transparent p-0 text-2xl [box-shadow:none!important] !outline-none font-bold text-[var(--ink)] placeholder:text-base placeholder:font-medium placeholder:text-[var(--ink-3)] focus:ring-0" />
            <span className="hidden shrink-0 rounded-lg px-2 py-1 text-xs font-bold text-white sm:block" style={{ background: ch.bg, color: ch.fg }}>{ch.name}</span>
          </div>
          <p className="mt-1.5 px-1 text-xs text-[var(--ink-3)]">ยิงซ้ำตัวเดิม = +1 · พิมพ์ตัวเลขแล้ว Enter = แก้จำนวนตัวล่าสุด · พิมพ์ <b>0</b> = ยกเลิกตัวล่าสุด</p>
          <AnimatePresence>
            {hits.length > 0 && (
              <motion.ul initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                className="absolute inset-x-0 top-[68px] z-30 overflow-hidden rounded-2xl bg-[var(--surface)] shadow-xl ring-1 ring-[var(--line)]">
                {isDigits && text.trim().length <= 4 && lines.some((l) => l.done > 0) && (
                  <li className="border-b border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-xs text-[var(--ink-3)]">กด Enter = ตั้งจำนวนตัวล่าสุดเป็น <b className="text-[var(--ink)]">{Number(text.trim())}</b> · หรือแตะเลือกสินค้าด้านล่าง</li>
                )}
                {hits.map((i, n) => (
                  <li key={i.id}>
                    <button onMouseDown={(e) => e.preventDefault()} onClick={() => { setText(''); add(i); input.current?.focus(); }}
                      className={`flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-[var(--bg)] ${n === hi ? 'bg-[var(--brand-50)]' : ''}`}>
                      <Thumb item={i} size={40} className="!rounded-xl" />
                      <span className="min-w-0 flex-1"><span className="block truncate font-semibold text-[var(--ink)]">{i.name}</span><span className="num block text-xs text-[var(--ink-3)]"><Mark code={i.barcode || i.sku} q={isDigits ? text.trim() : ''} /> · มี {num(qtyOf(i, branch))}</span></span>
                    </button>
                  </li>
                ))}
              </motion.ul>
            )}
          </AnimatePresence>
        </div>

        <AnimatePresence>
          {flash && (
            <motion.p key={flash.msg + flash.ok} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} onAnimationComplete={() => window.setTimeout(() => setFlash((f) => (f === flash ? null : f)), 2200)}
              className={`flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold ${flash.ok ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'bg-red-500/10 text-[var(--danger)]'}`}>
              {flash.ok ? <Check size={16} /> : <AlertCircle size={16} />}<span className="truncate">{flash.msg}</span>
            </motion.p>
          )}
        </AnimatePresence>

        {negBlocked && <NegCallout onClose={() => setNegBlocked(false)} />}

        {/* Lines */}
        <section className="overflow-hidden rounded-2xl bg-[var(--surface)] ring-1 ring-inset ring-[var(--line)]">
          <header className="flex items-center justify-between gap-2 border-b border-[var(--line)] px-4 py-2.5">
            <p className="text-sm font-bold text-[var(--ink)]">รายการที่ยิง <span className="font-normal text-[var(--ink-3)]">({lines.filter((l) => l.done > 0).length})</span></p>
            <div className="flex items-center gap-1">
              <SheetBadge on={sheetOn} demo={demo} />
              {canEdit && <button onClick={() => setSetting(true)} aria-label="ตั้งค่าเชื่อมชีต" className="grid h-9 w-9 place-items-center rounded-lg text-[var(--ink-3)] hover:bg-[var(--bg)] hover:text-[var(--ink)]"><Settings2 size={17} /></button>}
              {lines.some((l) => l.state === 'cancelled' || (l.state === 'error' && l.done === 0)) && (
                <button onClick={() => commit(linesRef.current.filter((l) => l.done > 0 || l.state === 'saving'))} className="min-h-[36px] rounded-lg px-2 text-xs font-semibold text-[var(--ink-3)] hover:bg-[var(--bg)]">ล้างที่ยกเลิก</button>
              )}
            </div>
          </header>
          {lines.length === 0 ? (
            <div className="grid place-items-center gap-2 px-6 py-14 text-center">
              <span className="grid h-16 w-16 place-items-center rounded-2xl" style={{ background: `${accent}14`, color: accent }}><ScanBarcode size={30} /></span>
              <p className="font-bold text-[var(--ink)]">พร้อมยิง</p>
              <p className="text-sm text-[var(--ink-3)]">ยิงบาร์โค้ดได้เลย {OUT ? 'ตัดสต๊อก' : 'เพิ่มสต๊อก'}สาขา {branchList.find((b) => b.id === branch)?.name} ทันที</p>
            </div>
          ) : (
            <ul className="divide-y divide-[var(--line)]">
              <AnimatePresence initial={false}>
                {lines.map((l) => <Row key={l.key} l={l} onQty={(q) => setQty(l.key, q)} onDone={() => input.current?.focus()} onRetrySheet={() => syncSheet(l.key)} />)}
              </AnimatePresence>
            </ul>
          )}
        </section>
      </div>

      {/* Right: last scanned + totals */}
      <aside className="space-y-3 lg:sticky lg:top-4 lg:self-start">
        <AnimatePresence mode="wait">
          {hero ? <Hero key={hero.key + hero.qty} l={hero} stock={qtyOf(itemsRef.current.find((i) => i.id === hero.item.id) ?? hero.item, hero.branch)} /> : (
            <motion.div key="none" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="hidden rounded-3xl bg-[var(--surface)] p-6 text-center text-sm text-[var(--ink-3)] ring-1 ring-inset ring-[var(--line)] lg:block">สินค้าที่ยิงล่าสุดจะขึ้นตรงนี้</motion.div>
          )}
        </AnimatePresence>
        <div className="rounded-3xl p-4 text-white shadow-lg" style={{ background: `linear-gradient(150deg, ${accent}, color-mix(in srgb, ${accent} 70%, #000))` }}>
          <p className="text-sm font-semibold text-white/80">รวมรอบนี้ · {OUT ? 'เบิกออก' : 'รับเข้า'}</p>
          <p className="num mt-1 text-4xl font-black">{num(sum.pcs)} <span className="text-lg font-bold text-white/80">ชิ้น</span></p>
          <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm">
            {OUT ? (<>
              <dt className="text-white/75">ยอดขาย</dt><dd className="num text-right font-bold">{baht(Math.round(sum.sales))}</dd>
              <dt className="text-white/75">ค่าธรรมเนียม</dt><dd className="num text-right font-bold">−{baht(Math.round(sum.fee))}</dd>
              <dt className="text-white/75">รับสุทธิ</dt><dd className="num text-right font-bold">{baht(Math.round(sum.sales - sum.fee))}</dd>
              <dt className="text-white/75">กำไร</dt><dd className="num text-right text-base font-black">{baht(Math.round(sum.sales - sum.fee - sum.cost))}</dd>
            </>) : (<>
              <dt className="text-white/75">ทุนรวม</dt><dd className="num text-right text-base font-black">{baht(Math.round(sum.cost))}</dd>
            </>)}
          </dl>
        </div>
      </aside>

      {setting && <SheetSettings urls={urls} onClose={() => setSetting(false)} onSaved={(v) => { setUrls(v); setSetting(false); }} />}
    </div>
  );
}

/** Barcode with the typed digits highlighted. */
function Mark({ code, q }: { code: string; q: string }) {
  const at = q ? code.indexOf(q) : -1;
  if (at < 0) return <>{code}</>;
  return <>{code.slice(0, at)}<mark className="rounded bg-amber-300/60 px-0.5 font-bold text-[var(--ink)]">{code.slice(at, at + q.length)}</mark>{code.slice(at + q.length)}</>;
}

function SheetBadge({ on, demo }: { on: boolean; demo: boolean }) {
  return (
    <span title={on ? 'ส่งลงชีตอัตโนมัติ' : 'ยังไม่ได้เชื่อมชีต'} className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-bold ${on && !demo ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'bg-[var(--bg)] text-[var(--ink-3)]'}`}>
      <FileSpreadsheet size={13} />{demo ? 'ตัวอย่าง' : on ? 'ส่งลงชีต' : 'ไม่ได้เชื่อมชีต'}
    </span>
  );
}

function Row({ l, onQty, onDone, onRetrySheet }: { l: Line; onQty: (q: number) => void; onDone: () => void; onRetrySheet: () => void }) {
  const dead = l.state === 'cancelled' || (l.state === 'error' && l.done === 0);
  const unit = l.mode === 'out' ? unitPrice(l.item, l.ch) : costOf(l.item);
  const time = new Date(l.ts).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return (
    <motion.li layout initial={{ opacity: 0, backgroundColor: 'color-mix(in srgb, var(--brand) 14%, transparent)' }} animate={{ opacity: 1, backgroundColor: 'rgba(0,0,0,0)' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.5, ease }}
      className={`flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5 sm:px-4 ${dead ? 'opacity-50' : ''}`}>
      <Thumb item={l.item} size={46} className="!rounded-xl" />
      <div className="min-w-0 flex-1 basis-40">
        <p className={`line-clamp-2 text-[15px] font-semibold leading-snug text-[var(--ink)] ${dead ? 'line-through' : ''}`}>{l.item.name}</p>
        <p className="num mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--ink-3)]">
          <span>{time}</span><span>·</span><span>{l.item.sku || l.item.barcode}</span>
          <span className="rounded px-1.5 py-px text-[10px] font-bold" style={{ background: l.ch.bg, color: l.ch.fg }}>{l.ch.name}</span>
          <span className="rounded bg-[var(--bg)] px-1.5 py-px text-[10px] font-bold text-[var(--ink-2)] ring-1 ring-inset ring-[var(--line)]">ล็อต{l.lot}</span>
          {l.err && <span className="font-semibold text-[var(--danger)]">{l.err}</span>}
        </p>
      </div>
      <div className="ml-auto flex items-center gap-2">
        {!dead && (
          <div className="flex items-center rounded-xl bg-[var(--bg)] ring-1 ring-inset ring-[var(--line)]">
            <button onClick={() => onQty(l.qty - 1)} aria-label="ลด" className="grid h-10 w-9 place-items-center text-[var(--ink-2)] hover:text-[var(--ink)]"><Minus size={16} /></button>
            <QtyInput value={l.qty} onCommit={onQty} onDone={onDone} />
            <button onClick={() => onQty(l.qty + 1)} aria-label="เพิ่ม" className="grid h-10 w-9 place-items-center text-[var(--ink-2)] hover:text-[var(--ink)]"><Plus size={16} /></button>
          </div>
        )}
        <span className="num w-20 text-right text-sm font-bold text-[var(--ink)]">{dead ? (l.state === 'cancelled' ? 'ยกเลิก' : 'ไม่สำเร็จ') : baht(unit * l.qty)}</span>
        <span className="grid w-5 place-items-center" title={l.state === 'saving' ? 'กำลังบันทึก' : l.state === 'ok' ? 'บันทึกแล้ว' : l.err}>
          {l.state === 'saving' ? <Loader2 size={16} className="animate-spin text-[var(--ink-3)]" /> : l.state === 'ok' ? <Check size={17} className="text-emerald-600" /> : l.state === 'error' ? <AlertCircle size={17} className="text-[var(--danger)]" /> : <Undo2 size={16} className="text-[var(--ink-3)]" />}
        </span>
        <span className="grid w-5 place-items-center">
          {l.sheet === 'error' ? <button onClick={onRetrySheet} title={`ส่งชีตไม่สำเร็จ: ${l.sheetErr} · กดเพื่อส่งใหม่`}><RotateCcw size={15} className="text-[var(--danger)]" /></button>
            : l.sheet === 'ok' ? <span title="ลงชีตแล้ว"><FileSpreadsheet size={15} className="text-emerald-600" /></span>
            : l.sheet === 'wait' && !dead ? <span title="รอส่งลงชีต"><FileSpreadsheet size={15} className="text-[var(--ink-3)] opacity-50" /></span> : null}
        </span>
        {!dead && <button onClick={() => onQty(0)} aria-label="ยกเลิกรายการนี้" className="grid h-10 w-10 place-items-center rounded-xl text-[var(--ink-3)] hover:bg-red-500/10 hover:text-[var(--danger)]"><Trash2 size={17} /></button>}
      </div>
    </motion.li>
  );
}

function Hero({ l, stock }: { l: Line; stock: number }) {
  const OUT = l.mode === 'out';
  const unit = OUT ? unitPrice(l.item, l.ch) : costOf(l.item);
  const sales = unit * l.qty, fee = OUT ? (sales * (l.ch.fee ?? 0)) / 100 : 0, profit = sales - fee - costOf(l.item) * l.qty;
  return (
    <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.22, ease }}
      className="overflow-hidden rounded-3xl bg-[var(--surface)] ring-1 ring-inset ring-[var(--line)]">
      <div className="grid place-items-center bg-white p-4"><Thumb item={l.item} size={150} className="!rounded-2xl !ring-0" /></div>
      <div className="space-y-3 p-4">
        <div>
          <p className="line-clamp-2 text-lg font-bold leading-snug text-[var(--ink)]">{l.item.name}</p>
          <p className="num text-xs text-[var(--ink-3)]">{l.item.sku || l.item.barcode} · {l.item.brand}</p>
        </div>
        <div className="flex items-end justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-[var(--ink-3)]">{OUT ? `ราคา ${l.ch.name}` : 'ทุน/ชิ้น'}</p>
            <p className="num text-3xl font-black text-[var(--ink)]">{baht(unit, unit % 1 ? 2 : 0)}</p>
          </div>
          <p className="num text-right text-sm text-[var(--ink-3)]">× <b className="text-2xl text-[var(--ink)]">{l.qty}</b></p>
        </div>
        <dl className="grid grid-cols-2 gap-1.5 text-sm">
          {OUT && <><dt className="text-[var(--ink-3)]">ค่าธรรมเนียม {l.ch.fee}%</dt><dd className="num text-right font-semibold">−{baht(Math.round(fee))}</dd>
            <dt className="text-[var(--ink-3)]">กำไร</dt><dd className={`num text-right font-bold ${profit < 0 ? 'text-[var(--danger)]' : 'text-emerald-600'}`}>{baht(Math.round(profit))}</dd></>}
          <dt className="text-[var(--ink-3)]">คงเหลือสาขา {l.branchName}</dt><dd className={`num text-right text-base font-black ${stock <= 0 ? 'text-[var(--danger)]' : 'text-[var(--ink)]'}`}>{num(stock)}</dd>
        </dl>
      </div>
    </motion.div>
  );
}

function SheetSettings({ urls, onClose, onSaved }: { urls: { out: string; in: string }; onClose: () => void; onSaved: (v: { out: string; in: string }) => void }) {
  const [v, setV] = useState(urls);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const save = async () => {
    setBusy(true); setMsg('');
    try {
      for (const [k, label] of [['out', 'เบิกออก'], ['in', 'รับเข้า']] as const) {
        if (!v[k].trim()) continue;
        if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(v[k].trim())) throw new Error(`ลิงก์${label}ต้องขึ้นต้น https://script.google.com และลงท้าย /exec`);
        const r = await postSheet(v[k].trim(), { act: 'ping' });
        if (!r.ok) throw new Error(`${label}: ${r.error}`);
      }
      await saveSheetUrls(v);
      onSaved(v);
    } catch (e) { setMsg(e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ'); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title="เชื่อมหน้ายิงกับ Google Sheet" subtitle="ยิงในเว็บแล้วบันทึกลงไฟล์เบิกออก / รับเข้าให้ด้วย" icon={<FileSpreadsheet size={20} />} size="md"
      footer={<><Button variant="tertiary" onClick={onClose}>ปิด</Button><Button onClick={save} loading={busy}>ทดสอบแล้วบันทึก</Button></>}>
      <ol className="mb-4 list-decimal space-y-1 pl-5 text-sm text-[var(--ink-2)]">
        <li>เปิดไฟล์ 2-เบิกออก → ส่วนขยาย → Apps Script (โค้ดเวอร์ชันล่าสุด)</li>
        <li>กด <b>ทำให้ใช้งานได้ → การทำให้ใช้งานได้รายการใหม่</b> → เลือกประเภท <b>เว็บแอป</b></li>
        <li>เรียกใช้ในฐานะ <b>ฉัน</b> · ผู้ที่มีสิทธิ์เข้าถึง <b>ทุกคน</b> → ทำให้ใช้งานได้ → คัดลอก URL มาวางด้านล่าง</li>
        <li>ทำแบบเดียวกันกับไฟล์ 3-รับเข้า</li>
      </ol>
      {(['out', 'in'] as const).map((k) => (
        <label key={k} className="mb-3 block">
          <span className="mb-1 block text-sm font-semibold text-[var(--ink-2)]">ลิงก์เว็บแอป ไฟล์{k === 'out' ? 'เบิกออก' : 'รับเข้า'}</span>
          <input value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} placeholder="https://script.google.com/macros/s/…/exec" className="input-field" />
        </label>
      ))}
      {msg && <p className="flex items-center gap-2 rounded-xl bg-red-500/10 p-2.5 text-sm text-[var(--danger)]"><X size={15} />{msg}</p>}
    </Modal>
  );
}

/**
 * The quantity of a scanned line: type a number (e.g. 120 for a big delivery) instead of tapping + many times.
 * Tap the number to select it, type, Enter (or tap away) to save; Esc undoes. Enter returns to the scan box. 0 cancels the line.
 */
function QtyInput({ value, onCommit, onDone }: { value: number; onCommit: (q: number) => void; onDone: () => void }) {
  const [text, setText] = useState(String(value));
  const [focus, setFocus] = useState(false);
  useEffect(() => { if (!focus) setText(String(value)); }, [value, focus]);
  const commit = () => {
    const n = Math.floor(Number(text.replace(/,/g, '')));
    if (!text.trim() || !Number.isFinite(n) || n < 0 || n > 99999) { setText(String(value)); return; }
    if (n !== value) onCommit(n);
  };
  return (
    <input value={text} inputMode="numeric" pattern="[0-9]*" aria-label="จำนวน" title="แตะเพื่อพิมพ์จำนวน (0 = ยกเลิกรายการ)"
      onFocus={(e) => { setFocus(true); e.currentTarget.select(); }} onChange={(e) => setText(e.target.value.replace(/[^\d]/g, '').slice(0, 5))}
      onBlur={() => { setFocus(false); commit(); }}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); (e.target as HTMLInputElement).blur(); onDone(); } if (e.key === 'Escape') { setText(String(value)); (e.target as HTMLInputElement).blur(); onDone(); } }}
      className="num h-10 w-14 rounded-lg border-0 bg-transparent p-0 text-center text-lg font-black text-[var(--ink)] [box-shadow:none!important] focus:bg-[var(--surface)] focus:ring-2 focus:ring-[var(--brand)]" />
  );
}
