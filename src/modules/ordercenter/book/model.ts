import type { CarrierEntry, PlatformSection, PrintCheck } from '../types';

/**
 * The order workbook ("1_สรุปออเดอร์-บันทึกเคสปัญหาออนไลน์") as the web keeps it:
 * one month tab per month, a block per day (store × carrier counts, carrier pickups, print checks),
 * plus the record tabs (cases, warehouse damage, can packing). Formulas of the file are recomputed here.
 */

export interface Day {
  id: string | null; // oc_daily_order_logs row, null until the first edit
  date: string; // YYYY-MM-DD
  sections: PlatformSection[];
  carriers: CarrierEntry[];
  printChecks: PrintCheck[];
  labels?: Record<string, string>; // renamed fixed headings of the block (key → text)
}

const TH_MONTH = ['ม.ค', 'ก.พ', 'มี.ค', 'เม.ย', 'พ.ค', 'มิ.ย', 'ก.ค', 'ส.ค', 'ก.ย', 'ต.ค', 'พ.ย', 'ธ.ค'];
export const TH_MONTH_LONG = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
/** "2026-12" → "ธ.ค 2569" (the file's tab names). */
export const monthName = (ym: string) => `${TH_MONTH[Number(ym.slice(5, 7)) - 1]} ${Number(ym.slice(0, 4)) + 543}`;
export const addMonth = (ym: string, n: number) => { const d = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + n, 1)); return d.toISOString().slice(0, 7); };
export const daysIn = (ym: string) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).getUTCDate();
export const dayList = (ym: string) => Array.from({ length: daysIn(ym) }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`);
export const thDay = (ymd: string) => new Date(`${ymd}T12:00:00+07:00`).toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

// Colours of the file (header / cell) per platform.
export const PLAT_COLOR: Record<string, { head: string; cell: string }> = {
  shopee: { head: '#FFBCD6', cell: '#FFEAFD' },
  lazada: { head: '#B6FFFF', cell: '#E4FFFF' },
  tiktok: { head: '#CCCCCC', cell: '#EFEFEF' },
  'line oa': { head: '#BBFFCA', cell: '#F5FFF1' },
};
export const platColor = (name: string) => PLAT_COLOR[name.trim().toLowerCase()] ?? { head: '#E2E8F0', cell: '#F8FAFC' };
export const PINK = '#FFA6C8';

const st = (names: string[], n: number) => names.map((name, i) => ({ id: `s${i + 1}`, name, counts: Array(n).fill(0) as number[] }));
const SHOPEE_STORES = ['Super', 'Smart', 'Best', 'Mong', '236', 'Doggie', 'Good_health', 'Long_doo_pet', 'Zoo_world', 'Pantang shopee'];

/** Layout of the latest month of the file (ธ.ค 2569); used when there is no earlier day to copy. */
export function defaultDay(date: string): Day {
  return {
    id: null, date,
    sections: [
      { name: 'Shopee', color: 'bg-orange-500', tables: [
        { name: '( Pick Up )09.00-13.00น.', data: { carriers: ['SPX Express', 'J&T Express', 'Flash Express', 'Express Delivery (SHP Food) 09.00-12.00น', 'Express Delivery (SPX) 09.00-12.50น.'], stores: st(SHOPEE_STORES, 5) } },
        { name: '( Drop OFF )', data: { carriers: ['SPX Express', 'J&T Express', 'Flash Express', 'Express Delivery (SHP Food) 13.00-16.50น.'], stores: st(SHOPEE_STORES, 4) } },
      ] },
      { name: 'Lazada', color: 'bg-teal-500', tables: [
        { name: 'ขนส่ง', data: { carriers: ['LEX Express', 'Flash Express', 'คุณมุก LEX', 'คุณมุก Flash'], stores: st(['Smart048', 'Little pet house', 'Small Paws', 'Pantang Lazada'], 4) } },
      ] },
      { name: 'Tiktok', color: 'bg-slate-800', tables: [
        { name: '( Pick Up )', data: { carriers: ['J&T Express', 'Flash Express', 'ไปรษณีย์', 'คุณมุก J&T'], stores: st(['AllaboutPet TT', 'Pantang TT'], 4) } },
        { name: '( Drop OFF )', data: { carriers: ['J&T Express', 'Flash Express', 'Best Express', 'คุณมุก J&T'], stores: st(['Nami Pet TT'], 4) } },
      ] },
      { name: 'Line OA', color: 'bg-green-500', tables: [
        { name: 'Flash Express ( Pick Up )', data: { carriers: ['Flash Express'], stores: st(['Allabou Line OA', 'งานซ่อม all', 'งานซ่อม buddy'], 1) } },
      ] },
    ],
    carriers: ['ส่งด่วน เช้า', 'ส่งด่วน บ่าย', 'J&T Express ( Drop OFF )', 'LEX Express ( Pick Up )', 'Flash Express ( Pick Up )', 'SPX Express ( Pick Up )',
      'คุณมุก LEX ( Drop OFF )', 'คุณมุก Flash ( Drop OFF )', 'คุณมุก SPX ( Drop OFF )', 'คุณมุก J&T ( Drop OFF )', 'ส่งด่วน Express Delivery (SPX)',
      'ไปรษณีย์', 'Best Express', 'pantang spx pick up', 'pantang ส่งด่วนรวม'].map((name, i) => ({ id: `c${i + 1}`, name, count: 0, picked_up: false })),
    printChecks: ['ปริ้นออเดอร์ รอบเช้า', 'เวลาตรวจนับออเดอร์', 'ปริ้นออเดอร์ รอบ 12.00 น.', 'ปริ้นออเดอร์ รอบบ่าย']
      .map((label, i) => ({ id: `p${i + 1}`, label, timestamp: '', done: false, responsible: '' })),
  };
}

/** A new day: same tables / carriers / checks as `from`, every number and tick cleared. */
export function blankFrom(from: Day, date: string): Day {
  return {
    id: null, date,
    sections: from.sections.map((s) => ({ ...s, tables: s.tables.map((t) => ({ ...t, data: { carriers: [...t.data.carriers], stores: t.data.stores.map((x) => ({ ...x, counts: x.counts.map(() => 0) })) } })) })),
    carriers: from.carriers.map((c) => ({ ...c, count: 0, picked_up: false })),
    printChecks: from.printChecks.map((p) => ({ ...p, timestamp: '', done: false, responsible: '' })),
    labels: from.labels ? { ...from.labels } : undefined,
  };
}

// ── Layout edits (insert / delete rows, columns, tables, platforms) — pure, like Excel's insert / delete ──
type Table = PlatformSection['tables'][number];
export const uid = () => Math.random().toString(36).slice(2, 10);
const ins = <T,>(a: T[], at: number, v: T) => [...a.slice(0, at), v, ...a.slice(at)];
const del = <T,>(a: T[], at: number) => a.filter((_, i) => i !== at);
const onTable = (d: Day, si: number, ti: number, f: (t: Table) => Table): Day =>
  ({ ...d, sections: d.sections.map((s, a) => a !== si ? s : { ...s, tables: s.tables.map((t, b) => b !== ti ? t : f(t)) }) });

export const addStore = (d: Day, si: number, ti: number, at: number, name = 'ร้านใหม่') => onTable(d, si, ti, (t) =>
  ({ ...t, data: { ...t.data, stores: ins(t.data.stores, at, { id: uid(), name, counts: t.data.carriers.map(() => 0) }) } }));
export const delStore = (d: Day, si: number, ti: number, at: number) => onTable(d, si, ti, (t) => ({ ...t, data: { ...t.data, stores: del(t.data.stores, at) } }));
export const renameStore = (d: Day, si: number, ti: number, at: number, name: string) => onTable(d, si, ti, (t) =>
  ({ ...t, data: { ...t.data, stores: t.data.stores.map((x, i) => i === at ? { ...x, name } : x) } }));
export const addCol = (d: Day, si: number, ti: number, at: number, name = 'ขนส่งใหม่') => onTable(d, si, ti, (t) =>
  ({ ...t, data: { carriers: ins(t.data.carriers, at, name), stores: t.data.stores.map((x) => ({ ...x, counts: ins(x.counts, at, 0) })) } }));
export const delCol = (d: Day, si: number, ti: number, at: number) => onTable(d, si, ti, (t) =>
  ({ ...t, data: { carriers: del(t.data.carriers, at), stores: t.data.stores.map((x) => ({ ...x, counts: del(x.counts, at) })) } }));
export const renameCol = (d: Day, si: number, ti: number, at: number, name: string) => onTable(d, si, ti, (t) =>
  ({ ...t, data: { ...t.data, carriers: t.data.carriers.map((c, i) => i === at ? name : c) } }));
export const setTable = (d: Day, si: number, ti: number, v: Partial<Table>) => onTable(d, si, ti, (t) => ({ ...t, ...v }));
/** New table: same columns and stores as table `ti`, numbers empty. */
export const addTable = (d: Day, si: number, ti: number, at: number): Day => ({
  ...d, sections: d.sections.map((s, a) => {
    if (a !== si) return s;
    const t = s.tables[ti];
    return { ...s, tables: ins(s.tables, at, { name: 'ตารางใหม่', data: { carriers: [...t.data.carriers], stores: t.data.stores.map((x) => ({ id: uid(), name: x.name, counts: x.counts.map(() => 0) })) } }) };
  }),
});
export const delTable = (d: Day, si: number, ti: number): Day => d.sections[si].tables.length <= 1
  ? { ...d, sections: del(d.sections, si) }
  : { ...d, sections: d.sections.map((s, a) => a !== si ? s : { ...s, tables: del(s.tables, ti) }) };
export const addSection = (d: Day, at: number): Day => ({
  ...d, sections: ins(d.sections, at, { name: 'แพลตฟอร์มใหม่', color: '', tables: [{ name: 'ขนส่ง', data: { carriers: ['ขนส่ง 1', 'ขนส่ง 2'], stores: [{ id: uid(), name: 'ร้าน 1', counts: [0, 0] }] } }] }),
});
export const delSection = (d: Day, si: number): Day => ({ ...d, sections: del(d.sections, si) });
export const renameSection = (d: Day, si: number, name: string): Day => ({ ...d, sections: d.sections.map((s, a) => a === si ? { ...s, name } : s) });
export const addCarrier = (d: Day, at: number): Day => ({ ...d, carriers: ins(d.carriers, at, { id: uid(), name: 'ขนส่งใหม่', count: 0, picked_up: false }) });
export const delCarrier = (d: Day, at: number): Day => ({ ...d, carriers: del(d.carriers, at) });
export const addCheck = (d: Day, at: number): Day => ({ ...d, printChecks: ins(d.printChecks, at, { id: uid(), label: 'รอบใหม่', timestamp: '', done: false, responsible: '' }) });
export const delCheck = (d: Day, at: number): Day => ({ ...d, printChecks: del(d.printChecks, at) });

export const rowSum = (counts: number[]) => counts.reduce((a, b) => a + (b || 0), 0);
export const tableSum = (t: PlatformSection['tables'][number]) => t.data.stores.reduce((a, s) => a + rowSum(s.counts), 0);
export const dayTotal = (d: Pick<Day, 'sections'>) => d.sections.reduce((a, s) => a + s.tables.reduce((b, t) => b + tableSum(t), 0), 0);

// ---- carrier formulas (column L of the file) ----
type Src = [plat: RegExp, table: RegExp | null, carrier: RegExp, stores?: 'pantang' | 'other'];
const PICK = /pick/i, DROP = /drop/i;
const SHP_FOOD = /SHP Food|Delivery ?0?9|ส่งด่วน/i;
const RULES: [RegExp, Src[]][] = [
  [/^ส่งด่วนเช้า/, [[/shopee/i, PICK, SHP_FOOD, 'other']]],
  [/^ส่งด่วนบ่าย/, [[/shopee/i, DROP, /SHP Food|Delivery|ส่งด่วน/i, 'other']]],
  [/^j&texpress.*dropoff/, [[/shopee/i, DROP, /^J&T/i], [/tiktok/i, DROP, /^J&T/i]]],
  [/^lexexpress/, [[/lazada/i, null, /^LEX/i]]],
  [/^flashexpress/, [[/shopee/i, PICK, /^Flash/i], [/lazada/i, null, /^Flash/i], [/line/i, null, /./], [/tiktok/i, PICK, /^Flash/i]]],
  [/^spxexpress/, [[/shopee/i, PICK, /^SPX/i, 'other']]],
  [/^คุณ.*lex/, [[/lazada/i, null, /คุณ.*LEX/i]]],
  [/^คุณ.*flash/, [[/shopee/i, DROP, /^Flash/i], [/lazada/i, null, /คุณ.*Flash/i]]],
  [/^คุณ.*spx/, [[/shopee/i, DROP, /^SPX/i]]],
  [/^คุณ.*j&t/, [[/tiktok/i, null, /คุณ.*J&T/i]]],
  [/^ส่งด่วน.*spx/, [[/shopee/i, PICK, /Delivery \(SPX\)/i, 'other']]],
  [/^ไปรษณีย์/, [[/tiktok/i, PICK, /ไปรษณีย์/]]],
  [/^bestexpress/, [[/tiktok/i, DROP, /^Best/i]]],
  [/^pantangspx/, [[/shopee/i, PICK, /^SPX/i, 'pantang']]],
  [/^pantangส่งด่วน/, [[/shopee/i, PICK, /SHP Food|Delivery/i, 'pantang']]],
];
const key = (s: string) => s.toLowerCase().replace(/[\s()]/g, '');
/** Count of a carrier row worked out from the store tables, or null when it is typed by hand. */
export function carrierCount(d: Day, name: string): number | null {
  const rule = RULES.find(([re]) => re.test(key(name)));
  if (!rule) return null;
  let n = 0;
  for (const [plat, tab, car, who] of rule[1]) {
    for (const s of d.sections) {
      if (!plat.test(s.name)) continue;
      for (const t of s.tables) {
        if (tab && !tab.test(t.name)) continue;
        t.data.carriers.forEach((c, ci) => {
          if (!car.test(c)) return;
          for (const x of t.data.stores) {
            const p = /pantang/i.test(x.name);
            if ((who === 'pantang' && !p) || (who === 'other' && p)) continue;
            n += x.counts[ci] || 0;
          }
        });
      }
    }
  }
  return n;
}

// Summary groups at the top of each month tab.
export const ALLABOUT = ['super', 'smart', 'best', 'smart048', 'small paws', 'allaboutpet tt', 'pantang tt', 'allabou line oa', 'pantang shopee', 'pantang lazada'];
export const BUDDY = ['mong', '236', 'doggie', 'good_health', 'long_doo_pet', 'zoo_world', 'little pet house', 'nami pet tt'];
