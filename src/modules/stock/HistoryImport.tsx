import { useMemo, useState } from 'react';
import { FileUp, History, Loader2 } from 'lucide-react';
import { read, utils, type WorkBook } from 'xlsx';
import { Button, Modal } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import type { SItem } from './data';
import { num, useStock } from './parts';
import { IN_CHANNELS, OUT_CHANNELS, type Channel } from './scan/channels';
import { applyParts, buddyId, put, take, unitPrice } from './scan/scanDb';

/**
 * Import old scan history (เบิกออก / รับเข้า / Buddy sheets, or any table with date, SKU and quantity).
 * Default: history only (stock counts untouched, audit them later). Optionally also move stock by the net amount.
 */
type Field = 'date' | 'sku' | 'qty' | 'ch' | 'branch' | 'price' | 'lot' | 'user' | 'status';
const FIELDS: { key: Field; label: string; need?: boolean; alias: RegExp }[] = [
  { key: 'date', label: 'วันที่', need: true, alias: /^(วันที่|วันเวลา|วันที่-เวลา|date)/i },
  { key: 'sku', label: 'SKU / บาร์โค้ด', need: true, alias: /(sku|บาร์โค้ด|barcode|รหัสสินค้า)/i },
  { key: 'qty', label: 'จำนวน', need: true, alias: /^(จำนวน|qty|quantity)$/i },
  { key: 'ch', label: 'ช่องทาง / ประเภท', alias: /(ช่องทาง|ประเภทรับเข้า|ประเภท|platform|channel)/i },
  { key: 'branch', label: 'สาขา', alias: /^สาขา/i },
  { key: 'price', label: 'ราคา/ชิ้น', alias: /^(ราคา|ราคา\/ชิ้น|ราคาต่อชิ้น|price)$/i },
  { key: 'lot', label: 'ล็อต', alias: /^ล็อต/i },
  { key: 'user', label: 'ผู้ยิง', alias: /(ผู้ยิง|ผู้บันทึก|พนักงาน|user)/i },
  { key: 'status', label: 'สถานะ / ติ๊ก', alias: /(สถานะ|ติ๊ก)/i },
];

const clean = (s: unknown) => String(s ?? '').replace(/\s|\./g, '').toLowerCase();
const skuOf = (v: unknown) => (typeof v === 'number' ? Math.round(v).toString() : String(v ?? '').trim().replace(/^'/, '').replace(/\s/g, ''));

/** Excel date, or "dd/mm/yyyy [hh:mm[:ss]]" (Buddhist years are converted), or ISO. */
function toDate(v: unknown): Date | null {
  if (v instanceof Date && !isNaN(v.getTime())) return v;
  if (typeof v === 'number') return new Date(Math.round((v - 25569) * 864e5));
  const s = String(v ?? '').trim();
  const m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) {
    let y = Number(m[3]); if (y < 100) y += 2000; if (y > 2400) y -= 543;
    const d = new Date(y, Number(m[2]) - 1, Number(m[1]), Number(m[4] ?? 12), Number(m[5] ?? 0), Number(m[6] ?? 0));
    return isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

export function HistoryImport({ onClose }: { onClose: () => void }) {
  const { items, branchList, demo, mutate } = useStock();
  const { user } = useAuth();
  const [wb, setWb] = useState<WorkBook | null>(null);
  const [file, setFile] = useState('');
  const [sheet, setSheet] = useState('');
  const [mode, setMode] = useState<'out' | 'in'>('out');
  const [map, setMap] = useState<Partial<Record<Field, number>>>({});
  const [defBranch, setDefBranch] = useState(branchList[0]?.id ?? '');
  const [defCh, setDefCh] = useState('');
  const [moveStock, setMoveStock] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const chans = mode === 'out' ? OUT_CHANNELS : IN_CHANNELS;
  const byCode = useMemo(() => { const m = new Map<string, SItem>(); for (const i of items) { if (i.barcode) m.set(i.barcode, i); if (i.sku) m.set(i.sku, i); } return m; }, [items]);

  // Header row = first row (of the first 30) that names at least 3 known columns.
  const table = useMemo(() => {
    if (!wb || !sheet) return null;
    const rows = utils.sheet_to_json<unknown[]>(wb.Sheets[sheet], { header: 1, raw: true, defval: '' });
    let h = -1;
    for (let i = 0; i < Math.min(30, rows.length); i++) if (rows[i].filter((c) => FIELDS.some((f) => f.alias.test(String(c).trim()))).length >= 3) { h = i; break; }
    if (h < 0) return { head: [] as string[], body: [] as unknown[][] };
    return { head: rows[h].map((c) => String(c).trim()), body: rows.slice(h + 1).filter((r) => r.some((c) => String(c).trim() !== '')) };
  }, [wb, sheet]);

  const pickSheet = (name: string, book = wb) => {
    setSheet(name);
    const lname = name.toLowerCase();
    setMode(/รับ|in\b/.test(lname) ? 'in' : 'out');
    if (/buddy|บัดดี้/.test(lname)) setDefCh('ขายบัดดี้รอวางบิล');
    const b = branchList.find((x) => clean(name).includes(clean(x.name)));
    if (b) setDefBranch(b.id);
    if (!book) return;
    const rows = utils.sheet_to_json<unknown[]>(book.Sheets[name], { header: 1, raw: true, defval: '' });
    for (let i = 0; i < Math.min(30, rows.length); i++) {
      const head = rows[i].map((c) => String(c).trim());
      if (head.filter((c) => FIELDS.some((f) => f.alias.test(c))).length < 3) continue;
      const m: Partial<Record<Field, number>> = {};
      for (const f of FIELDS) { const k = head.findIndex((c) => f.alias.test(c)); if (k >= 0) m[f.key] = k; }
      setMap(m); return;
    }
    setMap({});
  };

  const onFile = async (f: File) => {
    setMsg(null); setFile(f.name);
    const book = read(await f.arrayBuffer(), { cellDates: true });
    setWb(book);
    pickSheet(book.SheetNames.find((n) => /ยิง|buddy|บัดดี้|เบิก|รับ|ประวัติ/i.test(n)) ?? book.SheetNames[0], book);
  };

  const parsed = useMemo(() => {
    if (!table) return null;
    const get = (r: unknown[], f: Field) => (map[f] != null ? r[map[f]!] : '');
    const ok: { item: SItem; date: Date; qty: number; ch: Channel | null; chName: string; branch: string; price: number | null; lot: string; who: string; paid: boolean }[] = [];
    let noSku = 0, badRow = 0, cancelled = 0;
    const missing = new Set<string>();
    for (const r of table.body) {
      const status = String(get(r, 'status'));
      if (/ยกเลิก/.test(status)) { cancelled++; continue; }
      const code = skuOf(get(r, 'sku')), date = toDate(get(r, 'date')), qty = Math.round(Math.abs(Number(String(get(r, 'qty')).replace(/,/g, ''))));
      if (!code || !date || !qty) { badRow++; continue; }
      const item = byCode.get(code) ?? byCode.get(code.replace(/^0+/, ''));
      if (!item) { noSku++; missing.add(code); continue; }
      const chName = String(get(r, 'ch')).trim() || defCh;
      const ch = chans.find((c) => clean(c.name) === clean(chName)) ?? null;
      const bName = String(get(r, 'branch')).trim();
      const branch = (bName && branchList.find((b) => clean(b.name) === clean(bName) || clean(bName).includes(clean(b.name)))?.id) || defBranch;
      const p = Number(String(get(r, 'price')).replace(/,/g, ''));
      const tick = get(r, 'status');
      ok.push({ item, date, qty, ch, chName, branch, price: Number.isFinite(p) && String(get(r, 'price')) !== '' ? p : null, lot: String(get(r, 'lot')).trim(), who: String(get(r, 'user')).trim(),
        paid: tick === true || /✓|วางบิลแล้ว|true|paid/i.test(String(tick)) });
    }
    return { ok, noSku, badRow, cancelled, missing: [...missing].slice(0, 12) };
  }, [table, map, byCode, chans, defCh, defBranch, branchList]);

  const run = async () => {
    if (!parsed?.ok.length || demo) return;
    setBusy(true); setDone(0); setMsg(null);
    try {
      const tag = `นำเข้า[${file}]`;
      const { count } = await supabase.from('stock_movements').select('id', { count: 'exact', head: true }).like('reason', `%${tag}%`);
      if (count && !window.confirm(`ไฟล์ "${file}" เคยนำเข้าแล้ว ${count} รายการ นำเข้าซ้ำ?`)) { setBusy(false); return; }
      const pid = await buddyId();
      let saved = 0, bills = 0;
      for (let i = 0; i < parsed.ok.length; i += 200) {
        const chunk = parsed.ok.slice(i, i + 200);
        const units = chunk.map((x) => x.price ?? (mode === 'out' && x.ch ? unitPrice(x.item, x.ch) : 0));
        const rows = chunk.map((x, k) => {
          const isBuddy = x.ch?.wt === 'buddy_credit';
          const unit = units[k];
          return {
            product_id: x.item.id, branch_id: x.branch, movement_type: mode === 'out' ? 'withdraw' : 'receive', quantity: x.qty, created_at: x.date.toISOString(), created_by: user?.id ?? null,
            reason: `${mode === 'out' ? 'ยิงเบิก' : 'ยิงรับ'} · ${x.chName || '-'}${x.lot ? ` · ล็อต${x.lot}` : ''}${x.who ? ` · ${x.who}` : ''} · ${tag}`,
            ...(mode === 'out' ? { withdraw_type: x.ch?.wt ?? null, unit_price: unit, total_amount: unit * x.qty, ...(isBuddy && pid ? { partner_id: pid } : {}) } : { unit_cost: unit || null }),
          };
        });
        const { data, error } = await supabase.from('stock_movements').insert(rows).select('id');
        if (error) throw new Error(error.message);
        saved += rows.length;
        // Buddy rows also become partner bills (ticked rows = already billed).
        const billRows = chunk.flatMap((x, k) => {
          if (mode !== 'out' || x.ch?.wt !== 'buddy_credit') return [];
          const unit = units[k];
          return [{ partner: 'buddy', partner_id: pid, product_id: x.item.id, product_name: x.item.name, product_sku: x.item.sku || x.item.barcode, product_image_url: x.item.image,
            lot_label: /เก่า|old/i.test(x.lot) ? 'old' : 'new', quantity: x.qty, unit_price: unit, discount_value: 0, total_amount: unit * x.qty, branch_id: x.branch,
            withdraw_type: 'buddy_credit', stock_movement_id: (data?.[k] as { id: string } | undefined)?.id ?? null,
            bill_status: x.paid ? 'paid' : 'unpaid', is_billed: x.paid, billed_at: x.paid ? x.date.toISOString() : null, created_at: x.date.toISOString() }];
        });
        if (billRows.length) { const r = await supabase.from('partner_bills').insert(billRows); if (r.error) throw new Error(`บิลบัดดี้: ${r.error.message}`); bills += billRows.length; }
        setDone(saved);
      }
      // Optional: move stock by the net amount per product and branch (one adjust each).
      let moved = 0;
      if (moveStock) {
        const net = new Map<string, { item: SItem; branch: string; qty: number }>();
        for (const x of parsed.ok) { const k = `${x.item.id}|${x.branch}`; const v = net.get(k) ?? { item: x.item, branch: x.branch, qty: 0 }; v.qty += x.qty; net.set(k, v); }
        for (const v of net.values()) {
          const meta = { type: 'adjust' as const, reason: `ปรับยอดตาม${tag}` };
          const parts = mode === 'out' ? await take(v.item, v.branch, v.qty, meta, user?.id ?? null) : await put(v.item, v.branch, v.qty, meta, user?.id ?? null);
          mutate((it) => applyParts(it, v.item.id, mode, parts, 1));
          moved++;
        }
      }
      setMsg({ ok: true, text: `นำเข้าประวัติแล้ว ${num(saved)} รายการ${bills ? ` · บิลบัดดี้ ${num(bills)}` : ''}${moveStock ? ` · ปรับสต๊อก ${num(moved)} สินค้า` : ' · ไม่ได้แตะยอดสต๊อก'}` });
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'นำเข้าไม่สำเร็จ' }); } finally { setBusy(false); }
  };

  const sel = 'h-10 w-full rounded-xl border-0 bg-[var(--bg)] text-sm ring-1 ring-inset ring-[var(--line)]';
  return (
    <Modal open onClose={busy ? () => {} : onClose} title="นำเข้าประวัติการยิงเก่า" subtitle="ไฟล์ Excel / CSV จากชีตเบิกออก รับเข้า หรือ Buddy" icon={<History size={20} />} size="xl"
      footer={<><Button variant="tertiary" onClick={onClose} disabled={busy}>ปิด</Button><Button onClick={run} loading={busy} disabled={!parsed?.ok.length || busy || demo}>นำเข้า {parsed ? num(parsed.ok.length) : ''} รายการ</Button></>}>
      <div className="space-y-4 text-sm">
        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[var(--line)] p-5 font-semibold text-[var(--ink-2)] hover:border-[var(--brand)]">
          <FileUp size={18} />{file || 'เลือกไฟล์ .xlsx / .csv'}
          <input type="file" accept=".xlsx,.xls,.csv" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />
        </label>

        {wb && (
          <>
            <div className="grid gap-2 sm:grid-cols-4">
              <label className="block"><span className="mb-1 block text-xs font-bold text-[var(--ink-3)]">ชีต</span>
                <select value={sheet} onChange={(e) => pickSheet(e.target.value)} className={sel}>{wb.SheetNames.map((n) => <option key={n}>{n}</option>)}</select></label>
              <label className="block"><span className="mb-1 block text-xs font-bold text-[var(--ink-3)]">ประเภท</span>
                <select value={mode} onChange={(e) => setMode(e.target.value as 'out' | 'in')} className={sel}><option value="out">เบิกออก</option><option value="in">รับเข้า</option></select></label>
              <label className="block"><span className="mb-1 block text-xs font-bold text-[var(--ink-3)]">สาขา (ถ้าไฟล์ไม่มี)</span>
                <select value={defBranch} onChange={(e) => setDefBranch(e.target.value)} className={sel}>{branchList.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
              <label className="block"><span className="mb-1 block text-xs font-bold text-[var(--ink-3)]">ช่องทาง (ถ้าไฟล์ไม่มี)</span>
                <select value={defCh} onChange={(e) => setDefCh(e.target.value)} className={sel}><option value="">— ไม่ระบุ —</option>{chans.map((c) => <option key={c.name}>{c.name}</option>)}</select></label>
            </div>

            {table && (
              <div>
                <p className="mb-1.5 text-xs font-bold text-[var(--ink-3)]">จับคู่คอลัมน์ (ระบบเดาให้แล้ว แก้ได้)</p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {FIELDS.map((f) => (
                    <label key={f.key} className="block">
                      <span className="mb-0.5 block text-xs text-[var(--ink-2)]">{f.label}{f.need && <b className="text-[var(--danger)]"> *</b>}</span>
                      <select value={map[f.key] ?? ''} onChange={(e) => setMap({ ...map, [f.key]: e.target.value === '' ? undefined : Number(e.target.value) })} className={sel}>
                        <option value="">— ไม่มี —</option>{table.head.map((h, i) => h && <option key={i} value={i}>{h}</option>)}
                      </select>
                    </label>
                  ))}
                </div>
                {!table.head.length && <p className="mt-2 text-[var(--danger)]">หาแถวหัวตารางไม่เจอ (ต้องมีคอลัมน์ วันที่ / SKU / จำนวน)</p>}
              </div>
            )}

            {parsed && (
              <div className="rounded-xl bg-[var(--bg)] p-3 ring-1 ring-inset ring-[var(--line)]">
                <p className="font-semibold text-[var(--ink)]">พร้อมนำเข้า <b className="text-emerald-600">{num(parsed.ok.length)}</b> รายการ · ชิ้นรวม {num(parsed.ok.reduce((s, x) => s + x.qty, 0))}
                  {parsed.ok.some((x) => x.ch?.wt === 'buddy_credit') && <> · บัดดี้ {num(parsed.ok.filter((x) => x.ch?.wt === 'buddy_credit').length)} (ขึ้นหน้า Buddy ด้วย)</>}</p>
                {(parsed.noSku > 0 || parsed.badRow > 0 || parsed.cancelled > 0) && (
                  <p className="mt-1 text-xs text-[var(--ink-3)]">ข้าม: ไม่พบ SKU ในระบบ {num(parsed.noSku)}{parsed.missing.length ? ` (เช่น ${parsed.missing.join(', ')})` : ''} · ข้อมูลไม่ครบ {num(parsed.badRow)} · ยกเลิกแล้ว {num(parsed.cancelled)}</p>
                )}
              </div>
            )}

            <label className="flex items-start gap-2 rounded-xl p-2 ring-1 ring-inset ring-[var(--line)]">
              <input type="checkbox" checked={moveStock} onChange={(e) => setMoveStock(e.target.checked)} className="mt-0.5 h-5 w-5 rounded" />
              <span><b>ปรับยอดสต๊อกตามไฟล์ด้วย</b><br /><span className="text-xs text-[var(--ink-3)]">ปกติไม่ต้องติ๊ก: นำเข้าเป็นประวัติอย่างเดียว แล้วไปออดิตยอดจริงในหน้าสต๊อก</span></span>
            </label>
          </>
        )}

        {busy && <p className="flex items-center gap-2 font-semibold"><Loader2 size={16} className="animate-spin" />กำลังนำเข้า… {num(done)} / {num(parsed?.ok.length ?? 0)}</p>}
        {msg && <p className={`rounded-xl p-2.5 font-semibold ${msg.ok ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'bg-red-500/10 text-[var(--danger)]'}`}>{msg.text}</p>}
        {demo && <p className="text-xs text-[var(--ink-3)]">โหมดตัวอย่าง: นำเข้าจริงไม่ได้ จนกว่าจะนำเข้าชุดสินค้า</p>}
      </div>
    </Modal>
  );
}
