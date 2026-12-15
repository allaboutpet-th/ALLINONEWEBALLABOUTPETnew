import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FullscreenButton } from '@/modules/ordercenter/book/FullscreenButton';
import { Bold, Check, FileUp, Loader2, Minus, Plus, ScanLine, TriangleAlert } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { SheetTabs } from '@/modules/ordercenter/book/SheetTabs';

/** Excel-style workbook stored in Supabase (book_sheets / book_cells): same colours, merged cells and widths; click a cell and type; sheet tabs locked at the bottom. */
export interface BookProps { book: string; title: string; load: () => Promise<unknown>; /** how many left columns stay put while scrolling sideways (default none) */ freeze?: number }
interface Sheet { name: string; pos: number; rows: number; cols: number; widths: Record<string, number>; heights: Record<string, number>; merges: [number, number, number, number][] }
interface Cell { v: string; bg: string; fg: string; b: boolean }
const PALETTE = ['', '#FFF2CC', '#FFC1D5', '#B6D7A8', '#00FF00', '#FFFF00', '#00FFFF', '#A3DBFF', '#F9CB9C', '#D9D2E9', '#FF0000', '#D8D8D8', '#A5A5A5'];
const missing = (m: string) => /book_(sheets|cells)|does not exist|schema cache/i.test(m);
const friendly = (m: string) => /failed to fetch/i.test(m) ? 'เชื่อมต่อฐานข้อมูลไม่ได้ ลองใหม่อีกครั้ง' : missing(m) ? 'ยังไม่มีตาราง — ให้แอดมินรัน SQL ไฟล์ 20261213220000_book_sheets.sql' : m;
const key = (r: number, c: number) => `${r},${c}`;
const light = (hex: string) => { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) > 150; };

export function GridBook({ book, title, load, freeze = 0 }: BookProps) {
  const { user } = useAuth();
  const canEdit = true;
  const [sheets, setSheets] = useState<Sheet[] | null>(null);
  const [active, setActive] = useState('');
  const [cells, setCells] = useState<Record<string, Cell>>({});
  const [sel, setSel] = useState<[number, number] | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [saved, setSaved] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(() => Number(localStorage.getItem('aap:book:zoom')) || 0.8);
  const setZ = (z: number) => { const v = Math.min(1.6, Math.max(0.3, Math.round(z * 100) / 100)); setZoom(v); try { localStorage.setItem('aap:book:zoom', String(v)); } catch { /* private mode */ } };

  const loadSheets = useCallback(async () => {
    const { data, error } = await supabase.from('book_sheets').select('*').eq('book', book).order('pos');
    if (error) { setErr(friendly(error.message)); setSheets([]); return; }
    const list = (data ?? []) as Sheet[];
    setSheets(list);
    setActive((a) => a || (list[0]?.name ?? ''));
  }, [book]);
  useEffect(() => { void loadSheets(); }, [loadSheets]);

  useEffect(() => {
    if (!active) return;
    let off = false;
    setCells({}); setSel(null); setEditing(false);
    void (async () => {
      const out: Record<string, Cell> = {};
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from('book_cells').select('r, c, v, bg, fg, b').eq('book', book).eq('sheet', active).order('r').order('c').range(from, from + 999);
        if (error) { setErr(friendly(error.message)); break; }
        for (const x of (data ?? []) as { r: number; c: number; v: string; bg: string; fg: string; b: boolean }[]) out[key(x.r, x.c)] = { v: x.v, bg: x.bg, fg: x.fg, b: x.b };
        if ((data?.length ?? 0) < 1000) break;
      }
      if (!off) setCells(out);
    })();
    return () => { off = true; };
  }, [active, book]);

  const sheet = sheets?.find((s) => s.name === active);
  const geo = useMemo(() => {
    if (!sheet) return null;
    const covered = new Set<string>(), span = new Map<string, [number, number]>();
    for (const [r1, c1, r2, c2] of sheet.merges) {
      span.set(key(r1, c1), [r2 - r1 + 1, c2 - c1 + 1]);
      for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) if (r !== r1 || c !== c1) covered.add(key(r, c));
    }
    const w = Array.from({ length: sheet.cols }, (_, i) => Math.round((sheet.widths[i + 1] ?? 8.4) * 7 + 5));
    const left = w.reduce<number[]>((a, x, i) => (a.push(i ? a[i - 1] + w[i - 1] : 0), a), []);
    return { covered, span, w, left, total: w.reduce((a, b) => a + b, 0) };
  }, [sheet]);

  const flash = () => { setSaved(true); window.setTimeout(() => setSaved(false), 1400); };
  const put = async (r: number, c: number, patch: Partial<Cell>) => {
    const cur = cells[key(r, c)] ?? { v: '', bg: '', fg: '', b: false };
    const next = { ...cur, ...patch };
    if (next.v === cur.v && next.bg === cur.bg && next.fg === cur.fg && next.b === cur.b) return;
    setCells((m) => ({ ...m, [key(r, c)]: next }));
    const res = !next.v && !next.bg && !next.fg && !next.b
      ? await supabase.from('book_cells').delete().eq('book', book).eq('sheet', active).eq('r', r).eq('c', c)
      : await supabase.from('book_cells').upsert({ book, sheet: active, r, c, ...next, updated_by: user?.id ?? null, updated_at: new Date().toISOString() });
    if (res.error) { setErr(friendly(res.error.message)); setCells((m) => ({ ...m, [key(r, c)]: cur })); } else { setErr(''); flash(); }
  };
  const choose = (r: number, c: number) => { setSel([r, c]); setEditing(false); setDraft(cells[key(r, c)]?.v ?? ''); box.current?.focus({ preventScroll: true }); };
  const commit = () => { if (sel && canEdit) void put(sel[0], sel[1], { v: draft }); setEditing(false); };

  const onKey = (e: React.KeyboardEvent) => {
    if (!sel || editing || !sheet) return;
    const [r, c] = sel;
    const move = (dr: number, dc: number) => { e.preventDefault(); choose(Math.min(sheet.rows, Math.max(1, r + dr)), Math.min(sheet.cols, Math.max(1, c + dc))); };
    if (e.key === 'ArrowDown') move(1, 0); else if (e.key === 'ArrowUp') move(-1, 0); else if (e.key === 'ArrowLeft') move(0, -1); else if (e.key === 'ArrowRight') move(0, 1);
    else if (e.key === 'Enter' && canEdit) { e.preventDefault(); setEditing(true); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && canEdit) { e.preventDefault(); void put(r, c, { v: '' }); setDraft(''); }
    else if (canEdit && e.key.length === 1 && !e.ctrlKey && !e.metaKey) { e.preventDefault(); setDraft(e.key); setEditing(true); }
  };

  const runImport = async () => {
    if (!window.confirm('นำเข้าจากไฟล์ Excel? ข้อมูลชีตชื่อเดียวกันจะถูกเขียนทับ')) return;
    setBusy('กำลังนำเข้า…'); setErr('');
    try {
      const wb = (await load() as { default: unknown }).default as (Sheet & { cells: [number, number, string, string, string, number][] })[];
      for (let i = 0; i < wb.length; i++) {
        const { cells: cs, ...meta } = wb[i];
        setBusy(`นำเข้า ${meta.name} (${i + 1}/${wb.length})`);
        const up = await supabase.from('book_sheets').upsert({ ...meta, book, pos: i });
        if (up.error) throw new Error(up.error.message);
        const del = await supabase.from('book_cells').delete().eq('book', book).eq('sheet', meta.name);
        if (del.error) throw new Error(del.error.message);
        for (let k = 0; k < cs.length; k += 500) {
          const { error } = await supabase.from('book_cells').insert(cs.slice(k, k + 500).map(([r, c, v, bg, fg, b]) => ({ book, sheet: meta.name, r, c, v, bg, fg, b: !!b, updated_by: user?.id ?? null })));
          if (error) throw new Error(error.message);
        }
      }
      setActive(''); await loadSheets();
    } catch (e) { setErr(friendly(e instanceof Error ? e.message : String(e))); }
    setBusy('');
  };

  const selCell = sel ? cells[key(sel[0], sel[1])] : undefined;
  return (
    <div data-sheet-root className="flex h-[calc(100dvh-180px)] min-h-[420px] flex-col rounded-lg lg:h-[calc(100dvh-110px)] border border-slate-300 bg-white text-slate-900 dark:border-slate-700">
      <div className="flex flex-wrap items-center gap-2 bg-emerald-800 px-3 py-2 text-white">
        <FullscreenButton variant="bar" />
        <span className="text-[15px] font-black sm:text-base">{title}</span>
        {active && <span className="rounded bg-white/15 px-2 py-0.5 text-sm font-bold">{active}</span>}
        <span className="ml-auto flex items-center gap-1.5 text-sm">
          {saved && <><Check size={14} />บันทึกแล้ว</>}
          {err && <span className="flex items-center gap-1 rounded bg-red-600 px-2 py-0.5"><TriangleAlert size={14} />{err}</span>}
          {!canEdit && <span className="rounded bg-white/15 px-2 py-0.5">ดูอย่างเดียว</span>}
        </span>
      </div>
      {sheets && sheets.length === 0 && canEdit && !err && (
        <div className="flex flex-wrap items-center gap-2 border-b border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <FileUp size={16} />ยังไม่มีข้อมูลในเว็บ
          <button disabled={!!busy} onClick={() => void runImport()} className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-md bg-amber-600 px-3 font-bold text-white disabled:opacity-70">
            {busy ? <><Loader2 size={14} className="animate-spin" />{busy}</> : 'นำเข้าจากไฟล์ Excel'}
          </button>
        </div>
      )}
      {busy && sheets && sheets.length > 0 && <div className="flex items-center gap-2 bg-amber-50 px-3 py-1.5 text-sm text-amber-900"><Loader2 size={14} className="animate-spin" />{busy}</div>}

      {sheet && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-slate-50 px-2 py-1.5">
          {canEdit && <button disabled={!!busy} onClick={() => void runImport()} title="นำเข้าใหม่จากไฟล์ Excel (เขียนทับชีตชื่อเดียวกัน)" className="inline-flex h-8 items-center gap-1 rounded border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50"><FileUp size={13} />นำเข้าใหม่</button>}
          <div className="ml-auto flex items-center gap-0.5 rounded border border-slate-300 bg-white">
            <button aria-label="ย่อ" title="ย่อ" onClick={() => setZ(zoom - 0.1)} className="grid h-8 w-8 place-items-center hover:bg-slate-100"><Minus size={14} /></button>
            <button title="กลับ 100%" onClick={() => setZ(1)} className="h-8 w-11 text-xs font-bold tabular-nums hover:bg-slate-100">{Math.round(zoom * 100)}%</button>
            <button aria-label="ขยาย" title="ขยาย" onClick={() => setZ(zoom + 0.1)} className="grid h-8 w-8 place-items-center hover:bg-slate-100"><Plus size={14} /></button>
            <button aria-label="พอดีความกว้างจอ" title="พอดีความกว้างจอ" onClick={() => { if (box.current && geo) setZ((box.current.clientWidth - 4) / geo.total); }} className="grid h-8 w-8 place-items-center border-l border-slate-300 hover:bg-slate-100"><ScanLine size={14} /></button>
          </div>
          {canEdit && sel && (
            <div className="flex flex-wrap items-center gap-1">
              {PALETTE.map((c) => (
                <button key={c || 'none'} aria-label={c ? `สีพื้น ${c}` : 'ไม่มีสีพื้น'} title={c ? c : 'ไม่มีสี'} onClick={() => void put(sel[0], sel[1], { bg: c })}
                  className={`h-6 w-6 rounded border ${(selCell?.bg ?? '') === c ? 'border-2 border-emerald-600' : 'border-slate-300'}`} style={{ background: c || '#fff' }}>{!c && <span className="text-[10px] text-slate-400">✕</span>}</button>
              ))}
              <button aria-label="ตัวหนา" title="ตัวหนา" onClick={() => void put(sel[0], sel[1], { b: !selCell?.b })} className={`grid h-6 w-6 place-items-center rounded border ${selCell?.b ? 'border-emerald-600 bg-emerald-100' : 'border-slate-300'}`}><Bold size={14} /></button>
              <button aria-label="ตัวอักษรสีแดง" title="ตัวอักษรสีแดง" onClick={() => void put(sel[0], sel[1], { fg: selCell?.fg ? '' : '#FF0000' })} className={`grid h-6 w-6 place-items-center rounded border text-xs font-black text-red-600 ${selCell?.fg ? 'border-emerald-600 bg-emerald-100' : 'border-slate-300'}`}>A</button>
            </div>
          )}
        </div>
      )}

      <div ref={box} tabIndex={0} onKeyDown={onKey} className="min-h-0 flex-1 overflow-auto bg-white outline-none">
        {sheet && geo ? (
          <table className="border-collapse" style={{ tableLayout: 'fixed', width: Math.round(geo.total * zoom), fontSize: Math.max(7, 12 * zoom) }}>
            <colgroup>{geo.w.map((w, i) => <col key={i} style={{ width: Math.round(w * zoom) }} />)}</colgroup>
            <tbody>
              {Array.from({ length: sheet.rows }, (_, ri) => {
                const r = ri + 1, h = sheet.heights[r];
                return (
                  <tr key={r} style={{ height: Math.round((h ? h * 1.33 : 20) * zoom) }}>
                    {Array.from({ length: sheet.cols }, (_, ci) => {
                      const c = ci + 1, k = key(r, c);
                      if (geo.covered.has(k)) return null;
                      const cell = cells[k], sp = geo.span.get(k), on = sel?.[0] === r && sel[1] === c;
                      const bg = cell?.bg || '#ffffff';
                      const sticky = c <= freeze && (sp?.[1] ?? 1) === 1;
                      return (
                        <td key={c} rowSpan={sp?.[0]} colSpan={sp?.[1]} onClick={() => { if (sel?.[0] === r && sel[1] === c && editing) return; if (editing) commit(); choose(r, c); if (canEdit) setEditing(true); }}
                          className={`overflow-hidden border border-slate-300 px-1 align-middle ${sticky ? 'sticky z-[2]' : ''} ${on ? 'outline outline-2 -outline-offset-2 outline-emerald-600' : ''}`}
                          style={{ background: bg, color: cell?.fg || (light(bg) ? '#111827' : '#fff'), fontWeight: cell?.b ? 700 : 400, textAlign: (cell?.v.length ?? 0) <= 4 && !!cell?.v ? 'center' : undefined, left: sticky ? Math.round(geo.left[ci] * zoom) : undefined, boxShadow: sticky && c === freeze ? 'inset -2px 0 0 #94a3b8' : undefined }}>
                          {on && editing ? (
                            <input autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} onFocus={(e) => e.currentTarget.select()} onBlur={commit}
                              onKeyDown={(e) => {
                                const go = (dr: number, dc: number) => { e.preventDefault(); commit(); choose(Math.min(sheet.rows, Math.max(1, r + dr)), Math.min(sheet.cols, Math.max(1, c + dc))); setEditing(true); };
                                if (e.key === 'Enter' || e.key === 'ArrowDown') go(1, 0); else if (e.key === 'ArrowUp') go(-1, 0); else if (e.key === 'Tab') go(0, e.shiftKey ? -1 : 1);
                                else if (e.key === 'Escape') { setEditing(false); setDraft(cell?.v ?? ''); box.current?.focus(); }
                              }}
                              className="h-full w-full bg-white px-0.5 text-slate-900 outline-none" />
                          ) : <span className="block whitespace-pre-wrap break-words leading-tight">{cell?.v}</span>}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : <p className="p-6 text-center text-sm text-slate-500">{sheets ? (err ? '' : 'ยังไม่มีชีต') : 'กำลังโหลด…'}</p>}
      </div>

      {sheets && sheets.length > 0 && (
        <div className="sticky bottom-[calc(env(safe-area-inset-bottom)+76px)] z-30 mt-auto rounded-b-lg border-t-2 border-slate-300 bg-white lg:bottom-0 md:-mb-8">
          <SheetTabs storeKey={`book:${book}`} tabs={sheets.map((x) => ({ key: x.name, label: x.name }))} active={active} onPick={setActive} />
        </div>
      )}
    </div>
  );
}
