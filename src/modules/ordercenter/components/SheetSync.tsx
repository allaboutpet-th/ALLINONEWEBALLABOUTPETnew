import { useState } from 'react';
import { RefreshCw, Sheet, ExternalLink } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { loadSheetTab, ORDER_SHEET_URL } from '../sheetImport';

type Row = Record<string, string | number>;

/**
 * One-click import of a record tab: new rows are inserted, rows already in the app
 * (same key) are updated with the sheet's values, so the sheet stays the source of truth.
 */
export function SheetSync({ table, tab, parse, keyOf, onDone }: {
  table: string; tab: string; parse: (rows: string[][]) => Row[]; keyOf: (r: Row) => string; onDone: () => void;
}) {
  const { activeBranch, user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const run = async () => {
    setBusy(true); setMsg(null);
    try {
      const rows = parse(await loadSheetTab(tab));
      const { data, error } = await supabase.from(table).select('*');
      if (error) throw new Error(error.message);
      const byKey = new Map((data as Row[]).map((r) => [keyOf(r), r]));
      const fresh: Row[] = [];
      let updated = 0, locked = 0;
      for (const r of rows) {
        const old = byKey.get(keyOf(r));
        if (!old) { fresh.push({ ...r, branch_id: activeBranch?.id ?? '', created_by: user?.id ?? '' }); continue; }
        if (Object.keys(r).some((k) => String(old[k] ?? '') !== String(r[k]))) {
          // Row policies only let people edit rows they created; others come back empty.
          const { data: done, error: e } = await supabase.from(table).update(r).eq('id', old.id).select('id');
          if (e) throw new Error(e.message);
          if (done?.length) updated++; else locked++;
        }
      }
      for (let i = 0; i < fresh.length; i += 200) {
        const chunk = fresh.slice(i, i + 200).map((r) => ({ ...r, branch_id: r.branch_id || null, created_by: r.created_by || null }));
        const { error: e } = await supabase.from(table).insert(chunk);
        if (e) throw new Error(e.message);
      }
      setMsg({ ok: true, text: `ซิงก์แล้ว: เพิ่มใหม่ ${fresh.length} · อัปเดต ${updated} · ไม่เปลี่ยน ${rows.length - fresh.length - updated - locked}${locked ? ` · ข้าม ${locked} (คนอื่นเป็นคนสร้าง แก้ไม่ได้)` : ''}` });
      onDone();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'ซิงก์ไม่สำเร็จ' });
    } finally { setBusy(false); }
  };

  return (
    <div className="m-card flex flex-wrap items-center gap-2 p-3">
      <span className="grid h-10 w-10 place-items-center rounded-xl bg-green-500/10 text-[var(--success)]"><Sheet className="h-5 w-5" /></span>
      <div className="min-w-[12rem] flex-1">
        <p className="text-sm font-bold text-[var(--ink)]">เชื่อมกับ Google Sheet</p>
        <p className="text-xs text-[var(--ink-3)]">แท็บ "{tab}" · ข้อมูลใน Sheet จะทับข้อมูลเดิมที่ตรงกัน</p>
      </div>
      <button onClick={run} disabled={busy} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[var(--success)] px-4 text-sm font-semibold text-white disabled:opacity-50">
        <RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} /> {busy ? 'กำลังซิงก์…' : 'ซิงก์จาก Sheet'}
      </button>
      <a href={ORDER_SHEET_URL} target="_blank" rel="noopener noreferrer" aria-label="เปิดไฟล์ Google Sheet" className="grid h-10 w-10 place-items-center rounded-full text-[var(--ink-3)] hover:bg-[var(--bg)]"><ExternalLink className="h-4 w-4" /></a>
      {msg && <p role="status" className={`w-full text-sm ${msg.ok ? 'text-[var(--success)]' : 'text-[var(--danger)]'}`}>{msg.text}</p>}
    </div>
  );
}
