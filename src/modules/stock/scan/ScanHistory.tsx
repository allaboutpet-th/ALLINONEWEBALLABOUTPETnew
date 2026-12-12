import { createPortal } from 'react-dom';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Download, History, Loader2, RefreshCw, Search, Undo2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Thumb, baht, num, useStock } from '../parts';
import { IN_CHANNELS, OUT_CHANNELS, channelsFor, countersFor, type Channel } from './channels';
import type { SyncState } from './sheetSync';
import { parseReason } from './reason';
import { HistoryReport } from './HistoryReport';
import { RETURN_IN, RETURN_OUT, applyParts, cancelMove, changeChannel, loadSheetUrls, postSheet, type Mode } from './scanDb';

interface Move { id: string; created_at: string; created_by: string | null; product_id: string; quantity: number; unit_price: number | null; total_amount: number | null; reason: string | null; withdraw_type: string | null }

const PAGE = 100;

const when = (d: string) => new Date(d).toLocaleString('th-TH', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/**
 * Scan history of one branch (newest first), like the history under the sheet's scan box:
 * web scans, sheet-era rows brought in with "นำเข้าประวัติ", and other withdrawals/receipts.
 */
export function ScanHistory({ mode, branch, refresh, sync, onCheck }: {
  mode: Mode; branch: string; refresh: number;
  /** Last check of the scan sheets for rows cancelled there. */
  sync?: SyncState | null; onCheck?: () => void;
}) {
  const { items, branchName, branchList, demo, canEdit, mutate, userName } = useStock();
  const [reporting, setReporting] = useState(false);
  const [undoing, setUndoing] = useState('');
  const [chaning, setChaning] = useState('');
  /** Pick the right channel for a saved scan: the row, its bill and the scan sheet row all follow. */
  const recat = async (m: Move, name: string) => {
    const ch = chans.find((x) => x.name === name), i = byId.get(m.product_id);
    if (!ch || parseReason(m.reason).ch === name) return;
    setChaning(m.id); setErr('');
    try {
      const r = await changeChannel(m.id, i, ch, mode);
      if (!r) throw new Error('แก้รายการนี้ไม่ได้ (ยกเลิกแล้ว หรือไม่ใช่รายการที่ยิง)');
      const p = parseReason(m.reason), tag = (m.reason ?? '').match(/#(\d+)/), url = (await loadSheetUrls())[mode].trim();
      if (url && i && tag && !p.file) postSheet(url, { act: 'set', ts: Number(tag[1]) * 1000, counter: Math.max(0, countersFor(branchName(branch)).indexOf(p.counter)) + 1, branch: branchName(branch), ch: ch.name, lot: p.lot, sku: i.sku || i.barcode, qty: m.quantity, user: userName }).catch((e) => setErr(`แก้ในเว็บแล้ว แต่ชีตไม่รับ: ${e.message}`));
      setRows((all) => all.map((x) => (x.id === m.id ? { ...x, reason: r.reason, withdraw_type: ch.wt ?? null, unit_price: r.unit, total_amount: r.unit * m.quantity } : x)));
    } catch (e) { setErr(e instanceof Error ? e.message : 'เปลี่ยนช่องทางไม่สำเร็จ'); } finally { setChaning(''); }
  };
  /** Cancel one scan from the history: stock back to its lot, row struck through, and the scan sheet told too. */
  const undo = async (m: Move) => {
    const i = byId.get(m.product_id);
    if (!window.confirm(`ยกเลิกรายการนี้? ${i?.name ?? ''} ${mode === 'out' ? '−' : '+'}${m.quantity}\nสต๊อกจะ${mode === 'out' ? 'คืนกลับ' : 'ถูกหักออก'} ${m.quantity} ชิ้น`)) return;
    setUndoing(m.id);
    try {
      const who = userName.replace(/^เว็บ:/, '');
      const c = await cancelMove(m.id, who);
      if (c?.lotId) mutate((it) => applyParts(it, c.productId, c.mode, [{ lotId: c.lotId!, take: c.qty }], -1));
      const tag = (m.reason ?? '').match(/#(\d+)/);
      const url = (await loadSheetUrls())[mode].trim();
      if (url && i) postSheet(url, { act: 'cancel', ts: tag ? Number(tag[1]) * 1000 : +new Date(m.created_at), branch: branchList.find((b) => b.id === branch)?.name ?? '', sku: i.sku || i.barcode, user: userName }).catch(() => {});
      await load(0);
    } catch (e) { setErr(e instanceof Error ? e.message : 'ยกเลิกไม่สำเร็จ'); } finally { setUndoing(''); }
  };
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const [rows, setRows] = useState<Move[]>([]);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [chF, setChF] = useState('');
  const [billF, setBillF] = useState<'' | 'paid' | 'unpaid' | 'bill'>('');
  /** Partner bill state of each scan (Buddy / Nikke sales): true = billed. */
  const [bills, setBills] = useState<Record<string, boolean>>({});
  const [names, setNames] = useState<Record<string, string>>({});
  const chans = mode === 'out' ? OUT_CHANNELS : IN_CHANNELS;

  const load = useCallback(async (from: number) => {
    if (demo || !branch) { setRows([]); setMore(false); return; }
    setBusy(true); setErr('');
    let query = supabase.from('stock_movements')
      .select('id, created_at, created_by, product_id, quantity, unit_price, total_amount, reason, withdraw_type')
      .eq('branch_id', branch)
      // scans of this type, plus the rows that put stock back when one was cancelled
      .or(mode === 'out' ? `movement_type.eq.withdraw,and(movement_type.eq.adjust,reason.like.${RETURN_OUT}*)` : `movement_type.eq.receive,and(movement_type.eq.adjust,reason.like.${RETURN_IN}*)`)
      .order('created_at', { ascending: false }).range(from, from + PAGE - 1);
    if (chF) query = query.like('reason', `%· ${chF} ·%`);
    const { data, error } = await query;
    setBusy(false);
    if (error) { setErr(error.message); return; }
    const got = (data ?? []) as Move[];
    setRows((r) => (from === 0 ? got : [...r, ...got]));
    if (mode === 'out' && got.length) {
      const ids = got.map((m) => m.id), found: Record<string, boolean> = {};
      for (let k = 0; k < ids.length; k += 100) {
        const { data: bs } = await supabase.from('partner_bills').select('stock_movement_id, bill_status, is_billed').in('stock_movement_id', ids.slice(k, k + 100));
        for (const b of (bs ?? []) as { stock_movement_id: string; bill_status: string; is_billed: boolean }[]) found[b.stock_movement_id] = b.bill_status === 'paid' || b.is_billed;
      }
      setBills((o) => (from === 0 ? found : { ...o, ...found }));
    }
    // Who scanned: the account that saved the row (nickname, else full name).
    const ids = [...new Set(got.map((m) => m.created_by).filter((x): x is string => !!x))];
    if (ids.length) {
      const { data: ps } = await supabase.from('profiles').select('id, full_name, nickname').in('id', ids);
      setNames((o) => ({ ...o, ...Object.fromEntries(((ps ?? []) as { id: string; full_name: string | null; nickname: string | null }[]).map((p) => [p.id, p.nickname || p.full_name || ''])) }));
    }
    setMore(got.length === PAGE);
  }, [branch, mode, demo, chF]);

  // Reload when the counter's type/branch changes, or a scan was saved (small delay so the save lands first).
  useEffect(() => { const t = window.setTimeout(() => load(0), refresh ? 1500 : 0); return () => window.clearTimeout(t); }, [load, refresh]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    const byBill = billF ? rows.filter((m) => (billF === 'bill' ? m.id in bills : billF === 'paid' ? bills[m.id] === true : bills[m.id] === false)) : rows;
    if (!t) return byBill;
    return byBill.filter((m) => { const i = byId.get(m.product_id); return `${i?.name ?? ''} ${i?.sku ?? ''} ${i?.barcode ?? ''} ${m.reason ?? ''}`.toLowerCase().includes(t); });
  }, [rows, q, byId, billF, bills]);

  return (
    <section className="mt-4 overflow-hidden rounded-2xl bg-[var(--surface)] ring-1 ring-inset ring-[var(--line)]">
      <header className="flex flex-wrap items-center gap-2 border-b border-[var(--line)] px-4 py-2.5">
        <History size={17} className="text-[var(--ink-3)]" />
        <p className="text-sm font-bold text-[var(--ink)]">ประวัติการ{mode === 'out' ? 'เบิกออก' : 'รับเข้า'} · {branchName(branch)} <span className="font-normal text-[var(--ink-3)]">(ล่าสุดอยู่บน)</span></p>
        <label className="ml-auto flex h-9 min-w-0 flex-1 basis-48 items-center gap-2 rounded-lg bg-[var(--bg)] px-2.5 sm:max-w-xs">
          <Search size={15} className="shrink-0 text-[var(--ink-3)]" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นในที่โหลดมา: ชื่อ / SKU / ช่องทาง" className="min-w-0 flex-1 !border-0 bg-transparent p-0 text-sm [box-shadow:none!important] focus:ring-0" />
        </label>
        {!demo && <button onClick={() => setReporting((v) => !v)} aria-label="ดาวน์โหลดรายงาน" title="ดาวน์โหลดรายงาน (เลือกวัน/เดือน)" className={`grid h-9 w-9 place-items-center rounded-lg hover:bg-[var(--bg)] ${reporting ? 'text-[var(--brand)]' : 'text-[var(--ink-3)] hover:text-[var(--ink)]'}`}><Download size={16} /></button>}
        <button onClick={() => { onCheck?.(); load(0); }} aria-label="โหลดใหม่และเช็กการยกเลิกในชีต" className="grid h-9 w-9 place-items-center rounded-lg text-[var(--ink-3)] hover:bg-[var(--bg)] hover:text-[var(--ink)]">
          {busy ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
        </button>
      </header>
      {reporting && !demo && <HistoryReport mode={mode} branch={branch} onClose={() => setReporting(false)} />}
      {!demo && (
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--line)] px-4 py-2">
          <select value={chF} onChange={(e) => setChF(e.target.value)} aria-label="ช่องทาง" className="h-9 rounded-lg border-0 bg-[var(--bg)] text-sm font-semibold ring-1 ring-inset ring-[var(--line)]">
            <option value="">ทุกช่องทาง</option>{channelsFor(chans, branchName(branch)).map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
          </select>
          {mode === 'out' && (
            <div className="inline-flex rounded-lg bg-[var(--bg)] p-0.5 ring-1 ring-inset ring-[var(--line)]" role="radiogroup" aria-label="สถานะบิล">
              {([['', 'ทั้งหมด'], ['bill', 'ขายรอวางบิล'], ['unpaid', 'รอวางบิล'], ['paid', 'วางบิลแล้ว']] as const).map(([k, l]) => (
                <button key={k} role="radio" aria-checked={billF === k} onClick={() => setBillF(k)} className={`min-h-[32px] rounded-md px-2.5 text-xs font-bold ${billF === k ? 'bg-[var(--surface)] text-[var(--ink)] shadow-sm' : 'text-[var(--ink-3)]'}`}>{l}</button>
              ))}
            </div>
          )}
        </div>
      )}
      {sync && (() => {
        const st = sync.status[mode], sc = sync.scans?.[mode];
        const t = (x: number) => new Date(x).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
        const line = 'border-b border-[var(--line)] px-4 py-1.5 text-xs';
        if (sync.checking) return <p className={`${line} flex items-center gap-1.5 text-[var(--ink-3)]`}><Loader2 size={12} className="animate-spin" />กำลังซิงก์กับชีต…{sync.at ? ` (ครั้งก่อน ${t(sync.at)})` : ''}</p>;
        if (sync.error) return <p className={`${line} bg-red-500/5 font-semibold text-[var(--danger)]`}>ซิงก์ชีตไม่สำเร็จ: {sync.error}</p>;
        if (sync.waiting) return <p className={`${line} text-[var(--ink-3)]`}>อีกเครื่องกำลังซิงก์กับชีตอยู่ ({t(sync.at)}) · ข้อมูลจะขึ้นเองเมื่อเสร็จ</p>;
        if (!st && !sc) return <p className={`${line} text-[var(--ink-3)]`}>ยังไม่ได้เชื่อมชีต{mode === 'out' ? 'เบิกออก' : 'รับเข้า'} · กดยกเลิกที่แถวในเว็บได้</p>;
        const bad = [st && !st.ok && `ยกเลิก: ${st.msg}`, sc && !sc.ok && `ยิงในชีต: ${sc.msg}`, sync.pushError && `ส่งยอด: ${sync.pushError}`].filter(Boolean);
        const parts = [
          `ซิงก์ชีตล่าสุด ${t(sync.at)}`,
          st?.ok && (st.matched ? `ยกเลิกตามชีต ${num(st.matched)}` : `ชีตมีแถวยกเลิก ${num(st.rows ?? 0)} (14 วัน)`),
          st?.ok && st.missed ? `หาในเว็บไม่เจอ ${num(st.missed)}` : '',
          sc?.ok && (sc.applied ? `ดึงรายการที่ยิงในชีต ${num(sc.applied)}` : 'ไม่มีรายการใหม่จากชีต'),
          sync.push && `ส่งยอดลงไฟล์สต๊อก ${t(sync.push.at)}${sync.push.skipped ? ' (ไม่มีอะไรเปลี่ยน)' : ''}`,
        ].filter(Boolean);
        return <>
          <p className={`${line} text-[var(--ink-3)]`}>{parts.join(' · ')}</p>
          {bad.length > 0 && <p className={`${line} bg-red-500/5 font-semibold text-[var(--danger)]`}>{bad.join(' · ')}</p>}
        </>;
      })()}
      {err && <p className="px-4 py-3 text-sm text-[var(--danger)]">{err}</p>}
      {!err && !busy && rows.length === 0 && <p className="px-4 py-8 text-center text-sm text-[var(--ink-3)]">{demo ? 'โหมดตัวอย่างไม่มีประวัติ' : 'ยังไม่มีประวัติ'}</p>}
      <ul className="divide-y divide-[var(--line)]">
        {shown.map((m) => {
          const i = byId.get(m.product_id), p = parseReason(m.reason), c = chans.find((x) => x.name === p.ch), off = p.cancelled > 0;
          if (p.back) return (
            <li key={m.id} className="flex items-center gap-3 bg-emerald-500/5 px-4 py-2.5">
              {i ? <Thumb item={i} size={40} className="!rounded-xl" /> : <span className="h-10 w-10 shrink-0 rounded-xl bg-[var(--bg)]" />}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-[var(--ink)]">{i?.name ?? 'สินค้าที่ถูกลบแล้ว'}</p>
                <p className="num flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[var(--ink-3)]">
                  <span>{when(m.created_at)}</span>
                  <span>· {i?.sku || i?.barcode || '-'}</span>
                  <span className="rounded bg-emerald-500/15 px-1.5 py-px text-[11px] font-bold text-emerald-700 dark:text-emerald-300">{mode === 'out' ? 'คืนสต๊อกจากยกเลิก' : 'หักสต๊อกจากยกเลิก'}</span>
                  {p.ch && <span>· {p.ch}</span>}
                  {(p.backBy || (m.created_by && names[m.created_by])) && <span>· โดย <b className="font-semibold text-[var(--ink-2)]">{p.backBy || names[m.created_by!]}</b></span>}
                </p>
              </div>
              <p className={`num shrink-0 text-base font-bold ${mode === 'out' ? 'text-emerald-600' : 'text-[var(--danger)]'}`}>{mode === 'out' ? '+' : '−'}{num(m.quantity)}</p>
            </li>
          );
          const qty = off ? p.cancelled : m.quantity, amount = off ? Number(m.unit_price ?? 0) * qty : Number(m.total_amount ?? 0);
          return (
            <li key={m.id} className={`flex items-center gap-3 px-4 py-2.5 ${off ? 'bg-[var(--bg)]/60 opacity-60' : ''}`}>
              {i ? <Thumb item={i} size={40} className="!rounded-xl" /> : <span className="h-10 w-10 shrink-0 rounded-xl bg-[var(--bg)]" />}
              <div className="min-w-0 flex-1">
                <p className={`truncate text-sm font-semibold text-[var(--ink)] ${off ? 'line-through' : ''}`}>{i?.name ?? 'สินค้าที่ถูกลบแล้ว'}</p>
                <p className="num flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[var(--ink-3)]">
                  <span>{when(m.created_at)}</span>
                  <span>· {i?.sku || i?.barcode || '-'}</span>
                  {p.ch && (canEdit && !off && !demo && p.scan && m.quantity > 0
                    ? <ChannelPicker current={p.ch} list={channelsFor(chans, branchName(branch)).concat(c && !channelsFor(chans, branchName(branch)).some((x) => x.name === p.ch) ? [c] : [])} busy={chaning === m.id} disabled={!!chaning} onPick={(n) => recat(m, n)} />
                    : <span className="rounded px-1.5 py-px text-[11px] font-bold" style={c ? { background: c.bg, color: c.fg } : undefined}>{p.ch}</span>)}
                  {p.lot && <span>· ล็อต{p.lot}</span>}
                  {(p.who || (m.created_by && names[m.created_by])) && <span>· ยิงโดย <b className="font-semibold text-[var(--ink-2)]">{p.who || names[m.created_by!]}</b></span>}
                  {p.counter && <span>· {p.counter}</span>}
                  {m.id in bills && !off && <span className={`rounded px-1.5 py-px text-[11px] font-bold ${bills[m.id] ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-amber-400/25 text-amber-800 dark:text-amber-200'}`}>{bills[m.id] ? 'วางบิลแล้ว' : 'รอวางบิล'}</span>}
                  {p.viaSheet && <span className="rounded bg-emerald-500/10 px-1.5 py-px text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">ยิงในชีต</span>}
                  {off && <span className="rounded bg-red-500/10 px-1.5 py-px text-[11px] font-bold text-[var(--danger)] [text-decoration:none]">ยกเลิกแล้ว{p.cancelledBy ? ` โดย ${p.cancelledBy}` : ''}</span>}
                  {p.file && <span className="rounded bg-sky-500/10 px-1.5 py-px text-[11px] font-semibold text-sky-700 dark:text-sky-300" title={p.file}>นำเข้า</span>}
                  {!p.scan && !p.file && m.reason && <span className="truncate">· {m.reason}</span>}
                </p>
              </div>
              {canEdit && !off && !demo && m.quantity > 0 && (
                <button onClick={() => undo(m)} disabled={!!undoing} title="ยกเลิกรายการนี้ (คืนสต๊อก)" aria-label={`ยกเลิก ${i?.name ?? ''}`}
                  className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-[var(--ink-3)] hover:bg-red-500/10 hover:text-[var(--danger)] disabled:opacity-50">
                  {undoing === m.id ? <Loader2 size={14} className="animate-spin" /> : <Undo2 size={14} />}<span className="hidden sm:inline">ยกเลิก</span>
                </button>
              )}
              <div className="shrink-0 text-right">
                <p className={`num text-base font-bold text-[var(--ink)] ${off ? 'line-through' : ''}`}>{mode === 'out' ? '−' : '+'}{num(qty)}</p>
                {mode === 'out' && !!amount && <p className={`num text-xs text-[var(--ink-3)] ${off ? 'line-through' : ''}`}>{baht(amount)}</p>}
              </div>
            </li>
          );
        })}
      </ul>
      {more && (
        <button onClick={() => load(rows.length)} disabled={busy} className="flex min-h-[44px] w-full items-center justify-center gap-2 border-t border-[var(--line)] text-sm font-semibold text-[var(--brand-600)] hover:bg-[var(--bg)]">
          {busy && <Loader2 size={15} className="animate-spin" />}โหลดเพิ่มอีก {PAGE} รายการ
        </button>
      )}
    </section>
  );
}

/** The channel badge of a saved scan; tap it to open a panel of colour chips and pick the right channel. */
function ChannelPicker({ current, list, busy, disabled, onPick }: { current: string; list: Channel[]; busy: boolean; disabled: boolean; onPick: (name: string) => void }) {
  const [at, setAt] = useState<{ x: number; y: number; up: boolean } | null>(null);
  const cur = list.find((x) => x.name === current);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!at) return;
    const off = () => setAt(null), onScroll = (e: Event) => { if (!(e.target instanceof Node && panel.current?.contains(e.target))) off(); }, key = (e: KeyboardEvent) => e.key === 'Escape' && off();
    window.addEventListener('scroll', onScroll, true); window.addEventListener('resize', off); window.addEventListener('keydown', key);
    return () => { window.removeEventListener('scroll', onScroll, true); window.removeEventListener('resize', off); window.removeEventListener('keydown', key); };
  }, [at]);
  const open = (e: React.MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), up = window.innerHeight - r.bottom < 340 && r.top > 340;
    setAt({ x: Math.max(8, Math.min(r.left, window.innerWidth - 276)), y: up ? r.top - 6 : r.bottom + 6, up });
  };
  return (
    <>
      <button type="button" disabled={disabled} onClick={open} title="แตะเพื่อเปลี่ยนช่องทาง (ไม่ต้องยกเลิก)" aria-label={`ช่องทาง ${current} แตะเพื่อเปลี่ยน`}
        className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-px text-[11px] font-bold shadow-sm ring-1 ring-black/10 transition hover:brightness-110 active:scale-95 disabled:opacity-60" style={cur ? { background: cur.bg, color: cur.fg } : undefined}>
        {busy ? <Loader2 size={11} className="animate-spin" /> : null}{current}<ChevronDown size={12} className="opacity-80" />
      </button>
      {at && createPortal(
        <>
          <div className="fixed inset-0 z-[70]" onClick={() => setAt(null)} />
          <div ref={panel} role="listbox" aria-label="เลือกช่องทาง" className="fixed z-[71] w-[268px] max-w-[calc(100vw-16px)] animate-[pop_.14s_ease-out] rounded-2xl bg-[var(--surface)] p-2.5 shadow-2xl ring-1 ring-[var(--line)]"
            style={{ left: at.x, top: at.up ? undefined : at.y, bottom: at.up ? window.innerHeight - at.y : undefined }}>
            <p className="mb-2 px-1 text-xs font-bold text-[var(--ink-3)]">เปลี่ยนช่องทางเป็น</p>
            <div className="grid max-h-[300px] grid-cols-2 gap-1.5 overflow-y-auto">
              {list.map((x) => {
                const on = x.name === current;
                return (
                  <button key={x.name} type="button" role="option" aria-selected={on} onClick={() => { setAt(null); onPick(x.name); }}
                    className={`flex min-h-[38px] items-center gap-1 rounded-xl px-2.5 py-1.5 text-left text-[12px] font-bold leading-tight shadow-sm transition hover:-translate-y-px hover:shadow-md active:scale-95 ${on ? 'ring-2 ring-[var(--ink)] ring-offset-1 ring-offset-[var(--surface)]' : 'ring-1 ring-black/10'}`} style={{ background: x.bg, color: x.fg }}>
                    <span className="min-w-0 flex-1 break-words">{x.name}</span>{on && <Check size={14} className="shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        </>,
        document.body,
      )}
    </>
  );
}
