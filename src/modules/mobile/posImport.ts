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
/** one bill line: [code, name, qty, unit price, amount] (negative amount = discount / voucher line) */
export type PosLine = [string, string, number, number, number];
/** one bill as printed by the POS: kept for the report (promo codes, discounts, prices, LINE OA bills) */
export interface PosBill { no: string; pay?: string; staff?: string; disc: number; net: number; lines: PosLine[] }
export interface PosFile { fileName: string; branch: string; date: string | null; rows: PosRow[]; summary: PosSummary; warnings: string[]; bills: PosBill[] }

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

/** "จุฬา_111269.XLS" → { branch: 'จุฬา', from: '2026-12-11', to: '2026-12-11' } · "เอกมัย_01-141269.xlsx" / "แฟชั่น_01_141269.xlsx" → 1–14 Dec 2026 */
export function nameInfo(fileName: string): { branch: string; from: string; to: string } | null {
  const n = fileName.trim();
  const year = (t: string) => { let y = Number(t); if (t.length === 2) y += 2500; return y > 2400 ? y - 543 : y; };
  const ok = (d: number, mo: number) => mo >= 1 && mo <= 12 && d >= 1 && d <= 31;
  const r = /^(.+?)[_\s](\d{1,2})[-_](\d{2})(\d{2})(\d{2}|\d{4})(?:\D.*)?\.(xls|xlsx)$/i.exec(n);
  if (r) {
    const y = year(r[5]), mo = Number(r[4]), d1 = Number(r[2]), d2 = Number(r[3]);
    if (!ok(d1, mo) || !ok(d2, mo) || d1 > d2) return null;
    return { branch: r[1].trim(), from: `${y}-${pad(mo)}-${pad(d1)}`, to: `${y}-${pad(mo)}-${pad(d2)}` };
  }
  const m = /^(.+?)[_\-\s](\d{2})(\d{2})(\d{2}|\d{4})(?:\D.*)?\.(xls|xlsx)$/i.exec(n);
  if (!m) return null;
  const y = year(m[4]), mo = Number(m[3]), d = Number(m[2]);
  if (!ok(d, mo)) return null;
  const day = `${y}-${pad(mo)}-${pad(d)}`;
  return { branch: m[1].trim(), from: day, to: day };
}

const filled = (r: unknown[]) => r.filter((c) => String(c ?? '').trim() !== '');

type Bucket = { items: Map<string, PosRow & { set: Set<string> }>; bills: Set<string>; net: number; voucher: number; billDisc: number; payments: Record<string, number>; detail: Map<string, PosBill> };
const bucket = (): Bucket => ({ items: new Map(), bills: new Set(), net: 0, voucher: 0, billDisc: 0, payments: {}, detail: new Map() });
const r2 = (v: number) => Math.round(v * 100) / 100;
const billOf = (b: Bucket, no: string): PosBill => { let x = b.detail.get(no); if (!x) { x = { no, disc: 0, net: 0, lines: [] }; b.detail.set(no, x); } return x; };

/**
 * One entry per sale day in the file. A one-day file uses the day in its name;
 * a range file (สาขา_01-141269) is split by the sale date of each bill.
 */
export async function readPosFile(file: File): Promise<PosFile[]> {
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', raw: true });
  const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]], { header: 1, blankrows: false, defval: '', raw: true });
  const head = rows.slice(0, 14).map((r) => r.join(' ')).join(' ');
  if (!/salesreport/i.test(wb.SheetNames[0] ?? '') && !/วันที่ขาย|เลขที่บิลขาย|R06\.201|รายงานเอกสารจ่าย|ประจำวันที่|คลังสินค้า/.test(head)) {
    throw new Error('ไม่ใช่ไฟล์ขายหน้าร้าน (ต้องเป็นรายงานขายจากเครื่องขายหน้าร้าน)');
  }
  const info = nameInfo(file.name);
  const fileWarn: string[] = [];
  const days = new Map<string, Bucket>();
  const day = (d: string) => { let b = days.get(d); if (!b) { b = bucket(); days.set(d, b); } return b; };
  const add = (b: Bucket, code: string, name: string, unit: string, qty: number, amount: number, bill: string) => {
    const k = code || name;
    const it = b.items.get(k) ?? { id: k, name, unit, qty: 0, amount: 0, bills: 0, set: new Set<string>() };
    it.qty += qty; it.amount += amount; it.name = name || it.name; it.unit = unit && unit !== '-' ? unit : it.unit;
    if (bill) it.set.add(bill);
    b.items.set(k, it);
  };
  const tot = { gross: 0, discount: 0, cancelled: 0, fileTotal: null as number | null, payments: {} as Record<string, number>, branchLabel: '' };
  let system: 'A' | 'B' = 'A';

  const h = rows.findIndex((r) => r.some((c) => String(c).includes('วันที่ขาย')) && r.some((c) => String(c).includes('บิล')));
  if (h >= 0) {
    const hd = rows[h].map((c) => String(c).trim());
    const col = (re: RegExp) => hd.findIndex((c) => re.test(c));
    const C = { date: col(/วันที่ขาย/), bill: col(/บิล/), code: col(/รหัสสินค้า/), name: col(/ชื่อสินค้า/), qty: col(/^จำนวน/), unit: col(/หน่วย/), price: col(/^ราคา/), total: col(/^รวม/) };
    let bill = '', cur = '';
    for (const r of rows.slice(h + 1)) {
      const name = String(r[C.name] ?? '').trim(), code = String(r[C.code] ?? '').trim();
      if (!name && !code) {
        const f = filled(r);
        if (f.length < 2) continue;
        const label = String(f[0]).trim(), v = f[f.length - 1];
        if (/^ยอดขายสุทธิ/.test(label)) tot.fileTotal = num(v);
        else if (/^ยอดขาย/.test(label)) tot.gross = num(v);
        else if (/^ส่วนลด/.test(label)) tot.discount = num(v);
        else if (/ยกเลิก/.test(label)) tot.cancelled = num(String(v).replace(/[^\d]/g, ''));
        else if (isNum(v)) tot.payments[label] = num(v);
        continue;
      }
      if (String(r[C.bill] ?? '').trim()) bill = String(r[C.bill]).trim();
      cur = isoOf(r[C.date]) ?? cur;
      const b = day(cur || info?.from || '');
      b.bills.add(bill);
      const amount = num(r[C.total]), qty = num(r[C.qty]);
      const bl = billOf(b, bill);
      bl.lines.push([code, name, qty, C.price >= 0 ? num(r[C.price]) : qty ? r2(amount / qty) : 0, amount]);
      if (amount < 0) { if (code === '-' || /ส่วนลดบิล/.test(name)) { b.billDisc += -amount; bl.disc += -amount; bl.net -= -amount; } else b.voucher += -amount; continue; }
      bl.net += amount;
      add(b, code, name, String(r[C.unit] ?? '').trim(), qty, amount, bill);
    }
  } else {
    system = 'B';
    let bill = '', cur = '';
    for (const r of rows) {
      const v = filled(r);
      if (v.length < 2) continue;
      const first = String(v[0]).trim();
      if (/^สาขา/.test(first)) { tot.branchLabel = String(v[1]).trim(); continue; }
      const d = isoOf(v[0]);
      if (d && v.length >= 4 && /\d/.test(String(v[1])) && /[A-Za-z]/.test(String(v[1]))) {
        cur = d; bill = String(v[1]).trim();
        const b = day(cur);
        b.bills.add(bill);
        const e = num(v[v.length - 1]);
        b.net += e;
        const pay = v.find((c, i) => i > 1 && !isNum(c));
        if (pay) b.payments[String(pay)] = (b.payments[String(pay)] ?? 0) + e;
        // … pay · staff · qty · discount · value · VAT · net
        const bl = billOf(b, bill);
        bl.net = e; bl.disc = v.length >= 6 ? num(v[v.length - 4]) : 0; bl.pay = pay ? String(pay) : undefined;
        if (v.length >= 9 && isNum(v[v.length - 6])) bl.staff = String(v[v.length - 6]).trim();
        continue;
      }
      if (v.some((c) => /รวมทั้งสิ้น/.test(String(c)))) continue; // its figures are counts, not money
      if (v.some((c) => /^รวมตาม|^วัน เดือน ปี|^คลังสินค้า|^Page|^R06|ห้างหุ้นส่วน|รายงาน|ตั้งแต่วันที่|ประจำวันที่/.test(String(c))) || !bill || d) continue;
      const code = first, name = String(v[1] ?? '').trim(), rest = v.slice(2);
      if (!rest.length || !isNum(rest[0])) continue;
      const qty = num(rest[0]), more = rest.slice(1);
      const unit = more.length && !isNum(more[0]) ? String(more.shift()).trim() : '';
      const amount = more.length ? num(more[more.length - 1]) : 0;
      billOf(day(cur), bill).lines.push([code, name, qty, more.length > 1 ? num(more[0]) : qty ? r2(amount / qty) : 0, amount]);
      add(day(cur), code, name, unit, qty, amount, bill);
    }
  }

  // A one-day file is filed under the day in its name (as the coupon web does).
  const single = info && info.from === info.to;
  if (single && days.size === 1) {
    const [only] = days.keys();
    if (only && only !== info.from) fileWarn.push(`วันที่ในชื่อไฟล์ (${info.from}) ไม่ตรงกับในไฟล์ (${only}) ใช้วันที่จากชื่อไฟล์`);
    const b = days.get(only)!; days.clear(); days.set(info.from, b);
  }
  if (info && !single) {
    const out = [...days.keys()].filter((d) => d < info.from || d > info.to);
    if (out.length) fileWarn.push(`มีบิลนอกช่วงในชื่อไฟล์ (${out.join(', ')})`);
  }

  const list = [...days.entries()].filter(([d]) => d).sort(([a], [b]) => a.localeCompare(b));
  const res: PosFile[] = list.map(([date, b]) => {
    const warnings: string[] = [];
    const sumItems = [...b.items.values()].reduce((t, i) => t + i.amount, 0);
    const s: PosSummary = { system, gross: sumItems, discount: 0, net: 0, bills: [...b.bills].filter(Boolean).length, cancelled: 0, payments: { ...b.payments }, branchLabel: tot.branchLabel, fileTotal: null, parsedTotal: 0 };
    if (system === 'A') {
      s.discount = b.billDisc; s.parsedTotal = sumItems - b.billDisc; s.net = s.parsedTotal;
      if (b.voucher) s.payments['Voucher (บรรทัด VCH)'] = b.voucher;
      if (list.length === 1) { // the totals at the bottom belong to this one day
        if (tot.gross && Math.abs(tot.gross - sumItems) > 1) warnings.push(`ยอดสินค้ารวม ${sumItems.toLocaleString('th-TH')} ไม่ตรงกับยอดขายในไฟล์ ${tot.gross.toLocaleString('th-TH')}`);
        s.gross = tot.gross || sumItems; s.discount = tot.discount || b.billDisc; s.parsedTotal = sumItems - s.discount;
        s.fileTotal = tot.fileTotal; s.net = tot.fileTotal ?? s.parsedTotal; s.cancelled = tot.cancelled;
        s.payments = { ...tot.payments, ...(b.voucher ? { 'Voucher (บรรทัด VCH)': b.voucher } : {}) };
      }
    } else {
      s.net = b.net; s.parsedTotal = b.net; s.discount = Math.max(0, sumItems - b.net);
      if (!b.items.size && b.bills.size) warnings.push('ไม่พบรายการสินค้าในไฟล์นี้ ได้แค่ยอดกับบิล ลองเช็คว่าเลือกไฟล์ถูกตัว');
    }
    const rowsOut = [...b.items.values()].map(({ set, ...x }) => ({ ...x, bills: set.size, qty: Math.round(x.qty * 1e3) / 1e3, amount: Math.round(x.amount * 100) / 100 }));
    const bills = [...b.detail.values()].filter((x) => x.no).map((x) => ({ ...x, net: r2(x.net), disc: r2(x.disc) }));
    return { fileName: file.name, branch: info?.branch ?? (tot.branchLabel || 'หน้าร้าน'), date, rows: rowsOut, summary: s, warnings, bills };
  });
  // whole-file check for a range file: the days together must equal the file's net
  const total = res.reduce((t, d) => t + d.summary.net, 0);
  if (res.length > 1 && tot.fileTotal != null && Math.abs(tot.fileTotal - total) > 1) fileWarn.push(`รวมทุกวัน ${total.toLocaleString('th-TH')} ไม่ตรงกับยอดขายสุทธิในไฟล์ ${tot.fileTotal.toLocaleString('th-TH')}`);
  if (res[0]) res[0].warnings.unshift(...fileWarn);
  if (!res.length) throw new Error('ไม่พบบิลในไฟล์นี้');
  return res;
}
