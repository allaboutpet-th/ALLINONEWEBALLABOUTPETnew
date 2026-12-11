import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, Check, FileUp, Link2, ListChecks, Loader2, Minus, PackageCheck, Plus, Printer, ScanLine, Search, Trash2, X } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { FindProduct, Thumb, num, useStock } from '../parts';
import { PLATFORM_LABEL, parsePickPdf, type PickLine, type Platform } from './parse';
import { build, createRound, isTrial, trialRound, deleteRound, lineId, listRounds, loadLinks, patchRound, saveLink, sourceKey, type PackOrder, type PickProduct, type Round } from './model';

type Mode = 'pick' | 'pack';
type Filter = 'all' | 'todo' | 'unmatched';
const PLAT_COLOR: Record<Platform, string> = { shopee: '#EE4D2D', lazada: '#1A1AB0', tiktok: '#111827', unknown: '#6B7280' };
const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, '').replace(/^0+(?=\d)/, '');
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));

function PlatChip({ p }: { p: Platform }) {
  return <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold text-white" style={{ background: PLAT_COLOR[p] }}>{PLATFORM_LABEL[p]}</span>;
}

/** Pick list: read marketplace pick-list PDFs, pick everything by SKU, check packing per order. Never touches stock. */
export function Picklist() {
  const { items, branchList, branch, canEdit, demo, userName } = useStock();
  const { user } = useAuth();
  const me = userName.replace(/^เว็บ:/, '');
  const [rounds, setRounds] = useState<Round[]>([]);
  const [links, setLinks] = useState<Map<string, string>>(new Map());
  const [active, setActive] = useState<Round | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [needSql, setNeedSql] = useState(false);

  const reload = useCallback(async () => {
    if (demo) return;
    try { const [r, l] = await Promise.all([listRounds(), loadLinks()]); setRounds(r); setLinks(l); setNeedSql(false); setErr(''); }
    catch (e) {
      const m = e instanceof Error ? e.message : '';
      if (/picklist_|schema cache|does not exist/i.test(m)) setNeedSql(true); else setErr(m || 'โหลดใบหยิบไม่สำเร็จ');
    }
  }, [demo]);
  useEffect(() => { reload(); }, [reload]);

  // ---------- new round: PDFs read but not saved yet ----------
  const [draft, setDraft] = useState<{ lines: PickLine[]; notices: string[]; files: string[] }>({ lines: [], notices: [], files: [] });
  const [name, setName] = useState('');
  const [rbranch, setRbranch] = useState(branch ?? branchList[0]?.id ?? '');
  const seen = useRef(new Set<string>());
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!rbranch && branchList[0]) setRbranch(branchList[0].id); }, [branchList, rbranch]);

  const readFiles = async (files: FileList | File[]) => {
    setBusy(true); setErr('');
    const add: PickLine[] = [], notices: string[] = [], names: string[] = [];
    for (const f of Array.from(files)) {
      if (!/\.pdf$/i.test(f.name)) { notices.push(`${f.name} · เลือกไฟล์ PDF ใบหยิบ`); continue; }
      const sig = `${f.name}|${f.size}|${f.lastModified}`;
      if (seen.current.has(sig)) { notices.push(`${f.name} · ข้าม ไฟล์นี้อ่านไปแล้ว`); continue; }
      seen.current.add(sig);
      const r = await parsePickPdf(f);
      notices.push(...r.notices);
      if (r.lines.length) { add.push(...r.lines); names.push(f.name); }
    }
    setDraft((d) => {
      // Lines that appear in more than one PDF (the same order exported twice) count once.
      const have = new Map<string, number>();
      for (const l of d.lines) have.set(lineId(l), (have.get(lineId(l)) ?? 0) + 1);
      const fresh: PickLine[] = []; let dup = 0;
      const own = new Map<string, number>();
      for (const l of add) {
        const id = lineId(l);
        const n = (own.get(id) ?? 0) + 1; own.set(id, n);
        if (n <= (have.get(id) ?? 0)) dup++; else fresh.push(l);
      }
      if (dup) notices.push(`ข้าม ${dup} แถวที่ซ้ำกับไฟล์ก่อนหน้า`);
      return { lines: [...d.lines, ...fresh], notices: [...d.notices, ...notices], files: [...d.files, ...names] };
    });
    setBusy(false);
  };
  const dBuilt = useMemo(() => build(draft.lines, items, links), [draft.lines, items, links]);
  const dUnmatched = dBuilt.products.filter((p) => !p.item);

  const create = async () => {
    if (!draft.lines.length) return;
    setBusy(true); setErr('');
    try {
      const label = name.trim() || `รอบหยิบ ${new Date().toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`;
      const r = await createRound({ name: label, branch_id: rbranch || null, lines: draft.lines, by: me, uid: user?.id ?? null });
      setActive(r); setRounds((x) => [r, ...x]); setDraft({ lines: [], notices: [], files: [] }); setName(''); seen.current.clear();
    } catch (e) { setErr(e instanceof Error ? e.message : 'สร้างรอบไม่สำเร็จ'); }
    setBusy(false);
  };

  const bindLink = async (p: PickProduct, itemId: string | null) => {
    const l = (active?.lines ?? draft.lines).find((x) => sourceKey(x) === p.key);
    if (!l) return;
    try {
      if (!(active && isTrial(active.id))) await saveLink(sourceKey(l), itemId);
      setLinks((m) => { const n = new Map(m); if (itemId) n.set(sourceKey(l), itemId); else n.delete(sourceKey(l)); return n; });
    } catch (e) { setErr(e instanceof Error ? e.message : 'ผูกสินค้าไม่สำเร็จ'); }
  };

  if (active) return <RoundView key={active.id} round={active} links={links} canEdit={canEdit}
    onBack={() => { setActive(null); reload(); }} onBind={bindLink} onChange={(r) => { setActive(r); setRounds((x) => x.map((y) => (y.id === r.id ? r : y))); }} />;

  if (needSql) return (
    <div className="rounded-2xl bg-amber-500/10 p-4 text-sm text-amber-900 ring-1 ring-amber-500/30 dark:text-amber-100">
      <p className="font-bold">ฐานข้อมูลยังไม่มีที่เก็บใบหยิบ</p>
      <p className="mt-1">ให้รันไฟล์ <code className="rounded bg-black/10 px-1">supabase/migrations/20261207100000_picklist.sql</code> ใน Supabase (SQL Editor) แล้วกดโหลดใหม่</p>
      <button onClick={reload} className="mt-3 rounded-xl bg-amber-600 px-4 py-2 font-semibold text-white">โหลดใหม่</button>
      <button onClick={() => setActive(trialRound(items, rbranch || null))} className="ml-2 mt-3 rounded-xl bg-white px-4 py-2 font-semibold text-amber-800 ring-1 ring-amber-600/40">ทดลองใช้ก่อน (ไม่บันทึก)</button>
    </div>
  );

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-extrabold text-[var(--ink)]">ใบหยิบสินค้า</h2>
        <p className="text-sm text-[var(--ink-3)]">อ่านใบหยิบ PDF จาก Shopee / Lazada / TikTok รวมหยิบตาม SKU แล้วตรวจแพ็กตามออเดอร์ ไม่หักสต๊อก</p>
      </div>
      {err && <p className="rounded-xl bg-[var(--danger)]/10 px-3 py-2 text-sm text-[var(--danger)]">{err}</p>}
      {demo && <p className="rounded-xl bg-violet-500/10 px-3 py-2 text-sm text-violet-800 dark:text-violet-200">โหมดตัวอย่าง: ยังบันทึกรอบหยิบไม่ได้ (ต้องมีสินค้าจริงในสต๊อกก่อน)</p>}

      <section className="rounded-3xl bg-[var(--surface)] p-4 ring-1 ring-[var(--line)]">
        <button type="button" disabled={busy || demo || !canEdit} onClick={() => input.current?.click()}
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (!demo && canEdit) readFiles(e.dataTransfer.files); }}
          className="flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-[var(--brand)]/40 bg-[var(--brand-50)] px-4 py-8 text-center transition hover:border-[var(--brand)] disabled:opacity-50">
          {busy ? <Loader2 size={32} className="animate-spin text-[var(--brand-600)]" /> : <FileUp size={32} className="text-[var(--brand-600)]" />}
          <span className="text-base font-extrabold text-[var(--ink)]">{busy ? 'กำลังอ่าน PDF…' : 'ลากใบหยิบ PDF มาวาง หรือกดเลือกไฟล์'}</span>
          <span className="text-xs text-[var(--ink-3)]">เลือกได้หลายไฟล์พร้อมกัน · ไฟล์เดิมหรือออเดอร์ซ้ำจะนับครั้งเดียว</span>
        </button>
        <button type="button" onClick={() => setActive(trialRound(items, rbranch || null))} disabled={!items.length}
          className="mt-3 inline-flex h-11 items-center gap-2 rounded-xl bg-[var(--bg)] px-4 text-sm font-bold text-[var(--brand-600)] ring-1 ring-inset ring-[var(--brand)]/40 disabled:opacity-40">ทดลองใช้ด้วยข้อมูลตัวอย่าง (ไม่บันทึก ไม่ต้องมีไฟล์)</button>
        <input ref={input} type="file" accept="application/pdf,.pdf" multiple hidden onChange={(e) => { if (e.target.files) readFiles(e.target.files); e.target.value = ''; }} />

        {draft.lines.length > 0 && (
          <div className="mt-4 space-y-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[['ไฟล์', draft.files.length], ['สินค้า (SKU)', dBuilt.products.length], ['ออเดอร์', dBuilt.orders.length], ['ชิ้นรวม', draft.lines.reduce((s, l) => s + l.qty, 0)]].map(([k, v]) => (
                <div key={k as string} className="rounded-2xl bg-[var(--bg)] p-3 text-center"><p className="num text-2xl font-black text-[var(--ink)]">{num(v as number)}</p><p className="text-xs text-[var(--ink-3)]">{k}</p></div>
              ))}
            </div>
            {dUnmatched.length > 0 && (
              <p className="flex items-start gap-2 rounded-xl bg-amber-500/10 px-3 py-2 text-sm font-semibold text-amber-800 dark:text-amber-200"><AlertTriangle size={18} className="mt-0.5 shrink-0" />
                {dUnmatched.length} รายการหา SKU ไม่เจอในสต๊อก สร้างรอบแล้วกด "ผูกสินค้า" ที่รายการนั้นได้ ระบบจำไว้ใช้รอบต่อไป</p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="ชื่อรอบ (ไม่ใส่ก็ได้)" className="h-11 min-w-[12rem] flex-1 rounded-xl bg-[var(--bg)] px-3 text-[15px] ring-1 ring-inset ring-[var(--line)]" />
              <select value={rbranch} onChange={(e) => setRbranch(e.target.value)} aria-label="สาขา" className="h-11 rounded-xl bg-[var(--bg)] px-3 text-[15px] ring-1 ring-inset ring-[var(--line)]">
                {branchList.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
              <button onClick={create} disabled={busy} className="h-11 rounded-xl bg-[var(--brand)] px-5 font-bold text-white disabled:opacity-50">สร้างรอบหยิบ</button>
              <button onClick={() => { setDraft({ lines: [], notices: [], files: [] }); seen.current.clear(); }} className="h-11 rounded-xl px-3 text-sm font-semibold text-[var(--ink-3)] hover:bg-[var(--bg)]">ล้าง</button>
            </div>
          </div>
        )}
        {draft.notices.length > 0 && (
          <ul className="mt-3 space-y-1 rounded-xl bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-100">
            {draft.notices.slice(0, 12).map((n, i) => <li key={i}>• {n}</li>)}
            {draft.notices.length > 12 && <li>…และอีก {draft.notices.length - 12} ข้อความ</li>}
          </ul>
        )}
      </section>

      <section>
        <h3 className="mb-2 text-sm font-bold text-[var(--ink-2)]">รอบล่าสุด</h3>
        {rounds.length === 0 ? <p className="rounded-2xl bg-[var(--surface)] p-6 text-center text-sm text-[var(--ink-3)] ring-1 ring-[var(--line)]">ยังไม่มีรอบหยิบ อ่านใบหยิบ PDF ด้านบนเพื่อเริ่ม</p> : (
          <ul className="space-y-2">
            {rounds.map((r) => {
              const pieces = r.lines.reduce((s, l) => s + l.qty, 0), got = Object.values(r.picked).reduce((s, n) => s + n, 0);
              return (
                <li key={r.id} className="flex items-center gap-2 rounded-2xl bg-[var(--surface)] p-3 ring-1 ring-[var(--line)]">
                  <button onClick={() => setActive(r)} className="min-w-0 flex-1 text-left">
                    <span className="block truncate font-bold text-[var(--ink)]">{r.name}</span>
                    <span className="block text-xs text-[var(--ink-3)]">{new Date(r.created_at).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {r.created_by_name || '—'} · {branchList.find((b) => b.id === r.branch_id)?.name ?? ''} · หยิบ {num(got)}/{num(pieces)}</span>
                  </button>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${r.status === 'done' ? 'bg-emerald-500/15 text-emerald-700' : 'bg-[var(--bg)] text-[var(--ink-3)]'}`}>{r.status === 'done' ? 'เสร็จ' : r.status === 'packing' ? 'ตรวจแพ็ก' : 'กำลังหยิบ'}</span>
                  {canEdit && <button aria-label="ลบรอบ" onClick={async () => { if (confirm(`ลบ "${r.name}" ?`)) { try { await deleteRound(r.id); setRounds((x) => x.filter((y) => y.id !== r.id)); } catch (e) { setErr(e instanceof Error ? e.message : 'ลบไม่สำเร็จ'); } } }} className="grid h-9 w-9 place-items-center rounded-full text-[var(--ink-3)] hover:bg-[var(--bg)]"><Trash2 size={16} /></button>}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function RoundView({ round, links, canEdit, onBack, onBind, onChange }: {
  round: Round; links: Map<string, string>; canEdit: boolean; onBack: () => void;
  onBind: (p: PickProduct, itemId: string | null) => Promise<void>; onChange: (r: Round) => void;
}) {
  const { items, branchList } = useStock();
  const [mode, setMode] = useState<Mode>('pick');
  const [picked, setPicked] = useState(round.picked);
  const [packed, setPacked] = useState(round.packed);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [scan, setScan] = useState('');
  const [flash, setFlash] = useState<{ ok: boolean; msg: string } | null>(null);
  const [binding, setBinding] = useState<PickProduct | null>(null);
  const [orderKey, setOrderKey] = useState('');
  const [chan, setChan] = useState<'' | Platform>('');
  const [ostat, setOstat] = useState<'' | 'pending' | 'done'>('');
  const scanBox = useRef<HTMLInputElement>(null);
  const timer = useRef<number>();
  const { products, orders } = useMemo(() => build(round.lines, items, links), [round.lines, items, links]);

  const save = (p: Partial<Pick<Round, 'picked' | 'packed' | 'status'>>) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { patchRound(round.id, p).catch(() => setFlash({ ok: false, msg: 'บันทึกยอดไม่สำเร็จ ลองอีกครั้ง' })); }, 500);
    onChange({ ...round, ...p, picked: p.picked ?? picked, packed: p.packed ?? packed });
  };
  const setPick = (key: string, n: number) => { const next = { ...picked, [key]: n }; setPicked(next); save({ picked: next }); };
  const packKey = (o: PackOrder, k: string) => `${o.key}#${k}`;
  const setPack = (o: PackOrder, k: string, n: number) => { const next = { ...packed, [packKey(o, k)]: n }; setPacked(next); save({ packed: next }); };

  const totalQty = products.reduce((s, p) => s + p.qty, 0);
  const gotQty = products.reduce((s, p) => s + Math.min(p.qty, picked[p.key] ?? 0), 0);
  const orderDone = (o: PackOrder) => !o.review && [...o.items.values()].every((it) => (packed[packKey(o, it.key)] ?? 0) >= it.qty);
  const doneOrders = orders.filter(orderDone).length;

  const status = round.status;
  useEffect(() => {
    const next = gotQty >= totalQty && totalQty > 0 ? (doneOrders === orders.length ? 'done' : 'packing') : 'picking';
    if (next !== status) { patchRound(round.id, { status: next }).catch(() => {}); onChange({ ...round, picked, packed, status: next }); }
  }, [gotQty, totalQty, doneOrders]); // eslint-disable-line react-hooks/exhaustive-deps

  const matchProduct = (p: PickProduct, code: string) => { const c = norm(code); return [p.item?.sku, p.item?.barcode, p.sku].some((x) => x && norm(x) === c); };
  const onScan = () => {
    const code = scan.trim(); setScan('');
    if (!code) return;
    const ok = (msg: string) => setFlash({ ok: true, msg });
    const bad = (msg: string) => setFlash({ ok: false, msg });
    if (mode === 'pick') {
      const p = products.find((x) => matchProduct(x, code));
      if (!p) return bad(`ไม่พบ "${code}" ในรอบนี้`);
      const cur = picked[p.key] ?? 0;
      if (cur >= p.qty) return bad(`${p.item?.name ?? p.name} หยิบครบแล้ว (${p.qty})`);
      setPick(p.key, cur + 1); ok(`${p.item?.name ?? p.name} · ${cur + 1}/${p.qty}`);
    } else {
      const o = orders.find((x) => x.key === orderKey);
      if (!o) return bad('เลือกออเดอร์ก่อน');
      const it = [...o.items.values()].find((i) => { const p = products.find((x) => x.key === i.key); return p && matchProduct(p, code); });
      if (!it) return bad(`ไม่พบ "${code}" ในออเดอร์ ${o.id}`);
      const cur = packed[packKey(o, it.key)] ?? 0;
      if (cur >= it.qty) return bad('สินค้านี้ครบแล้วในออเดอร์นี้');
      setPack(o, it.key, cur + 1); const p = products.find((x) => x.key === it.key); ok(`${p?.item?.name ?? p?.name} · ${cur + 1}/${it.qty}`);
    }
  };

  const shown = products.filter((p) => {
    if (filter === 'unmatched' && p.item) return false;
    if (filter === 'todo' && (picked[p.key] ?? 0) >= p.qty) return false;
    const t = q.trim().toLowerCase();
    return !t || [p.item?.name, p.name, p.item?.sku, p.item?.barcode, p.sku, p.item?.brand].some((x) => x?.toLowerCase().includes(t));
  });
  const shownOrders = orders.filter((o) => (!chan || o.platform === chan) && (!ostat || (ostat === 'done') === orderDone(o)) && (!q.trim() || o.id.toLowerCase().includes(q.trim().toLowerCase())));
  const activeOrder = orders.find((o) => o.key === orderKey) ?? null;
  const unmatchedN = products.filter((p) => !p.item).length;

  const print = () => {
    const w = window.open('', '_blank');
    if (!w) { setFlash({ ok: false, msg: 'เบราว์เซอร์บล็อกหน้าต่างพิมพ์ ให้อนุญาต pop-up' }); return; }
    const rows = products.map((p, i) => `<tr><td class="c">${i + 1}</td><td class="c"><span class="box"></span></td>
      <td class="img">${p.item?.image ? `<img src="${esc(p.item.image)}">` : ''}</td>
      <td><div class="nm">${esc(p.item?.name ?? p.name)}</div><div class="sub">${esc([p.item?.brand, p.variation].filter(Boolean).join(' · '))}</div></td>
      <td class="sku">${esc(p.item?.sku || p.sku || '—')}</td><td class="q">${p.qty}</td></tr>`).join('');
    w.document.write(`<!doctype html><html lang="th"><head><meta charset="utf-8"><title>${esc(round.name)}</title><style>
      body{font-family:"Noto Sans Thai","Leelawadee UI",Tahoma,sans-serif;margin:18px;color:#111}h1{font-size:22px;margin:0}p{margin:2px 0 12px;color:#555}
      table{width:100%;border-collapse:collapse}th{background:#eef2f0;text-align:left;font-size:13px;padding:7px 8px;border-bottom:2px solid #333}
      td{padding:7px 8px;border-bottom:1px solid #ccc;vertical-align:middle}tr{page-break-inside:avoid}.c{text-align:center;width:34px;color:#666}
      .box{display:inline-block;width:20px;height:20px;border:2px solid #333;border-radius:4px}.img{width:64px}.img img{width:56px;height:56px;object-fit:contain}
      .nm{font-size:17px;font-weight:700;line-height:1.3}.sub{font-size:12px;color:#666}.sku{font-family:ui-monospace,Consolas,monospace;font-size:16px;font-weight:700;white-space:nowrap}
      .q{font-size:26px;font-weight:900;text-align:right;width:70px}</style></head><body>
      <h1>${esc(round.name)}</h1><p>${esc(branchList.find((b) => b.id === round.branch_id)?.name ?? '')} · ${products.length} SKU · ${totalQty} ชิ้น · ${orders.length} ออเดอร์ · ${new Date().toLocaleDateString('th-TH')}</p>
      <table><thead><tr><th>#</th><th></th><th></th><th>สินค้า</th><th>SKU</th><th style="text-align:right">หยิบ</th></tr></thead><tbody>${rows}</tbody></table>
      <script>window.onload=function(){setTimeout(function(){window.print()},400)}<\/script></body></html>`);
    w.document.close();
  };

  const Stepper = ({ v, max, on }: { v: number; max: number; on: (n: number) => void }) => (
    <div className="flex items-center gap-1.5">
      <button disabled={v <= 0 || !canEdit} onClick={() => on(v - 1)} aria-label="ลด" className="grid h-11 w-11 place-items-center rounded-xl bg-[var(--bg)] text-[var(--ink-2)] ring-1 ring-inset ring-[var(--line)] disabled:opacity-40"><Minus size={18} /></button>
      <button disabled={v >= max || !canEdit} onClick={() => on(v + 1)} aria-label="เพิ่ม" className="grid h-11 w-11 place-items-center rounded-xl bg-[var(--brand)] text-white disabled:opacity-40"><Plus size={18} /></button>
      <button disabled={v >= max || !canEdit} onClick={() => on(max)} aria-label="ครบ" className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-500/15 text-emerald-700 disabled:opacity-40"><Check size={18} /></button>
    </div>
  );

  return (
    <div className="space-y-4">
      {isTrial(round.id) && <p className="rounded-xl bg-violet-500/10 px-3 py-2 text-sm font-semibold text-violet-800 dark:text-violet-200">โหมดทดลอง: ใช้สินค้าจริงจากสต๊อกมาทำตัวอย่าง ยอดหยิบและการผูกสินค้าไม่ถูกบันทึก กดกลับเมื่อเลิกลองได้เลย</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={onBack} className="inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-[var(--ink-2)] ring-1 ring-inset ring-[var(--line)] hover:bg-[var(--surface)]"><ArrowLeft size={16} />รอบทั้งหมด</button>
        <div className="min-w-0 flex-1"><h2 className="truncate text-lg font-extrabold text-[var(--ink)]">{round.name}</h2>
          <p className="text-xs text-[var(--ink-3)]">{branchList.find((b) => b.id === round.branch_id)?.name} · {products.length} SKU · {orders.length} ออเดอร์</p></div>
        <button onClick={print} className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[var(--surface)] px-3 text-sm font-semibold text-[var(--ink)] ring-1 ring-inset ring-[var(--line)]"><Printer size={16} />พิมพ์ / PDF</button>
      </div>

      <div className="rounded-2xl bg-[var(--surface)] p-3 ring-1 ring-[var(--line)]">
        <div className="mb-1.5 flex items-center justify-between text-sm"><span className="font-bold text-[var(--ink)]">หยิบแล้ว {num(gotQty)}/{num(totalQty)} ชิ้น</span><span className="text-[var(--ink-3)]">ตรวจแพ็ก {doneOrders}/{orders.length} ออเดอร์</span></div>
        <div className="h-2.5 overflow-hidden rounded-full bg-[var(--bg)]"><div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${totalQty ? (gotQty / totalQty) * 100 : 0}%` }} /></div>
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
          {([['all', 'ทั้งหมด'], ['todo', 'ยังหยิบไม่ครบ'], ['unmatched', `ไม่พบ SKU${unmatchedN ? ` (${unmatchedN})` : ''}`]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setFilter(k)} className={`h-9 rounded-full px-4 text-sm font-semibold ${filter === k ? 'bg-[var(--brand)] text-white' : 'bg-[var(--surface)] text-[var(--ink-2)] ring-1 ring-inset ring-[var(--line)]'}`}>{l}</button>
          ))}
        </div>
        {unmatchedN > 0 && filter !== 'unmatched' && <button onClick={() => setFilter('unmatched')} className="flex w-full items-center gap-2 rounded-xl bg-amber-500/10 px-3 py-2 text-left text-sm font-semibold text-amber-800 dark:text-amber-200"><AlertTriangle size={17} className="shrink-0" />{unmatchedN} รายการหา SKU ไม่เจอในสต๊อก กดดูและผูกสินค้า</button>}
        <ul className="space-y-3">
          {shown.map((p) => {
            const got = picked[p.key] ?? 0, done = got >= p.qty;
            return (
              <li key={p.key} className={`rounded-3xl p-3 ring-1 ${done ? 'bg-emerald-500/[0.07] ring-emerald-500/30' : p.item ? 'bg-[var(--surface)] ring-[var(--line)]' : 'bg-amber-500/[0.07] ring-amber-500/40'}`}>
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
                  <div className="shrink-0 text-right"><p className="num text-3xl font-black leading-none text-[var(--ink)]">{got}<span className="text-lg font-bold text-[var(--ink-3)]">/{p.qty}</span></p><p className="mt-1 text-[11px] font-semibold text-[var(--ink-3)]">{done ? 'ครบแล้ว' : `เหลือ ${p.qty - got}`}</p></div>
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <details className="min-w-0 text-xs text-[var(--ink-3)]"><summary className="cursor-pointer font-semibold">ออเดอร์ ({p.orders.size})</summary>
                    <ul className="mt-1 space-y-0.5">{[...p.orders].map(([l, n]) => <li key={l}>{l} × {n}</li>)}</ul></details>
                  <div className="flex items-center gap-2">
                    {!p.item && canEdit && <button onClick={() => setBinding(p)} className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-amber-500 px-3 text-sm font-bold text-white"><Link2 size={16} />ผูกสินค้า</button>}
                    <Stepper v={got} max={p.qty} on={(n) => setPick(p.key, n)} />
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
                const d = orderDone(o), on = o.key === orderKey;
                const got = [...o.items.values()].reduce((s, it) => s + Math.min(it.qty, packed[packKey(o, it.key)] ?? 0), 0), tot = [...o.items.values()].reduce((s, it) => s + it.qty, 0);
                return (
                  <li key={o.key}><button onClick={() => { setOrderKey(o.key); scanBox.current?.focus(); }}
                    className={`flex w-full items-center gap-2 rounded-2xl p-3 text-left ring-1 ${on ? 'bg-[var(--brand-50)] ring-[var(--brand)]' : d ? 'bg-emerald-500/[0.07] ring-emerald-500/30' : 'bg-[var(--surface)] ring-[var(--line)]'}`}>
                    <span className="min-w-0 flex-1"><span className="num block truncate text-sm font-bold text-[var(--ink)]">{o.id}</span><PlatChip p={o.platform} /></span>
                    {o.review ? <span className="text-[11px] font-bold text-amber-700">เทียบ PDF</span> : <span className="num text-sm font-extrabold text-[var(--ink-2)]">{got}/{tot}</span>}
                    {d && <Check size={18} className="text-emerald-600" />}
                  </button></li>
                );
              })}
              {shownOrders.length === 0 && <li className="p-6 text-center text-sm text-[var(--ink-3)]">ไม่มีออเดอร์</li>}
            </ul>
          </div>
          <div>
            {!activeOrder ? <p className="rounded-2xl bg-[var(--surface)] p-10 text-center text-sm text-[var(--ink-3)] ring-1 ring-[var(--line)]">เลือกออเดอร์ทางซ้ายเพื่อเริ่มตรวจแพ็ก</p> : (
              <div className="space-y-3">
                <div className="flex items-center gap-2"><PlatChip p={activeOrder.platform} /><span className="num text-lg font-extrabold text-[var(--ink)]">{activeOrder.id}</span></div>
                {activeOrder.review && <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-sm font-semibold text-amber-800">ออเดอร์นี้ใน PDF มีแต่ยอดรวมหลายออเดอร์ ต้องเทียบจำนวนกับ PDF เอง</p>}
                <ul className="space-y-2">
                  {[...activeOrder.items.values()].map((it) => {
                    const p = products.find((x) => x.key === it.key)!; const got = packed[packKey(activeOrder, it.key)] ?? 0;
                    return (
                      <li key={it.key} className={`flex items-center gap-3 rounded-2xl p-3 ring-1 ${got >= it.qty ? 'bg-emerald-500/[0.07] ring-emerald-500/30' : 'bg-[var(--surface)] ring-[var(--line)]'}`}>
                        <Thumb item={p.item ?? { name: p.name, brand: '', image: null }} size={60} />
                        <div className="min-w-0 flex-1"><p className="text-[16px] font-extrabold leading-snug text-[var(--ink)]">{p.item?.name ?? p.name}</p><p className="num text-sm font-bold text-[var(--brand-600)]">SKU {p.item?.sku || p.item?.barcode || p.sku || '—'}</p></div>
                        <p className="num shrink-0 text-2xl font-black text-[var(--ink)]">{got}<span className="text-base text-[var(--ink-3)]">/{it.qty}</span></p>
                        <Stepper v={got} max={it.qty} on={(n) => setPack(activeOrder, it.key, n)} />
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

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
    </div>
  );
}
