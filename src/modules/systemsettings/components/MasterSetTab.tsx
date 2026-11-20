import { useCallback, useEffect, useState } from 'react';
import { PackageCheck, AlertTriangle, CheckCircle2, Trash2, Upload } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, Button, Modal } from '@/components/ui';

/** One product in ชุดสินค้า-นำเข้าเว็บ.json (built from the store's product sheet + master price list + Shopee images). */
interface Row { sku: string; name: string; company: string; cost: number; store: number; shopee: number; lazada: number; tiktok: number; image: string; min: number }

const CONFIRM = 'ใช้ชุดใหม่';

/** The set is picked from the user's computer (never bundled with the site: it holds cost prices). */
async function readSet(file: File): Promise<{ version: string; rows: Row[] }> {
  let j: { version: string; rows: [string, string, string, number, number, number, number, number, string, number][] };
  try { j = JSON.parse(await file.text()); } catch { throw new Error('ไฟล์ไม่ถูกต้อง ต้องเป็นไฟล์ ชุดสินค้า-นำเข้าเว็บ.json'); }
  if (!Array.isArray(j?.rows)) throw new Error('ไฟล์ไม่ถูกต้อง ต้องเป็นไฟล์ ชุดสินค้า-นำเข้าเว็บ.json');
  return { version: j.version, rows: j.rows.map(([sku, name, company, cost, store, shopee, lazada, tiktok, image, min]) => ({ sku: String(sku), name, company, cost: +cost || 0, store: +store || 0, shopee: +shopee || 0, lazada: +lazada || 0, tiktok: +tiktok || 0, image, min: +min || 0 })) };
}

/** Run jobs a few at a time so 2,000 updates finish in minutes, not hours. */
async function pool<T>(items: T[], size: number, fn: (x: T) => Promise<void>, tick: () => void) {
  let i = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (i < items.length) { const x = items[i++]; await fn(x); tick(); }
  }));
}

/**
 * Replace the product list with the new master set.
 * Same SKU = updated in place (stock and history kept). New SKU = created. Products not in the set are set to inactive (hidden, history kept).
 */
export function MasterSetTab({ canEdit }: { canEdit: boolean }) {
  const [set, setSet] = useState<{ version: string; rows: Row[] } | null>(null);
  const [fileName, setFileName] = useState('');
  const [info, setInfo] = useState<{ total: number; update: number; create: number; hide: number } | null>(null);
  const [ask, setAsk] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState('');
  const [done, setDone] = useState(0);
  const [total, setTotal] = useState(0);
  const [err, setErr] = useState('');
  const [result, setResult] = useState('');
  const [partial, setPartial] = useState(false);

  const existing = async () => {
    const out: { id: string; sku: string | null; barcode: string | null }[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from('products').select('id, sku, barcode').range(from, from + 999);
      if (error) throw new Error(error.message);
      out.push(...(data ?? []));
      if (!data || data.length < 1000) return out;
    }
  };

  const check = async (file: File) => {
    setErr(''); setResult(''); setFileName(file.name);
    try {
      const [set, cur] = await Promise.all([readSet(file), existing()]);
      setSet(set);
      const skus = new Set(set.rows.map((r) => r.sku));
      const have = new Set(cur.map((p) => p.sku ?? p.barcode ?? ''));
      setInfo({
        total: set.rows.length,
        update: set.rows.filter((r) => have.has(r.sku)).length,
        create: set.rows.filter((r) => !have.has(r.sku)).length,
        hide: cur.filter((p) => !skus.has(p.sku ?? p.barcode ?? '')).length,
      });
      setAsk(true);
    } catch (e) { setErr(e instanceof Error ? e.message : 'ผิดพลาด'); }
  };

  const run = async () => {
    if (!set) return;
    setAsk(false); setText(''); setBusy(true); setErr(''); setDone(0);
    try {
      const cur = await existing();
      const bySku = new Map<string, string>();
      for (const p of cur) { const k = p.sku ?? p.barcode; if (k && !bySku.has(k)) bySku.set(k, p.id); }
      const skus = new Set(set.rows.map((r) => r.sku));
      const row = (r: Row) => ({ name: r.name, brand: r.company, category: r.company, sku: r.sku, barcode: r.sku, ...(r.image ? { image_url: r.image } : {}), min_stock_alert: r.min || 0, status: 'active' });
      const prices = (r: Row) => ({ cost_price: r.cost, sell_price: r.store, price_storefront: r.store, price_shopee: r.shopee || 0, price_lazada: r.lazada || 0, price_tiktok: r.tiktok || 0 }); // lot prices are NOT NULL

      // 1) hide products that are not in the new set
      const hide = cur.filter((p) => !skus.has(p.sku ?? p.barcode ?? '')).map((p) => p.id);
      setStep('ซ่อนสินค้าเก่าที่ไม่อยู่ในชุดใหม่'); setTotal(hide.length); setDone(0);
      for (let i = 0; i < hide.length; i += 200) {
        const { error } = await supabase.from('products').update({ status: 'inactive' }).in('id', hide.slice(i, i + 200));
        if (error) throw new Error(error.message);
        setDone(Math.min(hide.length, i + 200));
      }

      // 2) create new products (a DB trigger gives each one an empty lot per branch)
      const fresh = set.rows.filter((r) => !bySku.has(r.sku));
      setStep('เพิ่มสินค้าใหม่'); setTotal(fresh.length); setDone(0);
      for (let i = 0; i < fresh.length; i += 100) {
        const chunk = fresh.slice(i, i + 100);
        const { data, error } = await supabase.from('products').insert(chunk.map((r) => ({ ...row(r), product_type: 'plain', base_unit: 'piece' }))).select('id, sku');
        if (error) throw new Error(error.message);
        for (const p of data ?? []) bySku.set(p.sku as string, p.id as string);
        setDone(Math.min(fresh.length, i + 100));
      }

      // 3) update every product + the prices on its lots
      setStep('อัปเดตชื่อ รูป และราคา'); setTotal(set.rows.length); setDone(0);
      const fails: string[] = [];
      await pool(set.rows, 8, async (r) => {
        const id = bySku.get(r.sku);
        if (!id) { fails.push(r.sku); return; }
        const a = await supabase.from('products').update(row(r)).eq('id', id);
        await supabase.rpc('ensure_default_lot_for_product', { p_product_id: id });
        const b = await supabase.from('lots').update(prices(r)).eq('product_id', id).eq('is_active', true);
        if (a.error || b.error) fails.push(`${r.sku}: ${(a.error ?? b.error)?.message}`);
      }, () => setDone((d) => d + 1));

      setPartial(fails.length > 0);
      setResult(`${fails.length ? 'เสร็จบางส่วน ⚠' : 'เสร็จแล้ว ✓'} สินค้าในระบบ ${set.rows.length.toLocaleString()} รายการ · เพิ่มใหม่ ${fresh.length.toLocaleString()} · ซ่อนของเก่า ${hide.length.toLocaleString()}${fails.length ? ` · ไม่สำเร็จ ${fails.length} (${fails.slice(0, 3).join(', ')})` : ''}`);
    } catch (e) { setErr(e instanceof Error ? e.message : 'ผิดพลาด'); } finally { setBusy(false); setStep(''); }
  };

  if (!canEdit) return <Card><CardBody><p className="py-8 text-center text-sm text-surface-500">ไม่มีสิทธิ์</p></CardBody></Card>;
  const pct = total ? Math.round((done / total) * 100) : 0;

  return (
    <div className="space-y-4">
      <Card>
        <CardBody>
          <div className="flex items-start gap-3">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-[var(--brand-50)] text-[var(--brand-600)]"><PackageCheck className="h-6 w-6" /></span>
            <div className="min-w-0">
              <h3 className="text-lg font-bold text-[var(--ink)]">ใช้ชุดสินค้าใหม่</h3>
              <p className="mt-1 text-sm text-[var(--ink-3)]">
                รายชื่อจากชีตสินค้าหน้าร้าน + ราคา Shopee / Lazada / TikTok จากใบราคามาสเตอร์ + รูปจาก Shopee (ตัวไหนไม่มีรูปจะว่างไว้)
              </p>
              <ul className="mt-3 space-y-1 text-sm text-[var(--ink-2)]">
                <li>• SKU ตรงกับของเดิม → อัปเดตชื่อ รูป ราคา (จำนวนสต๊อกและประวัติยังอยู่)</li>
                <li>• SKU ใหม่ → เพิ่มเป็นสินค้าใหม่ทุกสาขา จำนวนเริ่ม 0</li>
                <li>• สินค้าเก่าที่ไม่อยู่ในชุดนี้ → ซ่อน (ไม่ลบประวัติการขาย)</li>
              </ul>
            </div>
          </div>
          <label className={`mt-5 inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-xl bg-[var(--brand)] px-5 text-sm font-semibold text-white ${busy ? 'pointer-events-none opacity-60' : ''}`}>
            <Upload className="h-4 w-4" />เลือกไฟล์ ชุดสินค้า-นำเข้าเว็บ.json
            <input type="file" accept=".json,application/json" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) check(f); }} />
          </label>
          {fileName && <p className="mt-2 text-xs text-[var(--ink-3)]">ไฟล์: {fileName}{set ? ` · ${set.rows.length.toLocaleString()} รายการ` : ''}</p>}
        </CardBody>
      </Card>

      {busy && step && (
        <Card><CardBody>
          <p className="text-sm font-semibold text-[var(--ink)]">{step} · {done.toLocaleString()} / {total.toLocaleString()}</p>
          <div className="mt-2 h-3 overflow-hidden rounded-full bg-[var(--surface)] ring-1 ring-inset ring-[var(--line)]">
            <div className="h-full rounded-full bg-[var(--brand)] transition-all" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-2 text-xs text-[var(--ink-3)]">อย่าปิดหน้านี้จนกว่าจะเสร็จ (ประมาณ 2–5 นาที)</p>
        </CardBody></Card>
      )}
      {err && <p className="flex items-center gap-2 rounded-2xl bg-red-500/10 p-3 text-sm text-[var(--danger)]"><AlertTriangle className="h-4 w-4 shrink-0" />{err}</p>}
      {result && <p className={`flex items-center gap-2 rounded-2xl p-3 text-sm font-semibold ${partial ? 'bg-amber-500/10 text-amber-800 dark:text-amber-200' : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'}`}>{partial ? <AlertTriangle className="h-4 w-4 shrink-0" /> : <CheckCircle2 className="h-4 w-4 shrink-0" />}<span>{result}{partial && <><br />กดเลือกไฟล์แล้วนำเข้าอีกครั้งได้เลย ตัวที่สำเร็จแล้วจะไม่ซ้ำ</>}</span></p>}

      <PurgeOld refreshKey={result} />

      {ask && info && (
        <Modal open onClose={() => setAsk(false)} title="ยืนยันใช้ชุดสินค้าใหม่" tone="warn" icon={<AlertTriangle size={20} />}
          footer={<><Button variant="tertiary" onClick={() => setAsk(false)}>ยกเลิก</Button><Button onClick={run} disabled={text !== CONFIRM}>เริ่มนำเข้า</Button></>}>
          <div className="space-y-3 text-sm">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-[var(--surface)] p-2 ring-1 ring-inset ring-[var(--line)]"><p className="text-xl font-bold">{info.update.toLocaleString()}</p><p className="text-xs text-[var(--ink-3)]">อัปเดต</p></div>
              <div className="rounded-xl bg-emerald-500/10 p-2"><p className="text-xl font-bold text-emerald-700 dark:text-emerald-300">{info.create.toLocaleString()}</p><p className="text-xs text-[var(--ink-3)]">เพิ่มใหม่</p></div>
              <div className="rounded-xl bg-red-500/10 p-2"><p className="text-xl font-bold text-[var(--danger)]">{info.hide.toLocaleString()}</p><p className="text-xs text-[var(--ink-3)]">ซ่อนของเก่า</p></div>
            </div>
            <label className="block">
              <span className="mb-1 block font-semibold">พิมพ์ <code className="text-[var(--danger)]">{CONFIRM}</code> เพื่อยืนยัน</span>
              <input value={text} onChange={(e) => setText(e.target.value)} className="input-field" placeholder={CONFIRM} />
            </label>
          </div>
        </Modal>
      )}
    </div>
  );
}

const PURGE = 'ลบถาวร';

/** Records that point at a product. Daily sales totals (sales_records) do not, so they are never touched. */
const LINKED: { table: string; label: string }[] = [
  { table: 'partner_bills', label: 'บิลขายรอวางบิล / บัดดี้' },
  { table: 'online_order_items', label: 'รายการในออเดอร์ออนไลน์' },
  { table: 'returns', label: 'คืนสินค้า (หน้าร้าน)' },
  { table: 'cs_returns', label: 'คืนสินค้า (บริการลูกค้า)' },
  { table: 'cs_claims', label: 'เคลมสินค้า' },
  { table: 'purchase_request_items', label: 'รายการขอซื้อ' },
  { table: 'purchase_order_items', label: 'รายการสั่งซื้อ' },
];
const chunks = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

/**
 * Permanently delete products hidden by the import (status inactive).
 * Their lots, images and stock movements go with them (ON DELETE CASCADE); sale records stay, unlinked (SET NULL).
 */
function PurgeOld({ refreshKey }: { refreshKey: string }) {
  const [ids, setIds] = useState<string[] | null>(null);
  const [ask, setAsk] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [linked, setLinked] = useState<Record<string, number | null>>({});
  const [pick, setPick] = useState<Record<string, boolean>>(() => Object.fromEntries(LINKED.map((l) => [l.table, true])));

  /** How many linked records each table holds for the hidden products. */
  const countLinked = async (list: string[]) => {
    setLinked(Object.fromEntries(LINKED.map((l) => [l.table, null])));
    for (const l of LINKED) {
      let n = 0;
      for (const c of chunks(list, 100)) {
        const { count: k, error } = await supabase.from(l.table).select('id', { count: 'exact', head: true }).in('product_id', c);
        if (error) { n = -1; break; }
        n += k ?? 0;
      }
      setLinked((x) => ({ ...x, [l.table]: n }));
    }
  };

  const count = useCallback(async () => {
    const out: string[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from('products').select('id').eq('status', 'inactive').range(from, from + 999);
      if (error) { setMsg({ ok: false, text: error.message }); return; }
      out.push(...(data ?? []).map((r) => r.id as string));
      if (!data || data.length < 1000) break;
    }
    setIds(out);
  }, []);
  useEffect(() => { count(); }, [count, refreshKey]);

  const run = async () => {
    if (!ids?.length) return;
    setAsk(false); setText(''); setBusy(true); setDone(0); setMsg(null);
    let ok = 0; const failed: string[] = [];
    let gone = 0; const linkFail: string[] = [];
    for (const l of LINKED) {
      if (!pick[l.table] || !linked[l.table]) continue;
      let left = 0, err = '';
      for (const c of chunks(ids, 100)) {
        const { error } = await supabase.from(l.table).delete().in('product_id', c);
        if (error) { err = error.message; break; }
        // Row security can skip rows without an error: count what is still there.
        const { count: k } = await supabase.from(l.table).select('id', { count: 'exact', head: true }).in('product_id', c);
        left += k ?? 0;
      }
      if (err) linkFail.push(`${l.label}: ${err}`);
      else if (left) linkFail.push(`${l.label}: ลบไม่ได้ ${left} รายการ (ไม่มีสิทธิ์ลบ)`);
      gone += Math.max(0, (linked[l.table] ?? 0) - left);
    }
    for (let i = 0; i < ids.length; i += 50) {
      const chunk = ids.slice(i, i + 50);
      const { error } = await supabase.from('products').delete().in('id', chunk);
      if (!error) ok += chunk.length;
      else {
        // One by one, so a single product still linked somewhere does not stop the rest.
        for (const id of chunk) { const r = await supabase.from('products').delete().eq('id', id); if (r.error) failed.push(r.error.message); else ok++; }
      }
      setDone(Math.min(ids.length, i + 50));
    }
    setBusy(false);
    const extra = gone ? ` · ลบรายการที่ผูกไว้ ${gone.toLocaleString()} รายการ` : '';
    const bad = [...failed.length ? [`สินค้าลบไม่ได้ ${failed.length} (${failed[0]})`] : [], ...linkFail];
    setMsg(bad.length ? { ok: false, text: `ลบสินค้าแล้ว ${ok.toLocaleString()} รายการ${extra} · ${bad.join(' · ')}` } : { ok: true, text: `ลบสินค้าเก่าแล้ว ${ok.toLocaleString()} รายการ${extra} ✓ (บันทึกยอดขายยังอยู่ครบ)` });
    count();
  };

  const n = ids?.length ?? 0;
  return (
    <Card>
      <CardBody>
        <div className="flex items-start gap-3">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-red-500/10 text-[var(--danger)]"><Trash2 className="h-6 w-6" /></span>
          <div className="min-w-0 flex-1">
            <h3 className="text-lg font-bold text-[var(--ink)]">ลบสินค้าเก่าทิ้งถาวร</h3>
            <p className="mt-1 text-sm text-[var(--ink-3)]">สินค้าที่ถูกซ่อนตอนนำเข้าชุดใหม่ (ไม่อยู่ในชุดใหม่) ตอนนี้มี <b className="text-[var(--ink)]">{ids === null ? '…' : n.toLocaleString()}</b> รายการ</p>
            <ul className="mt-2 space-y-1 text-sm text-[var(--ink-2)]">
              <li>• ลบตัวสินค้า ล็อต รูป และประวัติเคลื่อนไหวสต๊อกของสินค้าเหล่านี้</li>
              <li>• เลือกได้ว่าจะลบบิล/ออเดอร์/เคลม ที่ผูกกับสินค้าเก่าไปด้วยไหม</li>
              <li>• <b>บันทึกยอดขายรายวันที่พนักงานกรอก ไม่ถูกลบ</b></li>
              <li>• สินค้าในชุดใหม่ไม่ถูกแตะ · ย้อนกลับไม่ได้</li>
            </ul>
            {busy && <p className="mt-3 text-sm font-semibold text-[var(--ink)]">กำลังลบ… {done.toLocaleString()} / {n.toLocaleString()}</p>}
            {msg && <p className={`mt-3 rounded-xl p-2.5 text-sm font-semibold ${msg.ok ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'bg-red-500/10 text-[var(--danger)]'}`}>{msg.text}</p>}
            <div className="mt-4"><Button variant="danger" onClick={() => { setAsk(true); if (ids) countLinked(ids); }} disabled={!n || busy} loading={busy}>ลบสินค้าเก่า {n ? n.toLocaleString() : ''} รายการ</Button></div>
          </div>
        </div>
      </CardBody>
      {ask && (
        <Modal open onClose={() => setAsk(false)} title="ลบสินค้าเก่าถาวร?" tone="danger" icon={<Trash2 size={20} />}
          footer={<><Button variant="tertiary" onClick={() => setAsk(false)}>ยกเลิก</Button><Button variant="danger" onClick={run} disabled={text !== PURGE}>ลบ {n.toLocaleString()} รายการ</Button></>}>
          <p className="text-sm text-[var(--ink-2)]">จะลบสินค้าที่ซ่อนไว้ {n.toLocaleString()} รายการ พร้อมล็อตและประวัติสต๊อกของมัน ย้อนกลับไม่ได้</p>
          <p className="mt-3 text-sm font-semibold text-[var(--ink)]">ลบรายการที่ผูกกับสินค้าเก่าด้วย:</p>
          <ul className="mt-1.5 divide-y divide-[var(--line)] rounded-xl ring-1 ring-inset ring-[var(--line)]">
            {LINKED.map((l) => {
              const k = linked[l.table];
              return (
                <li key={l.table}>
                  <label className="flex min-h-[44px] cursor-pointer items-center gap-3 px-3">
                    <input type="checkbox" checked={!!pick[l.table]} disabled={!k} onChange={(e) => setPick({ ...pick, [l.table]: e.target.checked })} className="h-5 w-5 rounded" />
                    <span className="flex-1 text-sm text-[var(--ink-2)]">{l.label}</span>
                    <span className={`num text-sm font-bold ${k ? 'text-[var(--danger)]' : 'text-[var(--ink-3)]'}`}>{k === null || k === undefined ? '…' : k < 0 ? 'ไม่มีสิทธิ์อ่าน' : `${k.toLocaleString()} รายการ`}</span>
                  </label>
                </li>
              );
            })}
          </ul>
          <p className="mt-2 rounded-xl bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">บันทึกยอดขายรายวัน (หน้าบันทึกยอดขาย) ไม่ผูกกับสินค้า จะไม่ถูกลบ</p>
          <label className="mt-3 block">
            <span className="mb-1 block text-sm font-semibold">พิมพ์ <code className="text-[var(--danger)]">{PURGE}</code> เพื่อยืนยัน</span>
            <input value={text} onChange={(e) => setText(e.target.value)} className="input-field" placeholder={PURGE} />
          </label>
        </Modal>
      )}
    </Card>
  );
}
