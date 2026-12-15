import * as XLSX from 'xlsx';

/**
 * Storefront POS day files, as the shop exports them (same reader as the coupon web, so both see the same numbers):
 *  - system A "SalesReport" (.xlsx, แฟชั่น and most branches): header row วันที่ขาย · เลขที่บิลขาย · รหัสสินค้า · ชื่อสินค้า · จำนวนขาย · หน่วยนับ · ราคา · รวม
 *  - system B (.XLS that is really HTML, จุฬา): a bill line (date · bill no · payment · … · net) followed by its item lines
 * File name = สาขา_วันเดือนปี, e.g. จุฬา_111269.XLS → branch จุฬา, 11 Dec 2569.
 */
export interface PosRow { id: string; name: string; unit: string; qty: number; amount: number; bills: number }
export interface PosSummary {
  system: 'A' | 'B'; gross: number; discount: number; net: number; bills: number; cancelled: number;
  payments: Record<string, number>; branchLabel: string; fileTotal: number | null; parsedTotal: number;
}
export interface PosFile { fileName: string; branch: string; date: string | null; rows: PosRow[]; summary: PosSummary; warnings: string[] }

const num = (v: unknown) => {
  if (typeof v === 'number') return v;
  const t = String(v ?? '').replace(/[,\s฿]/g, '');
  if (!t || t === '-') return 0;
  const n = Number(t);
  return Number.isFinite(n) ? n : 0;
};
const isNum = (v: unknown) => typeof v === 'number' || /^-?[\d,]+(\.\d+)?$/.test(String(v ?? '').trim());
const pad = (n: number | string) => String(n).padStart(2, '0');

/** 11/12/2569 (or an Excel date number) → 2026-12-11 */
function isoOf(v: unknown): string | null {
  if (typeof v === 'number' && v > 2e4 && v < 4e5) {
    const d = XLSX.SSF.parse_date_code(v);
    return d ? `${d.y > 2400 ? d.y - 543 : d.y}-${pad(d.m)}-${pad(d.d)}` : null;
  }
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(v ?? '').trim());
  if (!m) return null;
  const y = Number(m[3]);
  return `${y > 2400 ? y - 543 : y}-${pad(m[2])}-${pad(m[1])}`;
}

/** "จุฬา_111269.XLS" → { branch: 'จุฬา', date: '2026-12-11' } */
export function nameInfo(fileName: string): { branch: string; date: string } | null {
  const m = /^(.+?)[_\-\s](\d{2})(\d{2})(\d{2}|\d{4})(?:\D.*)?\.(xls|xlsx)$/i.exec(fileName.trim());
  if (!m) return null;
  let y = Number(m[4]);
  if (m[4].length === 2) y += 2500;
  if (y > 2400) y -= 543;
  const mo = Number(m[3]), d = Number(m[2]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return { branch: m[1].trim(), date: `${y}-${pad(mo)}-${pad(d)}` };
}

const filled = (r: unknown[]) => r.filter((c) => String(c ?? '').trim() !== '');

export async function readPosFile(file: File): Promise<PosFile> {
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', raw: true });
  const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]], { header: 1, blankrows: false, defval: '', raw: true });
  const head = rows.slice(0, 14).map((r) => r.join(' ')).join(' ');
  if (!/salesreport/i.test(wb.SheetNames[0] ?? '') && !/วันที่ขาย|เลขที่บิลขาย|R06\.201|รายงานเอกสารจ่าย|ประจำวันที่|คลังสินค้า/.test(head)) {
    throw new Error('ไม่ใช่ไฟล์ขายหน้าร้าน (ต้องเป็นรายงานขายจากเครื่องขายหน้าร้าน)');
  }
  const info = nameInfo(file.name);
  const warnings: string[] = [];
  const items = new Map<string, PosRow & { set: Set<string> }>();
  const add = (code: string, name: string, unit: string, qty: number, amount: number, bill: string) => {
    const k = code || name;
    const it = items.get(k) ?? { id: k, name, unit, qty: 0, amount: 0, bills: 0, set: new Set<string>() };
    it.qty += qty; it.amount += amount; it.name = name || it.name; it.unit = unit && unit !== '-' ? unit : it.unit;
    if (bill) it.set.add(bill);
    items.set(k, it);
  };
  const s: PosSummary = { system: 'A', gross: 0, discount: 0, net: 0, bills: 0, cancelled: 0, payments: {}, branchLabel: '', fileTotal: null, parsedTotal: 0 };
  let date: string | null = null;
  const bills = new Set<string>();

  const h = rows.findIndex((r) => r.some((c) => String(c).includes('วันที่ขาย')) && r.some((c) => String(c).includes('บิล')));
  if (h >= 0) {
    const hd = rows[h].map((c) => String(c).trim());
    const col = (re: RegExp) => hd.findIndex((c) => re.test(c));
    const C = { date: col(/วันที่ขาย/), bill: col(/บิล/), code: col(/รหัสสินค้า/), name: col(/ชื่อสินค้า/), qty: col(/^จำนวน/), unit: col(/หน่วย/), total: col(/^รวม/) };
    let bill = '', voucher = 0, billDisc = 0;
    for (const r of rows.slice(h + 1)) {
      const name = String(r[C.name] ?? '').trim(), code = String(r[C.code] ?? '').trim();
      if (!name && !code) {
        const f = filled(r);
        if (f.length < 2) continue;
        const label = String(f[0]).trim(), v = f[f.length - 1];
        if (/^ยอดขายสุทธิ/.test(label)) s.fileTotal = num(v);
        else if (/^ยอดขาย/.test(label)) s.gross = num(v);
        else if (/^ส่วนลด/.test(label)) s.discount = num(v);
        else if (/ยกเลิก/.test(label)) s.cancelled = num(String(v).replace(/[^\d]/g, ''));
        else if (isNum(v)) s.payments[label] = num(v);
        continue;
      }
      if (String(r[C.bill] ?? '').trim()) bill = String(r[C.bill]).trim();
      date ??= isoOf(r[C.date]);
      bills.add(bill);
      const amount = num(r[C.total]), qty = num(r[C.qty]);
      if (amount < 0) { if (code === '-' || /ส่วนลดบิล/.test(name)) billDisc += -amount; else voucher += -amount; continue; }
      add(code, name, String(r[C.unit] ?? '').trim(), qty, amount, bill);
    }
    const sumItems = [...items.values()].reduce((t, i) => t + i.amount, 0);
    if (s.gross && Math.abs(s.gross - sumItems) > 1) warnings.push(`ยอดสินค้ารวม ${sumItems.toLocaleString('th-TH')} ไม่ตรงกับยอดขายในไฟล์ ${s.gross.toLocaleString('th-TH')}`);
    s.gross ||= sumItems;
    s.discount ||= billDisc;
    s.parsedTotal = sumItems - s.discount;
    s.net = s.fileTotal ?? s.parsedTotal;
    if (voucher) s.payments['Voucher (บรรทัด VCH)'] = voucher;
  } else {
    s.system = 'B';
    let bill = '', net = 0;
    for (const r of rows) {
      const v = filled(r);
      if (v.length < 2) continue;
      const first = String(v[0]).trim();
      if (/^สาขา/.test(first)) { s.branchLabel = String(v[1]).trim(); continue; }
      const d = isoOf(v[0]);
      if (d && v.length >= 4 && /\d/.test(String(v[1])) && /[A-Za-z]/.test(String(v[1]))) {
        date ??= d; bill = String(v[1]).trim(); bills.add(bill);
        const e = num(v[v.length - 1]);
        net += e;
        const pay = v.find((c, i) => i > 1 && !isNum(c));
        if (pay) s.payments[String(pay)] = (s.payments[String(pay)] ?? 0) + e;
        continue;
      }
      if (v.some((c) => /รวมทั้งสิ้น/.test(String(c)))) continue; // its figures are counts, not money
      if (v.some((c) => /^รวมตาม|^วัน เดือน ปี|^คลังสินค้า|^Page|^R06|ห้างหุ้นส่วน|รายงาน|ตั้งแต่วันที่|ประจำวันที่/.test(String(c))) || !bill || d) continue;
      const code = first, name = String(v[1] ?? '').trim(), rest = v.slice(2);
      if (!rest.length || !isNum(rest[0])) continue;
      const qty = num(rest[0]), more = rest.slice(1);
      const unit = more.length && !isNum(more[0]) ? String(more.shift()).trim() : '';
      add(code, name, unit, qty, more.length ? num(more[more.length - 1]) : 0, bill);
    }
    const sumItems = [...items.values()].reduce((t, i) => t + i.amount, 0);
    s.gross = sumItems; s.net = net; s.discount = Math.max(0, sumItems - net); s.parsedTotal = net;
    if (!items.size && bills.size) warnings.push('ไม่พบรายการสินค้าในไฟล์นี้ ได้แค่ยอดกับบิล ลองเช็คว่าเลือกไฟล์ถูกตัว');
  }
  s.bills = [...bills].filter(Boolean).length;
  if (s.fileTotal != null && Math.abs(s.fileTotal - s.parsedTotal) > 1) warnings.push(`ยอดที่อ่านได้ ${s.parsedTotal.toLocaleString('th-TH')} ไม่ตรงกับยอดรวมในไฟล์ ${s.fileTotal.toLocaleString('th-TH')}`);
  if (info && date && info.date !== date) warnings.push(`วันที่ในชื่อไฟล์ (${info.date}) ไม่ตรงกับในไฟล์ (${date}) ใช้วันที่จากชื่อไฟล์`);
  const out = [...items.values()].map(({ set, ...x }) => ({ ...x, bills: set.size, qty: Math.round(x.qty * 1e3) / 1e3, amount: Math.round(x.amount * 100) / 100 }));
  return { fileName: file.name, branch: info?.branch ?? (s.branchLabel || 'หน้าร้าน'), date: info?.date ?? date, rows: out, summary: s, warnings };
}
