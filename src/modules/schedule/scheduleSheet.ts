import { supabase } from '@/lib/supabase';
import { findGid, parseCsv } from '@/modules/ordercenter/sheetImport';
import { TH_MONTHS } from '@/modules/salary/payData';

/**
 * The shop's work schedule lives in Google Sheets ("1.ตารางงาน 2569"), one tab per month ("พฤศจิกายน 2569").
 * Reading uses the public CSV export, so edits made in the sheet show up on the next load.
 * Writing goes through a small Apps Script web app bound to the sheet (see apps-script.gs),
 * which checks the caller's Supabase login and role before touching a cell.
 */
export const SCHEDULE_SHEET_ID = '1y00a3LTwQJRs1aOBL7T0TE_cV5cKiaafTAaoypgZz-o';
export const SCHEDULE_SHEET_URL = `https://docs.google.com/spreadsheets/d/${SCHEDULE_SHEET_ID}/edit`;
export const SCRIPT_URL_KEY = 'schedule_script_url';
export const EDIT_ROLES = ['owner', 'super_admin', 'admin'] as const;

export interface ShiftCode { code: string; start?: string; end?: string; note?: string }
export interface Person { name: string; row: number; days: string[] }   // row = 1-based sheet row
export interface Branch { name: string; codes: ShiftCode[]; people: Person[] }
export interface Leave { date: string; days: number; name: string; type: string; note: string }
export interface Schedule {
  tab: string; days: number; dayCols: number[]; branches: Branch[]; // dayCols = 1-based sheet columns
  leaves: Leave[];                              // "บันทึกการลางานประจำเดือน" block on the right
  leaveTotals: { name: string; total: number }[]; // "รวมวันลา" block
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
      cur.codes = parseLegend(r.slice(2).join(' / '));
      if (!cur.name) cur.name = B.replace('เวลาเข้างาน', '').trim();
      continue;
    }
    const days = dayCols.map((k) => c(r, k));
    if (B && days.some(Boolean)) cur.people.push({ name: B, row: i + 1, days });
  }
  close();
  return { tab, days: dayCols.length, dayCols: dayCols.map((k) => k + 1), branches, ...parseLeaves(rows) };
}

/** Leave log and per-person totals, found by their header cells so moved columns still work. */
export function parseLeaves(rows: string[][]): Pick<Schedule, 'leaves' | 'leaveTotals'> {
  const c = (r: string[], k: number) => (r[k] ?? '').trim();
  const h = rows.findIndex((r) => r.some((x) => x.trim() === 'จำนวนวันลา'));
  if (h < 0) return { leaves: [], leaveTotals: [] };
  const d = rows[h].findIndex((x) => x.trim() === 'จำนวนวันลา') - 1; // วันที่ | จำนวนวันลา | พนักงาน | ประเภทการลา | หมายเหตุ
  const t = rows[h].findIndex((x) => x.trim() === 'รวม/วัน') - 1;      // พนักงาน | รวม/วัน
  const leaves: Leave[] = [];
  const leaveTotals: { name: string; total: number }[] = [];
  for (const r of rows.slice(h + 1)) {
    if (c(r, d) && c(r, d + 2)) leaves.push({ date: c(r, d), days: Number(c(r, d + 1)) || 0, name: c(r, d + 2), type: c(r, d + 3), note: c(r, d + 4) });
    if (t >= 0 && c(r, t) && !/^\d+$/.test(c(r, t))) leaveTotals.push({ name: c(r, t), total: Number(c(r, t + 1)) || 0 });
  }
  return { leaves, leaveTotals };
}

export async function loadSchedule(ym: string): Promise<Schedule> {
  const tab = tabOf(ym);
  const gid = await findGid(tab, SCHEDULE_SHEET_ID);
  const res = await fetch(`https://docs.google.com/spreadsheets/d/${SCHEDULE_SHEET_ID}/export?format=csv&gid=${gid}`);
  if (!res.ok) throw new Error('โหลดตารางงานไม่สำเร็จ (ไฟล์ต้องแชร์แบบ "ทุกคนที่มีลิงก์ดูได้")');
  return parseSchedule(parseCsv(await res.text()), tab);
}

/** Script URL: saved in app_settings, or VITE_SCHEDULE_SCRIPT_URL set on Vercel when that table is not there. */
export async function getScriptUrl(): Promise<string | null> {
  const { data } = await supabase.from('app_settings').select('value').eq('key', SCRIPT_URL_KEY).maybeSingle();
  return (data?.value as string | null) || import.meta.env.VITE_SCHEDULE_SCRIPT_URL || null;
}

/** Writes cells into the sheet through the Apps Script. Throws with a readable message. */
export async function writeCells(scriptUrl: string, tab: string, cells: { row: number; col: number; value: string }[]) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('กรุณาเข้าสู่ระบบใหม่');
  // text/plain keeps this a "simple" request: Apps Script cannot answer a CORS preflight.
  const res = await fetch(scriptUrl, { method: 'POST', body: JSON.stringify({ token, tab, cells }) });
  const out = await res.json().catch(() => ({ ok: false, error: 'สคริปต์ตอบกลับผิดรูปแบบ' }));
  if (!out.ok) throw new Error(out.error || 'บันทึกลงชีตไม่สำเร็จ');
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
