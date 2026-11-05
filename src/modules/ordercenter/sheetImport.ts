import type { CarrierEntry, PlatformSection, PrintCheck } from './types';

/**
 * Reads the shop's daily order sheet ("1_สรุปออเดอร์-บันทึกเคสปัญหาออนไลน์") straight from Google Sheets.
 * The sheet must stay shared as "anyone with the link can view": the browser fetches the public CSV export.
 * shortcut: sheet id is fixed here, move it to app_settings if the shop switches files.
 */
export const ORDER_SHEET_ID = '1vya3_on5HBGqnL5e2b-60bsxQlg_bAFa2rKvwzhkF_k';
export const ORDER_SHEET_URL = `https://docs.google.com/spreadsheets/d/${ORDER_SHEET_ID}/edit`;

const TH_MONTH = ['ม.ค', 'ก.พ', 'มี.ค', 'เม.ย', 'พ.ค', 'มิ.ย', 'ก.ค', 'ส.ค', 'ก.ย', 'ต.ค', 'พ.ย', 'ธ.ค'];
const COLORS: Record<string, string> = { shopee: 'bg-orange-500', lazada: 'bg-teal-500', tiktok: 'bg-slate-800', 'line oa': 'bg-green-500' };
const norm = (s: string) => s.replace(/[\s.]/g, '');

export interface SheetDay {
  date: string; // YYYY-MM-DD
  total: number;
  sections: PlatformSection[];
  carriers: CarrierEntry[];
  printChecks: PrintCheck[];
}

/** Monthly tabs are named like "พ.ย 2569". */
export const monthTab = (ymd: string) => `${TH_MONTH[Number(ymd.slice(5, 7)) - 1]} ${Number(ymd.slice(0, 4)) + 543}`;

export async function findGid(tab: string, sheetId = ORDER_SHEET_ID): Promise<string> {
  const html = await (await fetch(`https://docs.google.com/spreadsheets/d/${sheetId}/htmlview`)).text();
  const re = /name: "([^"]+)", pageUrl: "[^"]*", gid: "(\d+)"/g;
  for (const m of html.matchAll(re)) if (norm(m[1]) === norm(tab)) return m[2];
  throw new Error(`ไม่พบแท็บ "${tab}" ในไฟล์ Google Sheet`);
}

/** RFC 4180 CSV: quoted fields may hold commas, quotes ("") and newlines. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const num = (s?: string) => { const n = Number((s ?? '').replace(/,/g, '').trim()); return Number.isFinite(n) ? n : 0; };
const clean = (s: string) => s.replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim();

/** "1/11/2026" (d/m/yyyy, CE or BE) → "2026-11-01". */
function dayKey(s: string): string | null {
  const m = s.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  const y = Number(m[3]) > 2400 ? Number(m[3]) - 543 : Number(m[3]);
  const iso = `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  // The template has 31 blocks every month; "31/11" is not a real day but still starts a block.
  return Number.isNaN(Date.parse(`${iso}T00:00:00Z`)) || new Date(`${iso}T00:00:00Z`).getUTCDate() !== Number(m[1]) ? `invalid:${iso}` : iso;
}

/** Splits a month tab into day blocks (each starts at a d/m/yyyy row in column A) and reads each block. */
export function parseMonth(rows: string[][]): SheetDay[] {
  const days: SheetDay[] = [];
  let cur: string[][] | null = null, curDate = '';
  const flush = () => { if (cur) days.push(parseDay(curDate, cur)); };
  for (const r of rows) {
    const d = dayKey(r[0] ?? '');
    if (d) { flush(); cur = []; curDate = d; continue; }
    if (cur && (r[0] ?? '').trim() !== 'วันที่') cur.push(r);
  }
  flush();
  return days.filter((d) => !d.date.startsWith('invalid:'));
}

function parseDay(date: string, rows: string[][]): SheetDay {
  const sections: PlatformSection[] = [];
  const carriers: CarrierEntry[] = [];
  const printChecks: PrintCheck[] = [];
  let platform = '';
  let table: { cols: number[]; data: PlatformSection['tables'][number]['data'] } | null = null;

  for (let i = 0; i < rows.length; i++) {
    const c = (k: number) => (rows[i][k] ?? '').trim();
    const A = c(0), B = c(1);

    if (B === 'ร้านค้า') {
      if (A) platform = A;
      const title = clean(c(2));
      const next = rows[i + 1] ?? [];
      const nextIsCarriers = !(next[1] ?? '').trim() && next.slice(2, 7).some((x) => x.trim());
      const cols: number[] = [];
      const names: string[] = [];
      if (nextIsCarriers) {
        for (let k = 2; k <= 6; k++) if ((next[k] ?? '').trim()) { cols.push(k); names.push(next[k].trim()); }
        i++;
      } else { cols.push(2); names.push(title || 'ขนส่ง'); }
      let sec = sections.find((s) => s.name === platform);
      if (!sec) { sec = { name: platform, color: COLORS[platform.toLowerCase()] ?? 'bg-slate-800', tables: [] }; sections.push(sec); }
      table = { cols, data: { carriers: names, stores: [] } };
      sec.tables.push({ name: title || 'ขนส่ง', data: table.data });
    } else if (B && table) {
      table.data.stores.push({ id: `s${i}`, name: B, counts: table.cols.map((k) => num(rows[i][k])) });
    }

  }

  // Right-hand panels (carrier pickups, print checks) share rows with the store tables.
  rows.forEach((r, i) => {
    const c = (k: number) => (r[k] ?? '').trim();
    const J = c(9), K = c(10), M = c(12);
    if (K && K !== 'ขนส่ง' && /^(TRUE|FALSE)$/i.test(M)) {
      carriers.push({ id: `c${i}`, name: K.replace(/\s+/g, ' '), count: num(c(11)), picked_up: M.toUpperCase() === 'TRUE' });
    }
    if (J && (J.includes('ปริ้น') || J.startsWith('เวลาตรวจนับ')) && !J.startsWith('การตรวจเช็ค')) {
      printChecks.push({ id: `p${i}`, label: J, timestamp: K, done: c(11).includes('ดำเนินการแล้ว'), responsible: M });
    }
  });

  const total = sections.reduce((t, s) => t + s.tables.reduce((u, tb) => u + tb.data.stores.reduce((v, st) => v + st.counts.reduce((w, n) => w + n, 0), 0), 0), 0);
  return { date, total, sections, carriers, printChecks };
}

/** Downloads and parses the month tab that holds `ymd`. */
export async function loadSheetMonth(ymd: string): Promise<SheetDay[]> {
  const gid = await findGid(monthTab(ymd));
  const res = await fetch(`https://docs.google.com/spreadsheets/d/${ORDER_SHEET_ID}/export?format=csv&gid=${gid}`);
  if (!res.ok) throw new Error('ดาวน์โหลดไฟล์ไม่สำเร็จ (ไฟล์ต้องแชร์แบบ "ทุกคนที่มีลิงก์ดูได้")');
  return parseMonth(parseCsv(await res.text()));
}

// ---------- Record tabs (cases, warehouse damage, can packing) ----------

/** Downloads any tab of the sheet by its name, as rows of trimmed cells. */
export async function loadSheetTab(tab: string): Promise<string[][]> {
  const gid = await findGid(tab);
  const res = await fetch(`https://docs.google.com/spreadsheets/d/${ORDER_SHEET_ID}/export?format=csv&gid=${gid}`);
  if (!res.ok) throw new Error('ดาวน์โหลดไฟล์ไม่สำเร็จ (ไฟล์ต้องแชร์แบบ "ทุกคนที่มีลิงก์ดูได้")');
  return parseCsv(await res.text()).map((r) => r.map((c) => c.trim()));
}

/** d/m/y where y is CE (2026), BE (2569) or short BE (69) → YYYY-MM-DD, or null. */
export function sheetDate(s: string): string | null {
  const m = s.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
  if (!m) return null;
  let y = Number(m[3]);
  if (y < 100) y += 2500;
  if (y > 2400) y -= 543;
  const iso = `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return new Date(`${iso}T00:00:00Z`).getUTCDate() === Number(m[1]) ? iso : null;
}

const money = (s: string) => { const n = parseFloat(s.replace(/[^\d.]/g, '')); return Number.isFinite(n) ? n : 0; };

/** Rows of "บันทึกเคสประจำเดือน" after its header row (วันที่ | แฟลตฟอร์ม | ...). */
export function parseCaseRows(rows: string[][]) {
  return rows.flatMap((r) => {
    const case_date = sheetDate(r[0] ?? '');
    if (!case_date || !(r[4] || r[6])) return [];
    return [{
      case_date, platform: r[1] ?? '', store_name: r[2] ?? '', carrier: r[3] ?? '', order_number: r[4] ?? '',
      request_type: (r[5] ?? '').replace(/\s+/g, ' ').trim(), product_name: r[6] ?? '', quantity: Math.round(money(r[7] ?? '')),
      case_detail: r[8] ?? '', damage_amount: money(r[9] ?? ''), action_taken: r[10] ?? '', product_condition: r[11] ?? '',
      claim_evidence: r[12] ?? '', claim_info_status: r[13] ?? '',
      // The sheet splits claim status (O) and case status (P); the app keeps one status field.
      claim_status: [r[14], r[15]].filter(Boolean).join(', '), return_address: r[16] ?? '',
    }];
  });
}

/** Rows of "บันทึกบัญชีค่าเสียหายคลัง": date | case code | product | problem | amount | status. */
export function parseDamageRows(rows: string[][]) {
  return rows.flatMap((r) => {
    const damage_date = sheetDate(r[0] ?? '');
    if (!damage_date || !(r[1] || r[2])) return [];
    return [{ damage_date, case_code: r[1] ?? '', product_detail: r[2] ?? '', problem_description: r[3] ?? '', damage_amount: money(r[4] ?? ''), payment_status: r[5] ?? '' }];
  });
}

/** Rows of "ติดตามผลการแพ็คกระป๋อง": date | order | product | qty | store | status. */
export function parsePackingRows(rows: string[][]) {
  return rows.flatMap((r) => {
    const order_date = sheetDate(r[0] ?? '');
    if (!order_date || !r[1]) return [];
    return [{ order_date, order_number: r[1], product_detail: r[2] ?? '', quantity: Math.round(money(r[3] ?? '')) || 1, store_name: r[4] ?? '', status: r[5] ?? '' }];
  });
}

export const RECORD_TABS = {
  cases: 'บันทึกเคสประจำเดือน',
  damage: 'บันทึกบัญชีค่าเสียหายคลัง',
  packing: 'ติดตามผลการแพ็คกระป๋อง',
} as const;
