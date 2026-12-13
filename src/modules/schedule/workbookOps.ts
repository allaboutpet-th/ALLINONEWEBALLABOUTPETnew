import { supabase } from '@/lib/supabase';
import { TH_MONTHS } from '@/modules/salary/payData';
import { parseLeaves, tabOf } from './scheduleSheet';

interface Sheet { name: string; pos: number; rows: number; cols: number; widths: unknown; heights: unknown; merges: unknown }
interface Cell { r: number; c: number; v: string; bg: string; fg: string; b: boolean }

/** "ธันวาคม 2569" → "2026-12" (null for other sheets such as the training schedule). */
const ymOf = (name: string) => { const m = name.match(/^(\S+) (\d{4})$/); const i = m ? TH_MONTHS.indexOf(m[1]) : -1; return i >= 0 ? `${Number(m![2]) - 543}-${String(i + 1).padStart(2, '0')}` : null; };
const nextYm = (ym: string) => { const y = Number(ym.slice(0, 4)), m = Number(ym.slice(5)); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`; };

export async function listMonths(): Promise<{ sheets: Sheet[]; months: { name: string; ym: string }[] }> {
  const { data, error } = await supabase.from('work_sheets').select('*').order('pos');
  if (error) throw new Error(error.message);
  const sheets = (data ?? []) as Sheet[];
  return { sheets, months: sheets.flatMap((x) => { const ym = ymOf(x.name); return ym ? [{ name: x.name, ym }] : []; }).sort((a, b) => a.ym.localeCompare(b.ym)) };
}

async function readCells(sheet: string): Promise<Cell[]> {
  const out: Cell[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from('work_cells').select('r, c, v, bg, fg, b').eq('sheet', sheet).order('r').order('c').range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as Cell[]));
    if ((data?.length ?? 0) < 1000) break;
  }
  return out;
}

/** The sheet for `ym`, made from the nearest earlier month: names, shift legend and colours carry over, the title / weekday names / day numbers are redone and the leave log starts empty. */
export async function createMonth(ym: string, userId: string | null): Promise<string> {
  const { sheets, months } = await listMonths();
  const name = tabOf(ym);
  if (sheets.some((x) => x.name === name)) return name;
  const base = [...months].reverse().find((x) => x.ym < ym);
  if (!base) throw new Error('ยังไม่มีเดือนก่อนหน้าให้คัดลอก — นำเข้าจากไฟล์ Excel ก่อน');
  const meta = sheets.find((x) => x.name === base.name)!;
  const src = new Map<string, Cell>();
  for (const x of await readCells(base.name)) src.set(`${x.r},${x.c}`, x);
  const y = Number(ym.slice(0, 4)), mo = Number(ym.slice(5)), dim = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  // day-number rows read 1, 2 in columns C, D; the weekday names are the row above
  const dayRows = [...src.values()].filter((x) => x.c === 3 && x.v === '1' && src.get(`${x.r},4`)?.v === '2').map((x) => x.r);
  for (const r of dayRows) for (let d = 1; d <= 31; d++) {
    const c = 2 + d, base1 = src.get(`${r},${c}`) ?? src.get(`${r},3`)!, wb = src.get(`${r - 1},${c}`) ?? src.get(`${r - 1},3`);
    src.set(`${r},${c}`, { ...base1, r, c, v: d <= dim ? String(d) : '' });
    if (wb) src.set(`${r - 1},${c}`, { ...wb, r: r - 1, c, v: d <= dim ? WD[new Date(Date.UTC(y, mo - 1, d)).getUTCDay()] : '' });
  }
  const title = src.get('1,2'); if (title && /ตารางงานประจำเดือน/.test(title.v)) src.set('1,2', { ...title, v: `ตารางงานประจำเดือน ${name}` });
  // empty the leave / OT log (keep its header)
  const grid: string[][] = [];
  for (const x of src.values()) (grid[x.r - 1] ??= [])[x.c - 1] = x.v;
  for (let i = 0; i < grid.length; i++) grid[i] = Array.from(grid[i] ?? [], (v) => v ?? '');
  const lb = parseLeaves(grid).leaveBlock;
  if (lb) for (const x of src.values()) if (x.r > lb.headerRow && x.c >= lb.col && x.c < lb.col + 5) src.set(`${x.r},${x.c}`, { ...x, v: '' });
  const pos = Math.max(...sheets.map((x) => x.pos)) + 1;
  const up = await supabase.from('work_sheets').insert({ name, pos, rows: meta.rows, cols: meta.cols, widths: meta.widths, heights: meta.heights, merges: meta.merges });
  if (up.error) throw new Error(up.error.message);
  const rows = [...src.values()].filter((x) => x.v || x.bg || x.fg || x.b).map((x) => ({ sheet: name, r: x.r, c: x.c, v: x.v, bg: x.bg, fg: x.fg, b: x.b, updated_by: userId }));
  for (let k = 0; k < rows.length; k += 500) { const { error } = await supabase.from('work_cells').insert(rows.slice(k, k + 500)); if (error) throw new Error(error.message); }
  return name;
}

/** Adds the month after the latest one. Returns its "YYYY-MM". */
export async function createNextMonth(userId: string | null): Promise<string> {
  const { months } = await listMonths();
  const last = months[months.length - 1];
  if (!last) throw new Error('ยังไม่มีตารางงาน — นำเข้าจากไฟล์ Excel ก่อน');
  const ym = nextYm(last.ym);
  await createMonth(ym, userId);
  return ym;
}

/** One-time import of the Excel workbook (13 months + the training sheet). Same-named sheets are overwritten. */
export async function importWorkbook(userId: string | null, progress: (t: string) => void) {
  const wb = (await import('./workbook.json')).default as unknown as (Sheet & { cells: [number, number, string, string, string, number][] })[];
  for (let i = 0; i < wb.length; i++) {
    const { cells: cs, ...meta } = wb[i];
    progress(`นำเข้า ${meta.name} (${i + 1}/${wb.length})`);
    const up = await supabase.from('work_sheets').upsert({ ...meta, pos: i });
    if (up.error) throw new Error(up.error.message);
    const del = await supabase.from('work_cells').delete().eq('sheet', meta.name);
    if (del.error) throw new Error(del.error.message);
    for (let k = 0; k < cs.length; k += 500) {
      const { error } = await supabase.from('work_cells').insert(cs.slice(k, k + 500).map(([r, c, v, bg, fg, b]) => ({ sheet: meta.name, r, c, v, bg, fg, b: !!b, updated_by: userId })));
      if (error) throw new Error(error.message);
    }
  }
}
