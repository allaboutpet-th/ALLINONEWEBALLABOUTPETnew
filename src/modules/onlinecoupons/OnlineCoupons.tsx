import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, FileUp, Loader2, Plus, Search, Trash2, TriangleAlert, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { SheetTabs } from '@/modules/ordercenter/book/SheetTabs';

/**
 * คูปองออนไลน์ — the control workbook "MPL Online Promotion 2026": Online Promotion Master, ส่วนลด, คูปอง and the brand price sheets.
 * Every cell can be typed over (tick boxes and drop-downs work like the file); a sheet saves by itself a moment after the last edit.
 * Numbers that were formulas in Excel come in as plain values (they are not recalculated here).
 */
interface Sheet { id: string; name: string; position: number; freeze_rows: number; freeze_cols: number; widths: number[]; checks: number[]; lists: Record<string, string[]>; rows: string[][] }
type Head = Pick<Sheet, 'id' | 'name' | 'position'>;
type Save = { kind: 'idle' | 'saving' | 'saved' | 'error'; text?: string };

const ROW_H = 30;
const GUTTER = 44;
const LS = 'aap:onlinecoupons-tab';
const CONTROL = ['วิธีใช้งาน', 'Online Promotion Master', 'ส่วนลด (Discount)', 'คูปอง (Coupon)', 'ถังขยะโปร'];
const missingTable = (m: string) => /promo_sheets|does not exist|schema cache/i.test(m);
const friendly = (m: string) => /failed to fetch/i.test(m) ? 'เชื่อมต่อฐานข้อมูลไม่ได้ ลองใหม่อีกครั้ง' : missingTable(m) ? 'ยังไม่มีตาราง — ให้แอดมินรัน SQL ไฟล์ 20261213170000_promo_sheets.sql ก่อน' : m;

export function OnlineCoupons() {
  const { user } = useAuth();
  const [heads, setHeads] = useState<Head[]>([]);
  const [tab, setTab] = useState(() => { try { return localStorage.getItem(LS) ?? ''; } catch { return ''; } });
  const [sheets, setSheets] = useState<Record<string, Sheet>>({});
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [save, setSave] = useState<Save>({ kind: 'idle' });
  const [tick, setTick] = useState(0);
  const [needImport, setNeedImport] = useState(false);
  const [importing, setImporting] = useState('');
  const [q, setQ] = useState('');
  const timers = useRef(new Map<string, number>());
  const latest = useRef(sheets);
  latest.current = sheets;

  useEffect(() => {
    let off = false; setLoading(true);
    void supabase.from('promo_sheets').select('id, name, position').order('position').then(({ data, error }) => {
      if (off) return;
      if (error) { setErr(friendly(error.message)); setLoading(false); return; }
      setErr('');
      const h = (data ?? []) as Head[];
      setHeads(h); setNeedImport(h.length < 5); setLoading(false);
      setTab((t) => (h.some((x) => x.name === t) ? t : h[0]?.name ?? ''));
    });
    return () => { off = true; };
  }, [tick]);
  useEffect(() => { try { if (tab) localStorage.setItem(LS, tab); } catch { /* private mode */ } }, [tab]);

  // load the open sheet when first needed
  useEffect(() => {
    const h = heads.find((x) => x.name === tab);
    if (!h || sheets[h.id]) return;
    let off = false;
    void supabase.from('promo_sheets').select('*').eq('id', h.id).single().then(({ data, error }) => {
      if (off) return;
      if (error) { setErr(friendly(error.message)); return; }
      setSheets((s) => ({ ...s, [h.id]: data as Sheet }));
    });
    return () => { off = true; };
  }, [tab, heads, sheets]);

  const flush = useCallback(async (id: string) => {
    const s = latest.current[id];
    if (!s) return;
    setSave({ kind: 'saving' });
    const { error } = await supabase.from('promo_sheets').update({ rows: s.rows, widths: s.widths, updated_by: user?.id ?? null, updated_at: new Date().toISOString() }).eq('id', id);
    setSave(error ? { kind: 'error', text: friendly(error.message) } : { kind: 'saved' });
  }, [user?.id]);
  const patch = useCallback((id: string, fn: (rows: string[][]) => string[][]) => {
    setSheets((cur) => (cur[id] ? { ...cur, [id]: { ...cur[id], rows: fn(cur[id].rows) } } : cur));
    window.clearTimeout(timers.current.get(id));
    timers.current.set(id, window.setTimeout(() => { timers.current.delete(id); void flush(id); }, 1200));
  }, [flush]);
  useEffect(() => { const t = timers.current; return () => { for (const [id, h] of t) { window.clearTimeout(h); void flush(id); } t.clear(); }; }, [flush]);

  const runImport = async () => {
    if (!window.confirm('นำข้อมูลจากไฟล์ Excel "MPL Online Promotion 2026 (V1.2)" เข้าเว็บ?\nชีตที่มีในเว็บอยู่แล้วจะไม่ถูกเขียนทับ')) return;
    try {
      setImporting('กำลังโหลดไฟล์…');
      const seed = (await import('./seed.json')).default as unknown as { name: string; pos: number; freezeRows: number; freezeCols: number; widths: number[]; checks: number[]; lists: Record<string, string[]>; rows: string[][] }[];
      for (let i = 0; i < seed.length; i++) {
        const d = seed[i];
        const { error } = await supabase.from('promo_sheets').upsert({ name: d.name, position: d.pos, freeze_rows: d.freezeRows, freeze_cols: d.freezeCols, widths: d.widths, checks: d.checks, lists: d.lists, rows: d.rows, updated_by: user?.id ?? null }, { onConflict: 'name', ignoreDuplicates: true });
        if (error) throw error;
        setImporting(`นำเข้า ${i + 1}/${seed.length} ชีต`);
      }
      setSheets({}); setTick((t) => t + 1);
    } catch (e) { setSave({ kind: 'error', text: `นำเข้าไม่สำเร็จ: ${friendly(e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e))}` }); }
    finally { setImporting(''); }
  };

  const head = heads.find((h) => h.name === tab);
  const sheet = head ? sheets[head.id] : undefined;
  const tabs = useMemo(() => heads.map((h) => ({ key: h.name, label: h.name.length > 22 ? `${h.name.slice(0, 21)}…` : h.name, title: h.name })), [heads]);
  const defaultHidden = useMemo(() => heads.filter((h) => !CONTROL.includes(h.name)).map((h) => h.name), [heads]);

  return (
    <div className="flex h-[calc(100dvh-210px)] min-h-[480px] flex-col overflow-hidden rounded-xl bg-white ring-1 ring-slate-300 dark:bg-slate-900 dark:ring-slate-700 lg:h-[calc(100dvh-150px)] lg:min-h-[520px]">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-300 bg-emerald-700 px-3 py-2 text-white">
        <span className="text-[15px] font-black sm:text-base">MPL Online Promotion 2026</span>
        <span className="rounded bg-white/15 px-2 py-0.5 text-sm font-bold">V1.2</span>
        {head && <span className="rounded bg-white/15 px-2 py-0.5 text-sm font-bold">{head.name}</span>}
        <label className="ml-auto flex h-8 min-w-[150px] items-center gap-1.5 rounded-md bg-white/15 px-2 text-sm focus-within:bg-white focus-within:text-slate-900">
          <Search size={14} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาในชีตนี้" className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-white/70 focus:placeholder:text-slate-400" />
          {q && <button aria-label="ล้าง" onClick={() => setQ('')}><X size={13} /></button>}
        </label>
        <span className="flex items-center gap-1.5 text-sm">
          {save.kind === 'saving' && <><Loader2 size={14} className="animate-spin" />กำลังบันทึก…</>}
          {save.kind === 'saved' && <><Check size={14} />บันทึกแล้ว</>}
          {save.kind === 'error' && <span className="flex items-center gap-1 rounded bg-red-600 px-2 py-0.5"><TriangleAlert size={14} />{save.text}</span>}
        </span>
      </div>
      {needImport && !err && !loading && (
        <div className="flex flex-wrap items-center gap-2 border-b border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <FileUp size={16} />ยังไม่มีข้อมูลจากไฟล์ MPL Online Promotion 2026 ในเว็บ
          <button disabled={!!importing} onClick={() => void runImport()} className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-md bg-amber-600 px-3 font-bold text-white disabled:opacity-70">
            {importing ? <><Loader2 size={14} className="animate-spin" />{importing}</> : 'นำเข้าข้อมูลจากไฟล์ Excel'}
          </button>
        </div>
      )}
      {err && <p className="m-2 flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700"><TriangleAlert size={15} />{err}<button onClick={() => { setErr(''); setTick((t) => t + 1); }} className="ml-auto rounded bg-red-600 px-2 py-0.5 text-white">ลองใหม่</button></p>}

      <div className="min-h-0 flex-1">
        {loading ? <div className="flex items-center justify-center gap-2 py-20 text-slate-500"><Loader2 className="animate-spin" size={18} />กำลังโหลด…</div>
          : !head ? <p className="py-16 text-center text-slate-500">ยังไม่มีชีต — นำเข้าข้อมูลจากไฟล์ Excel ด้านบน</p>
          : !sheet ? <div className="flex items-center justify-center gap-2 py-20 text-slate-500"><Loader2 className="animate-spin" size={18} />กำลังเปิดชีต…</div>
          : <Grid key={sheet.id} sheet={sheet} q={q} patch={(fn) => patch(sheet.id, fn)} />}
      </div>

      {heads.length > 0 && <SheetTabs storeKey="onlinecoupons" tabs={tabs} active={tab} onPick={(k) => { setTab(k); setQ(''); }} defaultHidden={defaultHidden} />}
    </div>
  );
}

/** the grid of one sheet: header rows stay on top, first columns stay on the left, only the rows on screen are drawn */
function Grid({ sheet, q, patch }: { sheet: Sheet; q: string; patch: (fn: (rows: string[][]) => string[][]) => void }) {
  const { rows, freeze_rows: fr, freeze_cols: fc } = sheet;
  const ncol = rows[0]?.length ?? 0;
  const widths = useMemo(() => Array.from({ length: ncol }, (_, j) => sheet.widths[j] ?? 120), [sheet.widths, ncol]);
  const lefts = useMemo(() => { let x = GUTTER; return widths.map((w) => { const l = x; x += w; return l; }); }, [widths]);
  const box = useRef<HTMLDivElement>(null);
  const [scroll, setScroll] = useState(0);
  const [view, setView] = useState(600);
  const [edit, setEdit] = useState<{ r: number; c: number } | null>(null);
  useEffect(() => { const el = box.current; if (!el) return; const ro = new ResizeObserver(() => setView(el.clientHeight)); ro.observe(el); setView(el.clientHeight); return () => ro.disconnect(); }, []);

  const body = useMemo(() => {
    const idx: number[] = [];
    const t = q.trim().toLowerCase();
    for (let i = fr; i < rows.length; i++) if (!t || rows[i].some((v) => v.toLowerCase().includes(t))) idx.push(i);
    return idx;
  }, [rows, fr, q]);
  const first = Math.max(0, Math.floor(scroll / ROW_H) - 8);
  const last = Math.min(body.length, Math.ceil((scroll + view) / ROW_H) + 8);
  const set = (r: number, c: number, v: string) => patch((rs) => rs.map((row, i) => (i === r ? row.map((x, j) => (j === c ? v : x)) : row)));
  const checks = useMemo(() => new Set(sheet.checks), [sheet.checks]);
  const lists = sheet.lists;
  const stickyL = (c: number) => (c < fc ? { position: 'sticky' as const, left: lefts[c], zIndex: 2 } : undefined);

  const cell = (r: number, c: number, v: string, head: boolean) => {
    const base = 'border-b border-r border-slate-200 px-1.5 text-[13px] dark:border-slate-700';
    const style = { width: widths[c], minWidth: widths[c], maxWidth: widths[c], ...stickyL(c) };
    const bg = head ? 'bg-[#D9EAD3] font-bold' : c < fc ? 'bg-white dark:bg-slate-900' : '';
    if (!head && checks.has(c)) {
      return <td key={c} style={style} className={`${base} ${bg} text-center`}><button aria-label="ติ๊ก" onClick={() => set(r, c, v ? '' : '✓')} className={`h-6 w-7 rounded text-sm font-black ${v ? 'bg-emerald-100 text-emerald-700' : 'text-slate-300 hover:bg-slate-100'}`}>{v || '·'}</button></td>;
    }
    if (edit && edit.r === r && edit.c === c) {
      const opts = !head ? lists[String(c)] : undefined;
      const done = (val: string, move: number) => { if (val !== v) set(r, c, val); setEdit(move ? { r: r + move, c } : null); };
      return (
        <td key={c} style={style} className={`${base} ${bg} p-0`}>
          {opts ? (
            <select autoFocus value={v} onChange={(e) => done(e.target.value, 0)} onBlur={() => setEdit(null)} className="h-[28px] w-full bg-white px-1 text-[13px] ring-2 ring-emerald-600"><option value="" />{[...new Set([...opts, ...(v && !opts.includes(v) ? [v] : [])])].map((o) => <option key={o} value={o}>{o}</option>)}</select>
          ) : (
            <input autoFocus defaultValue={v} onFocus={(e) => e.currentTarget.select()}
              onBlur={(e) => done(e.currentTarget.value, 0)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); done(e.currentTarget.value, rows[r + 1] ? 1 : 0); } if (e.key === 'Escape') setEdit(null); if (e.key === 'Tab') { e.preventDefault(); const val = e.currentTarget.value; if (val !== v) set(r, c, val); setEdit(c + 1 < ncol ? { r, c: c + 1 } : null); } }}
              className="h-[28px] w-full bg-white px-1.5 text-[13px] ring-2 ring-emerald-600" />
          )}
        </td>
      );
    }
    return (
      <td key={c} style={style} title={v} onClick={() => setEdit({ r, c })} className={`${base} ${bg} cursor-cell truncate whitespace-nowrap ${head ? 'whitespace-normal' : ''}`}>{v}</td>
    );
  };

  return (
    <div ref={box} onScroll={(e) => setScroll(e.currentTarget.scrollTop)} className="h-full overflow-auto">
      <table className="border-separate border-spacing-0" style={{ width: GUTTER + widths.reduce((a, b) => a + b, 0), tableLayout: 'fixed' }}>
        <thead className="sticky top-0 z-10">
          {rows.slice(0, fr).map((row, r) => (
            <tr key={r}>
              <th style={{ width: GUTTER, minWidth: GUTTER, position: 'sticky', left: 0, zIndex: 3 }} className="border-b border-r border-slate-300 bg-slate-100 text-[11px] text-slate-500">{r + 1}</th>
              {row.map((v, c) => cell(r, c, v, true))}
            </tr>
          ))}
        </thead>
        <tbody>
          {first > 0 && <tr style={{ height: first * ROW_H }}><td colSpan={ncol + 1} /></tr>}
          {body.slice(first, last).map((r) => (
            <tr key={r} style={{ height: ROW_H }} className="group hover:bg-slate-50 dark:hover:bg-slate-800/60">
              <td style={{ width: GUTTER, minWidth: GUTTER, position: 'sticky', left: 0, zIndex: 2 }} className="border-b border-r border-slate-300 bg-slate-100 text-center text-[11px] text-slate-500">
                <span className="group-hover:hidden">{r + 1}</span>
                <button title="ลบแถวนี้" aria-label={`ลบแถว ${r + 1}`} onClick={() => { if (window.confirm(`ลบแถว ${r + 1} ?`)) patch((rs) => rs.filter((_, i) => i !== r)); }} className="hidden text-slate-400 hover:text-red-600 group-hover:inline"><Trash2 size={13} /></button>
              </td>
              {rows[r].map((v, c) => cell(r, c, v, false))}
            </tr>
          ))}
          {last < body.length && <tr style={{ height: (body.length - last) * ROW_H }}><td colSpan={ncol + 1} /></tr>}
        </tbody>
      </table>
      <div className="sticky left-0 flex items-center gap-3 border-t border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-500 dark:bg-slate-900">
        <button onClick={() => patch((rs) => [...rs, Array.from({ length: ncol }, () => '')])} className="inline-flex items-center gap-0.5 rounded border border-dashed border-slate-400 bg-white/60 px-1.5 font-bold text-slate-600 hover:border-emerald-600 hover:text-emerald-700"><Plus size={11} />แถว</button>
        <span>{q ? `พบ ${body.length.toLocaleString()} จาก ${(rows.length - fr).toLocaleString()} แถว` : `${(rows.length - fr).toLocaleString()} แถว`} · คลิกที่ช่องเพื่อแก้ · Enter ลง · Tab ขวา</span>
      </div>
    </div>
  );
}
