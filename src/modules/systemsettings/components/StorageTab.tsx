import { useCallback, useEffect, useState } from 'react';
import { Database, Loader2, RefreshCw } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { HistoryBackup } from './HistoryBackup';

interface Usage { db_bytes: number; tables: { name: string; bytes: number }[]; oldest: string }
const LIMIT_KEY = 'aap:db-limit-mb';
const mb = (b: number) => (b / 1048576 >= 100 ? (b / 1048576).toFixed(0) : (b / 1048576).toFixed(1));

/** How much of the database is used, the biggest tables, and a rough date it fills up (average growth since the first record). */
export function StorageTab() {
  const [u, setU] = useState<Usage | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [limit, setLimit] = useState(() => { try { return Number(localStorage.getItem(LIMIT_KEY)) || 500; } catch { return 500; } });
  const load = useCallback(async () => {
    setBusy(true); setErr('');
    const { data, error } = await supabase.rpc('storage_usage');
    if (error) setErr(/storage_usage/.test(error.message) ? 'ยังไม่มีฟังก์ชันในฐานข้อมูล: รัน supabase/run-all-stock-sql.sql (ท้ายไฟล์) ใน SQL Editor หนึ่งครั้ง' : error.message);
    else setU(data as Usage);
    setBusy(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const used = u ? u.db_bytes / 1048576 : 0, pct = Math.min(100, (used / limit) * 100);
  const days = u ? Math.max(1, (Date.now() - new Date(u.oldest).getTime()) / 864e5) : 1;
  const perDay = used / days, left = limit - used;
  const fullAt = u && perDay > 0 && left > 0 ? new Date(Date.now() + (left / perDay) * 864e5) : null;
  const tone = pct > 85 ? '#DC2626' : pct > 65 ? '#D97706' : '#16A34A';

  return (
    <div className="space-y-4">
      <div className="rounded-[24px] border border-[var(--line)] bg-[var(--surface)] p-5">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-[var(--brand-50)] text-[var(--brand)]"><Database size={22} /></span>
          <div className="min-w-0 flex-1">
            <p className="text-sm text-[var(--ink-3)]">พื้นที่ฐานข้อมูลที่ใช้</p>
            <p className="text-2xl font-extrabold text-[var(--ink)]">{u ? mb(u.db_bytes) : '…'} <span className="text-base font-semibold text-[var(--ink-3)]">/ {limit} MB</span></p>
          </div>
          <button onClick={load} disabled={busy} className="grid h-10 w-10 place-items-center rounded-full text-[var(--ink-2)] hover:bg-[var(--bg)]" aria-label="รีเฟรช">
            {busy ? <Loader2 size={18} className="animate-spin" /> : <RefreshCw size={18} />}
          </button>
        </div>
        <div className="mt-4 h-4 overflow-hidden rounded-full bg-[var(--bg)]"><div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: tone }} /></div>
        <div className="mt-2 flex justify-between text-sm text-[var(--ink-2)]"><span>ใช้ไป {pct.toFixed(1)}%</span><span>เหลือ {Math.max(0, left).toFixed(0)} MB</span></div>
        {u && (
          <p className="mt-3 rounded-xl bg-[var(--bg)] px-3 py-2 text-sm text-[var(--ink-2)]">
            {fullAt
              ? <>โตเฉลี่ย ~{perDay.toFixed(2)} MB/วัน (นับจากข้อมูลแรก {Math.round(days)} วันที่แล้ว) จะเต็มราว <b className="text-[var(--ink)]">{fullAt.toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric' })}</b> (อีก ~{Math.round(left / perDay)} วัน)</>
              : left <= 0 ? <b className="text-[var(--danger)]">เต็มแล้ว</b> : 'ยังประเมินวันที่เต็มไม่ได้'}
          </p>
        )}
        <label className="mt-3 flex items-center gap-2 text-sm text-[var(--ink-2)]">
          โควตาแพ็กเกจ (MB)
          <input type="number" min={50} value={limit} onChange={(e) => { const v = Number(e.target.value) || 500; setLimit(v); try { localStorage.setItem(LIMIT_KEY, String(v)); } catch { /* private mode */ } }}
            className="h-9 w-24 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2 text-[var(--ink)]" />
          <span className="text-xs text-[var(--ink-3)]">Supabase Free = 500</span>
        </label>
      </div>

      {err && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}

      <HistoryBackup />

      {u && (
        <div className="rounded-[24px] border border-[var(--line)] bg-[var(--surface)] p-5">
          <p className="mb-3 font-bold text-[var(--ink)]">ตารางที่กินที่มากสุด</p>
          <div className="space-y-2">
            {u.tables.slice(0, 12).map((t) => (
              <div key={t.name} className="flex items-center gap-3 text-sm">
                <span className="w-44 shrink-0 truncate text-[var(--ink-2)]">{t.name}</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--bg)]"><div className="h-full rounded-full bg-[var(--brand)]" style={{ width: `${Math.max(2, (t.bytes / u.tables[0].bytes) * 100)}%` }} /></div>
                <span className="w-16 shrink-0 text-right font-semibold text-[var(--ink)]">{mb(t.bytes)} MB</span>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-[var(--ink-3)]">picklist_rounds ใหญ่เพราะเก็บรูปจาก PDF — ลบรอบหยิบเก่าที่ไม่ใช้แล้วช่วยคืนพื้นที่ได้</p>
        </div>
      )}
    </div>
  );
}
