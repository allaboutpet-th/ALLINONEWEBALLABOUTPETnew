import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FullscreenButton } from '@/modules/ordercenter/book/FullscreenButton';
import { Bold, Check, FileUp, Loader2, Minus, Plus, ScanLine, TriangleAlert } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { SheetTabs } from '@/modules/ordercenter/book/SheetTabs';
import { TH_MONTHS, thisMonth } from '@/modules/salary/payData';
import { EDIT_ROLES, parseLegend, tabOf } from './scheduleSheet';

/**
 * ตารางงาน แบบ Excel — the workbook "1.ตารางงาน 2569" as an editable grid: one sheet per month (and the product-training sheet),
 * the same cell colours, merged cells and column widths. Click a cell and type in the bar above (or double-click it), colour it with the palette.
 * Sheet tabs stay locked to the bottom of the screen.
 */
interface Sheet { name: string; pos: number; rows: number; cols: number; widths: Record<string, number>; heights: Record<string, number>; merges: [number, number, number, number][] }
interface Cell { v: string; bg: string; fg: string; b: boolean }
const PALETTE = ['', '#FFF2CC', '#FFC1D5', '#B6D7A8', '#00FF00', '#FFFF00', '#00FFFF', '#A3DBFF', '#F9CB9C', '#D9D2E9', '#FF0000', '#D8D8D8', '#A5A5A5'];
const missing = (m: string) => /work_(sheets|cells|shifts)|does not exist|schema cache/i.test(m);
const friendly = (m: string) => /failed to fetch/i.test(m) ? 'เชื่อมต่อฐานข้อมูลไม่ได้ ลองใหม่อีกครั้ง' : missing(m) ? 'ยังไม่มีตาราง — ให้แอดมินรัน SQL ไฟล์ 20261213210000_work_schedule_cells.sql (และ 20261213220000_work_shifts.sql สำหรับสร้างกะ)' : m;
const RN = 34; // row-number column
const key = (r: number, c: number) => `${r},${c}`;
const colName = (c: number) => { let s = ''; for (let n = c; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const light = (hex: string) => { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) > 150; };

export function ExcelSheet() {
  const { hasRole, user } = useAuth();
  const canEdit = hasRole([...EDIT_ROLES]);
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
  const [shifts, setShifts] = useState<{ code: string; bg: string; fg: string; note: string }[]>([]);
  const [form, setForm] = useState<{ code: string; from: string; to: string; bg: string; fg: string; row: number } | null>(null);
  const [zoom, setZoom] = useState(() => Number(localStorage.getItem('aap:worksched:zoom')) || 0.8);
  const setZ = (z: number) => { const v = Math.min(1.6, Math.max(0.3, Math.round(z * 100) / 100)); setZoom(v); try { localStorage.setItem('aap:worksched:zoom', String(v)); } catch { /* private mode */ } };

  const loadSheets = useCallback(async () => {
    const { data, error } = await supabase.from('work_sheets').select('*').order('pos');
    if (error) { setErr(friendly(error.message)); setSheets([]); return; }
    const list = (data ?? []) as Sheet[];
    setSheets(list);
    setActive((a) => a || (list.find((s) => s.name === tabOf(thisMonth()))?.name ?? list[0]?.name ?? ''));
  }, []);
  useEffect(() => { void loadSheets(); }, [loadSheets]);

  useEffect(() => {
    if (!active) return;
    let off = false;
    setCells({}); setSel(null); setEditing(false);
    void (async () => {
      const out: Record<string, Cell> = {};
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from('work_cells').select('r, c, v, bg, fg, b').eq('sheet', active).order('r').order('c').range(from, from + 999);
        if (error) { setErr(friendly(error.message)); break; }
        for (const x of (data ?? []) as { r: number; c: number; v: string; bg: string; fg: string; b: boolean }[]) out[key(x.r, x.c)] = { v: x.v, bg: x.bg, fg: x.fg, b: x.b };
        if ((data?.length ?? 0) < 1000) break;
      }
      if (!off) setCells(out);
    })();
    return () => { off = true; };
  }, [active]);

  useEffect(() => { void supabase.from('work_shifts').select('code, bg, fg, note').then(({ data }) => setShifts((data ?? []) as typeof shifts)); }, []);
  const sheet = sheets?.find((s) => s.name === active);
  // legend rows ("เวลาเข้างาน …") of this month: their codes and where to append a new one
  const legends = useMemo(() => {
    if (!sheet) return [];
    const out: { row: number; label: string; text: string; codes: string[] }[] = [];
    for (let r = 1; r <= sheet.rows; r++) {
      const b = cells[key(r, 2)]?.v ?? '';
      if (b.startsWith('เวลาเข้างาน')) { const text = cells[key(r, 3)]?.v ?? ''; out.push({ row: r, label: b, text, codes: parseLegend(text).map((x) => x.code) }); }
    }
    return out;
  }, [sheet, cells]);
  const styleOf = (code: string): { bg: string; fg: string } => {
    const sh = shifts.find((x) => x.code === code);
    if (sh) return { bg: sh.bg, fg: sh.fg };
    const hit = Object.values(cells).find((x) => x.v === code && (x.bg || x.fg));
    return hit ? { bg: hit.bg, fg: hit.fg } : { bg: '', fg: '' };
  };
  const shiftCodes = useMemo(() => [...new Set([...legends.flatMap((l) => l.codes), ...shifts.map((x) => x.code), 'off'])], [legends, shifts]);
  const createShift = async () => {
    if (!form || !sheet) return;
    const code = form.code.trim();
    if (!code) return;
    const note = form.from && form.to ? `${form.from.replace(':', '.')} - ${form.to.replace(':', '.')}` : '';
    const lg = legends.find((l) => l.row === form.row);
    if (lg && note && !lg.codes.includes(code)) await put(lg.row, 3, { v: `${lg.text.replace(/\s*\/?\s*$/, '')} / ${code} = ${note}` });
    const { error } = await supabase.from('work_shifts').upsert({ code, bg: form.bg, fg: form.fg, note, updated_by: user?.id ?? null, updated_at: new Date().toISOString() });
    if (error) { setErr(friendly(error.message)); return; }
    setShifts((l) => [...l.filter((x) => x.code !== code), { code, bg: form.bg, fg: form.fg, note }]);
    setForm(null); flash();
  };
  const removeShift = async (code: string) => {
    if (!window.confirm(`ลบสีกะ "${code}"? (ข้อความในช่อง "เวลาเข้างาน" ไม่ถูกแตะ)`)) return;
    const { error } = await supabase.from('work_shifts').delete().eq('code', code);
    if (error) setErr(friendly(error.message)); else setShifts((l) => l.filter((x) => x.code !== code));
  };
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
      ? await supabase.from('work_cells').delete().eq('sheet', active).eq('r', r).eq('c', c)
      : await supabase.from('work_cells').upsert({ sheet: active, r, c, ...next, updated_by: user?.id ?? null, updated_at: new Date().toISOString() });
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

  /** Next month's sheet: a copy of the latest month with the title, weekday names and day numbers redone for that month. */
  const addMonth = async () => {
    if (!sheets) return;
    const months = sheets.flatMap((x) => { const m = x.name.match(/^(\S+) (\d{4})$/); const i = m ? TH_MONTHS.indexOf(m[1]) : -1; return i >= 0 ? [{ s: x, ym: `${Number(m![2]) - 543}-${String(i + 1).padStart(2, '0')}` }] : []; }).sort((a, b) => a.ym.localeCompare(b.ym));
    const last = months[months.length - 1];
    if (!last) return;
    const y = Number(last.ym.slice(0, 4)) + (last.ym.endsWith('-12') ? 1 : 0), mo = last.ym.endsWith('-12') ? 1 : Number(last.ym.slice(5)) + 1;
    const name = tabOf(`${y}-${String(mo).padStart(2, '0')}`);
    if (!window.confirm(`เพิ่มชีต "${name}" โดยคัดลอกจาก "${last.s.name}" (ชื่อพนักงานและรหัสกะเดิมจะติดมาด้วย แก้ต่อได้)?`)) return;
    setBusy('กำลังสร้างชีต…'); setErr('');
    try {
      const src: Record<string, Cell & { r: number; c: number }> = {};
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from('work_cells').select('r, c, v, bg, fg, b').eq('sheet', last.s.name).order('r').order('c').range(from, from + 999);
        if (error) throw new Error(error.message);
        for (const x of (data ?? []) as (Cell & { r: number; c: number })[]) src[key(x.r, x.c)] = x;
        if ((data?.length ?? 0) < 1000) break;
      }
      const dim = new Date(Date.UTC(y, mo, 0)).getUTCDate();
      const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      // day-number rows are the ones that read 1, 2 in columns C, D; the weekday names sit in the row above
      const dayRows = Object.values(src).filter((x) => x.c === 3 && x.v === '1' && src[key(x.r, 4)]?.v === '2').map((x) => x.r);
      for (const r of dayRows) for (let d = 1; d <= 31; d++) {
        const c = 2 + d, base = src[key(r, c)] ?? src[key(r, 3)], wb = src[key(r - 1, c)] ?? src[key(r - 1, 3)];
        src[key(r, c)] = { ...base, r, c, v: d <= dim ? String(d) : '' };
        if (wb) src[key(r - 1, c)] = { ...wb, r: r - 1, c, v: d <= dim ? WD[new Date(Date.UTC(y, mo - 1, d)).getUTCDay()] : '' };
      }
      const t = src[key(1, 2)]; if (t && /ตารางงานประจำเดือน/.test(t.v)) src[key(1, 2)] = { ...t, v: `ตารางงานประจำเดือน ${name}` };
      const pos = Math.max(...sheets.map((x) => x.pos)) + 1;
      const { cells: _c, ...meta } = { ...last.s, name, pos, cells: 0 }; void _c;
      const up = await supabase.from('work_sheets').insert(meta);
      if (up.error) throw new Error(up.error.message);
      const rows = Object.values(src).filter((x) => x.v || x.bg || x.fg || x.b).map((x) => ({ sheet: name, r: x.r, c: x.c, v: x.v, bg: x.bg, fg: x.fg, b: x.b, updated_by: user?.id ?? null }));
      for (let k = 0; k < rows.length; k += 500) { const { error } = await supabase.from('work_cells').insert(rows.slice(k, k + 500)); if (error) throw new Error(error.message); }
      await loadSheets(); setActive(name);
    } catch (e) { setErr(friendly(e instanceof Error ? e.message : String(e))); }
    setBusy('');
  };

  const runImport = async () => {
    if (!window.confirm('นำเข้าตารางงาน 2569 จากไฟล์ Excel (13 เดือน + ตารางนัดเทรนโปรดัก)? ข้อมูลชีตชื่อเดียวกันจะถูกเขียนทับ')) return;
    setBusy('กำลังนำเข้า…'); setErr('');
    try {
      const wb = (await import('./workbook.json')).default as unknown as (Sheet & { cells: [number, number, string, string, string, number][] })[];
      for (let i = 0; i < wb.length; i++) {
        const { cells: cs, ...meta } = wb[i];
        setBusy(`นำเข้า ${meta.name} (${i + 1}/${wb.length})`);
        const up = await supabase.from('work_sheets').upsert({ ...meta, pos: i });
        if (up.error) throw new Error(up.error.message);
        const del = await supabase.from('work_cells').delete().eq('sheet', meta.name);
        if (del.error) throw new Error(del.error.message);
        for (let k = 0; k < cs.length; k += 500) {
          const { error } = await supabase.from('work_cells').insert(cs.slice(k, k + 500).map(([r, c, v, bg, fg, b]) => ({ sheet: meta.name, r, c, v, bg, fg, b: !!b, updated_by: user?.id ?? null })));
          if (error) throw new Error(error.message);
        }
      }
      setActive(''); await loadSheets();
    } catch (e) { setErr(friendly(e instanceof Error ? e.message : String(e))); }
    setBusy('');
  };

  const selCell = sel ? cells[key(sel[0], sel[1])] : undefined;
  return (
    <div data-sheet-root className="flex h-[calc(100dvh-180px)] min-h-[420px] flex-col overflow-hidden rounded-lg lg:h-[calc(100dvh-100px)] border border-slate-300 bg-white text-slate-900 dark:border-slate-700">
      <div className="flex flex-wrap items-center gap-2 bg-emerald-800 px-3 py-2 text-white">
        <FullscreenButton variant="bar" />
        <span className="text-[15px] font-black sm:text-base">1.ตารางงาน 2569</span>
        {active && <span className="rounded bg-white/15 px-2 py-0.5 text-sm font-bold">{active}</span>}
        <span className="ml-auto flex items-center gap-1.5 text-sm">
          {saved && <><Check size={14} />บันทึกแล้ว</>}
          {err && <span className="flex items-center gap-1 rounded bg-red-600 px-2 py-0.5"><TriangleAlert size={14} />{err}</span>}
          {!canEdit && <span className="rounded bg-white/15 px-2 py-0.5">ดูอย่างเดียว</span>}
        </span>
      </div>
      {sheets && sheets.length === 0 && canEdit && !err && (
        <div className="flex flex-wrap items-center gap-2 border-b border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <FileUp size={16} />ยังไม่มีตารางงานในเว็บ
          <button disabled={!!busy} onClick={() => void runImport()} className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-md bg-amber-600 px-3 font-bold text-white disabled:opacity-70">
            {busy ? <><Loader2 size={14} className="animate-spin" />{busy}</> : 'นำเข้าจากไฟล์ Excel'}
          </button>
        </div>
      )}
      {busy && sheets && sheets.length > 0 && <div className="flex items-center gap-2 bg-amber-50 px-3 py-1.5 text-sm text-amber-900"><Loader2 size={14} className="animate-spin" />{busy}</div>}

      {sheet && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-slate-50 px-2 py-1.5">
          <span className="grid h-8 min-w-14 place-items-center rounded border border-slate-300 bg-white px-2 text-xs font-bold">{sel ? `${colName(sel[1])}${sel[0]}` : '—'}</span>
          <input value={draft} disabled={!canEdit || !sel} onChange={(e) => { setDraft(e.target.value); }} onBlur={() => { if (!editing) commit(); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); box.current?.focus(); } if (e.key === 'Escape') { setDraft(selCell?.v ?? ''); box.current?.focus(); } }}
            placeholder={sel ? 'พิมพ์ค่าในช่อง แล้วกด Enter' : 'คลิกช่องเพื่อเลือก'} aria-label="แถบสูตร"
            className="h-8 min-w-0 flex-1 rounded border border-slate-300 bg-white px-2 text-sm" />
          <div className="ml-auto flex items-center gap-0.5 rounded border border-slate-300 bg-white">
            <button aria-label="ย่อ" title="ย่อ" onClick={() => setZ(zoom - 0.1)} className="grid h-8 w-8 place-items-center hover:bg-slate-100"><Minus size={14} /></button>
            <button title="กลับ 100%" onClick={() => setZ(1)} className="h-8 w-11 text-xs font-bold tabular-nums hover:bg-slate-100">{Math.round(zoom * 100)}%</button>
            <button aria-label="ขยาย" title="ขยาย" onClick={() => setZ(zoom + 0.1)} className="grid h-8 w-8 place-items-center hover:bg-slate-100"><Plus size={14} /></button>
            <button aria-label="พอดีความกว้างจอ" title="พอดีความกว้างจอ" onClick={() => { if (box.current && geo) setZ((box.current.clientWidth - 4) / (geo.total + RN)); }} className="grid h-8 w-8 place-items-center border-l border-slate-300 hover:bg-slate-100"><ScanLine size={14} /></button>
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

      {sheet && (canEdit || shiftCodes.length > 1) && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-white px-2 py-1.5">
          <span className="text-xs font-bold text-slate-500">กะ</span>
          {shiftCodes.map((code) => {
            const st = code === 'off' ? { bg: '#FF0000', fg: '#FFFF00' } : styleOf(code);
            const custom = shifts.some((x) => x.code === code);
            return (
              <span key={code} className="inline-flex items-stretch overflow-hidden rounded border border-slate-300">
                <button disabled={!canEdit || !sel} onClick={() => sel && void put(sel[0], sel[1], { v: code, bg: st.bg, fg: st.fg })} title={sel ? `ใส่ "${code}" ในช่องที่เลือก` : 'เลือกช่องก่อน'}
                  className="h-7 min-w-9 px-2 text-xs font-black disabled:opacity-60" style={{ background: st.bg || '#fff', color: st.fg || '#111827' }}>{code}</button>
                {canEdit && custom && <button aria-label={`ลบกะ ${code}`} onClick={() => void removeShift(code)} className="px-1 text-[11px] text-slate-400 hover:bg-red-50 hover:text-red-600">✕</button>}
              </span>
            );
          })}
          {canEdit && <button onClick={() => setForm(form ? null : { code: '', from: '', to: '', bg: '', fg: '', row: legends[0]?.row ?? 0 })} className="inline-flex h-7 items-center gap-1 rounded bg-emerald-600 px-2 text-xs font-bold text-white"><Plus size={13} />สร้างกะ</button>}
        </div>
      )}
      {form && canEdit && (
        <div className="flex flex-wrap items-end gap-2 border-b border-emerald-200 bg-emerald-50 px-3 py-2 text-xs">
          <label className="grid gap-0.5 font-bold">รหัสกะ<input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="เช่น D" className="h-8 w-20 rounded border border-slate-300 bg-white px-2 text-sm font-normal" /></label>
          <label className="grid gap-0.5 font-bold">เข้างาน<input type="time" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} className="h-8 rounded border border-slate-300 bg-white px-1 text-sm font-normal" /></label>
          <label className="grid gap-0.5 font-bold">เลิกงาน<input type="time" value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} className="h-8 rounded border border-slate-300 bg-white px-1 text-sm font-normal" /></label>
          {legends.length > 0 && (
            <label className="grid gap-0.5 font-bold">เพิ่มลงในแถว<select value={form.row} onChange={(e) => setForm({ ...form, row: Number(e.target.value) })} className="h-8 rounded border border-slate-300 bg-white px-1 text-sm font-normal">
              {legends.map((l) => <option key={l.row} value={l.row}>{l.label}</option>)}<option value={0}>ไม่ใส่ในแถวเวลา</option></select></label>
          )}
          <div className="grid gap-0.5 font-bold">สีพื้น
            <div className="flex gap-1">{PALETTE.slice(1).map((c) => <button key={c} aria-label={`สี ${c}`} onClick={() => setForm({ ...form, bg: form.bg === c ? '' : c })} className={`h-6 w-6 rounded border ${form.bg === c ? 'border-2 border-emerald-700' : 'border-slate-300'}`} style={{ background: c }} />)}</div></div>
          <button onClick={() => setForm({ ...form, fg: form.fg ? '' : '#FF0000' })} title="ตัวอักษรแดง" className={`h-8 w-8 rounded border font-black text-red-600 ${form.fg ? 'border-emerald-700 bg-emerald-100' : 'border-slate-300 bg-white'}`}>A</button>
          <span className="inline-grid h-8 min-w-10 place-items-center rounded border border-slate-300 px-2 text-sm font-black" style={{ background: form.bg || '#fff', color: form.fg || '#111827' }}>{form.code || 'ตัวอย่าง'}</span>
          <button onClick={() => void createShift()} disabled={!form.code.trim()} className="h-8 rounded bg-emerald-700 px-3 font-bold text-white disabled:opacity-50">บันทึกกะ</button>
          <button onClick={() => setForm(null)} className="h-8 rounded px-2 font-bold text-slate-600 hover:bg-white">ยกเลิก</button>
        </div>
      )}

      <div ref={box} tabIndex={0} onKeyDown={onKey} className="min-h-0 flex-1 overflow-auto bg-white outline-none">
        {sheet && geo ? (
          <table className="border-collapse text-[12px]" style={{ tableLayout: 'fixed', width: geo.total + RN, zoom }}>
            <colgroup><col style={{ width: RN }} />{geo.w.map((w, i) => <col key={i} style={{ width: w }} />)}</colgroup>
            <thead>
              <tr>
                <th className="sticky left-0 top-0 z-[4] h-5 border border-slate-300 bg-slate-100" />
                {geo.w.map((_, i) => <th key={i} className={`sticky top-0 h-5 border border-slate-300 text-[10px] font-semibold ${sel?.[1] === i + 1 ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'} ${i < 2 ? 'z-[4]' : 'z-[3]'}`} style={i < 2 ? { left: RN + geo.left[i] } : undefined}>{colName(i + 1)}</th>)}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: sheet.rows }, (_, ri) => {
                const r = ri + 1, h = sheet.heights[r];
                return (
                  <tr key={r} style={{ height: h ? Math.round(h * 1.33) : 20 }}>
                    <th className={`sticky left-0 z-[2] border border-slate-300 bg-slate-100 text-[10px] font-semibold ${sel?.[0] === r ? 'bg-emerald-100 text-emerald-800' : 'text-slate-500'}`}>{r}</th>
                    {Array.from({ length: sheet.cols }, (_, ci) => {
                      const c = ci + 1, k = key(r, c);
                      if (geo.covered.has(k)) return null;
                      const cell = cells[k], sp = geo.span.get(k), on = sel?.[0] === r && sel[1] === c;
                      const bg = cell?.bg || '#ffffff';
                      const sticky = c <= 2;
                      return (
                        <td key={c} rowSpan={sp?.[0]} colSpan={sp?.[1]} onClick={() => choose(r, c)} onDoubleClick={() => { if (canEdit) { choose(r, c); setEditing(true); } }}
                          className={`overflow-hidden border border-slate-300 px-1 align-middle ${sticky ? 'sticky z-[1]' : ''} ${on ? 'outline outline-2 -outline-offset-2 outline-emerald-600' : ''}`}
                          style={{ background: bg, color: cell?.fg || (light(bg) ? '#111827' : '#fff'), fontWeight: cell?.b ? 700 : 400, textAlign: c > 2 && (sp?.[1] ?? 1) < 4 && r > 2 ? 'center' : undefined, left: sticky ? RN + geo.left[ci] : undefined }}>
                          {on && editing ? (
                            <input autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={commit}
                              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); box.current?.focus(); } if (e.key === 'Escape') { setEditing(false); setDraft(cell?.v ?? ''); box.current?.focus(); } }}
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
        <div className="shrink-0 border-t-2 border-slate-300 bg-white">
          <SheetTabs storeKey="worksched" tabs={sheets.map((s) => ({ key: s.name, label: s.name, now: s.name === tabOf(thisMonth()) }))} active={active} onPick={setActive}>
            {canEdit && (
              <button title="เพิ่มชีตเดือนถัดไป" aria-label="เพิ่มชีตเดือนถัดไป" disabled={!!busy} onClick={() => void addMonth()}
                className="flex shrink-0 items-center gap-1 px-3 text-sm font-semibold text-slate-500 hover:bg-white/60 hover:text-emerald-700 disabled:opacity-50"><Plus size={16} /><span className="hidden sm:inline">เดือนใหม่</span></button>
            )}
          </SheetTabs>
        </div>
      )}
    </div>
  );
}
