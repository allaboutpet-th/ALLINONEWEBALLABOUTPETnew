import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Copy, Eye, EyeOff, FileUp, Loader2, Lock, Plus, Search, Trash2, TriangleAlert, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { NoAccess } from '@/components/NoAccess';

/**
 * ข้อมูลบริษัท: the company workbook ("ข้อมูลบริษัทและสาขา") as Excel-like sheets with tabs along the bottom.
 * Every cell can be typed over and copied with one click. Sheets that hold passwords are marked secret:
 * only owner / super_admin / admin can open them (database rule), and the password column is hidden until shown.
 * The Excel file is read in the browser and goes straight into the database — it never becomes part of the site's code.
 */

interface Sheet { id: string | null; name: string; position: number; rows: string[][]; widths: number[]; secret: boolean }
type Status = { kind: 'idle' | 'saving' | 'saved' | 'error'; text?: string };

const LS = 'aap:company-tab';
const SQL_HINT = 'ให้แอดมินรัน SQL ไฟล์ 20261212200000_company_sheets.sql หนึ่งครั้ง';
const ADMIN = ['owner', 'super_admin', 'admin'] as const;
const isSecretName = (n: string) => /ล็อกอิน|login|รหัสผ่าน|password/i.test(n);
const colName = (i: number) => { let s = ''; for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const MASK_COL = 2; // column C of a secret sheet holds the passwords
const W = 180;

/** Cells as text, trailing empty rows / columns dropped, Excel errors cleared. */
function tidy(rows: unknown[][]): string[][] {
  const out = rows.map((r) => r.map((v) => { const s = v == null ? '' : String(v); return /^#(REF|N\/A|VALUE|DIV\/0|NAME)[!?]?/.test(s) ? '' : s.replace(/\r\n/g, '\n').trimEnd(); }));
  while (out.length && !out[out.length - 1].some(Boolean)) out.pop();
  const n = Math.max(0, ...out.map((r) => { let k = r.length; while (k && !r[k - 1]) k--; return k; }));
  return out.map((r) => Array.from({ length: n }, (_, i) => r[i] ?? ''));
}

export function CompanyInfo() {
  const { access, user, hasRole } = useAuth();
  const level = access.branch_management;
  const canEdit = level === 'full';
  const isAdmin = hasRole([...ADMIN]);
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const [tab, setTab] = useState(() => { try { return localStorage.getItem(LS) ?? ''; } catch { return ''; } });
  const [q, setQ] = useState('');
  const [show, setShow] = useState(false);
  const [copied, setCopied] = useState('');
  const timers = useRef(new Map<string, number>());
  const latest = useRef(sheets);
  latest.current = sheets;

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.from('company_sheets').select('id, name, position, rows, widths, secret').order('position');
    if (error) { setMissing(/company_sheets|does not exist|schema cache/i.test(error.message)); setStatus({ kind: 'error', text: error.message }); }
    setSheets(((data ?? []) as Sheet[]).map((s) => ({ ...s, rows: s.rows ?? [], widths: s.widths ?? [] })));
    setLoading(false);
  }, []);
  useEffect(() => { if (level !== 'none') void load(); }, [level, load]);

  const active = sheets.find((s) => s.name === tab) ?? sheets[0];
  useEffect(() => { if (active) try { localStorage.setItem(LS, active.name); } catch { /* private mode */ } }, [active]);

  const save = useCallback(async (name: string) => {
    const s = latest.current.find((x) => x.name === name);
    if (!s?.id) return;
    setStatus({ kind: 'saving' });
    const { error } = await supabase.from('company_sheets').update({ rows: s.rows, widths: s.widths, updated_by: user?.id ?? null, updated_at: new Date().toISOString() }).eq('id', s.id);
    setStatus(error ? { kind: 'error', text: /row-level/i.test(error.message) ? 'บัญชีนี้ไม่มีสิทธิ์แก้ชีตนี้' : error.message } : { kind: 'saved' });
  }, [user?.id]);
  const patch = (name: string, fn: (s: Sheet) => Sheet) => {
    setSheets((all) => all.map((s) => (s.name === name ? fn(s) : s)));
    const t = timers.current.get(name);
    if (t) window.clearTimeout(t);
    timers.current.set(name, window.setTimeout(() => { timers.current.delete(name); void save(name); }, 600));
  };
  useEffect(() => () => { for (const [n, t] of timers.current) { window.clearTimeout(t); void save(n); } }, [save]);

  const copy = (key: string, text: string) => {
    void navigator.clipboard?.writeText(text).then(() => { setCopied(key); window.setTimeout(() => setCopied((c) => (c === key ? '' : c)), 1200); })
      .catch(() => window.prompt('คัดลอกข้อความนี้', text));
  };

  // ---- import the Excel file, read in the browser ----
  const fileRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState('');
  const runImport = async (file: File) => {
    try {
      setImporting('กำลังอ่านไฟล์…');
      const XLSX = await import('xlsx');
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: false, cellNF: true });
      const list = wb.SheetNames.map((name, i) => {
        const ws = wb.Sheets[name];
        // dates as the shop writes them: 18/9/2568 (the file keeps Buddhist years, e.g. 2568 stored as 1968)
        for (const [k, cell] of Object.entries(ws)) {
          if (k[0] === '!' || cell?.t !== 'n' || !cell.z || !XLSX.SSF.is_date(cell.z)) continue;
          const d = XLSX.SSF.parse_date_code(cell.v as number);
          if (d) cell.w = `${d.d}/${d.m}/${d.y < 2000 ? d.y + 600 : d.y + 543}`;
        }
        const rows = tidy(XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: false, defval: '', blankrows: true }));
        const widths = (ws['!cols'] ?? []).map((c) => Math.round(Math.min(420, Math.max(70, (c?.wpx ?? (c?.wch ? c.wch * 7 : W))))));
        return { name: name.trim(), position: i, rows, widths, secret: isSecretName(name) };
      }).filter((s) => s.rows.length);
      const skip = isAdmin ? [] : list.filter((s) => s.secret).map((s) => s.name);
      const go = list.filter((s) => !skip.includes(s.name));
      if (!window.confirm(`นำเข้า ${go.length} ชีต: ${go.map((s) => s.name).join(', ')}\nชีตชื่อเดียวกันที่มีอยู่แล้วจะถูกแทนที่ด้วยข้อมูลจากไฟล์${skip.length ? `\n\nข้าม ${skip.join(', ')} (เฉพาะแอดมินนำเข้าได้)` : ''}`)) return;
      for (const [k, s] of go.entries()) {
        setImporting(`นำเข้า ${k + 1}/${go.length} · ${s.name}`);
        const { error } = await supabase.from('company_sheets').upsert({ ...s, updated_by: user?.id ?? null, updated_at: new Date().toISOString() }, { onConflict: 'name' });
        if (error) throw error;
      }
      await load();
      setTab(go[0]?.name ?? '');
      setStatus({ kind: 'saved', text: 'นำเข้าข้อมูลแล้ว' });
    } catch (e) {
      const m = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
      setStatus({ kind: 'error', text: `นำเข้าไม่สำเร็จ: ${m}${/company_sheets|does not exist|row-level/i.test(m) ? ` — ${SQL_HINT}` : ''}` });
    } finally { setImporting(''); if (fileRef.current) fileRef.current.value = ''; }
  };

  const addSheet = async () => {
    const name = (window.prompt('ชื่อชีตใหม่') ?? '').trim();
    if (!name) return;
    if (sheets.some((s) => s.name === name)) { window.alert('มีชีตชื่อนี้แล้ว'); return; }
    const row = { name, position: (sheets[sheets.length - 1]?.position ?? 0) + 1, rows: [['', '', ''], ['', '', '']], widths: [], secret: isSecretName(name) };
    const { data, error } = await supabase.from('company_sheets').insert({ ...row, updated_by: user?.id ?? null }).select('id').single();
    if (error) { setStatus({ kind: 'error', text: error.message }); return; }
    setSheets((all) => [...all, { ...row, id: (data as { id: string }).id }]);
    setTab(name);
  };
  const renameSheet = async (s: Sheet) => {
    const name = (window.prompt('ชื่อชีต', s.name) ?? '').trim();
    if (!name || name === s.name || !s.id) return;
    const { error } = await supabase.from('company_sheets').update({ name }).eq('id', s.id);
    if (error) { setStatus({ kind: 'error', text: error.message }); return; }
    setSheets((all) => all.map((x) => (x.id === s.id ? { ...x, name } : x)));
    setTab(name);
  };
  const deleteSheet = async (s: Sheet) => {
    if (!s.id || !window.confirm(`ลบชีต "${s.name}" ทั้งชีต?`)) return;
    const { error } = await supabase.from('company_sheets').delete().eq('id', s.id);
    if (error) { setStatus({ kind: 'error', text: error.message }); return; }
    setSheets((all) => all.filter((x) => x.id !== s.id));
  };

  const bar = useRef<HTMLDivElement>(null);
  const hits = useMemo(() => {
    if (!active) return [];
    const t = q.trim().toLowerCase();
    return active.rows.map((r, i) => i).filter((i) => !t || active.rows[i].some((c) => c.toLowerCase().includes(t)));
  }, [active, q]);

  if (level === 'none') return <NoAccess moduleName="ข้อมูลบริษัท" />;

  const ncol = active ? Math.max(1, ...active.rows.map((r) => r.length)) : 0;
  const width = (c: number) => active?.widths[c] || W;
  const setCell = (r: number, c: number, v: string) => active && patch(active.name, (s) => ({
    ...s, rows: s.rows.map((row, i) => (i !== r ? row : Array.from({ length: Math.max(ncol, c + 1) }, (_, k) => (k === c ? v : row[k] ?? '')))),
  }));
  const insertRow = (at: number) => active && patch(active.name, (s) => ({ ...s, rows: [...s.rows.slice(0, at), Array(ncol).fill('') as string[], ...s.rows.slice(at)] }));
  const removeRow = (at: number) => active && window.confirm(`ลบแถว ${at + 1}?`) && patch(active.name, (s) => ({ ...s, rows: s.rows.filter((_, i) => i !== at) }));
  const addCol = () => active && patch(active.name, (s) => ({ ...s, rows: s.rows.map((r) => [...r, ...Array(Math.max(0, ncol - r.length)).fill(''), '']) }));
  const removeCol = (c: number) => active && window.confirm(`ลบคอลัมน์ ${colName(c)}?`) && patch(active.name, (s) => ({ ...s, rows: s.rows.map((r) => r.filter((_, k) => k !== c)), widths: s.widths.filter((_, k) => k !== c) }));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
        <div>
          <p className="text-sm text-[var(--ink-3)]">บริหาร ตั้งค่า</p>
          <h2 className="text-[26px] font-extrabold leading-tight text-[var(--ink)] sm:text-[32px]">ข้อมูลบริษัท</h2>
        </div>
        <label className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-lg bg-white px-3 ring-1 ring-slate-300 sm:max-w-sm dark:bg-slate-900 dark:ring-slate-700">
          <Search size={16} className="text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาในชีตนี้ เช่น Shopee, Kbank" className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
          {q && <button aria-label="ล้างคำค้น" onClick={() => setQ('')}><X size={15} className="text-slate-400" /></button>}
        </label>
      </div>

      <div className="flex h-[calc(100dvh-210px)] min-h-[480px] flex-col overflow-hidden rounded-xl bg-white ring-1 ring-slate-300 lg:h-[calc(100dvh-170px)] dark:bg-slate-900 dark:ring-slate-700">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-300 bg-emerald-700 px-3 py-2 text-white">
          <span className="text-[15px] font-black sm:text-base">ข้อมูลบริษัทและสาขา</span>
          {active && <span className="flex items-center gap-1 rounded bg-white/15 px-2 py-0.5 text-sm font-bold">{active.secret && <Lock size={13} />}{active.name}</span>}
          {active?.secret && (
            <button onClick={() => setShow((v) => !v)} className="flex items-center gap-1 rounded bg-white/15 px-2 py-0.5 text-sm font-bold hover:bg-white/25">
              {show ? <><EyeOff size={14} />ซ่อนรหัสผ่าน</> : <><Eye size={14} />แสดงรหัสผ่าน</>}
            </button>
          )}
          <span className="ml-auto flex items-center gap-1.5 text-sm">
            {status.kind === 'saving' && <><Loader2 size={14} className="animate-spin" />กำลังบันทึก…</>}
            {status.kind === 'saved' && <><Check size={14} />{status.text ?? 'บันทึกแล้ว'}</>}
            {status.kind === 'error' && <span className="flex items-center gap-1 rounded bg-red-600 px-2 py-0.5"><TriangleAlert size={14} />{missing ? SQL_HINT : status.text}</span>}
            {!canEdit && <span className="rounded bg-white/15 px-2 py-0.5">ดูอย่างเดียว</span>}
            {canEdit && (
              <button disabled={!!importing} onClick={() => fileRef.current?.click()} className="flex items-center gap-1 rounded bg-white px-2 py-0.5 font-bold text-emerald-800 disabled:opacity-70">
                {importing ? <><Loader2 size={14} className="animate-spin" />{importing}</> : <><FileUp size={14} />นำเข้าจาก Excel</>}
              </button>
            )}
            <input ref={fileRef} type="file" accept=".xlsx,.xls" hidden onChange={(e) => { const f = e.currentTarget.files?.[0]; if (f) void runImport(f); }} />
          </span>
        </div>

        <div className="min-h-0 flex-1 overflow-auto">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-20 text-[var(--ink-3)]"><Loader2 className="animate-spin" size={18} />กำลังโหลด…</div>
          ) : !active ? (
            <div className="mx-auto max-w-md space-y-3 px-4 py-16 text-center text-[var(--ink-2)]">
              <p className="text-lg font-bold">ยังไม่มีข้อมูลบริษัท</p>
              {missing ? <p className="text-sm">{SQL_HINT} แล้วกลับมาที่หน้านี้</p> : canEdit ? <p className="text-sm">กด <b>นำเข้าจาก Excel</b> ด้านบน แล้วเลือกไฟล์ "ข้อมูลบริษัทและสาขา" — ทุกชีตจะเข้ามาเป็นแท็บด้านล่าง</p> : <p className="text-sm">ให้ผู้ที่มีสิทธิ์แก้ไขนำเข้าไฟล์ก่อน</p>}
            </div>
          ) : (
            <table className="border-separate border-spacing-0 text-[13px] text-slate-900 dark:text-slate-100">
              <thead className="sticky top-0 z-10">
                <tr>
                  <th className="sticky left-0 z-20 w-10 border-b border-r border-slate-300 bg-slate-100 dark:border-slate-700 dark:bg-slate-800" />
                  {Array.from({ length: ncol }, (_, c) => (
                    <th key={c} style={{ minWidth: width(c), maxWidth: width(c) }} className="group border-b border-r border-slate-300 bg-slate-100 px-1 py-1 text-xs font-semibold text-slate-500 dark:border-slate-700 dark:bg-slate-800">
                      <span className="flex items-center justify-center gap-1">
                        {colName(c)}
                        {canEdit && ncol > 1 && <button aria-label={`ลบคอลัมน์ ${colName(c)}`} onClick={() => removeCol(c)} className="opacity-0 transition group-hover:opacity-60 hover:!opacity-100"><X size={12} /></button>}
                      </span>
                    </th>
                  ))}
                  {canEdit && <th className="border-b border-slate-300 bg-slate-100 px-1 dark:border-slate-700 dark:bg-slate-800"><button onClick={addCol} title="เพิ่มคอลัมน์" className="grid h-6 w-6 place-items-center rounded text-slate-500 hover:bg-white"><Plus size={14} /></button></th>}
                </tr>
              </thead>
              <tbody>
                {hits.map((r) => (
                  <tr key={r} className="group/row">
                    <td className="sticky left-0 z-[5] border-b border-r border-slate-300 bg-slate-100 px-1 text-center text-xs font-semibold text-slate-500 dark:border-slate-700 dark:bg-slate-800">
                      <span className="block group-hover/row:hidden">{r + 1}</span>
                      {canEdit && (
                        <span className="hidden items-center justify-center gap-0.5 group-hover/row:flex">
                          <button aria-label={`แทรกแถวใต้แถว ${r + 1}`} title="แทรกแถวด้านล่าง" onClick={() => insertRow(r + 1)}><Plus size={13} /></button>
                          <button aria-label={`ลบแถว ${r + 1}`} title="ลบแถว" onClick={() => removeRow(r)}><Trash2 size={12} /></button>
                        </span>
                      )}
                    </td>
                    {Array.from({ length: ncol }, (_, c) => {
                      const v = active.rows[r][c] ?? '';
                      const key = `${active.name}:${r}:${c}`;
                      const masked = active.secret && c === MASK_COL && !show && !!v;
                      const hit = q.trim() && v.toLowerCase().includes(q.trim().toLowerCase());
                      return (
                        <td key={c} style={{ minWidth: width(c), maxWidth: width(c) }} className={`group/cell relative border-b border-r border-slate-200 align-top dark:border-slate-700 ${hit ? 'bg-yellow-100 dark:bg-yellow-900/40' : ''}`}>
                          {masked ? (
                            <span className="block px-2 py-1.5 tracking-widest text-slate-400">••••••••</span>
                          ) : canEdit ? (
                            <span key={v} role="textbox" tabIndex={0} contentEditable suppressContentEditableWarning aria-label={`${colName(c)}${r + 1}`}
                              onKeyDown={(e) => { if (e.key === 'Escape') { e.currentTarget.textContent = v; e.currentTarget.blur(); } if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.blur(); } }}
                              onBlur={(e) => { const t = (e.currentTarget.innerText ?? '').replace(/\n$/, ''); if (t !== v) setCell(r, c, t); }}
                              className="block min-h-[30px] whitespace-pre-wrap break-words px-2 py-1.5 pr-7 outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-emerald-600 dark:focus:bg-slate-950">{v}</span>
                          ) : (
                            <span className="block min-h-[30px] whitespace-pre-wrap break-words px-2 py-1.5 pr-7">{v}</span>
                          )}
                          {v && (
                            <button aria-label={`คัดลอก ${colName(c)}${r + 1}`} title="คัดลอก" onMouseDown={(e) => e.preventDefault()} onClick={() => copy(key, v)}
                              className={`absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-md bg-white/90 shadow-sm ring-1 ring-slate-200 transition dark:bg-slate-800 dark:ring-slate-600 ${copied === key ? 'text-emerald-600 opacity-100' : 'text-slate-500 opacity-0 hover:text-emerald-700 group-hover/cell:opacity-100 [@media(hover:none)]:opacity-70'}`}>
                              {copied === key ? <Check size={14} /> : <Copy size={13} />}
                            </button>
                          )}
                        </td>
                      );
                    })}
                    {canEdit && <td className="border-b border-slate-200 dark:border-slate-700" />}
                  </tr>
                ))}
                {canEdit && !q && (
                  <tr><td className="sticky left-0 bg-slate-100 dark:bg-slate-800" /><td colSpan={ncol + 1} className="px-2 py-1.5">
                    <button onClick={() => insertRow(active.rows.length)} className="inline-flex items-center gap-1 rounded border border-dashed border-slate-400 px-2 py-0.5 text-xs font-bold text-slate-600 hover:border-emerald-600 hover:text-emerald-700"><Plus size={12} />แถว</button>
                  </td></tr>
                )}
                {q && !hits.length && <tr><td colSpan={ncol + 2} className="px-4 py-8 text-center text-slate-500">ไม่พบ "{q}" ในชีตนี้</td></tr>}
              </tbody>
            </table>
          )}
        </div>

        <div className="flex items-stretch border-t border-slate-300 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
          <button aria-label="แท็บก่อนหน้า" onClick={() => bar.current?.scrollBy({ left: -240, behavior: 'smooth' })} className="px-1.5 text-slate-500 hover:text-slate-900"><ChevronLeft size={18} /></button>
          <div ref={bar} role="tablist" aria-label="แท็บชีต" className="flex min-w-0 flex-1 overflow-x-auto [scrollbar-width:none]">
            {sheets.map((s) => {
              const on = s.name === active?.name;
              return (
                <span key={s.id ?? s.name} className={`flex shrink-0 items-center border-r border-slate-300 dark:border-slate-700 ${on ? 'bg-white shadow-[inset_0_-3px_0_#047857] dark:bg-slate-900' : ''}`}>
                  <button role="tab" aria-selected={on} onClick={() => { setTab(s.name); setQ(''); setShow(false); }} onDoubleClick={() => canEdit && void renameSheet(s)} title={canEdit ? 'ดับเบิลคลิกเพื่อเปลี่ยนชื่อ' : undefined}
                    className={`flex items-center gap-1 px-3.5 py-2 text-sm font-semibold ${on ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-600 hover:bg-white/60 dark:text-slate-300'}`}>
                    {s.secret && <Lock size={12} />}{s.name}
                  </button>
                  {on && canEdit && <button aria-label={`ลบชีต ${s.name}`} onClick={() => void deleteSheet(s)} className="pr-2 text-slate-400 hover:text-red-600"><X size={13} /></button>}
                </span>
              );
            })}
            {canEdit && !missing && <button onClick={() => void addSheet()} aria-label="เพิ่มชีต" className="shrink-0 px-3 text-slate-500 hover:text-emerald-700"><Plus size={16} /></button>}
          </div>
          <button aria-label="แท็บถัดไป" onClick={() => bar.current?.scrollBy({ left: 240, behavior: 'smooth' })} className="px-1.5 text-slate-500 hover:text-slate-900"><ChevronRight size={18} /></button>
        </div>
      </div>
    </div>
  );
}
