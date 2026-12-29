import { useMemo, useRef, useState } from 'react';
import { Check, FileUp, Loader2, Search, Trash2, TriangleAlert, X } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { num } from '../parts';
import type { SItem } from '../data';
import { usePickEnv } from './env';
import { parsePickPdf, PLATFORM_LABEL, type Platform } from './parse';
import { refsOf } from './model';
import { OUT_CHANNELS, type Channel } from '../scan/channels';
import { take, unitPrice } from '../scan/scanDb';

/**
 * เบิกออกตาม PDF: a day's pick-list PDFs become stock withdrawals (recorded on the day chosen for each file).
 * Every row is checked first: the product is matched by SKU, can be swapped for another one, the quantity edited, or the row skipped.
 * Order numbers and the file name go into the movement's reason, so the same order is flagged if it is withdrawn twice.
 */
interface Row { id: string; sku: string; name: string; variation: string; qty: number; orders: string[]; item: string; skip: boolean; dup: string[] }
interface FileSet { grp: 'all' | 'bd'; name: string; platform: Platform; date: string; channel: string; branch: string; rows: Row[]; notices: string[]; sameFile: boolean }
const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, '');
const CH_OF: Record<Platform, string> = { shopee: 'Shopee', lazada: 'Lazada', tiktok: 'Tiktok', unknown: '' };
const bkk = (d = new Date()) => new Date(d.getTime() + 7 * 3600e3).toISOString().slice(0, 10);
const yesterday = () => bkk(new Date(Date.now() - 86400e3));
let seq = 0;
/** The channel follows the file name: "ส่งด่วน … food" / "ส่งด่วน … spx" are the express channels, every other file is its marketplace. */
const isBd = (file: string) => /(^|[\s_-])bd([\s_.\d-]|$)/i.test(file);
const channelFor = (file: string, platform: Platform) => {
  if (/ส่งด่วน/.test(file)) { if (/food/i.test(file)) return 'ส่งด่วน_FOOD'; if (/spx/i.test(file)) return 'ส่งด่วน_SPX'; }
  return CH_OF[platform];
};

/** pick a product from the stock list by typing part of its name / SKU */
function ProductPick({ items, value, onPick }: { items: SItem[]; value: string; onPick: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const cur = items.find((i) => i.id === value);
  const hits = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (t ? items.filter((i) => `${i.name} ${i.sku} ${i.barcode} ${i.brand}`.toLowerCase().includes(t)) : items).slice(0, 40);
  }, [items, q]);
  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} className={`w-full rounded-lg px-2 py-1.5 text-left text-sm ring-1 ring-inset ${cur ? 'bg-[var(--bg)] ring-[var(--line)]' : 'bg-red-500/10 font-semibold text-red-700 ring-red-400/50'}`}>
        {cur ? <><span className="block truncate font-semibold text-[var(--ink)]">{cur.name}</span><span className="num text-xs text-[var(--ink-3)]">{cur.sku || cur.barcode || '—'}</span></> : 'ยังไม่ได้เลือกสินค้า — แตะเพื่อเลือก'}
      </button>
      {open && (
        <div className="absolute left-0 right-0 z-30 mt-1 rounded-xl bg-[var(--surface)] p-2 shadow-xl ring-1 ring-[var(--line)]">
          <label className="flex h-9 items-center gap-2 rounded-lg bg-[var(--bg)] px-2"><Search size={14} className="text-[var(--ink-3)]" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="พิมพ์ชื่อ / SKU / ยี่ห้อ" className="min-w-0 flex-1 !border-0 bg-transparent p-0 text-sm [box-shadow:none!important]" /></label>
          <ul className="mt-1 max-h-60 overflow-auto">
            {hits.map((i) => (
              <li key={i.id}><button type="button" onClick={() => { onPick(i.id); setOpen(false); setQ(''); }} className="w-full rounded-lg px-2 py-1.5 text-left text-sm hover:bg-[var(--bg)]">
                <span className="block truncate font-semibold text-[var(--ink)]">{i.name}</span><span className="num text-xs text-[var(--ink-3)]">{i.sku || i.barcode || '—'}{i.brand ? ` · ${i.brand}` : ''}</span></button></li>
            ))}
            {!hits.length && <li className="px-2 py-3 text-center text-sm text-[var(--ink-3)]">ไม่พบสินค้า</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

export function PdfWithdraw({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { items, branchList, branch, userName } = usePickEnv();
  const { user } = useAuth();
  const [sets, setSets] = useState<FileSet[]>([]);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState('');
  const [err, setErr] = useState('');
  const [result, setResult] = useState<string[] | null>(null);
  const [done, setDone] = useState<string[]>([]);
  const seen = useRef(new Set<string>());
  const by = userName.replace(/^เว็บ:/, '');
  const [bulkDate, setBulkDate] = useState('');
  const buddy = branchList.find((b) => /บัดดี้|buddy/i.test(b.name))?.id;
  // a file named "… bd …" is Buddy's: its stock comes off the Buddy location, the others off the branch chosen on the page
  const branchFor = (file: string) => (isBd(file) && buddy ? buddy : branch ?? branchList[0]?.id ?? '');

  const match = (sku: string): string => {
    const m = norm(sku);
    return m ? items.find((i) => [i.sku, i.barcode].some((x) => x && norm(x) === m))?.id ?? '' : '';
  };

  const readFiles = async (files: File[]) => {
    setReading(true); setErr('');
    const out: FileSet[] = [];
    for (const f of files) {
      if (!/\.pdf$/i.test(f.name)) { setErr(`${f.name} ไม่ใช่ไฟล์ PDF`); continue; }
      const sig = `${f.name}|${f.size}|${f.lastModified}`;
      if (seen.current.has(sig)) continue;
      try {
        const r = await parsePickPdf(f);
        seen.current.add(sig);
        const merged = new Map<string, Row>();
        for (const l of r.lines) {
          const k = `${norm(l.sku) || norm(l.name)}|${norm(l.name)}|${norm(l.variation)}`;
          const cur = merged.get(k) ?? { id: `r${++seq}`, sku: l.sku, name: l.name, variation: l.variation, qty: 0, orders: [], item: match(l.sku), skip: false, dup: [] };
          cur.qty += l.qty; cur.orders.push(...refsOf(l)); merged.set(k, cur);
        }
        const platform = r.lines[0]?.platform ?? 'unknown';
        // the same file name withdrawn before?
        const { count } = await supabase.from('stock_movements').select('id', { count: 'exact', head: true }).ilike('reason', `%[PDF ${f.name}]%`);
        out.push({ grp: isBd(f.name) ? 'bd' : 'all', name: f.name, platform, date: yesterday(), channel: channelFor(f.name, platform), branch: branchFor(f.name), rows: [...merged.values()], notices: r.notices, sameFile: !!count });
      } catch { setErr(`${f.name} อ่านไฟล์ไม่สำเร็จ`); }
    }
    // orders already withdrawn (by this tool): flagged per row
    for (const s of out) {
      const ids = [...new Set(s.rows.flatMap((r) => r.orders))];
      const found = new Set<string>();
      for (let i = 0; i < ids.length; i += 25) {
        const chunk = ids.slice(i, i + 25);
        const { data } = await supabase.from('stock_movements').select('reason').or(chunk.map((o) => `reason.ilike.%${o}%`).join(','));
        for (const m of (data ?? []) as { reason: string }[]) for (const o of chunk) if (m.reason.includes(o)) found.add(o);
      }
      for (const r of s.rows) r.dup = r.orders.filter((o) => found.has(o));
    }
    setSets((x) => [...x, ...out]);
    setReading(false);
  };

  const setRow = (si: number, ri: number, patch: Partial<Row>) => setSets((all) => all.map((s, i) => (i === si ? { ...s, rows: s.rows.map((r, j) => (j === ri ? { ...r, ...patch } : r)) } : s)));
  const setSet = (si: number, patch: Partial<FileSet>) => setSets((all) => all.map((s, i) => (i === si ? { ...s, ...patch } : s)));

  // the two companies are listed and confirmed apart: all (ออลอะเบาท์) and bd (บัดดี้)
  const stat = (g: 'all' | 'bd') => {
    const mine = sets.filter((x) => x.grp === g);
    const todo = mine.flatMap((x) => x.rows.filter((r) => !r.skip && r.qty > 0));
    return { files: mine.length, rows: todo.length, pieces: todo.reduce((t, r) => t + r.qty, 0), missing: todo.filter((r) => !r.item).length, noChannel: mine.filter((x) => !x.channel).length };
  };
  const GROUPS = [{ key: 'all' as const, label: 'ออลอะเบาท์ (all)' }, { key: 'bd' as const, label: 'บัดดี้ (bd)' }];

  const confirm = async (g: 'all' | 'bd') => {
    const st = stat(g);
    if (!user || st.missing || st.noChannel || !st.rows) return;
    if (!window.confirm(`เบิกออก ${GROUPS.find((x) => x.key === g)?.label} ${st.rows} รายการ รวม ${st.pieces} ชิ้น ตาม PDF ${st.files} ไฟล์?\nสต๊อกจะถูกหักทันที และบันทึกย้อนหลังตามวันที่ที่เลือก`)) return;
    setSaving('กำลังเบิกออก…'); setErr('');
    const log: string[] = [];
    try {
      for (const s of sets.filter((x) => x.grp === g)) {
        const ch = OUT_CHANNELS.find((c) => c.name === s.channel) as Channel;
        for (const r of s.rows) {
          if (r.skip || r.qty <= 0) continue;
          const item = items.find((i) => i.id === r.item);
          if (!item) continue;
          setSaving(`${s.name} · ${item.name.slice(0, 30)}`);
          const reason = `เบิกตาม PDF · ${ch.name} · [PDF ${s.name}] · ${by} · ออเดอร์ ${[...new Set(r.orders)].slice(0, 12).join(', ')}${r.orders.length > 12 ? '…' : ''}`;
          await take(item, s.branch, r.qty, { type: 'withdraw', wt: ch.wt, unit: unitPrice(item, ch), reason, at: `${s.date}T12:00:00+07:00` }, user.id);
        }
        log.push(`${s.name}: เบิกออก ${s.rows.filter((r) => !r.skip && r.qty > 0).length} รายการ ลงวันที่ ${s.date}`);
      }
      const left = sets.filter((x) => x.grp !== g);
      setDone((d) => [...d, ...log]); setSets(left); onDone();
      if (!left.length) setResult([...done, ...log]);
    } catch (e) {
      setErr(`หยุดกลางทาง: ${e instanceof Error ? e.message : String(e)} — รายการที่เบิกไปแล้วจะซ้ำถ้ากดยืนยันอีกครั้ง ตรวจประวัติการเบิกก่อน`);
    }
    setSaving('');
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[var(--bg)]">
      <div className="flex items-center gap-2 bg-[var(--brand)] px-4 py-3 text-white">
        <p className="text-base font-extrabold">เบิกออกตาม PDF</p>
        <button aria-label="ปิด" onClick={onClose} className="ml-auto grid h-9 w-9 place-items-center rounded-full hover:bg-white/15"><X size={20} /></button>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-auto p-3 sm:p-5">
        {result ? (
          <div className="mx-auto max-w-xl space-y-3 rounded-2xl bg-[var(--surface)] p-5 text-center ring-1 ring-[var(--line)]">
            <p className="grid place-items-center"><span className="grid h-14 w-14 place-items-center rounded-full bg-emerald-500/15 text-emerald-600"><Check size={30} /></span></p>
            <p className="text-lg font-extrabold text-[var(--ink)]">เบิกออกตาม PDF เรียบร้อย</p>
            {result.map((l) => <p key={l} className="text-sm text-[var(--ink-2)]">{l}</p>)}
            <button onClick={onClose} className="mt-2 h-11 rounded-xl bg-[var(--brand)] px-6 font-bold text-white">ปิด</button>
          </div>
        ) : (
          <>
            <label className="relative flex min-h-[52px] cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-[var(--brand)]/50 bg-[var(--brand-50)] px-4 py-3 text-base font-bold text-[var(--brand-600)]">
              {reading ? <Loader2 size={20} className="animate-spin" /> : <FileUp size={20} />}{reading ? 'กำลังอ่าน PDF…' : 'เลือกไฟล์ PDF (ได้หลายไฟล์)'}
              <input type="file" accept=".pdf,application/pdf" multiple disabled={reading} className="absolute inset-0 cursor-pointer opacity-0"
                onChange={(e) => { const f = Array.from(e.currentTarget.files ?? []); e.currentTarget.value = ''; void readFiles(f); }} />
            </label>
            {sets.length > 1 && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl bg-[var(--surface)] p-3 ring-1 ring-[var(--line)]">
                <span className="text-sm font-semibold text-[var(--ink-2)]">ตั้งวันที่เบิกให้ทุกไฟล์</span>
                <input type="date" value={bulkDate} max={bkk()} onChange={(e) => { setBulkDate(e.target.value); if (e.target.value) setSets((all) => all.map((x) => ({ ...x, date: e.target.value }))); }} className="h-9 rounded-lg bg-[var(--bg)] px-2 text-sm ring-1 ring-inset ring-[var(--line)]" />
                <span className="text-xs text-[var(--ink-3)]">ช่องทางและสาขาเดาจากชื่อไฟล์ (ส่งด่วน food/spx = ช่องส่งด่วน, bd = สต๊อกบัดดี้) แก้ได้ในแต่ละไฟล์</span>
              </div>
            )}
            {err && <p className="flex items-start gap-2 rounded-xl bg-red-500/10 px-3 py-2 text-sm font-semibold text-red-700"><TriangleAlert size={16} className="mt-0.5 shrink-0" />{err}</p>}

            {GROUPS.map((g) => ({ g, list: sets.map((s, si) => ({ s, si })).filter((x) => x.s.grp === g.key) })).filter((x) => x.list.length).map(({ g, list }) => (
              <div key={g.key} className="space-y-3">
                <p className="flex items-center gap-2 rounded-xl bg-[var(--brand)] px-3 py-2 text-base font-extrabold text-white">{g.label}<span className="ml-auto text-sm font-semibold text-white/85">{stat(g.key).files} ไฟล์ · {stat(g.key).rows} รายการ · {num(stat(g.key).pieces)} ชิ้น</span></p>
            {list.map(({ s, si }) => (
              <section key={s.name + si} className="rounded-2xl bg-[var(--surface)] ring-1 ring-[var(--line)]">
                <header className="flex flex-wrap items-center gap-2 border-b border-[var(--line)] p-3">
                  <p className="min-w-0 flex-1 truncate font-bold text-[var(--ink)]">{s.name} <span className="ml-1 rounded-full bg-[var(--bg)] px-2 py-0.5 text-xs font-semibold text-[var(--ink-3)]">{PLATFORM_LABEL[s.platform]}</span></p>
                  <label className="text-xs font-semibold text-[var(--ink-3)]">วันที่เบิก <input type="date" value={s.date} max={bkk()} onChange={(e) => setSet(si, { date: e.target.value })} className="ml-1 h-9 rounded-lg bg-[var(--bg)] px-2 text-sm text-[var(--ink)] ring-1 ring-inset ring-[var(--line)]" /></label>
                  <select value={s.channel} onChange={(e) => setSet(si, { channel: e.target.value })} aria-label="ช่องทาง" className="h-9 rounded-lg bg-[var(--bg)] px-2 text-sm ring-1 ring-inset ring-[var(--line)]">
                    <option value="">เลือกช่องทาง</option>{OUT_CHANNELS.filter((c) => c.wt && !c.bill).map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
                  </select>
                  <select value={s.branch} onChange={(e) => setSet(si, { branch: e.target.value })} aria-label="สาขา" className="h-9 rounded-lg bg-[var(--bg)] px-2 text-sm ring-1 ring-inset ring-[var(--line)]">
                    {branchList.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                  <button aria-label="เอาไฟล์นี้ออก" onClick={() => setSets((all) => all.filter((_, i) => i !== si))} className="grid h-9 w-9 place-items-center rounded-full text-[var(--ink-3)] hover:bg-[var(--bg)]"><Trash2 size={16} /></button>
                </header>
                {s.sameFile && <p className="mx-3 mt-3 rounded-lg bg-amber-500/15 px-3 py-2 text-sm font-semibold text-amber-900 dark:text-amber-100">⚠ ไฟล์ชื่อนี้เคยเบิกออกตาม PDF ไปแล้ว ตรวจให้แน่ใจก่อนยืนยัน ไม่งั้นจะเบิกซ้ำ</p>}
                {s.notices.length > 0 && <ul className="mx-3 mt-3 space-y-0.5 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-100">{s.notices.slice(0, 6).map((n, i) => <li key={i}>• {n}</li>)}</ul>}
                <div className="space-y-2 p-3">
                  {s.rows.map((r, ri) => (
                    <div key={r.id} className={`grid gap-2 rounded-xl p-2.5 ring-1 ring-inset sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_5.5rem_auto] sm:items-center ${r.skip ? 'opacity-40 ring-[var(--line)]' : !r.item ? 'bg-red-500/5 ring-red-400/40' : 'ring-[var(--line)]'}`}>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[var(--ink-3)]">ในใบ PDF</p>
                        <p className="break-words text-sm font-semibold text-[var(--ink)]">{r.name}{r.variation ? ` · ${r.variation}` : ''}</p>
                        <p className="num text-xs text-[var(--ink-3)]">SKU {r.sku || '—'} · {r.orders.length} ออเดอร์</p>
                        {r.dup.length > 0 && <p className="mt-0.5 text-xs font-bold text-red-600">⚠ ออเดอร์เคยเบิกแล้ว: {r.dup.slice(0, 3).join(', ')}{r.dup.length > 3 ? ` +${r.dup.length - 3}` : ''}</p>}
                      </div>
                      <div className="min-w-0"><p className="text-xs font-semibold text-[var(--ink-3)]">เบิกจากสินค้า (เปลี่ยนได้)</p><ProductPick items={items} value={r.item} onPick={(id) => setRow(si, ri, { item: id })} /></div>
                      <label className="text-xs font-semibold text-[var(--ink-3)]">จำนวน<input type="number" min={0} inputMode="numeric" value={r.qty} onChange={(e) => setRow(si, ri, { qty: Math.max(0, Math.round(Number(e.target.value) || 0)) })} className="num mt-0.5 h-9 w-full rounded-lg bg-[var(--bg)] px-2 text-center text-base font-bold text-[var(--ink)] ring-1 ring-inset ring-[var(--line)]" /></label>
                      <button onClick={() => setRow(si, ri, { skip: !r.skip })} className="h-9 rounded-lg px-3 text-xs font-bold text-[var(--ink-2)] ring-1 ring-inset ring-[var(--line)]">{r.skip ? 'เอากลับ' : 'ข้ามแถวนี้'}</button>
                    </div>
                  ))}
                </div>
              </section>
            ))}
              </div>
            ))}
            {done.length > 0 && <div className="rounded-xl bg-emerald-500/10 px-3 py-2 text-sm text-emerald-800 dark:text-emerald-200">{done.map((l) => <p key={l}>✓ {l}</p>)}</div>}
            {!sets.length && !reading && <p className="py-10 text-center text-sm text-[var(--ink-3)]">เลือกไฟล์ PDF ใบหยิบของวันที่ต้องการ ระบบจะอ่านรายการและให้ตรวจ/เปลี่ยนสินค้าก่อนเบิกออกจริง</p>}
          </>
        )}
      </div>
      {!result && sets.length > 0 && (
        <div className="space-y-2 border-t border-[var(--line)] bg-[var(--surface)] p-3">
          {GROUPS.filter((g) => stat(g.key).files).map((g) => {
            const st = stat(g.key);
            return (
              <div key={g.key} className="flex flex-wrap items-center gap-3">
                <p className="min-w-0 flex-1 text-sm text-[var(--ink-2)]"><b className="text-[var(--ink)]">{g.label}</b> · <b className="num text-[var(--ink)]">{st.rows}</b> รายการ · <b className="num text-[var(--ink)]">{num(st.pieces)}</b> ชิ้น{st.missing > 0 && <span className="ml-2 font-bold text-red-600">ยังไม่ได้เลือกสินค้า {st.missing} แถว</span>}{st.noChannel > 0 && <span className="ml-2 font-bold text-red-600">ยังไม่ได้เลือกช่องทาง</span>}</p>
                <button onClick={() => void confirm(g.key)} disabled={!!saving || !!st.missing || !!st.noChannel || !st.rows} className="h-11 min-w-[10rem] rounded-xl bg-[var(--brand)] px-5 font-bold text-white disabled:opacity-40">{saving ? <span className="inline-flex items-center gap-2"><Loader2 size={16} className="animate-spin" />{saving}</span> : `ยืนยันเบิกออก ${g.key === 'bd' ? 'บัดดี้' : 'ออลอะเบาท์'}`}</button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
