import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, Plus, Search, Trash2, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { bangkokToday } from '@/lib/timezone';

type Status = { kind: 'idle' | 'saving' | 'saved' | 'error'; text?: string };
type Rec = Record<string, string | number | null> & { id: string };
export interface Col { key: string; label: string; w: number; type?: 'date' | 'number' | 'long' | 'color'; options?: string[] }
export interface SheetCfg { table: string; title: string; dateKey: string; cols: Col[]; legend?: boolean }

// Row colours of บันทึกเคสประจำเดือน and what each means (rows 2–9 of the file).
export const CASE_COLORS: [string, string, string][] = [
  ['แดง', '#EA9999', 'เคสเร่งด่วน, ส่งผิด และอื่นๆ ที่ต้องรีบประสานงานลูกค้า — ดำเนินการเคลมสินค้า'],
  ['ชมพู', '#F4CCCC', 'จัดส่งไม่สำเร็จเนื่องจากลูกค้า กดยกเลิก, ไม่รับสาย, ข้อมูลผิด, รอสินค้าตีกลับร้าน'],
  ['ม่วง', '#B4A7D6', 'จัดส่งไม่สำเร็จเนื่องจากขนส่ง ปัญหาทางโลจิสติกส์ รอสินค้าตีกลับร้าน'],
  ['ส้ม', '#F9CB9C', 'ลูกค้ากดยกเลิก สินค้ายังคงอยู่ในร้าน'],
  ['เหลือง', '#FFF2CC', 'เคสลูกค้าติดตามสถานะสินค้า, สอบถามข้อมูลที่ต้องสอบถามและรอคำตอบ'],
  ['เทา', '#D9D9D9', 'ปิดเคสแล้ว, ปัญหาได้รับการแก้ไขแล้ว'],
  ['ฟ้า', '#A4C2F4', 'สินค้าโดนระงับรอตรวจสอบ / ปกปิดรายละเอียดสินค้า'],
];
const colorHex = (c: string) => CASE_COLORS.find(([n]) => n === c)?.[1];

/** A record tab of the workbook as an editable grid: type straight into the cells, each cell saves when you leave it. */
export function RecordSheet({ cfg, canEdit, onStatus }: { cfg: SheetCfg; canEdit: boolean; onStatus: (s: Status) => void }) {
  const { user, activeBranch } = useAuth();
  const [rows, setRows] = useState<Rec[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.from(cfg.table).select('*').order(cfg.dateKey).order('created_at');
    if (error) onStatus({ kind: 'error', text: error.message });
    setRows((data ?? []) as Rec[]);
    setLoading(false);
  }, [cfg.table, cfg.dateKey, onStatus]);
  useEffect(() => { void load(); }, [load]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? rows.filter((r) => cfg.cols.some((c) => String(r[c.key] ?? '').toLowerCase().includes(s))) : rows;
  }, [rows, q, cfg.cols]);

  const setCell = async (r: Rec, key: string, v: string | number) => {
    if (r[key] === v) return;
    setRows((all) => all.map((x) => (x.id === r.id ? { ...x, [key]: v } : x)));
    onStatus({ kind: 'saving' });
    const { data, error } = await supabase.from(cfg.table).update({ [key]: v, updated_at: new Date().toISOString() }).eq('id', r.id).select('id');
    if (error || !data?.length) {
      onStatus({ kind: 'error', text: error?.message ?? 'บันทึกไม่ได้ (บัญชีนี้ไม่มีสิทธิ์แก้แถวนี้ — ให้แอดมินรัน SQL 20261212170000_order_book.sql)' });
      setRows((all) => all.map((x) => (x.id === r.id ? { ...x, [key]: r[key] } : x)));
    } else onStatus({ kind: 'saved' });
  };
  const add = async () => {
    onStatus({ kind: 'saving' });
    const { data, error } = await supabase.from(cfg.table).insert({ [cfg.dateKey]: bangkokToday(), branch_id: activeBranch?.id ?? null, created_by: user?.id ?? null }).select().single();
    if (error) { onStatus({ kind: 'error', text: error.message }); return; }
    setRows((all) => [...all, data as Rec]);
    setQ('');
    onStatus({ kind: 'saved' });
    window.setTimeout(() => document.querySelector<HTMLElement>(`[data-row="${(data as Rec).id}"] input, [data-row="${(data as Rec).id}"] textarea`)?.focus(), 60);
  };
  const del = async (r: Rec) => {
    if (!window.confirm('ลบแถวนี้?')) return;
    const { data, error } = await supabase.from(cfg.table).delete().eq('id', r.id).select('id');
    if (error || !data?.length) { onStatus({ kind: 'error', text: error?.message ?? 'ลบไม่ได้ (ไม่มีสิทธิ์)' }); return; }
    setRows((all) => all.filter((x) => x.id !== r.id));
    onStatus({ kind: 'saved' });
  };

  if (loading) return <div className="flex items-center justify-center gap-2 py-20 text-[var(--ink-3)]"><Loader2 className="animate-spin" size={18} />กำลังโหลด…</div>;
  return (
    <div className="space-y-3">
      {cfg.legend && (
        <table className="ob-grid">
          <tbody>{CASE_COLORS.map(([n, hex, text]) => <tr key={n}><td style={{ background: hex }} className="w-24 font-bold">สี{n}</td><td style={{ background: hex }}>{text}</td></tr>)}</tbody>
        </table>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-auto text-base font-black text-slate-800 dark:text-slate-100">{cfg.title} <span className="text-sm font-semibold text-slate-500">· {rows.length.toLocaleString()} แถว</span></h3>
        <label className="flex h-9 items-center gap-1.5 rounded-md bg-white px-2 ring-1 ring-slate-300 dark:bg-slate-800">
          <Search size={15} className="text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาในแท็บนี้" className="h-8 w-44 border-0 bg-transparent p-0 text-sm [box-shadow:none!important] focus:ring-0" />
          {q && <button onClick={() => setQ('')} aria-label="ล้างคำค้น"><X size={14} /></button>}
        </label>
      </div>
      <div className="overflow-x-auto">
        <table className="ob-grid">
          <thead>
            <tr style={{ background: '#FFA6C8' }}>
              <th className="w-10">#</th>
              {cfg.cols.map((c) => <th key={c.key} style={{ minWidth: c.w }} className="whitespace-normal text-left">{c.label}</th>)}
              {canEdit && <th className="w-9" />}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => {
              const bg = cfg.legend ? colorHex(String(r.request_type_color ?? '')) : undefined;
              return (
                <tr key={r.id} data-row={r.id} style={{ background: bg }} className="group">
                  <td className="text-center text-xs text-slate-500">{i + 1}</td>
                  {cfg.cols.map((c) => <Cell key={c.key} c={c} v={r[c.key]} canEdit={canEdit} on={(v) => void setCell(r, c.key, v)} />)}
                  {canEdit && <td className="!p-0 text-center"><button onClick={() => void del(r)} aria-label="ลบแถว" className="p-1.5 text-slate-400 opacity-0 hover:text-red-600 group-hover:opacity-100 focus:opacity-100"><Trash2 size={14} /></button></td>}
                </tr>
              );
            })}
            {shown.length === 0 && <tr><td colSpan={cfg.cols.length + 2} className="py-8 text-center text-slate-500">ยังไม่มีข้อมูล</td></tr>}
          </tbody>
        </table>
      </div>
      {canEdit && <button onClick={() => void add()} className="inline-flex h-9 items-center gap-1.5 rounded-md bg-emerald-600 px-3 text-sm font-bold text-white hover:bg-emerald-700"><Plus size={16} />เพิ่มแถว</button>}
    </div>
  );
}

function Cell({ c, v, canEdit, on }: { c: Col; v: string | number | null; canEdit: boolean; on: (v: string | number) => void }) {
  const val = v ?? '';
  const base = 'w-full border-0 bg-transparent px-2 text-sm text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-emerald-600 disabled:opacity-100';
  if (c.type === 'color') return (
    <td className="!p-0">
      <select disabled={!canEdit} value={String(val)} onChange={(e) => on(e.currentTarget.value)} aria-label={c.label} className={`${base} h-8 py-0 pr-6`}>
        <option value="">—</option>{CASE_COLORS.map(([n]) => <option key={n} value={n}>{n}</option>)}
      </select>
    </td>
  );
  if (c.options) return (
    <td className="!p-0">
      <input list={`ob-${c.key}`} disabled={!canEdit} defaultValue={String(val)} key={String(val)} aria-label={c.label}
        onBlur={(e) => on(e.currentTarget.value.trim())} className={`${base} h-8`} />
      <datalist id={`ob-${c.key}`}>{c.options.map((o) => <option key={o} value={o} />)}</datalist>
    </td>
  );
  if (c.type === 'long') return (
    <td className="!p-0 align-top">
      <textarea disabled={!canEdit} defaultValue={String(val)} key={String(val)} aria-label={c.label} rows={1}
        onBlur={(e) => on(e.currentTarget.value.trim())} className={`${base} block min-h-8 resize-none py-1.5 leading-snug [field-sizing:content]`} />
    </td>
  );
  return (
    <td className="!p-0">
      <input type={c.type === 'date' ? 'date' : 'text'} inputMode={c.type === 'number' ? 'decimal' : undefined} disabled={!canEdit}
        defaultValue={c.type === 'number' ? (Number(val) || '') : String(val)} key={String(val)} aria-label={c.label}
        onBlur={(e) => { const s = e.currentTarget.value.trim(); if (c.type === 'date' && !s) return; on(c.type === 'number' ? Number(s.replace(/[^\d.-]/g, '')) || 0 : s); }}
        className={`${base} h-8 ${c.type === 'number' ? 'text-right tabular-nums' : ''}`} />
    </td>
  );
}
