import { useEffect, useRef, useState } from 'react';
import { Archive, Download, Loader2, Trash2, Upload } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { bangkokToday } from '@/lib/timezone';

// Back up the scan / stock history (stock_movements) to a file, delete it from the web to free space, and load a backup back in.
// Stock counts live on the lots table, so removing or restoring history never changes stock on hand.
const KIND = 'aap-stock-history';
// Credit-partner withdrawals stay: their unpaid bills point at them.
const KEEP_LINKED = 'withdraw_type.is.null,withdraw_type.not.in.(buddy_credit,credit_partner)';
type Row = Record<string, unknown> & { id: string };

const startOf = (d: string) => `${d}T00:00:00+07:00`;
const endOf = (d: string) => `${d}T23:59:59.999+07:00`;
const addDays = (d: string, n: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const monthsAgo = (d: string, n: number) => { const x = new Date(`${d.slice(0, 8)}01T00:00:00Z`); x.setUTCMonth(x.getUTCMonth() - n); x.setUTCDate(0); return x.toISOString().slice(0, 10); };

export function HistoryBackup() {
  const today = bangkokToday();
  const [from, setFrom] = useState('2020-01-01');
  const [to, setTo] = useState(() => monthsAgo(today, 3));
  const [count, setCount] = useState<number | null>(null);
  const [saved, setSaved] = useState('');   // the range last backed up in this visit
  const [busy, setBusy] = useState(''), [msg, setMsg] = useState(''), [err, setErr] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const key = `${from}|${to}`;

  useEffect(() => {
    let live = true; setCount(null);
    supabase.from('stock_movements').select('id', { count: 'exact', head: true }).gte('created_at', startOf(from)).lte('created_at', endOf(to))
      .then(({ count: c }) => { if (live) setCount(c ?? 0); });
    return () => { live = false; };
  }, [from, to, msg]);

  const fail = (e: unknown) => setErr(e instanceof Error ? e.message : String(e));

  const backup = async () => {
    setBusy('backup'); setErr(''); setMsg('');
    try {
      const rows: Row[] = [];
      // one page at a time, keyed on (created_at, id) so a big history never times out
      for (let k = 0; ; k += 1000) {
        const { data, error } = await supabase.from('stock_movements').select('*').gte('created_at', startOf(from)).lte('created_at', endOf(to))
          .order('created_at').order('id').range(k, k + 999);
        if (error) throw new Error(error.message);
        rows.push(...((data ?? []) as Row[]));
        setMsg(`กำลังดึง… ${rows.length.toLocaleString()} รายการ`);
        if (!data || data.length < 1000) break;
      }
      if (!rows.length) { setMsg('ไม่มีประวัติในช่วงนี้'); return; }
      const blob = new Blob([JSON.stringify({ kind: KIND, version: 1, from, to, exported_at: new Date().toISOString(), count: rows.length, rows })], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `สำรองประวัติสต๊อก_${from}_ถึง_${to}.json`; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      setSaved(key);
      setMsg(`ดาวน์โหลดไฟล์สำรองแล้ว ${rows.length.toLocaleString()} รายการ (${(blob.size / 1048576).toFixed(1)} MB) — เก็บไฟล์ไว้ให้ดีก่อนลบ`);
    } catch (e) { fail(e); } finally { setBusy(''); }
  };

  const remove = async () => {
    if (saved !== key) return;
    if (!window.confirm(`ลบประวัติ ${from} ถึง ${to} (${(count ?? 0).toLocaleString()} รายการ) ออกจากเว็บ?\n\nยอดสต๊อกไม่เปลี่ยน แต่หน้าประวัติจะไม่เห็นรายการเหล่านี้ จนกว่าจะนำไฟล์สำรองกลับเข้ามา`)) return;
    setBusy('delete'); setErr(''); setMsg('');
    let n = 0;
    try {
      // a day at a time keeps each delete small
      for (let d = await firstDay(from); d && d <= to; d = addDays(d, 1)) {
        const { error, count: c } = await supabase.from('stock_movements').delete({ count: 'exact' }).gte('created_at', startOf(d)).lte('created_at', endOf(d)).or(KEEP_LINKED);
        if (error) throw new Error(error.message);
        n += c ?? 0; setMsg(`กำลังลบ… ${d} (ลบแล้ว ${n.toLocaleString()})`);
      }
      setMsg(`ลบแล้ว ${n.toLocaleString()} รายการ${count && count > n ? ` · เก็บไว้ ${(count - n).toLocaleString()} รายการที่ผูกกับบิลเครดิต/พาร์ทเนอร์ หรือไม่มีสิทธิ์ลบ` : ''}`);
    } catch (e) { fail(e); setMsg(`ลบไปแล้ว ${n.toLocaleString()} รายการก่อนเกิดข้อผิดพลาด`); } finally { setBusy(''); }
  };
  // skip the empty years before the first record
  const firstDay = async (d: string) => {
    const { data } = await supabase.from('stock_movements').select('created_at').gte('created_at', startOf(d)).order('created_at').limit(1);
    const f = (data?.[0] as { created_at?: string } | undefined)?.created_at;
    return f ? new Date(f).toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' }) : '';
  };

  const restore = async (f: File) => {
    setBusy('restore'); setErr(''); setMsg('');
    try {
      const j = JSON.parse(await f.text()) as { kind?: string; rows?: Row[] };
      if (j.kind !== KIND || !Array.isArray(j.rows)) throw new Error('ไฟล์นี้ไม่ใช่ไฟล์สำรองประวัติสต๊อกจากเว็บนี้');
      let ok = 0, bad = 0;
      const put = async (rows: Row[]) => supabase.from('stock_movements').upsert(rows, { onConflict: 'id', ignoreDuplicates: true });
      for (let k = 0; k < j.rows.length; k += 500) {
        const part = j.rows.slice(k, k + 500);
        const { error } = await put(part);
        if (!error) ok += part.length;
        else for (const r of part) { const { error: e1 } = await put([r]); if (e1) bad++; else ok++; } // e.g. a product deleted since: skip just that row
        setMsg(`กำลังนำเข้า… ${Math.min(k + 500, j.rows.length).toLocaleString()} / ${j.rows.length.toLocaleString()}`);
      }
      setMsg(`นำประวัติกลับเข้าแล้ว ${ok.toLocaleString()} รายการ (รายการที่มีอยู่แล้วจะไม่ซ้ำ)${bad ? ` · ข้าม ${bad} รายการ (สินค้า/สาขาถูกลบไปแล้ว)` : ''} — ยอดสต๊อกไม่เปลี่ยน`);
    } catch (e) { fail(e); } finally { setBusy(''); if (file.current) file.current.value = ''; }
  };

  const btn = 'inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-bold disabled:opacity-40';
  return (
    <div className="rounded-[24px] border border-[var(--line)] bg-[var(--surface)] p-5">
      <div className="mb-3 flex items-center gap-3">
        <span className="grid h-11 w-11 place-items-center rounded-2xl bg-[var(--brand-50)] text-[var(--brand)]"><Archive size={22} /></span>
        <div><p className="font-bold text-[var(--ink)]">สำรอง · ลบ · นำกลับ ประวัติสต๊อก</p><p className="text-xs text-[var(--ink-3)]">ประวัติยิงรับ/เบิก/ปรับ — ลบแล้วยอดสต๊อกไม่เปลี่ยน แค่คืนพื้นที่</p></div>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm text-[var(--ink-2)]">
        จาก <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="h-9 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2 text-[var(--ink)]" />
        ถึง <input type="date" value={to} min={from} max={today} onChange={(e) => setTo(e.target.value)} className="h-9 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2 text-[var(--ink)]" />
        <span className="font-semibold text-[var(--ink)]">{count == null ? '…' : `${count.toLocaleString()} รายการ`}</span>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
        {[3, 6, 12].map((n) => <button key={n} onClick={() => { setFrom('2020-01-01'); setTo(monthsAgo(today, n)); }} className="h-8 rounded-lg bg-[var(--bg)] px-2.5 font-bold text-[var(--ink-2)] ring-1 ring-inset ring-[var(--line)]">เก่ากว่า {n} เดือน</button>)}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button onClick={backup} disabled={!!busy || !count} className={`${btn} bg-[var(--brand)] text-white`}>{busy === 'backup' ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}1. ดาวน์โหลดไฟล์สำรอง</button>
        <button onClick={remove} disabled={!!busy || saved !== key || !count} title={saved !== key ? 'ต้องดาวน์โหลดไฟล์สำรองช่วงนี้ก่อน' : ''} className={`${btn} bg-red-600 text-white`}>{busy === 'delete' ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}2. ลบช่วงนี้ออกจากเว็บ</button>
        <button onClick={() => file.current?.click()} disabled={!!busy} className={`${btn} bg-[var(--bg)] text-[var(--ink)] ring-1 ring-inset ring-[var(--line)]`}>{busy === 'restore' ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}นำไฟล์สำรองกลับเข้า</button>
        <input ref={file} type="file" accept=".json,application/json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) restore(f); }} />
      </div>
      {saved !== key && !!count && <p className="mt-2 text-xs text-[var(--ink-3)]">ปุ่มลบจะใช้ได้หลังดาวน์โหลดไฟล์สำรองช่วงเดียวกันแล้ว</p>}
      {msg && <p className="mt-3 rounded-xl bg-[var(--bg)] px-3 py-2 text-sm text-[var(--ink-2)]">{msg}</p>}
      {err && <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
    </div>
  );
}
