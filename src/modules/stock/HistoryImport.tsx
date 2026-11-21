import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Download, FileUp, History, Info, Loader2 } from 'lucide-react';
import { read, utils, writeFile, type WorkBook } from 'xlsx';
import { Button, Modal } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import type { SItem } from './data';
import { num, useStock } from './parts';
import { IN_CHANNELS, OUT_CHANNELS, type Channel } from './scan/channels';
import { NEG_BLOCKED, applyParts, loadSheetUrls, partnerId, postSheet, put, take, unitPrice, type BulkRow } from './scan/scanDb';
import { NegCallout } from './scan/NegCallout';

/**
 * Import old เบิกออก / รับเข้า history. Several sheets at once (e.g. every branch's scan sheet):
 * each sheet's header row is found, its columns guessed, and whether it is withdraw or receive detected.
 * Default: history only (stock counts untouched, audit them later). Optionally also move stock by the net amount.
 */
type Field = 'date' | 'sku' | 'qty' | 'ch' | 'branch' | 'price' | 'cost' | 'lot' | 'user' | 'status';
type Mode = 'out' | 'in';
const FIELDS: { key: Field; label: string; need?: boolean; alias: RegExp }[] = [
  { key: 'date', label: 'วันที่', need: true, alias: /^(วันที่|วันเวลา|วันที่-เวลา|date)/i },
  { key: 'sku', label: 'SKU / บาร์โค้ด', need: true, alias: /(sku|บาร์โค้ด|barcode|รหัสสินค้า)/i },
  { key: 'qty', label: 'จำนวน', need: true, alias: /^(จำนวน|qty|quantity)$/i },
  { key: 'ch', label: 'ช่องทาง / ประเภท', alias: /^(ช่องทาง|ประเภทรับเข้า|ประเภท|platform|channel)/i },
  { key: 'branch', label: 'สาขา', alias: /^สาขา/i },
  { key: 'price', label: 'ราคา/ชิ้น (เบิกออก)', alias: /^(ราคา|ราคา\/ชิ้น|ราคาต่อชิ้น|price)$/i },
  { key: 'cost', label: 'ทุน/ชิ้น (รับเข้า)', alias: /^(ทุน|ทุน\/ชิ้น|ต้นทุน|cost)$/i },
  { key: 'lot', label: 'ล็อต', alias: /^ล็อต/i },
  { key: 'user', label: 'ผู้ยิง', alias: /(ผู้ยิง|ผู้บันทึก|พนักงาน|user)/i },
  { key: 'status', label: 'สถานะ', alias: /^สถานะ/i },
];

interface SheetPlan { name: string; on: boolean; mode: Mode; head: string[]; body: unknown[][]; map: Partial<Record<Field, number>>; branch: string }

/** Digits-only code without leading zeros (scanners add/drop them); other codes unchanged. */
const noZeros = (c: string) => (/^\d+$/.test(c) ? c.replace(/^0+(?=\d)/, '') : c);
const clean = (s: unknown) => String(s ?? '').replace(/\s|\./g, '').toLowerCase();
const skuOf = (v: unknown) => (typeof v === 'number' ? Math.round(v).toString() : String(v ?? '').trim().replace(/^'/, '').replace(/\s/g, ''));

/** Excel date, or "dd/mm/yyyy [hh:mm[:ss]]" (Buddhist years are converted), or ISO.
 *  Anything that does not land on a sane year (1990–2200) is rejected, so a stray number
 *  or text in the date column is counted as a bad row instead of crashing the import. */
function toDate(v: unknown): Date | null {
  const ok = (d: Date): Date | null => {
    if (isNaN(d.getTime())) return null;
    let y = d.getFullYear();
    if (y > 2400 && y < 2800) { d = new Date(d); d.setFullYear(y - 543); y -= 543; }
    return y >= 1990 && y <= 2200 ? d : null;
  };
  if (v instanceof Date) return ok(v);
  if (typeof v === 'number') return Number.isFinite(v) && v > 0 && v < 2958466 ? ok(new Date(Math.round((v - 25569) * 864e5))) : null;
  const s = String(v ?? '').trim();
  if (!s) return null;
  const m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) {
    let y = Number(m[3]); if (y < 100) y += 2000; if (y > 2400) y -= 543;
    // Day first (01/11/2026); month first only when it cannot be anything else (6/20/2026).
    let mo = Number(m[2]), dd = Number(m[1]);
    if (mo > 12 && dd <= 12) [mo, dd] = [dd, mo];
    if (mo < 1 || mo > 12 || dd < 1 || dd > 31) return null;
    return ok(new Date(y, mo - 1, dd, Number(m[4] ?? 12), Number(m[5] ?? 0), Number(m[6] ?? 0)));
  }
  if (/^\d+(\.\d+)?$/.test(s)) return toDate(Number(s));
  return ok(new Date(s));
}

/** Find the header row (first of 40 rows naming date, SKU and quantity) and guess the columns. */
function planSheet(book: WorkBook, name: string, branches: { id: string; name: string }[], fallbackBranch: string): SheetPlan {
  const rows = utils.sheet_to_json<unknown[]>(book.Sheets[name], { header: 1, raw: true, defval: '' });
  for (let i = 0; i < Math.min(40, rows.length); i++) {
    const head = rows[i].map((c) => String(c).trim());
    const map: Partial<Record<Field, number>> = {};
    for (const f of FIELDS) { const k = head.findIndex((c) => f.alias.test(c)); if (k >= 0) map[f.key] = k; }
    if (map.date == null || map.sku == null || map.qty == null) continue;
    // Receive sheets say ประเภทรับเข้า / ทุน; withdraw sheets say ช่องทาง / ราคา.
    const isIn = head.some((c) => /ประเภทรับเข้า|^ทุน\/ชิ้น$/.test(c)) || /รับ/.test(name);
    const b = branches.find((x) => clean(name).includes(clean(x.name)));
    const body = rows.slice(i + 1).filter((r) => r.some((c) => String(c).trim() !== ''));
    return { name, on: body.length > 0, mode: isIn ? 'in' : 'out', head, body, map, branch: b?.id ?? fallbackBranch };
  }
  return { name, on: false, mode: /รับ/.test(name) ? 'in' : 'out', head: [], body: [], map: {}, branch: fallbackBranch };
}

/** Template: one sheet per type, header + example rows, plus a sheet explaining every column. */
function downloadTemplate(branches: { name: string }[]) {
  const b1 = branches[0]?.name ?? 'กม.9', b2 = branches[1]?.name ?? b1;
  const out = [
    ['วันที่', 'สาขา', 'SKU', 'ชื่อสินค้า', 'ช่องทาง', 'จำนวน', 'ราคา/ชิ้น', 'ล็อต', 'ผู้ยิง', 'สถานะ'],
    ['01/11/2026 10:30', b1, '8858987255034', 'BokBok กระดูกปลา 150g', 'Shopee', 2, 149, 'ใหม่', 'นิด', ''],
    ['01/11/2026', b2, '3182550908436', '(ใส่หรือไม่ใส่ก็ได้)', 'ขายหน้าร้าน', 1, '', 'เก่า', '', ''],
    ['02/11/2569 14:00', b1, '8858987255034', 'แถวนี้จะถูกข้าม', 'Tiktok', 1, '', '', '', 'ยกเลิกแล้ว'],
  ];
  const inn = [
    ['วันที่', 'สาขา', 'SKU', 'ชื่อสินค้า', 'ประเภทรับเข้า', 'จำนวน', 'ทุน/ชิ้น', 'ล็อต', 'ผู้ยิง', 'สถานะ'],
    ['01/11/2026 09:00', b1, '8858987255034', 'BokBok กระดูกปลา 150g', 'ซื้อเข้าจากซัพ', 24, 97, 'ใหม่', 'กอย', ''],
    ['03/11/2026', b2, '3182550908436', '', 'ออดิตปรับสต๊อก', 5, '', '', '', ''],
  ];
  const help = [
    ['คอลัมน์', 'จำเป็น', 'ใส่อะไร'],
    ['วันที่', 'ใช่', 'วัน/เดือน/ปี เช่น 01/11/2026 หรือ 01/11/2569 (พ.ศ. ได้) ใส่เวลาด้วยก็ได้ เช่น 01/11/2026 10:30'],
    ['SKU', 'ใช่', 'บาร์โค้ด / SKU ต้องตรงกับสินค้าในระบบ (ตัวที่ไม่ตรงจะถูกข้าม และบอกให้รู้ก่อนกดนำเข้า)'],
    ['จำนวน', 'ใช่', 'ตัวเลขชิ้น (ใส่ติดลบก็ได้ ระบบใช้ค่าบวก)'],
    ['สาขา', 'ไม่', `ชื่อสาขาให้ตรงกับในเว็บ: ${branches.map((b) => b.name).join(', ')} · ถ้าไม่มีคอลัมน์นี้ เลือกสาขาตอนนำเข้า หรือตั้งชื่อชีตเป็นชื่อสาขา`],
    ['ช่องทาง (เบิกออก)', 'ไม่', OUT_CHANNELS.map((c) => c.name).join(', ')],
    ['ประเภทรับเข้า (รับเข้า)', 'ไม่', IN_CHANNELS.map((c) => c.name).join(', ')],
    ['ราคา/ชิ้น · ทุน/ชิ้น', 'ไม่', 'ว่างไว้ = ใช้ราคาปัจจุบันของช่องทางนั้น (เบิกออก) / ไม่ใส่ทุน (รับเข้า)'],
    ['ล็อต · ผู้ยิง', 'ไม่', 'ล็อต: ใหม่ / เก่า · ผู้ยิง: ชื่อคนยิง (เก็บไว้ในรายละเอียด)'],
    ['สถานะ', 'ไม่', 'แถวที่มีคำว่า "ยกเลิก" จะถูกข้าม'],
    ['', '', ''],
    ['หมายเหตุ', '', 'แถวแรกของตารางต้องเป็นหัวคอลัมน์ (อยู่แถวไหนก็ได้ภายใน 40 แถวแรก) · ชีตชื่อมีคำว่า "รับ" หรือมีคอลัมน์ ประเภทรับเข้า / ทุน/ชิ้น = รับเข้า นอกนั้น = เบิกออก · ไฟล์จากชีตยิง (2-เบิกออก / 3-รับเข้า) นำเข้าได้เลยไม่ต้องแก้'],
  ];
  const wb = utils.book_new();
  const add = (rows: unknown[][], name: string, widths: number[]) => { const ws = utils.aoa_to_sheet(rows); ws['!cols'] = widths.map((w) => ({ wch: w })); utils.book_append_sheet(wb, ws, name); };
  add(out, 'เบิกออก', [18, 10, 16, 30, 18, 8, 10, 8, 10, 12]);
  add(inn, 'รับเข้า', [18, 10, 16, 30, 22, 8, 10, 8, 10, 12]);
  add(help, 'วิธีกรอก', [22, 8, 110]);
  writeFile(wb, 'แม่แบบ-นำเข้าประวัติ-เบิกออก-รับเข้า.xlsx');
}

/** Remove everything an earlier import of the same file wrote (history rows and their Buddy / Nikke bills). Stock counts are not touched by those rows.
 *  Only ขายรอวางบิล rows have bills, so only their ids are fetched; the history rows then go in one filtered delete. */
async function clearImport(tag: string, step: (text: string) => void) {
  step('กำลังลบบิลบัดดี้ของเดิม…');
  let after = '';
  for (;;) {
    let q = supabase.from('stock_movements').select('id').like('reason', `%${tag}%`).in('withdraw_type', ['buddy_credit', 'credit_partner']).order('id').limit(200); // ids go in the URL: keep it short
    if (after) q = q.gt('id', after);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    const ids = (data ?? []).map((r) => (r as { id: string }).id);
    if (!ids.length) break;
    const b = await supabase.from('partner_bills').delete().in('stock_movement_id', ids);
    if (b.error) throw new Error(`ลบบิลบัดดี้เดิม: ${b.error.message}`);
    after = ids[ids.length - 1];
  }
  step('กำลังลบประวัติของเดิม…');
  // Not the 'adjust' rows: those record stock that really moved (ปรับยอดสต๊อกตามไฟล์), so they stay.
  const m = await supabase.from('stock_movements').delete().like('reason', `%${tag}%`).neq('movement_type', 'adjust');
  if (m.error) throw new Error(`ลบประวัติเดิม: ${m.error.message}`);
}

/** Every file imported before (from the reason tag), with how many rows and which dates, so a wrong import can be removed. */
function PastImports({ busy, onRemove }: { busy: boolean; onRemove: (file: string) => Promise<void> }) {
  const [list, setList] = useState<{ file: string; n: number; from: string; to: string }[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [doing, setDoing] = useState('');
  const load = async () => {
    setLoading(true); setErr('');
    try {
      const m = new Map<string, { n: number; from: string; to: string }>();
      let after = '';
      for (;;) {
        let q = supabase.from('stock_movements').select('id, reason, created_at').like('reason', '%นำเข้า[%').neq('movement_type', 'adjust').order('id').limit(1000);
        if (after) q = q.gt('id', after);
        const { data, error } = await q;
        if (error) throw new Error(error.message);
        const got = (data ?? []) as { id: string; reason: string; created_at: string }[];
        for (const r of got) {
          const f = r.reason.match(/นำเข้า\[(.*)\]\s*$/)?.[1];
          if (!f) continue;
          const v = m.get(f) ?? { n: 0, from: r.created_at, to: r.created_at };
          v.n++; if (r.created_at < v.from) v.from = r.created_at; if (r.created_at > v.to) v.to = r.created_at;
          m.set(f, v);
        }
        if (got.length < 1000) break;
        after = got[got.length - 1].id;
      }
      setList([...m.entries()].map(([file, v]) => ({ file, ...v })));
    } catch (e) { setErr(e instanceof Error ? e.message : 'โหลดไม่สำเร็จ'); } finally { setLoading(false); }
  };
  const d = (x: string) => new Date(x).toLocaleDateString('th-TH', { day: '2-digit', month: '2-digit', year: 'numeric' });
  return (
    <div className="space-y-2 rounded-2xl p-3 ring-1 ring-inset ring-[var(--line)]">
      <div className="flex items-center gap-2">
        <p className="flex-1 font-bold text-[var(--ink)]">ไฟล์ที่เคยนำเข้า</p>
        <button onClick={load} disabled={loading || busy} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold text-[var(--brand-600)] hover:bg-[var(--bg)]">
          {loading && <Loader2 size={14} className="animate-spin" />}{list ? 'โหลดใหม่' : 'ดูรายการ'}
        </button>
      </div>
      {err && <p className="text-[var(--danger)]">{err}</p>}
      {list && !list.length && <p className="text-[var(--ink-3)]">ยังไม่เคยนำเข้า</p>}
      {list?.map((x) => (
        <div key={x.file} className="flex items-center gap-2 rounded-xl bg-[var(--bg)] p-2">
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold text-[var(--ink)]" title={x.file}>{x.file}</p>
            <p className="num text-xs text-[var(--ink-3)]">{num(x.n)} รายการ · วันที่ {d(x.from)} – {d(x.to)}</p>
          </div>
          <button disabled={busy || !!doing} onClick={async () => {
            if (!window.confirm(`ลบประวัติที่นำเข้าจาก "${x.file}" ทั้งหมด ${num(x.n)} รายการ (รวมบิลบัดดี้ และแถวในชีตยิงที่ลงจากไฟล์นี้)?`)) return;
            setDoing(x.file);
            try { await onRemove(x.file); setList((l) => l?.filter((y) => y.file !== x.file) ?? null); } catch (e) { setErr(e instanceof Error ? e.message : 'ลบไม่สำเร็จ'); } finally { setDoing(''); }
          }} className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg px-2.5 text-sm font-semibold text-[var(--danger)] hover:bg-red-500/10 disabled:opacity-50">
            {doing === x.file && <Loader2 size={14} className="animate-spin" />}ลบ
          </button>
        </div>
      ))}
    </div>
  );
}

interface Row { sheet: string; mode: Mode; item: SItem; date: Date; qty: number; ch: Channel | null; chName: string; branch: string; price: number | null; lot: string; who: string }

export function HistoryImport({ onClose }: { onClose: () => void }) {
  const { items, branchList, demo, mutate } = useStock();
  const { user } = useAuth();
  const [file, setFile] = useState('');
  const [plans, setPlans] = useState<SheetPlan[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [moveStock, setMoveStock] = useState(false);
  const [buddyBills, setBuddyBills] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);
  const [step, setStep] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [negBlocked, setNegBlocked] = useState(false);
  const [toSheet, setToSheet] = useState(false);
  const [urls, setUrls] = useState<{ out: string; in: string }>({ out: '', in: '' });
  useEffect(() => { loadSheetUrls().then(setUrls).catch(() => {}); }, []);
  /** Remove one earlier import: web rows + Buddy bills, and its rows in the sheets when they run v7. */
  const removeImport = async (f: string) => {
    await clearImport(`นำเข้า[${f}]`, () => {});
    for (const url of [urls.out, urls.in].map((u) => u.trim()).filter(Boolean)) {
      try { const p = await postSheet(url, { act: 'ping' }); if ((p.version ?? 0) >= 7) await postSheet(url, { act: 'bulkClear', tag: f }); } catch { /* sheet not reachable: web rows are gone anyway */ }
    }
  };

  const byCode = useMemo(() => {
    const m = new Map<string, SItem>();
    for (const i of items) for (const c of [i.barcode, i.sku]) { const k = (c || '').trim(); if (k) m.set(k, i); }
    for (const i of items) for (const c of [i.barcode, i.sku]) { const k = noZeros((c || '').trim()); if (k && !m.has(k)) m.set(k, i); } // 0 นำหน้า
    return m;
  }, [items]);
  const patch = (name: string, p: Partial<SheetPlan>) => setPlans((ps) => ps.map((x) => (x.name === name ? { ...x, ...p } : x)));

  const onFile = async (f: File) => {
    setMsg(null); setFile(f.name);
    const book = read(await f.arrayBuffer(), { cellDates: true });
    const ps = book.SheetNames.map((n) => planSheet(book, n, branchList, branchList[0]?.id ?? ''));
    setPlans(ps);
    setOpen(null);
  };

  const parsed = useMemo(() => {
    const ok: Row[] = [];
    let noSku = 0, badRow = 0, cancelled = 0, future = 0;
    const tomorrow = Date.now() + 864e5;
    let first = Infinity, last = -Infinity;
    const missing = new Set<string>();
    for (const p of plans) {
      if (!p.on) continue;
      const chans = p.mode === 'out' ? OUT_CHANNELS : IN_CHANNELS;
      const get = (r: unknown[], f: Field) => (p.map[f] != null ? r[p.map[f]!] : '');
      for (const r of p.body) {
        if (/ยกเลิก/.test(String(get(r, 'status')))) { cancelled++; continue; }
        const code = skuOf(get(r, 'sku')), date = toDate(get(r, 'date')), qty = Math.round(Math.abs(Number(String(get(r, 'qty')).replace(/,/g, ''))));
        if (!code || !date || !qty) { badRow++; continue; }
        // A date after today means the year was read wrong (e.g. a re-saved file): skip it rather than file it in the future.
        if (date.getTime() > tomorrow) { future++; continue; }
        const item = byCode.get(code) ?? byCode.get(noZeros(code));
        if (!item) { noSku++; missing.add(code); continue; }
        const chName = String(get(r, 'ch')).trim();
        const ch = chans.find((c) => clean(c.name) === clean(chName)) ?? null;
        const bName = String(get(r, 'branch')).trim();
        const branch = (bName && branchList.find((b) => clean(b.name) === clean(bName) || clean(bName).includes(clean(b.name)))?.id) || p.branch;
        const rawPrice = get(r, p.mode === 'out' ? 'price' : 'cost');
        const price = String(rawPrice).trim() === '' ? null : Number(String(rawPrice).replace(/,/g, ''));
        ok.push({ sheet: p.name, mode: p.mode, item, date, qty, ch, chName, branch, price: price != null && Number.isFinite(price) ? price : null, lot: String(get(r, 'lot')).trim(), who: String(get(r, 'user')).trim() });
      }
    }
    for (const x of ok) { const t = x.date.getTime(); if (t < first) first = t; if (t > last) last = t; }
    return { ok, noSku, badRow, cancelled, future, first: ok.length ? new Date(first) : null, last: ok.length ? new Date(last) : null, missing: [...missing].slice(0, 12), out: ok.filter((x) => x.mode === 'out'), in: ok.filter((x) => x.mode === 'in') };
  }, [plans, byCode, branchList]);
  const buddyCount = parsed.out.filter((x) => x.ch?.bill).length;

  const run = async () => {
    if (!parsed.ok.length || demo) return;
    setBusy(true); setDone(0); setMsg(null); setNegBlocked(false); setStep('กำลังตรวจว่าเคยนำเข้าไฟล์นี้หรือยัง…');
    let saved = 0;
    try {
      const tag = `นำเข้า[${file}]`;
      const { count } = await supabase.from('stock_movements').select('id', { count: 'exact', head: true }).like('reason', `%${tag}%`).neq('movement_type', 'adjust');
      if (count) {
        if (!window.confirm(`ไฟล์ "${file}" เคยนำเข้าแล้ว ${num(count)} รายการ (อาจค้างครึ่งทางจากครั้งก่อน)\n\nกด OK = ลบของเดิมจากไฟล์นี้ทั้งหมด (รวมบิลบัดดี้ที่สร้างจากไฟล์นี้) แล้วนำเข้าใหม่ ไม่ซ้ำ\nกด Cancel = ยกเลิก`)) { setBusy(false); return; }
        await clearImport(tag, setStep);
      }
      setStep('');
      const pids: Record<string, string | null> = {};
      if (buddyBills) for (const p of new Set(parsed.out.map((x) => x.ch?.bill).filter((b) => !!b))) pids[p!] = await partnerId(p!);
      let bills = 0;
      for (let i = 0; i < parsed.ok.length; i += 200) {
        const chunk = parsed.ok.slice(i, i + 200);
        const units = chunk.map((x) => { const u = x.price ?? (x.mode === 'out' && x.ch ? unitPrice(x.item, x.ch) : 0); return Number.isFinite(u) ? u : 0; });
        const rows = chunk.map((x, k) => {
          const pid = buddyBills && x.ch?.bill ? pids[x.ch.bill] ?? null : null;
          return {
            product_id: x.item.id, branch_id: x.branch, movement_type: x.mode === 'out' ? 'withdraw' : 'receive', quantity: x.qty, created_at: x.date.toISOString(), created_by: user?.id ?? null,
            reason: `${x.mode === 'out' ? 'ยิงเบิก' : 'ยิงรับ'} · ${x.chName || '-'}${x.lot ? ` · ล็อต${x.lot}` : ''}${x.who ? ` · ${x.who}` : ''} · ${tag}`,
            // Every row carries the same keys: a bulk insert sends null for a key missing on some rows,
            // and unit_price / total_amount are NOT NULL.
            withdraw_type: x.mode === 'out' ? x.ch?.wt ?? null : null,
            unit_price: x.mode === 'out' ? units[k] : 0,
            total_amount: x.mode === 'out' ? units[k] * x.qty : 0,
            unit_cost: x.mode === 'in' ? units[k] || null : null,
            partner_id: pid,
          };
        });
        const { data, error } = await supabase.from('stock_movements').insert(rows).select('id');
        if (error) throw new Error(error.message);
        saved += rows.length;
        if (buddyBills) {
          const billRows = chunk.flatMap((x, k) => (x.mode !== 'out' || !x.ch?.bill) ? [] : [{
            partner: x.ch.bill, partner_id: pids[x.ch.bill] ?? null, product_id: x.item.id, product_name: x.item.name, product_sku: x.item.sku || x.item.barcode, product_image_url: x.item.image,
            lot_label: /เก่า|old/i.test(x.lot) ? 'old' : 'new', quantity: x.qty, unit_price: units[k], discount_value: 0, total_amount: units[k] * x.qty, branch_id: x.branch,
            withdraw_type: x.ch.wt, stock_movement_id: (data?.[k] as { id: string } | undefined)?.id ?? null, bill_status: 'unpaid', is_billed: false, created_at: x.date.toISOString(),
          }]);
          if (billRows.length) { const r = await supabase.from('partner_bills').insert(billRows); if (r.error) throw new Error(`บิลรอวางบิล: ${r.error.message}`); bills += billRows.length; }
        }
        setDone(saved); setStep('');
      }
      // Optional: move stock by the net amount per product and branch (one adjust each).
      let moved = 0;
      if (moveStock) {
        setStep('กำลังปรับยอดสต๊อก…');
        const net = new Map<string, { item: SItem; branch: string; qty: number }>();
        for (const x of parsed.ok) { const k = `${x.item.id}|${x.branch}`; const v = net.get(k) ?? { item: x.item, branch: x.branch, qty: 0 }; v.qty += x.mode === 'in' ? x.qty : -x.qty; net.set(k, v); }
        for (const v of net.values()) {
          if (!v.qty) continue;
          const meta = { type: 'adjust' as const, reason: `ปรับยอดตาม${tag}` };
          const m: Mode = v.qty > 0 ? 'in' : 'out';
          const parts = m === 'in' ? await put(v.item, v.branch, v.qty, meta, user?.id ?? null) : await take(v.item, v.branch, -v.qty, meta, user?.id ?? null);
          mutate((it) => applyParts(it, v.item.id, m, parts, 1));
          moved++;
        }
      }
      // Optional: copy the rows into the scan history of the Google Sheets (เบิกออก / รับเข้า files).
      let sheetNote = '';
      if (toSheet) {
        const parts: string[] = [];
        for (const m of ['out', 'in'] as const) {
          const list = m === 'out' ? parsed.out : parsed.in, url = urls[m].trim(), label = m === 'out' ? 'เบิกออก' : 'รับเข้า';
          if (!list.length) continue;
          if (!url) { parts.push(`ชีต${label}: ยังไม่ได้เชื่อม`); continue; }
          setStep(`กำลังตรวจชีต${label}…`);
          const ping = await postSheet(url, { act: 'ping' });
          if (!((ping.version ?? 0) >= 7)) throw new Error(`ชีต${label}ยังใช้โค้ด Apps Script เก่า: วางโค้ด v7 → ตั้งค่าครั้งแรก → ทำให้ใช้งานได้เวอร์ชันใหม่ แล้วนำเข้าใหม่ (ข้อมูลในเว็บไม่ซ้ำ)`);
          setStep(`กำลังลบของเดิมจากไฟล์นี้ในชีต${label}…`);
          await postSheet(url, { act: 'bulkClear', tag: file });
          let added = 0, dup = 0, miss = 0;
          for (let i = 0; i < list.length; i += 250) {
            setStep(`กำลังลงชีต${label}… ${num(i)} / ${num(list.length)}`);
            const rows: BulkRow[] = list.slice(i, i + 250).map((x) => ({
              ts: x.date.getTime(), branch: branchList.find((b) => b.id === x.branch)?.name ?? '', sku: x.item.sku || x.item.barcode, ch: x.chName,
              qty: x.qty, unit: x.price, lot: x.lot, user: x.who || 'นำเข้า',
            }));
            const r = await postSheet(url, { act: 'bulk', tag: file, rows });
            added += r.added ?? 0; dup += r.dup ?? 0; miss += (r.noSku ?? 0) + (r.noBranch ?? 0);
          }
          parts.push(`ชีต${label} +${num(added)}${dup ? ` (มีอยู่แล้ว ${num(dup)})` : ''}${miss ? ` · ไม่พบ SKU/สาขาในชีต ${num(miss)}` : ''}`);
        }
        sheetNote = parts.length ? ` · ${parts.join(' · ')}` : '';
      }
      setMsg({ ok: true, text: `นำเข้าแล้ว ${num(saved)} รายการ (เบิกออก ${num(parsed.out.length)} · รับเข้า ${num(parsed.in.length)})${bills ? ` · บิลรอวางบิล ${num(bills)}` : ''}${moveStock ? ` · ปรับสต๊อก ${num(moved)} สินค้า` : ' · ไม่ได้แตะยอดสต๊อก'}${sheetNote}` });
    } catch (e) {
      const m = e instanceof Error ? e.message : 'นำเข้าไม่สำเร็จ';
      if (m === NEG_BLOCKED) setNegBlocked(true);
      // History rows already written stay written: say so, so nobody imports the same file twice.
      setMsg({ ok: false, text: saved && m === NEG_BLOCKED ? `บันทึกประวัติแล้ว ${num(saved)} รายการ แต่ปรับยอดสต๊อกไม่ครบ: ${m}` : m });
    } finally { setBusy(false); }
  };

  const sel = 'h-9 rounded-lg border-0 bg-[var(--bg)] text-sm ring-1 ring-inset ring-[var(--line)]';
  return (
    <Modal open onClose={busy ? () => {} : onClose} title="นำเข้าประวัติเบิกออก / รับเข้า" subtitle="ไฟล์ Excel / CSV · เลือกได้หลายชีตพร้อมกัน (เช่น ชีตยิงทุกสาขา)" icon={<History size={20} />} size="xl"
      footer={<><Button variant="tertiary" onClick={onClose} disabled={busy}>ปิด</Button><Button onClick={run} loading={busy} disabled={!parsed.ok.length || busy || demo}>นำเข้า {num(parsed.ok.length)} รายการ</Button></>}>
      <div className="space-y-4 text-sm">
        {plans.length === 0 && !demo && <PastImports busy={busy} onRemove={removeImport} />}
        {plans.length === 0 && (
          <div className="space-y-2 rounded-2xl bg-sky-500/5 p-3 ring-1 ring-inset ring-sky-500/20">
            <p className="flex items-center gap-1.5 font-bold text-[var(--ink)]"><Info size={16} className="text-sky-600" />ไฟล์ต้องเป็นแบบนี้</p>
            <ul className="space-y-1 text-[var(--ink-2)]">
              <li>• ไฟล์ <b>.xlsx</b> หรือ <b>.csv</b> · มีแถวหัวตาราง แล้วแถวละ 1 รายการ · <b>1 ชีต = เบิกออก หรือ รับเข้า</b> (หลายชีตได้)</li>
              <li>• คอลัมน์ที่ <b className="text-[var(--danger)]">ต้องมี</b>: <b>วันที่</b> · <b>SKU</b> (บาร์โค้ด) · <b>จำนวน</b></li>
              <li>• ใส่เพิ่มได้: สาขา · ช่องทาง / ประเภทรับเข้า · ราคา/ชิ้น หรือ ทุน/ชิ้น · ล็อต · ผู้ยิง · สถานะ (แถวที่ "ยกเลิก" จะข้าม)</li>
              <li>• วันที่: <b>01/11/2026</b> หรือ <b>01/11/2569</b> ใส่เวลาได้ · SKU ต้องตรงกับสินค้าในเว็บ</li>
              <li>• ไฟล์จากชีตยิง <b>2-เบิกออก / 3-รับเข้า</b>: ไฟล์ → ดาวน์โหลด → .xlsx แล้วนำเข้าได้เลย</li>
            </ul>
            <button onClick={() => downloadTemplate(branchList)} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-sky-600 px-3 font-semibold text-white hover:bg-sky-700">
              <Download size={15} />ดาวน์โหลดแม่แบบ (.xlsx)
            </button>
          </div>
        )}

        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[var(--line)] p-5 font-semibold text-[var(--ink-2)] hover:border-[var(--brand)]">
          <FileUp size={18} />{file || 'เลือกไฟล์ .xlsx / .csv'}
          <input type="file" accept=".xlsx,.xls,.csv" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />
        </label>

        {plans.length > 0 && (
          <div className="overflow-hidden rounded-xl ring-1 ring-inset ring-[var(--line)]">
            <p className="bg-[var(--bg)] px-3 py-2 text-xs font-bold text-[var(--ink-3)]">ชีตในไฟล์ · ติ๊กชีตที่จะนำเข้า</p>
            <ul className="divide-y divide-[var(--line)]">
              {plans.map((p) => {
                const ok = p.head.length > 0;
                return (
                  <li key={p.name} className="px-3 py-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="flex min-w-0 flex-1 basis-48 items-center gap-2">
                        <input type="checkbox" checked={p.on} disabled={!ok} onChange={(e) => patch(p.name, { on: e.target.checked })} className="h-5 w-5 rounded" />
                        <span className={`truncate font-semibold ${ok ? 'text-[var(--ink)]' : 'text-[var(--ink-3)]'}`}>{p.name}</span>
                        <span className="num shrink-0 text-xs text-[var(--ink-3)]">{ok ? `${num(p.body.length)} แถว` : 'ไม่พบหัวตาราง วันที่ / SKU / จำนวน'}</span>
                      </label>
                      {ok && <>
                        <select value={p.mode} onChange={(e) => patch(p.name, { mode: e.target.value as Mode })} aria-label={`ประเภท ${p.name}`} className={`${sel} font-bold ${p.mode === 'out' ? 'text-red-600' : 'text-emerald-600'}`}>
                          <option value="out">เบิกออก</option><option value="in">รับเข้า</option>
                        </select>
                        {p.map.branch == null && (
                          <select value={p.branch} onChange={(e) => patch(p.name, { branch: e.target.value })} aria-label={`สาขา ${p.name}`} className={sel}>
                            {branchList.map((b) => <option key={b.id} value={b.id}>สาขา {b.name}</option>)}
                          </select>
                        )}
                        <button onClick={() => setOpen(open === p.name ? null : p.name)} className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2 text-xs font-semibold text-[var(--ink-3)] hover:bg-[var(--bg)]">
                          คอลัมน์<ChevronDown size={14} className={open === p.name ? 'rotate-180' : ''} />
                        </button>
                      </>}
                    </div>
                    {open === p.name && ok && (
                      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
                        {FIELDS.map((f) => (
                          <label key={f.key} className="block">
                            <span className="mb-0.5 block text-[11px] text-[var(--ink-2)]">{f.label}{f.need && <b className="text-[var(--danger)]"> *</b>}</span>
                            <select value={p.map[f.key] ?? ''} onChange={(e) => patch(p.name, { map: { ...p.map, [f.key]: e.target.value === '' ? undefined : Number(e.target.value) } })} className={`${sel} w-full`}>
                              <option value="">— ไม่มี —</option>{p.head.map((h, i) => h && <option key={i} value={i}>{h}</option>)}
                            </select>
                          </label>
                        ))}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {plans.length > 0 && (
          <div className="rounded-xl bg-[var(--bg)] p-3 ring-1 ring-inset ring-[var(--line)]">
            <p className="font-semibold text-[var(--ink)]">พร้อมนำเข้า <b className="text-emerald-600">{num(parsed.ok.length)}</b> รายการ ·
              <span className="text-red-600"> เบิกออก {num(parsed.out.length)}</span> ({num(parsed.out.reduce((s, x) => s + x.qty, 0))} ชิ้น) ·
              <span className="text-emerald-600"> รับเข้า {num(parsed.in.length)}</span> ({num(parsed.in.reduce((s, x) => s + x.qty, 0))} ชิ้น)</p>
            {parsed.first && parsed.last && (
              <p className="mt-1 text-sm text-[var(--ink-2)]">วันที่ในไฟล์: <b className="num">{parsed.first.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })}</b> ถึง <b className="num">{parsed.last.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })}</b> <span className="text-xs text-[var(--ink-3)]">(ปี พ.ศ.) ดูให้ตรงก่อนกดนำเข้า</span></p>
            )}
            {parsed.future > 0 && <p className="mt-1 text-xs font-semibold text-[var(--danger)]">ข้าม {num(parsed.future)} แถวที่วันที่เลยวันนี้ไป (ปีน่าจะผิด) ตรวจคอลัมน์วันที่ในไฟล์</p>}
            {(parsed.noSku > 0 || parsed.badRow > 0 || parsed.cancelled > 0) && (
              <p className="mt-1 text-xs text-[var(--ink-3)]">ข้าม: ไม่พบ SKU ในระบบ {num(parsed.noSku)}{parsed.missing.length ? ` (เช่น ${parsed.missing.join(', ')})` : ''} · ข้อมูลไม่ครบ {num(parsed.badRow)} · ยกเลิกแล้ว {num(parsed.cancelled)}</p>
            )}
          </div>
        )}

        {plans.length > 0 && (
          <div className="space-y-2">
            <label className="flex items-start gap-2 rounded-xl p-2 ring-1 ring-inset ring-[var(--line)]">
              <input type="checkbox" checked={moveStock} onChange={(e) => setMoveStock(e.target.checked)} className="mt-0.5 h-5 w-5 rounded" />
              <span><b>ปรับยอดสต๊อกตามไฟล์ด้วย</b> (เข้า − ออก ต่อสินค้าต่อสาขา)<br /><span className="text-xs text-[var(--ink-3)]">ปกติไม่ต้องติ๊ก: นำเข้าเป็นประวัติอย่างเดียว แล้วไปออดิตยอดจริงในหน้าสต๊อก</span></span>
            </label>
            {buddyCount > 0 && (
              <label className="flex items-start gap-2 rounded-xl p-2 ring-1 ring-inset ring-[var(--line)]">
                <input type="checkbox" checked={buddyBills} onChange={(e) => setBuddyBills(e.target.checked)} className="mt-0.5 h-5 w-5 rounded" />
                <span><b>สร้างบิลรอวางบิลด้วย</b> ({num(buddyCount)} แถวที่ช่องทาง "ขายบัดดี้รอวางบิล" / "ขายNikkeรอวางบิล")<br /><span className="text-xs text-[var(--ink-3)]">ปกติไม่ต้องติ๊ก ถ้าบิลเก่าดูแลในไฟล์ Buddy อยู่แล้ว</span></span>
              </label>
            )}
            <label className={`flex items-start gap-2 rounded-xl p-2 ring-1 ring-inset ring-[var(--line)] ${urls.out || urls.in ? '' : 'opacity-60'}`}>
              <input type="checkbox" checked={toSheet} disabled={!urls.out && !urls.in} onChange={(e) => setToSheet(e.target.checked)} className="mt-0.5 h-5 w-5 rounded" />
              <span><b>ลงประวัติยิงใน Google Sheet ด้วย</b> (ไฟล์เบิกออก / รับเข้า){!urls.out && !urls.in && ' · ยังไม่ได้เชื่อมชีตในหน้ายิงสินค้า'}<br /><span className="text-xs text-[var(--ink-3)]">ลงชีตยิงของแต่ละสาขาตามวันที่ · แถวที่ชีตมีอยู่แล้วจะข้าม · ไม่แตะยอดคงเหลือในชีต · ต้องใช้ Apps Script v7 · ไฟล์ใหญ่ใช้เวลาหลายนาที อย่าปิดหน้านี้</span></span>
            </label>
          </div>
        )}

        {busy && <p className="flex items-center gap-2 font-semibold"><Loader2 size={16} className="animate-spin" />{step || `กำลังนำเข้า… ${num(done)} / ${num(parsed.ok.length)}`}</p>}
        {negBlocked && <NegCallout onClose={() => setNegBlocked(false)} />}
        {msg && <p className={`rounded-xl p-2.5 font-semibold ${msg.ok ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'bg-red-500/10 text-[var(--danger)]'}`}>{msg.text}</p>}
        {demo && <p className="text-xs text-[var(--ink-3)]">โหมดตัวอย่าง: นำเข้าจริงไม่ได้ จนกว่าจะนำเข้าชุดสินค้า</p>}
      </div>
    </Modal>
  );
}
