import { supabase } from '@/lib/supabase';
import { TH_MONTHS } from '@/modules/salary/payData';

/**
 * The shop's work schedule ("1.ตารางงาน 2569"), one sheet per month ("พฤศจิกายน 2569"), kept in Supabase as cells (work_cells).
 * parseSchedule turns a month's cells back into branches → people → one code per day, plus the leave / OT log on the right.
 */
export const EDIT_ROLES = ['owner', 'super_admin', 'admin'] as const;

export interface ShiftCode { code: string; start?: string; end?: string; note?: string }
export interface Person { name: string; row: number; days: string[] }   // row = 1-based sheet row
export interface Branch { name: string; codes: ShiftCode[]; people: Person[]; legend?: { row: number; cells: { col: number; text: string }[] } } // legend = the "เวลาเข้างาน…" row (1-based)
export interface Leave { date: string; days: number; name: string; type: string; note: string; row: number }
/** Where the leave log sits on the sheet: 1-based column of "วันที่" (then จำนวนวัน, พนักงาน, ประเภท, หมายเหตุ), header row and the first free row. */
export interface LeaveBlock { col: number; headerRow: number; nextRow: number }
export interface Schedule {
  tab: string; days: number; dayCols: number[]; branches: Branch[]; // dayCols = 1-based sheet columns
  leaves: Leave[];                              // "บันทึกการลางานประจำเดือน" block on the right
  leaveTotals: { name: string; total: number }[]; // "รวมวันลา" block
  leaveBlock: LeaveBlock | null;
}

export const tabOf = (ym: string) => `${TH_MONTHS[Number(ym.slice(5, 7)) - 1]} ${Number(ym.slice(0, 4)) + 543}`;

const isOff = (v: string) => /^off$/i.test(v.trim()) || v.trim() === 'หยุด';
export const dayKind = (v: string): 'off' | 'blank' | 'work' => (!v.trim() ? 'blank' : isOff(v) ? 'off' : 'work');

/** "A = 09.00 - 18.00 / แฟชั่น เปิด= 10.00-19.00น. / เอกมัย = เปิด-ปิดร้าน" → codes with times. */
export function parseLegend(text: string): ShiftCode[] {
  return text.split('/').flatMap((part) => {
    const eq = part.indexOf('=');
    if (eq < 0) return [];
    const code = part.slice(0, eq).replace(/\(.*?\)/g, '').trim().split(/\s+/)[0];
    const t = part.slice(eq + 1).match(/(\d{1,2})[.:](\d{2})\s*(?:น\.?)?\s*-\s*(\d{1,2})[.:](\d{2})/);
    if (!code) return [];
    return [t
      ? { code, start: `${t[1].padStart(2, '0')}:${t[2]}`, end: `${t[3].padStart(2, '0')}:${t[4]}` }
      : { code, note: part.slice(eq + 1).trim() }];
  });
}

/** Month tab rows → branches of people with one code per day. */
export function parseSchedule(rows: string[][], tab: string): Schedule {
  const c = (r: string[], k: number) => (r[k] ?? '').trim();
  const dayRow = rows.findIndex((r) => c(r, 2) === '1' && c(r, 3) === '2');
  if (dayRow < 0) throw new Error(`แท็บ "${tab}" ไม่มีแถววันที่ 1, 2, 3…`);
  const dayCols: number[] = [];
  for (let k = 2; c(rows[dayRow], k) === String(dayCols.length + 1); k++) dayCols.push(k);

  const branches: Branch[] = [];
  let cur: Branch = { name: '', codes: [], people: [] };
  const close = () => { if (cur.people.length) branches.push(cur); };
  for (let i = dayRow + 1; i < rows.length; i++) {
    const r = rows[i];
    const B = c(r, 1);
    if (B.startsWith('ตารางเวร')) break; // cleaning roster below: not work days
    if (B.startsWith('สาขา')) { close(); cur = { name: B.replace('สาขา', '').trim(), codes: [], people: [] }; continue; }
    if (B.startsWith('เวลาเข้างาน')) {
      const lim = (dayCols[dayCols.length - 1] ?? 40) + 3;
      const lc = r.slice(2, lim).map((text, k) => ({ col: k + 3, text: text.trim() })).filter((x) => x.text);
      cur.codes = parseLegend(lc.map((x) => x.text).join(' / '));
      cur.legend = { row: i + 1, cells: lc };
      if (!cur.name) cur.name = B.replace('เวลาเข้างาน', '').trim();
      continue;
    }
    if (B === 'พนักงาน') continue; // the header row repeated under each branch
    const days = dayCols.map((k) => c(r, k));
    if (B && days.some(Boolean)) cur.people.push({ name: B, row: i + 1, days });
  }
  close();
  return { tab, days: dayCols.length, dayCols: dayCols.map((k) => k + 1), branches, ...parseLeaves(rows) };
}

/** Leave log and per-person totals, found by their header cells so moved columns still work. */
export function parseLeaves(rows: string[][]): Pick<Schedule, 'leaves' | 'leaveTotals' | 'leaveBlock'> {
  const c = (r: string[], k: number) => (r[k] ?? '').trim();
  const h = rows.findIndex((r) => r.some((x) => x.trim() === 'จำนวนวันลา'));
  if (h < 0) return { leaves: [], leaveTotals: [], leaveBlock: null };
  const d = rows[h].findIndex((x) => x.trim() === 'จำนวนวันลา') - 1; // วันที่ | จำนวนวันลา | พนักงาน | ประเภทการลา | หมายเหตุ
  const t = rows[h].findIndex((x) => x.trim() === 'รวม/วัน') - 1;      // พนักงาน | รวม/วัน
  const leaves: Leave[] = [];
  const leaveTotals: { name: string; total: number }[] = [];
  let nextRow = 0;
  for (const [k, r] of rows.slice(h + 1).entries()) {
    const row = h + 2 + k;
    if (!nextRow && [0, 1, 2, 3, 4].every((o) => !c(r, d + o))) nextRow = row;
    if (c(r, d) && c(r, d + 2)) leaves.push({ date: c(r, d), days: Number(c(r, d + 1)) || 0, name: c(r, d + 2), type: c(r, d + 3), note: c(r, d + 4), row });
    if (t >= 0 && c(r, t) && !/^\d+$/.test(c(r, t))) leaveTotals.push({ name: c(r, t), total: Number(c(r, t + 1)) || 0 });
  }
  return { leaves, leaveTotals, leaveBlock: { col: d + 1, headerRow: h + 1, nextRow: nextRow || rows.length + 1 } };
}

export class NoSheetError extends Error {}

export async function loadSchedule(ym: string): Promise<Schedule> {
  const tab = tabOf(ym);
  const rows: string[][] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from('work_cells').select('r, c, v').eq('sheet', tab).order('r').order('c').range(from, from + 999);
    if (error) throw new Error(/work_cells|does not exist|schema cache/i.test(error.message) ? 'ยังไม่มีตารางตารางงาน — ให้แอดมินรัน SQL ไฟล์ 20261213210000_work_schedule_cells.sql' : error.message);
    for (const x of data as { r: number; c: number; v: string }[]) { (rows[x.r - 1] ??= [])[x.c - 1] = x.v; }
    if ((data?.length ?? 0) < 1000) break;
  }
  if (!rows.length) throw new NoSheetError(`ยังไม่มีตารางงานของ ${tab}`);
  for (let i = 0; i < rows.length; i++) rows[i] = Array.from(rows[i] ?? [], (x) => x ?? '');
  return parseSchedule(rows, tab);
}

/** Writes several cells of a month sheet at once (an empty value clears the cell's text). */
export async function writeCells(tab: string, cells: { row: number; col: number; value: string }[]) {
  const { data: u } = await supabase.auth.getUser();
  const now = new Date().toISOString();
  const { error } = await supabase.from('work_cells').upsert(cells.map((x) => ({ sheet: tab, r: x.row, c: x.col, v: x.value, updated_by: u.user?.id ?? null, updated_at: now })));
  if (error) throw new Error(error.message);
}

/** Writes one cell of the month sheet (empty value clears it). */
export async function writeCell(tab: string, row: number, col: number, value: string) {
  const { data: u } = await supabase.auth.getUser();
  const { error } = await supabase.from('work_cells').upsert({ sheet: tab, r: row, c: col, v: value, updated_by: u.user?.id ?? null, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}

/** Loose name match: "พี่กอย" ~ "กอย", ignores spaces and doubled vowel marks typed by mistake. */
const norm = (s: string) => s.replace(/\s|พี่|\./g, '').replace(/([ั-ฺ็-๎])\1+/g, '$1').toLowerCase();
export const sameName = (a: string, b: string) => { const x = norm(a), y = norm(b); return !!x && !!y && (x === y || x.includes(y) || y.includes(x)); };

const PALETTE = ['#FF6A13', '#2F7CF6', '#8B5CF6', '#12A150', '#E11D74', '#0F766E', '#D97706', '#0EA5E9'];
export function codeColor(code: string, codes: ShiftCode[]): string {
  const i = codes.findIndex((x) => x.code === code);
  if (i >= 0) return PALETTE[i % PALETTE.length];
  let h = 0; for (const ch of code) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
