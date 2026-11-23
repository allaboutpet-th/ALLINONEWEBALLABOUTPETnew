import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Database, Download, FileUp, HardDrive, ImageIcon, Loader2, RefreshCw, ShieldCheck, Upload } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { bangkokToday } from '@/lib/timezone';

/** Tables in a backup, in the order they are put back (parents before children). `key` = how rows are ordered and matched on restore. */
interface T { name: string; label: string; key: string }
const STOCK: T[] = [
  { name: 'branches', label: 'สาขา', key: 'id' }, { name: 'partners', label: 'พาร์ทเนอร์', key: 'id' },
  { name: 'products', label: 'สินค้า', key: 'id' }, { name: 'product_variants', label: 'ตัวเลือกสินค้า', key: 'id' }, { name: 'product_images', label: 'รูปสินค้า', key: 'id' },
  { name: 'lots', label: 'ล็อต / ยอดคงเหลือ', key: 'id' }, { name: 'stock_movements', label: 'ประวัติเคลื่อนไหวสต๊อก', key: 'id' },
  { name: 'stock_notes', label: 'หมายเหตุการ์ดสต๊อก', key: 'product_id,branch_id' }, { name: 'partner_bills', label: 'บิลบัดดี้/Nikke', key: 'id' },
  { name: 'stock_value_snapshots', label: 'มูลค่าสต๊อกรายวัน', key: 'id' }, { name: 'app_settings', label: 'ตั้งค่าแอป (ลิงก์ชีต ฯลฯ)', key: 'key' },
];
const MORE: T[] = [
  { name: 'customers', label: 'ลูกค้า', key: 'id' }, { name: 'online_customers', label: 'ลูกค้าออนไลน์', key: 'id' },
  { name: 'online_orders', label: 'ออเดอร์ออนไลน์', key: 'id' }, { name: 'online_order_items', label: 'รายการออเดอร์', key: 'id' },
  { name: 'sales_records', label: 'ยอดขาย', key: 'id' }, { name: 'suppliers', label: 'ซัพพลายเออร์', key: 'id' },
  { name: 'purchase_orders', label: 'ใบสั่งซื้อ', key: 'id' }, { name: 'purchase_order_items', label: 'รายการใบสั่งซื้อ', key: 'id' },
];
type Scope = 'stock' | 'all';
const FORMAT = 'aap-backup';

const mb = (b: number) => (b >= 1073741824 ? `${(b / 1073741824).toFixed(2)} GB` : `${(b / 1048576).toFixed(b < 10485760 ? 1 : 0)} MB`);
const ls = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
/** Free plan: 500 MB database and 1 GB files; Pro: 8 GB and 100 GB. */
const PLANS = [{ key: 'free', label: 'Free', db: 500, files: 1024 }, { key: 'pro', label: 'Pro', db: 8192, files: 102400 }];

interface Usage { db_bytes: number; files_bytes: number; files_count: number; tables: { name: string; bytes: number; rows: number }[] }
interface Last { at: string; file: string; rows: number; bytes: number }

function Meter({ icon, label, used, limit, sub }: { icon: React.ReactNode; label: string; used: number; limit: number; sub?: string }) {
  const p = Math.min(100, (used / limit) * 100), color = p >= 90 ? '#DC2626' : p >= 70 ? '#D97706' : '#16A34A';
  return (
    <div className="rounded-2xl bg-[var(--surface)] p-4 ring-1 ring-inset ring-[var(--line)]">
      <div className="flex items-center gap-2 text-sm font-bold text-[var(--ink-2)]"><span className="grid h-8 w-8 place-items-center rounded-xl text-white" style={{ background: color }}>{icon}</span>{label}
        <span className="num ml-auto text-lg font-black" style={{ color }}>{p.toFixed(p < 10 ? 1 : 0)}%</span></div>
      <div className="mt-3 h-3 overflow-hidden rounded-full bg-[var(--bg)]">
        <motion.div className="h-full rounded-full" style={{ background: `linear-gradient(90deg, ${color}99, ${color})` }} initial={{ width: 0 }} animate={{ width: `${Math.max(p, 1.5)}%` }} transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }} />
      </div>
      <p className="num mt-2 text-sm text-[var(--ink-2)]"><b>{mb(used)}</b> จาก {mb(limit)} · เหลือ {mb(Math.max(0, limit - used))}</p>
      {sub && <p className="mt-0.5 text-xs text-[var(--ink-3)]">{sub}</p>}
      {p >= 80 && <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-[#B91C1C]"><AlertTriangle size={13} />ใกล้เต็มแล้ว ควรสำรองข้อมูลและเคลียร์ประวัติเก่า หรืออัปเกรดแพ็กเกจ</p>}
    </div>
  );
}

export function BackupTab({ canEdit }: { canEdit: boolean }) {
  const [usage, setUsage] = useState<Usage | null>(null);
  const [usageErr, setUsageErr] = useState('');
  const [plan, setPlan] = useState(ls.get('aap:plan-size') ?? 'free');
  const [scope, setScope] = useState<Scope>('stock');
  const [busy, setBusy] = useState('');
  const [step, setStep] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [last, setLast] = useState<Last | null>(() => { try { return JSON.parse(ls.get('aap:last-backup') || 'null'); } catch { return null; } });
  const file = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<{ name: string; data: Record<string, Record<string, unknown>[]>; at: string } | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [sure, setSure] = useState(false);

  const loadUsage = useCallback(async () => {
    setUsageErr('');
    const { data, error } = await supabase.rpc('storage_usage');
    if (error) setUsageErr(/storage_usage|function/.test(error.message) ? 'ยังไม่ได้ติดตั้งตัวอ่านพื้นที่: เปิด Supabase → SQL Editor → รันไฟล์ 20261123120000_storage_usage.sql' : error.message);
    else setUsage(data as Usage);
  }, []);
  useEffect(() => { loadUsage(); }, [loadUsage]);

  const pl = PLANS.find((p) => p.key === plan) ?? PLANS[0];
  const tables = scope === 'all' ? [...STOCK, ...MORE] : STOCK;

  const readAll = async (t: T) => {
    const rows: Record<string, unknown>[] = [];
    for (let k = 0; ; k += 1000) {
      let q = supabase.from(t.name).select('*');
      for (const c of t.key.split(',')) q = q.order(c);
      const { data, error } = await q.range(k, k + 999);
      if (error) { if (/does not exist|schema cache|relation/.test(error.message)) return null; throw new Error(`${t.label}: ${error.message}`); }
      rows.push(...((data ?? []) as Record<string, unknown>[]));
      setStep(`${t.label} ${rows.length.toLocaleString('th-TH')} แถว`);
      if (!data || data.length < 1000) break;
    }
    return rows;
  };

  const backup = async () => {
    setBusy('backup'); setMsg(null);
    try {
      const parts: string[] = [`{"format":"${FORMAT}","version":1,"created_at":${JSON.stringify(new Date().toISOString())},"tables":{`];
      let n = 0, total = 0;
      for (const t of tables) {
        setStep(`${t.label}…`);
        const rows = await readAll(t);
        if (!rows) continue; // table not in this database
        parts.push(`${n++ ? ',' : ''}${JSON.stringify(t.name)}:${JSON.stringify(rows)}`); total += rows.length;
      }
      parts.push('}}');
      setStep('กำลังบีบอัดไฟล์…');
      let blob = new Blob(parts, { type: 'application/json' }), ext = 'json';
      if (typeof CompressionStream !== 'undefined') { blob = await new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).blob(); ext = 'json.gz'; }
      const name = `backup-${scope === 'all' ? 'ทั้งระบบ' : 'สต๊อก'}-${bangkokToday()}.${ext}`;
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      const l = { at: new Date().toISOString(), file: name, rows: total, bytes: blob.size }; setLast(l); ls.set('aap:last-backup', JSON.stringify(l));
      setMsg({ ok: true, text: `สำรองแล้ว ${total.toLocaleString('th-TH')} แถว · ${mb(blob.size)} · เก็บไฟล์ ${name} ไว้ในที่ปลอดภัย (Google Drive ฯลฯ)` });
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'สำรองไม่สำเร็จ' }); } finally { setBusy(''); setStep(''); }
  };

  const pick = async (f: File | undefined) => {
    if (!f) return; setMsg(null); setPicked(null); setSure(false);
    try {
      let stream: ReadableStream = f.stream();
      if (/\.gz$/i.test(f.name) || f.type === 'application/gzip') stream = stream.pipeThrough(new DecompressionStream('gzip'));
      const j = JSON.parse(await new Response(stream).text());
      if (j?.format !== FORMAT || !j.tables) throw new Error('ไม่ใช่ไฟล์สำรองของระบบนี้');
      setPicked({ name: f.name, data: j.tables, at: j.created_at });
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? `อ่านไฟล์ไม่ได้: ${e.message}` : 'อ่านไฟล์ไม่ได้' }); }
    if (file.current) file.current.value = '';
  };

  /** Put rows back by their key: rows that exist are overwritten, missing ones added. Nothing is deleted. */
  const restore = async () => {
    if (!picked) return; setRestoring(true); setMsg(null);
    let done = 0;
    try {
      for (const t of [...STOCK, ...MORE]) {
        const rows = picked.data[t.name]; if (!rows?.length) continue;
        for (let k = 0; k < rows.length; k += 500) {
          setStep(`${t.label} ${Math.min(k + 500, rows.length).toLocaleString('th-TH')}/${rows.length.toLocaleString('th-TH')}`);
          const { error } = await supabase.from(t.name).upsert(rows.slice(k, k + 500), { onConflict: t.key });
          if (error) throw new Error(`${t.label}: ${error.message}`);
        }
        done += rows.length;
      }
      setMsg({ ok: true, text: `กู้คืนแล้ว ${done.toLocaleString('th-TH')} แถว · รีเฟรชหน้าเว็บเพื่อดูข้อมูลล่าสุด` }); setPicked(null); setSure(false); loadUsage();
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'กู้คืนไม่สำเร็จ' }); } finally { setRestoring(false); setStep(''); }
  };

  const age = last ? Math.floor((Date.now() - new Date(last.at).getTime()) / 864e5) : null;
  const btn = 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold transition disabled:opacity-50';
  return (
    <div className="space-y-4">
      {/* storage */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-base font-black text-[var(--ink)]">พื้นที่ Supabase</h3>
          <select value={plan} onChange={(e) => { setPlan(e.target.value); ls.set('aap:plan-size', e.target.value); }} aria-label="แพ็กเกจ" className="h-9 rounded-lg border-0 bg-[var(--bg)] text-sm font-semibold ring-1 ring-inset ring-[var(--line)]">
            {PLANS.map((p) => <option key={p.key} value={p.key}>แพ็กเกจ {p.label}</option>)}
          </select>
          <button onClick={loadUsage} aria-label="โหลดใหม่" className="grid h-9 w-9 place-items-center rounded-lg text-[var(--ink-3)] hover:bg-[var(--bg)]"><RefreshCw size={16} /></button>
        </div>
        {usageErr && <p className="rounded-xl bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200">{usageErr}</p>}
        {usage && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Meter icon={<Database size={17} />} label="ฐานข้อมูล" used={usage.db_bytes} limit={pl.db * 1048576} sub="สินค้า ประวัติ ออเดอร์ ฯลฯ" />
              <Meter icon={<ImageIcon size={17} />} label="ไฟล์ / รูปภาพ" used={usage.files_bytes} limit={pl.files * 1048576} sub={`${usage.files_count.toLocaleString('th-TH')} ไฟล์`} />
            </div>
            <div className="rounded-2xl bg-[var(--surface)] p-3 ring-1 ring-inset ring-[var(--line)]">
              <p className="mb-2 flex items-center gap-1.5 text-sm font-bold text-[var(--ink-2)]"><HardDrive size={15} />ตารางที่ใช้พื้นที่มากสุด</p>
              <ul className="space-y-1.5">
                {usage.tables.slice(0, 8).map((t) => (
                  <li key={t.name} className="flex items-center gap-2 text-xs">
                    <span className="w-36 shrink-0 truncate font-mono text-[var(--ink-2)] sm:w-48">{t.name}</span>
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--bg)]"><span className="block h-full rounded-full bg-[var(--brand)]" style={{ width: `${Math.max(2, (t.bytes / usage.tables[0].bytes) * 100)}%` }} /></span>
                    <span className="num w-20 shrink-0 text-right font-semibold">{mb(t.bytes)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}
      </section>

      {/* backup */}
      <section className="rounded-2xl bg-[var(--surface)] p-4 ring-1 ring-inset ring-[var(--line)]">
        <h3 className="flex items-center gap-2 text-base font-black text-[var(--ink)]"><ShieldCheck size={18} className="text-[#16A34A]" />สำรองข้อมูล</h3>
        <p className="mt-1 text-sm text-[var(--ink-3)]">ดาวน์โหลดเป็นไฟล์เดียว (บีบอัดแล้ว) เก็บไว้ที่ไหนก็ได้ · แนะนำสำรองทุกสัปดาห์</p>
        {last && <p className={`mt-2 rounded-xl p-2.5 text-sm ${age! >= 7 ? 'bg-amber-500/10 text-amber-800 dark:text-amber-200' : 'bg-emerald-500/10 text-[#15803D]'}`}>สำรองล่าสุด {age === 0 ? 'วันนี้' : `${age} วันที่แล้ว`} · {last.rows.toLocaleString('th-TH')} แถว · {mb(last.bytes)}{age! >= 7 ? ' — ควรสำรองใหม่' : ''}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-[var(--bg)] p-0.5 ring-1 ring-inset ring-[var(--line)]" role="radiogroup" aria-label="ขอบเขต">
            {([['stock', 'เฉพาะสต๊อก'], ['all', 'ทั้งระบบ']] as const).map(([k, l]) => <button key={k} role="radio" aria-checked={scope === k} onClick={() => setScope(k)} className={`min-h-[38px] rounded-lg px-3 text-sm font-bold ${scope === k ? 'bg-[var(--surface)] shadow-sm' : 'text-[var(--ink-3)]'}`}>{l}</button>)}
          </div>
          <button onClick={backup} disabled={!!busy || restoring} className={`${btn} bg-[var(--ink)] text-[var(--surface)]`}>{busy === 'backup' ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}ดาวน์โหลดไฟล์สำรอง</button>
        </div>
        <p className="mt-2 text-xs text-[var(--ink-3)]">ในไฟล์: {tables.map((t) => t.label).join(' · ')}</p>
      </section>

      {/* restore */}
      {canEdit && (
        <section className="rounded-2xl bg-[var(--surface)] p-4 ring-1 ring-inset ring-[var(--line)]">
          <h3 className="flex items-center gap-2 text-base font-black text-[var(--ink)]"><Upload size={18} className="text-[var(--brand-600)]" />กู้คืนจากไฟล์สำรอง</h3>
          <p className="mt-1 text-sm text-[var(--ink-3)]">เลือกไฟล์ที่เคยสำรองไว้ ระบบจะใส่ข้อมูลกลับ: แถวที่มีอยู่แล้วจะถูกเขียนทับด้วยค่าในไฟล์ แถวที่หายไปจะถูกเพิ่มกลับ <b>ไม่ลบข้อมูลอื่นที่มีอยู่</b> (ไม่ยุ่งกับบัญชีผู้ใช้)</p>
          <input ref={file} type="file" accept=".json,.gz,application/json,application/gzip" hidden onChange={(e) => pick(e.target.files?.[0])} />
          <button onClick={() => file.current?.click()} disabled={restoring || !!busy} className={`${btn} mt-3 bg-[var(--bg)] text-[var(--ink)] ring-1 ring-inset ring-[var(--line)]`}><FileUp size={16} />เลือกไฟล์สำรอง</button>
          {picked && (
            <div className="mt-3 space-y-2 rounded-xl bg-[var(--bg)] p-3">
              <p className="text-sm font-bold text-[var(--ink)]">{picked.name} <span className="font-normal text-[var(--ink-3)]">· สำรองเมื่อ {new Date(picked.at).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })}</span></p>
              <ul className="grid grid-cols-1 gap-x-4 gap-y-0.5 text-xs text-[var(--ink-2)] sm:grid-cols-2">
                {[...STOCK, ...MORE].filter((t) => picked.data[t.name]?.length).map((t) => <li key={t.name} className="flex justify-between"><span>{t.label}</span><b className="num">{picked.data[t.name].length.toLocaleString('th-TH')} แถว</b></li>)}
              </ul>
              <label className="flex items-start gap-2 text-sm text-[var(--ink-2)]"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} className="mt-0.5" />เข้าใจแล้วว่าข้อมูลปัจจุบันของแถวเหล่านี้จะถูกแทนด้วยค่าในไฟล์</label>
              <button onClick={restore} disabled={!sure || restoring} className={`${btn} w-full bg-[var(--brand)] text-white sm:w-auto`}>{restoring ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}เริ่มกู้คืน</button>
            </div>
          )}
        </section>
      )}

      {step && <p className="flex items-center gap-2 rounded-xl bg-[var(--bg)] p-3 text-sm text-[var(--ink-2)]"><Loader2 size={15} className="animate-spin" />{step}</p>}
      {msg && <p className={`rounded-xl p-3 text-sm ${msg.ok ? 'bg-emerald-500/10 text-[#15803D]' : 'bg-red-500/10 text-[var(--danger)]'}`}>{msg.text}</p>}
    </div>
  );
}
