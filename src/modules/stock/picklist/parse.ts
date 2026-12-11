/**
 * Reads marketplace pick-list PDFs (Shopee, Lazada, TikTok Shop) into lines: product name, seller SKU, variation, qty, order number.
 * Layout-aware: text is grouped by position on the page, so columns stay apart. Ported from a friend's picklist tool
 * (all-about-pet-picklist) and cut down to what the stock page needs (no picture cropping, no saving to disk).
 */
export type Platform = 'shopee' | 'lazada' | 'tiktok' | 'unknown';
export const PLATFORM_LABEL: Record<Platform, string> = { shopee: 'Shopee', lazada: 'Lazada', tiktok: 'TikTok Shop', unknown: 'ไม่ระบุช่องทาง' };

/** One line of a pick list. `orderIds` is set instead of `order` when the PDF only gives a total for several orders (TikTok). */
export interface PickLine {
  platform: Platform; name: string; sku: string; variation: string; qty: number;
  order?: string; orderIds?: string[]; parcel: string; file: string;
}
export interface ParseResult { lines: PickLine[]; notices: string[] }

interface Item { x: number; y: number; raw: string; width: number; height: number }
interface Line { y: number; items: Item[] }
type Cells = Record<string, string>;
interface Field { field: string | undefined; heading: string; x: number; end: number }
interface Table { fields: Field[] }
interface RawRow { name: string; sku: string; variation: string; qty: number; order?: string; orderIds?: string[]; parcel: string }

// Legacy Thai glyph variants (private-use code points some PDF fonts emit) mapped back to real Thai characters.
const LEGACY = new Map<string, string>(([
  ['ฐ', ''], ['ญ', ''], ['ั', ''],
  ['ิ', ''], ['ี', ''], ['ึ', ''], ['ื', ''],
  ['ุ', ''], ['ู', ''], ['ฺ', ''],
  ['็', ''], ['ํ', ''],
  ['่', ''],
  ['้', ''],
  ['๊', ''],
  ['๋', ''],
  ['์', ''],
] as [string, string][]).flatMap(([letter, variants]) => [...variants].map((g) => [g, letter] as [string, string])));

export function clean(value: string): string {
  return value.replace(/[--]/g, (g) => LEGACY.get(g) ?? g)
    .replace(/([ก-ฮัิ-ฺ็-๎])\s+(?=[ัิ-ฺ็-๎])/g, '$1')
    .replace(/([่-์])([ัิ-ฺ])/g, '$2$1')
    .replace(/ํ([่-๋]?)า/g, '$1ำ')
    .normalize('NFC').replace(/\s+/g, ' ').trim();
}
const normalized = (v: string) => clean(v).toLocaleLowerCase('th');
const codeText = (v: string) => v.replace(/\s+/g, '');
const wordGap = (a: string, b: string) => (/[ก-๎]$/.test(a) && /^[ก-๎]/.test(b) ? '' : ' ');
const dash = /^[-–—]+$/;
const lastIdx = (a: number[], f: (x: number) => boolean) => { for (let i = a.length - 1; i >= 0; i--) if (f(a[i])) return i; return -1; };

function pageLines(items: { str?: string; transform: number[]; width: number; height?: number }[]): Line[] {
  const sorted = items.filter((i) => i.str?.trim())
    .map((i) => ({ x: i.transform[4], y: i.transform[5], raw: i.str as string, width: i.width, height: i.height || Math.hypot(i.transform[2], i.transform[3]) || 9 }))
    .sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: Line[] = [];
  for (const item of sorted) {
    if (!lines.length || Math.abs(lines[lines.length - 1].y - item.y) > 2) lines.push({ y: item.y, items: [] });
    lines[lines.length - 1].items.push(item);
  }
  for (const l of lines) l.items.sort((a, b) => a.x - b.x);
  return lines;
}

// ---------- Shopee: "# / Parent SKU / ชื่อสินค้า / เลข SKU / ตัวเลือก / จำนวน / หมายเลขคำสั่งซื้อ" ----------
interface ShopeeHeader { index?: number; anchors: number[]; imageX?: number }

function detectHeader(lines: Line[]): ShopeeHeader | undefined {
  for (const [index, line] of lines.entries()) {
    const find = (re: RegExp) => line.items.find((i) => re.test(normalized(i.raw)));
    const number = find(/^#$/), parent = find(/^parent\s*sku$/);
    const name = find(/^(?:ชื่อสินค้า|(?:product|item)\s*name)/);
    const variation = find(/^(?:ตัวเลือก|variation)/);
    const qty = find(/^(?:จำนวน|qty\b|quantity\b)/);
    const order = find(/^(?:หมายเลขคำสั่งซื้อ|เลข(?:ที่)?คำสั่งซื้อ|order\s*(?:id|number|no\.?))/);
    if (!number || !parent || !name || !variation || !qty || !order) continue;
    const sku = line.items.find((i) => i.x > name.x && i.x < variation.x && /^(?:เลข\s*(?:sku)?$|(?:seller\s*)?sku\b)/i.test(clean(i.raw)));
    if (!sku) continue;
    const anchors = [number.x, parent.x, name.x, sku.x, variation.x, qty.x, order.x];
    if (anchors.every((x, i) => i === 0 || x > anchors[i - 1])) return { index, anchors, imageX: find(/^(?:รูปสินค้า|image|product\s*image)/)?.x };
  }
  return undefined;
}

function splitColumns(line: Line, header: ShopeeHeader): string[] {
  const cols: Item[][] = Array.from({ length: 7 }, () => []);
  for (const item of line.items) {
    const col = lastIdx(header.anchors, (x) => item.x >= x - 3);
    if (col >= 0 && !(col === 1 && header.imageX != null && item.x >= header.imageX - 3)) cols[col].push(item);
  }
  return cols.map((items) => clean(items.reduce((v, item, i) => {
    if (!i) return item.raw;
    const p = items[i - 1];
    return v + (item.x - (p.x + p.width) < 1.2 ? '' : ' ') + item.raw;
  }, '')));
}
const joinCol = (rows: string[][], c: number) => clean(rows.map((r) => r[c]).filter(Boolean).reduce((v, n) => (v ? v + wordGap(v, n) + n : n), ''));

function parseShopee(items: Parameters<typeof pageLines>[0], prev?: ShopeeHeader) {
  const lines = pageLines(items);
  const found = detectHeader(lines);
  const header = found ?? prev;
  if (!header) return { rows: [] as RawRow[], issues: ['ไม่พบหัวตาราง Shopee Picklist'], header: undefined };
  const body = lines.slice(found ? (found.index ?? -1) + 1 : 0).map((l) => splitColumns(l, header));
  const blocks: string[][][] = [];
  const issues: string[] = [];
  for (const cells of body) {
    if (/^\d+$/.test(cells[0])) blocks.push([cells]);
    else if (blocks.length && cells.slice(2).some(Boolean)) blocks[blocks.length - 1].push(cells);
  }
  const rows: RawRow[] = [];
  for (const block of blocks) {
    const first = block[0];
    const name = joinCol(block, 2);
    const sku = codeText(block.map((l) => l[3]).join(''));
    const variation = joinCol(block, 4);
    const qt = first[5].replace(/,/g, '');
    const qty = /^\d+$/.test(qt) ? Number(qt) : 0;
    const order = codeText(first[6].replace(/\s+package\s+\d+.*$/i, ''));
    const parcel = block.map((l) => l[6]).join(' ').match(/\bpackage\s*(\d+)\b/i)?.[1] || '1';
    if (!name || !/^[a-z0-9-]{6,}$/i.test(order) || !Number.isSafeInteger(qty) || qty < 1) { issues.push(`แถว ${first[0]} อ่านชื่อสินค้า จำนวน หรือเลขออเดอร์ได้ไม่ครบ`); continue; }
    rows.push({ name, sku: dash.test(sku) ? '' : sku, variation, qty, order, parcel });
  }
  if (!blocks.length) issues.push('ไม่พบแถวสินค้าในหน้านี้');
  return { rows, issues, header };
}

// ---------- Lazada / TikTok / other tables: columns found from the heading words ----------
const HEADERS: [string, RegExp][] = [
  ['name', /^(?:product(?:name|description|details|info(?:rmation)?)?|item(?:name|description|details|info(?:rmation)?)?|description|title|ชื่อสินค้า|รายการสินค้า|สินค้า|รายละเอียดสินค้า|ข้อมูลสินค้า)$/],
  ['sellerSku', /^(?:seller(?:'s)?sku(?:code)?|merchantsku|shopsku|skuseller|skuร้านค้า|รหัส(?:สินค้า)?ของผู้ขาย|รหัสsku(?:ผู้ขาย|ร้านค้า)|รหัสสินค้าร้านค้า)$/],
  ['sku', /^(?:sku|skucode|skunumber|เลขsku|รหัสsku|รหัสสินค้า)$/],
  ['variant', /^(?:variant(?:name)?|variation(?:name|details)?|option(?:name)?|specification|skuname|ตัวเลือก(?:สินค้า)?|รุ่น(?:สินค้า)?|แบบสินค้า|คุณลักษณะสินค้า)$/],
  ['qty', /^(?:qty|quantity|totalqty|totalquantity|purchasequantity|itemquantity|orderedqty|จำนวน|จำนวนสินค้า|จำนวนชิ้น|จำนวนรวม|จำนวนที่ต้องหยิบ|จำนวน\(ชิ้น\)|จำนวนสินค้า\(ชิ้น\)|ยอดหยิบ|จำนวนทั้งหมด)$/],
  ['order', /^(?:order|orderid|order(?:number|no)|salesorderno|หมายเลข(?:คำ)?สั่งซื้อ|(?:หมาย)?เลข(?:ที่)?(?:คำสั่งซื้อ|ออเดอร์)|รหัสคำสั่งซื้อ)$/],
  ['parcel', /^(?:package(?:id|no|number)|parcel(?:id|no|number)|เลขพัสดุ|หมายเลขพัสดุ)$/],
  ['number', /^(?:#|no|srno|serialno|itemno|ลำดับ)$/],
  ['ignored', /^(?:image|picture|photo|productimage|itemimage|barcode|platformsku|parentsku|lazadasku|tiktoksku|skuid|orderitemid|productid|buyer|customer|orderdate|price|totalprice|tracking(?:no|id|number)?|shipping(?:method|provider)?|รูป(?:ภาพ)?(?:สินค้า)?|ลำดับ|ราคา|เลขติดตามพัสดุ)$/],
];
const compactHeader = (t: string) => normalized(t).replace(/[\s:._/-]+/g, '');
const classify = (t: string) => HEADERS.find(([, re]) => re.test(compactHeader(t)))?.[0];

function marketHeader(line: Line): Table | undefined {
  const fields: Field[] = [];
  for (let i = 0; i < line.items.length; i++) {
    const start = line.items[i];
    let text = start.raw, last = i, field = classify(text);
    for (let j = i + 1; j <= Math.min(i + 4, line.items.length - 1); j++) {
      const p = line.items[j - 1];
      if (line.items[j].x - (p.x + p.width) > 9) break;
      text += ' ' + line.items[j].raw;
      const m = classify(text);
      if (m) { last = j; field = m; }
    }
    const tail = line.items[last];
    if (field || clean(start.raw).length > 2) fields.push({ field, heading: compactHeader(line.items.slice(i, last + 1).map((x) => x.raw).join(' ')), x: start.x, end: tail.x + tail.width });
    i = last;
  }
  if (!['name', 'qty'].every((f) => fields.some((x) => x.field === f))) return undefined;
  if (!fields.some((c) => c.field && ['sellerSku', 'sku', 'order', 'variant', 'ignored', 'number'].includes(c.field))) return undefined;
  return { fields };
}

const PLATFORM_RE: Record<Exclude<Platform, 'unknown'>, RegExp> = {
  shopee: /\bshopee\b|ช้อปปี้/i,
  lazada: /\blazada\b|ลาซาด้า|\bstock\s+checklist\b/i,
  tiktok: /\btik\s*tok\b|ติ๊กต็อก|ทิกท็อก/i,
};
function identifyPlatform(text: string): Platform | '' {
  const m = (Object.keys(PLATFORM_RE) as Exclude<Platform, 'unknown'>[]).filter((k) => PLATFORM_RE[k].test(text));
  return m.length === 1 ? m[0] : '';
}

function detectPagePlatform(lines: Line[], shopee: boolean, headerIndex: number): Platform | '' {
  if (shopee) return 'shopee';
  const captionEnd = headerIndex < 0 ? 2 : Math.min(headerIndex, 12);
  const caption = lines.slice(0, captionEnd).map((l) => l.items.map((i) => i.raw).join(' ')).join('\n');
  const branded = identifyPlatform(caption);
  if (branded) return branded;
  if (headerIndex < 0) return '';
  const headings = marketHeader(lines[headerIndex])!.fields.map((f) => f.heading);
  if (headings.includes('tiktoksku')) return 'tiktok';
  if (headings.includes('lazadasku') || (/^checklist printed on\b/im.test(caption) && ['sku', 'image', 'product', 'ordernumber', 'quantity'].every((h) => headings.includes(h)))) return 'lazada';
  return '';
}

function marketCells(line: Line, fields: Field[], tolerance = 15): Cells {
  const values: Item[][] = fields.map(() => []);
  const edges = fields.map((f, i) => (i === 0 ? -Infinity : Math.max(fields[i - 1].x + 2, f.x - Math.min(tolerance, Math.max(3, (f.x - fields[i - 1].end) / 2)))));
  for (const item of line.items) values[lastIdx(edges, (x) => item.x >= x)].push(item);
  const cells: Cells = {};
  for (const [index, parts] of values.entries()) {
    const label = fields[index].field;
    if (!label || label === 'ignored' || !parts.length || cells[label]) continue;
    cells[label] = clean(parts.map((item, i) => {
      if (!i) return item.raw;
      const p = parts[i - 1];
      return (item.x - (p.x + p.width) < 1.2 ? '' : ' ') + item.raw;
    }).join(''));
  }
  return cells;
}

const ORDER_PATTERN = '[A-Za-z0-9][A-Za-z0-9-]{5,}';
const ORDER_LABEL = /(?:\border\s*(?:id|number|no\.?|#)|หมายเลข(?:คำ)?สั่งซื้อ|เลข(?:ที่)?(?:คำสั่งซื้อ|ออเดอร์)|รหัสคำสั่งซื้อ)\s*[:：#]?\s*([A-Z0-9][A-Z0-9-]{5,})(?![A-Z0-9-])/i;
const TOTAL_LABEL = /^(?:grand\s+total|total(?:\s+(?:items?|quantity|qty|units?|pieces?))?|ยอดรวม|รวม(?:ทั้งหมด|จำนวน)?)(?:\s*[:：]?\s*\d+)?$/i;

interface Open { cells: Cells; y: number; qty: number; order: string; orderRequired: boolean }

function parseMarketplace(lines: Line[], prevTable?: Table) {
  let table = prevTable, order = '', startOrder = '', count = 0;
  let row: Open | undefined;
  const rows: RawRow[] = [], issues: string[] = [];
  const append = (a?: string, b?: string) => (a && b ? a + wordGap(a, b) + b : a || b || '');
  const finish = () => {
    if (!row) return;
    count++;
    const name = clean(row.cells.name || '');
    if (!name || !row.qty || (row.orderRequired && !row.order)) issues.push(`แถวสินค้า ${count} อ่านชื่อ จำนวน หรือเลขออเดอร์ได้ไม่ครบ`);
    else rows.push({ name, sku: clean(row.cells.sellerSku || row.cells.sku || '').replace(dash, ''), variation: clean(row.cells.variant || ''), qty: row.qty, order: row.order || undefined, parcel: row.cells.parcel || '1' });
    row = undefined;
  };
  for (const line of lines) {
    const text = clean(line.items.map((i) => i.raw).join(' '));
    const next = marketHeader(line);
    if (next) { finish(); table = next; order = startOrder; continue; }
    const mo = text.match(ORDER_LABEL)?.[1];
    if (mo && /\d/.test(mo)) { finish(); startOrder = order = mo; continue; }
    if (!table || /^(?:page\s*\d+|หน้าที่?\s*\d+)\b/i.test(text)) continue;
    const cells = marketCells(line, table.fields);
    const orderRequired = table.fields.some((c) => c.field === 'order') || Boolean(startOrder);
    const orderCell = cells.order?.match(new RegExp('^#?(' + ORDER_PATTERN + ')$'))?.[1];
    const qty = Number((cells.qty || '').match(/^(?:[x×]\s*)?([0-9][0-9,]*)(?:\s*(?:ชิ้น|pcs?\.?|units?))?$/i)?.[1]?.replace(/,/g, '') || 0);
    if (TOTAL_LABEL.test(cells.name || '') || TOTAL_LABEL.test(text)) { finish(); continue; }
    if (Number.isSafeInteger(qty) && qty > 0) {
      finish();
      if (orderCell) order = orderCell;
      row = { cells, y: line.y, qty, order, orderRequired };
    } else {
      const sku = cells.sellerSku || cells.sku || '';
      const hasCode = /^[A-Z0-9]+(?:[._/-][A-Z0-9]+)*$/i.test(sku) && (/\d/.test(sku) || Boolean(cells.sellerSku));
      const hasQtyMark = /^(?:[x×]?\s*[-+]?\d[\d.,]*|[-–—]|n\/?a)$/i.test(cells.qty || '');
      const continues = row && row.y - line.y <= 22 && !orderCell && !hasCode && !hasQtyMark && cells.name;
      if (continues && row) { row.cells.name = append(row.cells.name, cells.name); row.cells.variant = append(row.cells.variant, cells.variant); row.y = line.y; }
      else if (cells.name && (cells.qty || hasCode || orderCell)) { finish(); if (orderCell) order = orderCell; issues.push(`ข้ามรายการ “${cells.name}” เพราะอ่านจำนวนจาก PDF ไม่ได้`); }
      else if (orderCell) { finish(); order = orderCell; }
      else if (row && row.y - line.y <= 22) { row.cells.variant = append(row.cells.variant, cells.variant); row.cells.sellerSku ||= cells.sellerSku; row.cells.sku ||= cells.sku; row.y = line.y; }
    }
  }
  finish();
  if (!table) issues.push('ไม่พบหัวตารางชื่อสินค้าและจำนวน');
  else if (!count) issues.push('ไม่พบแถวสินค้าที่มีจำนวนในหน้านี้');
  return { rows, issues, table };
}

// ---------- TikTok "Picking List": numbered rows, several order numbers per product ----------
function tiktokHeader(line: Line): Table | undefined {
  const table = marketHeader(line);
  if (!table) return undefined;
  const expected = ['no', 'productname', 'sku', 'sellersku', 'qty', 'orderid'];
  const h = table.fields.map((f) => f.heading);
  return expected.every((x, i) => h.includes(x) && (i === 0 || h.indexOf(x) > h.indexOf(expected[i - 1]))) ? table : undefined;
}

function parseTikTok(lines: Line[], table: Table, headerIndex: number) {
  const rows: RawRow[] = [], issues: string[] = [];
  let block: Cells[] | undefined, seen = 0;
  const caption = lines.slice(0, Math.max(0, headerIndex)).flatMap((l) => l.items.map((i) => i.raw)).join(' ');
  const expected: Record<string, number> = {};
  for (const m of caption.matchAll(/\b(order|product|item)\s+quantity\s*[:：]\s*([\d,]+)/gi)) expected[m[1].toLowerCase()] = Number(m[2].replace(/,/g, ''));
  const join = (b: Cells[], k: string) => clean(b.map((c) => c[k]).filter(Boolean).reduce((v, n) => (v ? v + wordGap(v, n) + n : n), ''));
  const finish = () => {
    if (!block) return;
    const name = join(block, 'name');
    const sku = clean(block.map((c) => c.sellerSku).filter(Boolean).join('')).replace(dash, '');
    const variant = join(block, 'sku');
    const variation = /^(?:ค่าเริ่มต้น|default(?: title)?)$/i.test(variant) ? '' : variant;
    const qs = block.map((c) => c.qty).filter(Boolean);
    const qty = qs.length === 1 && /^\d[\d,]*$/.test(qs[0]) ? Number(qs[0].replace(/,/g, '')) : 0;
    const ids = [...new Set(block.flatMap((c) => (c.order || '').split(/[\s,;]+/).filter(Boolean)))];
    if (!name || !Number.isSafeInteger(qty) || qty < 1 || !ids.length || ids.some((id) => !/^\d{10,25}$/.test(id)) || qty < ids.length) issues.push(`ข้ามแถว ${block[0].number} เพราะอ่านชื่อ จำนวน หรือเลขออเดอร์ของ TikTok ได้ไม่ครบ`);
    else if (ids.length === 1) rows.push({ name, sku, variation, qty, order: ids[0], parcel: '1' });
    else if (qty === ids.length) rows.push(...ids.map((order) => ({ name, sku, variation, qty: 1, order, parcel: '1' })));
    else rows.push({ name, sku, variation, qty, orderIds: ids.sort(), parcel: '1' });
    block = undefined;
  };
  for (const line of lines.slice(headerIndex + 1)) {
    const text = clean(line.items.map((i) => i.raw).join(' '));
    if (/^(?:tik\s*tok(?:\s+shop)?|page\s+\d+(?:\s*\/\s*\d+)?)$/i.test(text)) { finish(); continue; }
    const cells = marketCells(line, table.fields, 3);
    if (/^\d+$/.test(cells.number || '')) { finish(); block = [cells]; seen++; }
    else if (block && !cells.number) block.push(cells);
  }
  finish();
  if (!seen) issues.push('ไม่พบแถวที่มีเลขลำดับสินค้าใน TikTok Picking List');
  return { rows, issues, expected, seen };
}

const refsOf = (r: RawRow) => r.orderIds ?? (r.order ? [r.order] : []);

export async function parsePickPdf(file: File): Promise<ParseResult> {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const notices: string[] = [];
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, useSystemFonts: false });
  try {
    const doc = await task.promise;
    let header: ShopeeHeader | undefined, market: Table | undefined, tiktok: Table | undefined;
    const platforms = new Set<Platform>();
    const rows: (RawRow & { platform: Platform | '' })[] = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const items = (await page.getTextContent({ disableNormalization: true })).items as Parameters<typeof pageLines>[0];
      const lines = pageLines(items);
      const shopee = detectHeader(lines);
      const hIdx = shopee ? -1 : lines.findIndex((l) => marketHeader(l));
      const numbered = hIdx < 0 ? undefined : tiktokHeader(lines[hIdx]);
      const isTikTok = Boolean(numbered || (tiktok && hIdx < 0 && !shopee));
      const pagePlatform = isTikTok ? 'tiktok' : detectPagePlatform(lines, Boolean(shopee), hIdx);
      const isShopee = pagePlatform === 'shopee' || (!pagePlatform && Boolean(header) && hIdx < 0);
      let res: { rows: RawRow[]; issues: string[] };
      if (!lines.length) res = { rows: [], issues: ['PDF หน้านี้ไม่มีข้อความให้ดึง อาจเป็นภาพสแกนหรือรูปถ่าย'] };
      else if (isShopee) { const r = parseShopee(items, header); header = r.header ?? header; res = r; }
      else if (isTikTok) {
        tiktok = numbered ?? tiktok;
        const r = parseTikTok(lines, tiktok!, hIdx);
        if (doc.numPages === 1) {
          const read: Record<string, number> = { order: new Set(r.rows.flatMap(refsOf)).size, product: r.seen, item: r.rows.reduce((s, x) => s + x.qty, 0) };
          const label: Record<string, string> = { order: 'ออเดอร์', product: 'แถวสินค้า', item: 'ชิ้น' };
          for (const [k, v] of Object.entries(r.expected)) if (read[k] !== v) r.issues.push(`ยอด${label[k]}ที่อ่านได้ ${read[k]} จาก ${v} ตามหัวเอกสาร กรุณาเทียบกับ PDF`);
        }
        res = r;
      } else { const r = parseMarketplace(lines, market); market = r.table ?? market; res = r; }
      const platform = (isShopee ? 'shopee' : pagePlatform) as Platform | '';
      if (platform) platforms.add(platform);
      rows.push(...res.rows.map((r) => ({ ...r, platform })));
      notices.push(...res.issues.map((i) => `${file.name} · หน้า ${p} · ${i}`));
      page.cleanup();
    }
    const fallback: Platform = platforms.size === 1 ? [...platforms][0] : 'unknown';
    if (rows.length && rows.some((r) => !r.platform && fallback === 'unknown')) notices.push(`${file.name} · อ่านตารางได้ แต่ในเอกสารไม่ระบุช่องทาง`);
    return { lines: rows.map((r) => ({ ...r, platform: r.platform || fallback, file: file.name })), notices };
  } catch (e) {
    const name = (e as { name?: string })?.name;
    return { lines: [], notices: [`${file.name} · ${name === 'PasswordException' ? 'PDF มีรหัสผ่าน' : 'อ่าน PDF ไม่สำเร็จ'}`] };
  } finally { await task.destroy().catch(() => {}); }
}
