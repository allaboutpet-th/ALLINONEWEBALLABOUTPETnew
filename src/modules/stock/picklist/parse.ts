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
  /** Cut out of the PDF page: the product photo, and the product name as a picture (Thai text in PDFs can come out garbled). */
  photo?: string; nameImg?: { url: string; width: number };
}
export interface ParseResult { lines: PickLine[]; notices: string[] }

interface Item { x: number; y: number; raw: string; width: number; height: number }
interface Line { y: number; items: Item[] }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Cells = Record<string, any>;
type Bounds = [number, number, number, number];
interface Anchor { left: number; right: number; top: number; next?: number }
interface Field { field: string | undefined; heading: string; x: number; end: number }
interface Table { fields: Field[] }
interface RawRow {
  name: string; sku: string; variation: string; qty: number; order?: string; orderIds?: string[]; parcel: string;
  nameBounds?: Bounds; pictureAnchor?: Anchor; pictureBounds?: Bounds; photo?: string; nameImg?: { url: string; width: number };
}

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


// ---------- cutting pictures out of the PDF page ----------
function nameLineBounds(items: Item[], left: number, right: number): Bounds | undefined {
  if (!items.length) return undefined;
  return [Math.max(left - 1, Math.min(...items.map((i) => i.x)) - 2), Math.min(...items.map((i) => i.y - i.height * 0.42)),
    Math.min(right, Math.max(...items.map((i) => i.x + i.width)) + 3), Math.max(...items.map((i) => i.y + i.height * 1.16))];
}
function combineBounds(a?: Bounds, b?: Bounds): Bounds | undefined {
  if (!a || !b) return a || b;
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
}
function imageColumn(table?: Table): [number, number] | undefined {
  const image = table?.fields.find((f) => /^(?:image|picture|photo|productimage|itemimage|รูป(?:ภาพ)?(?:สินค้า)?)$/.test(f.heading));
  if (!image || !table) return undefined;
  const next = table.fields.find((f) => f.x > image.x);
  return next ? [image.x - 1, next.x - 3] : undefined;
}
function pictureAnchor(line: Line, column?: [number, number]): Anchor | undefined {
  if (!column || column[1] - column[0] < 12) return undefined;
  const height = Math.max(7, ...line.items.map((i) => i.height));
  return { left: column[0], right: column[1], top: line.y + height * 1.55 };
}
function assignPictureBounds(rows: RawRow[], anchors: (Anchor | undefined)[]) {
  const groups = new Map<string, Anchor[]>();
  for (const a of anchors) { if (!a) continue; const k = `${a.left},${a.right}`; groups.set(k, [...(groups.get(k) ?? []), a]); }
  for (const g of groups.values()) { g.sort((a, b) => b.top - a.top); g.forEach((a, i) => { a.next = g[i + 1]?.top; }); }
  for (const r of rows) {
    const a = r.pictureAnchor;
    if (!a) continue;
    const lower = a.next ?? Math.min(a.top - (a.right - a.left) * 1.55, r.nameBounds?.[1] ?? a.top);
    r.pictureBounds = [a.left, lower + 1, a.right, a.top - 1];
  }
}

/** Crop to the photo itself: the largest block of non-white pixels (drops table lines and the white margin). */
function trimPhoto(clip: HTMLCanvasElement): string | undefined {
  const w = clip.width, h = clip.height;
  const px = clip.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h).data;
  const bands: { left: number; right: number; top: number; bottom: number; content: number }[] = [];
  const gap = Math.max(7, Math.ceil(w * 0.09));
  const lv = (x: number, y: number) => { const i = (y * w + x) * 4; return Math.min(px[i], px[i + 1], px[i + 2]); };
  // table borders: thin columns inked almost top to bottom
  const vline = new Uint8Array(w);
  for (let x = 0; x < w; x++) { let n = 0; for (let y = 0; y < h; y++) if (lv(x, y) < 229) n++; vline[x] = n > h * 0.84 ? 1 : 0; }
  for (let x = 0; x < w; x++) if (vline[x] && !(vline[x - 1] && vline[x - 2] && vline[x - 3])) vline[x] = 2; // keep wide dark areas (part of a photo)
  for (let y = 0; y < h; y++) {
    let from = w, to = -1, ink = 0, light = 255, dark = 0;
    for (let x = 0; x < w; x++) {
      if (vline[x] === 2 && (x < w * 0.12 || x > w * 0.88)) continue;
      const i = (y * w + x) * 4, lv = Math.min(px[i], px[i + 1], px[i + 2]);
      light = Math.min(light, lv); dark = Math.max(dark, lv);
      if (lv >= 229) continue;
      from = Math.min(from, x); to = x; ink++;
    }
    if (ink < 3 || (ink > w * 0.84 && dark - light < 23)) continue;
    const prev = bands[bands.length - 1];
    if (prev && y - prev.bottom <= gap) { prev.left = Math.min(prev.left, from); prev.right = Math.max(prev.right, to); prev.bottom = y; prev.content += ink; }
    else bands.push({ left: from, right: to, top: y, bottom: y, content: ink });
  }
  // a photo can have white gaps (banner, then the pack): join every sizeable block, not just the biggest
  const max = Math.max(0, ...bands.map((b) => b.content));
  const keep = bands.filter((b) => b.content >= max * 0.08);
  if (!keep.length) return undefined;
  const left = Math.min(...keep.map((b) => b.left)), right = Math.max(...keep.map((b) => b.right));
  const top = Math.min(...keep.map((b) => b.top)), bottom = Math.max(...keep.map((b) => b.bottom)), content = keep.reduce((t, b) => t + b.content, 0);
  if (right - left < 9 || bottom - top < 9 || content < Math.max(90, w * h * 0.009)) return undefined;
  const pad = 4, cut = document.createElement('canvas');
  cut.width = right - left + 1 + pad * 2; cut.height = bottom - top + 1 + pad * 2;
  const ctx = cut.getContext('2d')!;
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, cut.width, cut.height);
  ctx.drawImage(clip, left, top, right - left + 1, bottom - top + 1, pad, pad, right - left + 1, bottom - top + 1);
  const url = cut.toDataURL('image/jpeg', 0.85);
  cut.width = cut.height = 0;
  return url;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function capturePdfImages(page: any, rows: RawRow[]) {
  const thai = (r: RawRow) => r.nameBounds && /[ก-๎]/.test(r.name);
  const todo = rows.filter((r) => r.pictureBounds || thai(r));
  if (!todo.length) return;
  const viewport = page.getViewport({ scale: 2.4 });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext('2d')!;
  const clip = document.createElement('canvas');
  const cctx = clip.getContext('2d', { willReadFrequently: true })!;
  const seen = new Map<string, unknown>();
  const grab = (b: Bounds, photo: boolean) => {
    const key = (photo ? 'p:' : 'n:') + b.join(',');
    if (seen.has(key)) return seen.get(key);
    const [x1, y1, x2, y2] = viewport.convertToViewportRectangle(b) as number[];
    const x = Math.max(0, Math.floor(Math.min(x1, x2))), y = Math.max(0, Math.floor(Math.min(y1, y2)));
    const w = Math.min(canvas.width - x, Math.ceil(Math.abs(x2 - x1)) + 1), h = Math.min(canvas.height - y, Math.ceil(Math.abs(y2 - y1)) + 1);
    if (w < 4 || h < 4 || !Number.isFinite(w * h)) return undefined;
    clip.width = w; clip.height = h;
    cctx.drawImage(canvas, x, y, w, h, 0, 0, w, h);
    const out = photo ? trimPhoto(clip) : { url: clip.toDataURL('image/png'), width: Math.round(w * 0.685) };
    seen.set(key, out);
    return out;
  };
  try {
    await page.render({ canvasContext: ctx, viewport, background: '#ffffff' }).promise;
    for (const r of todo) {
      if (thai(r)) r.nameImg = grab(r.nameBounds!, false) as RawRow['nameImg'];
      if (r.pictureBounds && r.pictureBounds[1] < r.pictureBounds[3]) r.photo = grab(r.pictureBounds, true) as string | undefined;
    }
  } finally { canvas.width = canvas.height = clip.width = clip.height = 0; }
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

interface SCells extends Array<string> { nameBounds?: Bounds; anchor?: Anchor }
function splitColumns(line: Line, header: ShopeeHeader): SCells {
  const cols: Item[][] = Array.from({ length: 7 }, () => []);
  for (const item of line.items) {
    const col = lastIdx(header.anchors, (x) => item.x >= x - 3);
    if (col >= 0 && !(col === 1 && header.imageX != null && item.x >= header.imageX - 3)) cols[col].push(item);
  }
  const cells = cols.map((items) => clean(items.reduce((v, item, i) => {
    if (!i) return item.raw;
    const p = items[i - 1];
    return v + (item.x - (p.x + p.width) < 1.2 ? '' : ' ') + item.raw;
  }, ''))) as SCells;
  cells.nameBounds = nameLineBounds(cols[2], header.anchors[2], header.anchors[3]);
  if (/^\d+$/.test(cells[0]) && header.imageX != null) cells.anchor = pictureAnchor(line, [header.imageX - 1, header.anchors[2] - 3]);
  return cells;
}
const joinCol = (rows: string[][], c: number) => clean(rows.map((r) => r[c]).filter(Boolean).reduce((v, n) => (v ? v + wordGap(v, n) + n : n), ''));

function parseShopee(items: Parameters<typeof pageLines>[0], prev?: ShopeeHeader) {
  const lines = pageLines(items);
  const found = detectHeader(lines);
  const header = found ?? prev;
  if (!header) return { rows: [] as RawRow[], issues: ['ไม่พบหัวตาราง Shopee Picklist'], header: undefined };
  const body = lines.slice(found ? (found.index ?? -1) + 1 : 0).map((l) => splitColumns(l, header));
  const blocks: SCells[][] = [];
  const issues: string[] = [];
  for (const cells of body) {
    if (/^\d+$/.test(cells[0])) blocks.push([cells]);
    else if (blocks.length && cells.slice(2).some(Boolean)) blocks[blocks.length - 1].push(cells);
  }
  const rows: RawRow[] = [];
  for (const block of blocks) {
    const first = block[0];
    const name = joinCol(block, 2);
    // A tight column gap can leave the quantity glued to the end of the option text ("RENAL WITH FISH 1"): move it back to the qty column
    for (const l of block) {
      const m = !l[5] && l[3] ? l[4].match(/^(.*\S)\s+(\d{1,3})$/) : null;
      if (m) { l[4] = m[1]; l[5] = m[2]; }
    }
    const isQty = (l: SCells) => /^[\d,]+$/.test(l[5]) && Number(l[5].replace(/,/g, '')) > 0;
    // One PDF row can hold several sold options (e.g. a basket "RENAL LOAF ×3 + RENAL WITH FISH ×1"): each has its own SKU / option / qty line.
    const starts = block.map((l, i) => (isQty(l) ? i : -1)).filter((i) => i >= 0);
    const groups = starts.length > 1 ? starts.map((st, k) => block.slice(st, starts[k + 1] ?? block.length)) : [block];
    const subs = groups.map((g) => {
      const sku = codeText(g.map((l) => l[3]).join(''));
      const qt = (g.find(isQty)?.[5] ?? first[5]).replace(/,/g, '');
      return { sku: dash.test(sku) ? '' : sku, variation: joinCol(g, 4), qty: /^\d+$/.test(qt) ? Number(qt) : 0 };
    });
    const ordersText = block.map((l) => l[6]).join(' ');
    const ids = [...new Set((ordersText.match(/[A-Za-z0-9-]{6,}/g) ?? []).filter((x) => /\d/.test(x) && !/^package/i.test(x)))];
    const parcel = ordersText.match(/\bpackage\s*(\d+)\b/i)?.[1] || '1';
    const total = subs.reduce((n, x) => n + x.qty, 0);
    const first_order = codeText(first[6].replace(/\s+package\s+\d+.*$/i, ''));
    if (!name || !ids.length || !/^[a-z0-9-]{6,}$/i.test(first_order || ids[0]) || subs.some((x) => !Number.isSafeInteger(x.qty) || x.qty < 1)) { issues.push(`แถว ${first[0]} อ่านชื่อสินค้า จำนวน หรือเลขออเดอร์ได้ไม่ครบ`); continue; }
    const base = { name, parcel, nameBounds: block.map((c) => c.nameBounds).reduce(combineBounds, undefined), pictureAnchor: first.anchor };
    if (ids.length === total) {
      // one order id per piece: every piece is its own order line, so packing by order is exact
      let at = 0;
      for (const sub of subs) for (let i = 0; i < sub.qty; i++) rows.push({ ...base, sku: sub.sku, variation: sub.variation, qty: 1, order: ids[at++], parcel });
    } else {
      if (subs.length > 1) issues.push(`แถว ${first[0]} มี ${subs.length} ตัวเลือก แต่เลขออเดอร์ ${ids.length} ไม่เท่าจำนวนชิ้น ${total} กรุณาเทียบกับ PDF`);
      // order ids do not add up to the pieces: keep all of them as a total over several orders (checked by hand against the PDF) instead of pretending the first order has everything
      for (const sub of subs) rows.push(ids.length > 1 ? { ...base, sku: sub.sku, variation: sub.variation, qty: sub.qty, orderIds: ids, parcel } : { ...base, sku: sub.sku, variation: sub.variation, qty: sub.qty, order: ids[0], parcel });
    }
  }
  if (!blocks.length) issues.push('ไม่พบแถวสินค้าในหน้านี้');
  assignPictureBounds(rows, blocks.map((b) => b[0].anchor));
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
    if (label === 'name') cells.nameBounds = nameLineBounds(parts, fields[index].x, fields[index + 1]?.x ?? Infinity);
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

interface Open { cells: Cells; y: number; qty: number; order: string; orderRequired: boolean; anchor?: Anchor }

function parseMarketplace(lines: Line[], prevTable?: Table) {
  let table = prevTable, order = '', startOrder = '', count = 0;
  let row: Open | undefined;
  const rows: RawRow[] = [], issues: string[] = [], anchors: (Anchor | undefined)[] = [];
  const append = (a?: string, b?: string) => (a && b ? a + wordGap(a, b) + b : a || b || '');
  const finish = () => {
    if (!row) return;
    count++;
    const name = clean(row.cells.name || '');
    if (!name || !row.qty || (row.orderRequired && !row.order)) issues.push(`แถวสินค้า ${count} อ่านชื่อ จำนวน หรือเลขออเดอร์ได้ไม่ครบ`);
    else rows.push({ name, sku: clean(row.cells.sellerSku || row.cells.sku || '').replace(dash, ''), variation: clean(row.cells.variant || ''), qty: row.qty, order: row.order || undefined, parcel: row.cells.parcel || '1', nameBounds: row.cells.nameBounds, pictureAnchor: row.anchor });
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
      const anchor = pictureAnchor(line, imageColumn(table)); anchors.push(anchor);
      row = { cells, y: line.y, qty, order, orderRequired, anchor };
    } else {
      const sku = cells.sellerSku || cells.sku || '';
      const hasCode = /^[A-Z0-9]+(?:[._/-][A-Z0-9]+)*$/i.test(sku) && (/\d/.test(sku) || Boolean(cells.sellerSku));
      const hasQtyMark = /^(?:[x×]?\s*[-+]?\d[\d.,]*|[-–—]|n\/?a)$/i.test(cells.qty || '');
      const continues = row && row.y - line.y <= 22 && !orderCell && !hasCode && !hasQtyMark && cells.name;
      if (continues && row) { row.cells.name = append(row.cells.name, cells.name); row.cells.nameBounds = combineBounds(row.cells.nameBounds, cells.nameBounds); row.cells.variant = append(row.cells.variant, cells.variant); row.y = line.y; }
      else if (cells.name && (cells.qty || hasCode || orderCell)) { finish(); if (orderCell) order = orderCell; anchors.push(pictureAnchor(line, imageColumn(table))); issues.push(`ข้ามรายการ “${cells.name}” เพราะอ่านจำนวนจาก PDF ไม่ได้`); }
      else if (orderCell) { finish(); order = orderCell; }
      else if (row && row.y - line.y <= 22) { row.cells.variant = append(row.cells.variant, cells.variant); row.cells.sellerSku ||= cells.sellerSku; row.cells.sku ||= cells.sku; row.y = line.y; }
    }
  }
  finish();
  if (!table) issues.push('ไม่พบหัวตารางชื่อสินค้าและจำนวน');
  else if (!count) issues.push('ไม่พบแถวสินค้าที่มีจำนวนในหน้านี้');
  assignPictureBounds(rows, anchors);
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

const LONG_ID = [18, 19, 17, 20, 16];
/**
 * Order numbers out of the text of one product, whatever way the PDF breaks it up: one per line, several on a line, split by commas,
 * or one number cut in two by the edge of its column. `lines` = the order text of each line, top to bottom. Empty = could not be read with certainty.
 */
export function readOrderIds(lines: string[]): string[] {
  const uniq = (a: string[]) => [...new Set(a)];
  const tokens = lines.flatMap((l) => l.split(/\D+/)).filter(Boolean);
  if (!tokens.length) return [];
  if (tokens.every((t) => t.length >= 16 && t.length <= 20 && t.length === tokens[0].length)) return uniq(tokens);
  // Glue the lines together: only a separator such as a comma surely ends a number, a new line does not.
  const parts = lines.join('').replace(/\s+/g, '').split(/\D+/).filter(Boolean);
  for (const n of LONG_ID) if (parts.every((t) => t.length % n === 0)) return uniq(parts.flatMap((t) => t.match(new RegExp(`\\d{${n}}`, 'g'))!));
  return tokens.every((t) => t.length >= 10 && t.length <= 25) ? uniq(tokens) : [];
}

/** Quantity and order numbers of one product, from the text of its quantity and order columns (long order text can spill over into the quantity column). */
export function readQtyOrders(lines: { qty: string; order: string }[]): { qty: number; ids: string[]; per?: Map<string, number> } {
  const nums: { n: number; line: number }[] = [], orders: string[] = [], marked = new Map<string, number>();
  lines.forEach((l, line) => {
    const m = l.qty.match(/^\s*(?:[x×]\s*)?(\d{1,3}(?:,\d{3})+|\d{1,4})(?!\d)(?:\s*(?:ชิ้น|pcs?\.?|units?))?/i);
    if (m) nums.push({ n: Number(m[1].replace(/,/g, '')), line });
    const text = `${m ? l.qty.slice(m[0].length) : l.qty} ${l.order}`;
    // "5831234… x2" / "5831234… (2)": quantity written next to its order
    orders.push(text.replace(/(\d{16,20})\s*(?:[x×*]\s*(\d{1,3})(?!\d)|\(\s*[x×]?\s*(\d{1,3})\s*\))/gi, (_all, id: string, q1?: string, q2?: string) => { marked.set(id, Number(q1 ?? q2)); return `${id},`; }));
  });
  const ids = readOrderIds(orders);
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
  const all = nums.map((x) => x.n);
  if (ids.length && marked.size === ids.length && ids.every((id) => marked.has(id))) {
    const total = sum([...marked.values()]);
    if (!all.length || (all.length === 1 && all[0] === total)) return { qty: total, ids, per: marked };
  }
  if (all.length === 1) return { qty: all[0], ids };
  // First number = total, the rest = one per order
  if (all.length === ids.length + 1 && all[0] === sum(all.slice(1))) return { qty: all[0], ids, per: new Map(ids.map((id, i) => [id, all[i + 1]])) };
  // One quantity per order of the same option, each on the line where its order starts
  if (all.length > 1 && all.length === ids.length && nums.every((x, i) => ids[i].startsWith((orders[x.line].match(/\d+/)?.[0] ?? '-').slice(0, ids[i].length)))) return { qty: sum(all), ids, per: new Map(ids.map((id, i) => [id, all[i]])) };
  return { qty: 0, ids };
}

interface TikTokPage { rows: RawRow[]; issues: string[]; anchors: (Anchor | undefined)[]; seen: number; bad: number }

function readTikTok(lines: Line[], table: Table, headerIndex: number, next: Line[], split: 'top' | 'middle'): TikTokPage {
  const rows: RawRow[] = [], issues: string[] = [], anchors: (Anchor | undefined)[] = [];
  const numCol = table.fields.find((f) => f.heading === 'no'), nameCol = table.fields.find((f) => f.field === 'name');
  const column = imageColumn(table) || (numCol && nameCol ? ([numCol.end + 7, nameCol.x - 3] as [number, number]) : undefined);
  const furniture = /^(?:tik\s*tok(?:\s+shop)?|(?:page\s+)?\d+\s*\/\s*\d+|page\s+\d+)$/i;
  const read = (ls: Line[]) => ls.filter((l) => !furniture.test(clean(l.items.map((i) => i.raw).join(' ')))).map((line) => ({ line, cells: marketCells(line, table.fields, 3) }));
  const starts = (c: Cells) => /^\d{1,4}$/.test(c.number || '');
  const body = read(lines.slice(headerIndex + 1));
  const heads = body.filter((x) => starts(x.cells));
  const blocks: (typeof body)[] = heads.map(() => []);
  for (const x of body) {
    // 'top': a product runs from its number down. 'middle': the number sits half-way down the row, so a line belongs to the nearest number.
    const at = split === 'top' ? lastIdx(heads.map((h) => h.line.y), (y) => x.line.y <= y)
      : heads.reduce((best, h, i) => (Math.abs(h.line.y - x.line.y) < Math.abs(heads[best].line.y - x.line.y) ? i : best), 0);
    if (at >= 0 && blocks[at]) blocks[at].push(x);
  }
  // The last product can go on at the top of the next page.
  if (split === 'top' && blocks.length) for (const x of read(next)) { if (starts(x.cells)) break; blocks[blocks.length - 1].push({ line: x.line, cells: { ...x.cells, nameBounds: undefined } }); }
  let bad = 0;
  blocks.forEach((b, i) => {
    const joined = (list: Cells[], k: string) => clean(list.map((c) => c[k]).filter(Boolean).reduce((v, n) => (v ? v + wordGap(v, n) + n : n), ''));
    const all = b.map((x) => x.cells), name = joined(all, 'name'), no = heads[i].cells.number;
    const nameBounds = all.map((c) => c.nameBounds as Bounds | undefined).reduce(combineBounds, undefined);
    const anchor = pictureAnchor(heads[i].line, column); anchors.push(anchor);
    // One product can hold several options (flavour, size), each with its own SKU, quantity and orders: a line with a SKU and a quantity starts the next option.
    const opens = (c: Cells) => /^\s*(?:[x×]\s*)?\d{1,4}(?!\d)/i.test(c.qty || '') && Boolean(c.sku || c.sellerSku);
    const options: Cells[][] = [[]];
    b.forEach((x, k) => {
      const after = b[k + 1];
      // Text of the option printed a hair above its own quantity line belongs to that option.
      const early = !x.cells.qty && Boolean(x.cells.sku || x.cells.sellerSku) && after && opens(after.cells) && x.line.y - after.line.y < 5;
      const current = options[options.length - 1];
      if ((opens(x.cells) || early) && current.some((c) => c.qty)) options.push([x.cells]); else current.push(x.cells);
    });
    for (const cells of options) {
      const sku = clean(cells.map((c) => c.sellerSku).filter(Boolean).join('')).replace(dash, '');
      const variant = joined(cells, 'sku');
      const variation = /^(?:ค่าเริ่มต้น|default(?: title)?)$/i.test(variant) ? '' : variant;
      const { qty, ids, per } = readQtyOrders(cells.map((c) => ({ qty: c.qty || '', order: c.order || '' })));
      const base = { name, sku, variation, parcel: '1', nameBounds, pictureAnchor: anchor };
      const what = `${no} “${[(name || sku).slice(0, 60), variation].filter(Boolean).join(' · ')}”`;
      const saw = `(ช่องจำนวน “${joined(cells, 'qty') || 'ว่าง'}” ช่องออเดอร์ “${cells.map((c) => c.order).filter(Boolean).join(' | ').slice(0, 160) || 'ว่าง'}”)`;
      if (!name && !sku) { bad++; issues.push(`ข้ามแถว ${no} เพราะอ่านชื่อสินค้าไม่ได้ ${saw}`); }
      else if (!qty) { bad++; issues.push(`ข้ามแถว ${what} เพราะอ่านจำนวนไม่ได้ ${saw}`); }
      else if (!ids.length || qty < ids.length) {
        // The quantity is known, so it is still picked; only the packing check per order is missing.
        bad++; rows.push({ ...base, qty }); issues.push(`แถว ${what} อ่านเลขออเดอร์ได้ไม่ครบ ใส่ในใบหยิบแล้ว ${qty} ชิ้น แต่ต้องตรวจแพ็กเอง ${saw}`);
      } else if (per) rows.push(...ids.map((order) => ({ ...base, qty: per.get(order)!, order })));
      else if (ids.length === 1) rows.push({ ...base, qty, order: ids[0] });
      else if (qty === ids.length) rows.push(...ids.map((order) => ({ ...base, qty: 1, order })));
      else rows.push({ ...base, qty, orderIds: [...ids].sort() });
    }
  });
  return { rows, issues, anchors, seen: blocks.length, bad };
}

/** What the heading of the document says it holds, e.g. "Order quantity: 6 Product quantity: 5 Item quantity: 19". */
function tiktokTotals(lines: Line[], headerIndex: number): Record<string, number> {
  const caption = lines.slice(0, Math.max(0, headerIndex)).flatMap((l) => l.items.map((i) => i.raw)).join(' ');
  const out: Record<string, number> = {};
  for (const m of caption.matchAll(/\b(order|product|item)\s+quantity\s*[:：]\s*([\d,]+)/gi)) out[m[1].toLowerCase()] = Number(m[2].replace(/,/g, ''));
  return out;
}
const tiktokRead = (rows: RawRow[], seen: number): Record<string, number> => ({ order: new Set(rows.flatMap(refsOf)).size, product: seen, item: rows.reduce((s, x) => s + x.qty, 0) });

function parseTikTok(lines: Line[], table: Table, headerIndex: number, next: Line[], totals?: Record<string, number>) {
  const top = readTikTok(lines, table, headerIndex, next, 'top');
  let best = top;
  const off = (r: TikTokPage) => { const read = tiktokRead(r.rows, r.seen); return Object.entries(totals ?? {}).filter(([k, v]) => read[k] !== v).length; };
  if (top.bad || off(top)) {
    const mid = readTikTok(lines, table, headerIndex, [], 'middle');
    if (mid.bad <= top.bad && off(mid) <= off(top) && mid.bad + off(mid) < top.bad + off(top)) best = mid;
  }
  if (!best.seen) best.issues.push('ไม่พบแถวที่มีเลขลำดับสินค้าใน TikTok Picking List');
  assignPictureBounds(best.rows, best.anchors);
  return best;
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
    let totals: Record<string, number> = {}, seen = 0;
    const tiktokRows: RawRow[] = [];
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
        const found = tiktokTotals(lines, hIdx);
        if (!Object.keys(totals).length) totals = found;
        let next: Line[] = [];
        if (p < doc.numPages) {
          const after = await doc.getPage(p + 1);
          const ls = pageLines((await after.getTextContent({ disableNormalization: true })).items as Parameters<typeof pageLines>[0]);
          const h = ls.findIndex((l) => tiktokHeader(l));
          // A new heading with its own totals = another document in the same file
          if (!(h >= 0 && Object.keys(tiktokTotals(ls, h)).length)) next = ls.slice(h + 1);
        }
        const r = parseTikTok(lines, tiktok!, hIdx, next, doc.numPages === 1 ? totals : undefined);
        seen += r.seen; tiktokRows.push(...r.rows);
        res = r;
      } else { const r = parseMarketplace(lines, market); market = r.table ?? market; res = r; }
      try { await capturePdfImages(page, res.rows); } catch { res.issues.push('ตัดรูปจากหน้านี้ไม่สำเร็จ ใช้ข้อความแทน'); }
      const platform = (isShopee ? 'shopee' : pagePlatform) as Platform | '';
      if (platform) platforms.add(platform);
      rows.push(...res.rows.map((r) => ({ ...r, platform })));
      notices.push(...res.issues.map((i) => `${file.name} · หน้า ${p} · ${i}`));
      page.cleanup();
    }
    if (tiktokRows.length || seen) {
      const read = tiktokRead(tiktokRows, seen), label: Record<string, string> = { order: 'ออเดอร์', product: 'แถวสินค้า', item: 'ชิ้น' };
      for (const [k, v] of Object.entries(totals)) if (read[k] !== v) notices.push(`${file.name} · ยอด${label[k]}ที่อ่านได้ ${read[k]} จาก ${v} ตามหัวเอกสาร กรุณาเทียบกับ PDF`);
    }
    const fallback: Platform = platforms.size === 1 ? [...platforms][0] : 'unknown';
    if (rows.length && rows.some((r) => !r.platform && fallback === 'unknown')) notices.push(`${file.name} · อ่านตารางได้ แต่ในเอกสารไม่ระบุช่องทาง`);
    return { lines: rows.map(({ nameBounds: _n, pictureAnchor: _a, pictureBounds: _b, ...r }) => ({ ...r, platform: r.platform || fallback, file: file.name })), notices };
  } catch (e) {
    const name = (e as { name?: string })?.name;
    return { lines: [], notices: [`${file.name} · ${name === 'PasswordException' ? 'PDF มีรหัสผ่าน' : 'อ่าน PDF ไม่สำเร็จ'}`] };
  } finally { await task.destroy().catch(() => {}); }
}

/** Plain-text picture of how a PDF's text is laid out (page, line height, x position, text), to see why a file reads wrong. No pictures. */
export async function dumpPdf(file: File): Promise<string> {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, useSystemFonts: false });
  const out: string[] = [`ไฟล์: ${file.name}`];
  try {
    const doc = await task.promise;
    out.push(`จำนวนหน้า: ${doc.numPages}`);
    for (let p = 1; p <= Math.min(doc.numPages, 4); p++) {
      const page = await doc.getPage(p);
      const lines = pageLines((await page.getTextContent({ disableNormalization: true })).items as Parameters<typeof pageLines>[0]);
      out.push(`\n=== หน้า ${p} (${lines.length} บรรทัด) ===`);
      for (const l of lines) out.push(`y=${l.y.toFixed(0)} | ` + l.items.map((i) => `[x${i.x.toFixed(0)}] ${clean(i.raw)}`).join('  '));
      page.cleanup();
    }
  } catch (e) { out.push(`อ่านไม่ได้: ${e instanceof Error ? e.message : ''}`); } finally { await task.destroy().catch(() => {}); }
  return out.join('\n');
}
