import { PLATFORM_LABEL } from './parse';
import { metaGet, type OrderLog, type PackOrder, type PickProduct, type Short, type Who } from './model';
import type { Round } from './model';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));
const fmt = (iso?: string | null) => (iso ? new Date(iso).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

// compact so a long round fits on few pages: small pictures, tight rows
const CSS = `@page{margin:8mm}body{font-family:"Noto Sans Thai","Leelawadee UI",Tahoma,sans-serif;margin:0;color:#111}
h1{font-size:15px;margin:0}.meta{margin:1px 0 5px;color:#555;font-size:10px}
.sign{display:flex;gap:16px;margin:0 0 6px;font-size:10px}.sign span{flex:1;border-bottom:1px solid #333;padding-bottom:2px;min-height:14px}
table{width:100%;border-collapse:collapse}th{background:#eef2f0;text-align:left;font-size:9px;padding:2px 4px;border-bottom:1.5px solid #333}
td{padding:2px 4px;border-bottom:1px solid #ccc;vertical-align:middle}tr{page-break-inside:avoid}
.c{text-align:center;width:18px;color:#666;font-size:10px}.box{display:inline-block;width:13px;height:13px;border:1.5px solid #333;border-radius:3px}
.img{width:38px}.img img{width:34px;height:34px;object-fit:contain;display:block}.nimg{display:block;max-height:30px;width:auto!important;max-width:100%}.var{display:inline-block;background:#fde047;border:1.5px solid #ca8a04;border-radius:4px;padding:0 5px;margin-top:1px;font-size:11px;font-weight:900;line-height:1.3}.nm{font-size:11px;font-weight:700;line-height:1.25}.sub{font-size:9px;color:#666}
.sku{font-family:ui-monospace,Consolas,monospace;font-size:11px;font-weight:800;white-space:nowrap}.q{font-size:16px;font-weight:900;text-align:right;width:36px}
.short{display:inline-block;background:#dc2626;color:#fff;border-radius:4px;padding:0 5px;font-size:9px;font-weight:800;margin-top:1px}.note{font-size:9px;color:#b91c1c}
.order{border:1.5px solid #333;border-radius:6px;margin:0 0 6px;padding:4px 6px;page-break-inside:avoid}.oh{display:flex;justify-content:space-between;align-items:baseline;gap:8px}
.oid{font-family:ui-monospace,Consolas,monospace;font-size:13px;font-weight:900}.ch{font-size:10px;font-weight:800;border-radius:10px;padding:0 7px;color:#fff}
.chk{display:flex;gap:16px;margin-top:4px;font-size:10px}.chk span{flex:1;border-bottom:1px solid #333;padding-bottom:2px;min-height:13px}
.unm{background:#fef3c7}`;
const CH: Record<string, string> = { shopee: '#EE4D2D', lazada: '#1A1AB0', tiktok: '#111827', unknown: '#6B7280' };

function open(title: string, body: string): boolean {
  const w = window.open('', '_blank');
  if (!w) return false;
  w.document.write(`<!doctype html><html lang="th"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head><body>${body}<script>window.onload=function(){setTimeout(function(){window.print()},400)}<\/script></body></html>`);
  w.document.close();
  return true;
}

const pic = (p: PickProduct) => (p.photo ? `<img src="${esc(p.photo)}">` : '');
const nameHtml = (p: PickProduct) => (p.nameImg ? `<img class="nimg" src="${esc(p.nameImg.url)}" style="width:${p.nameImg.width}px;max-width:100%">` : `<div class="nm">${esc(p.name)}</div>`);
const productLine = (p: PickProduct) => `${nameHtml(p)}${p.variation.trim() && !/^[-–—]+$/.test(p.variation.trim()) ? `<div class="var">${esc(p.variation)}</div>` : ''}`;

/** Sheet for the picker: everything to pick, summed by SKU, . */
export function printPick(round: Round, products: PickProduct[], branchName: string, pieces: number, orders: number): boolean {
  const sorted = [...products].sort((a, b) => a.name.localeCompare(b.name, 'th') || a.variation.localeCompare(b.variation, 'th'));
  const who = metaGet<Who>(round.meta, 'pick');
  const rows = sorted.map((p, i) => {
    const sh = metaGet<Short>(round.meta, `s:${p.key}`), got = round.picked[p.key] ?? 0;
    return `<tr><td class="c">${i + 1}</td><td class="c"><span class="box"></span></td>
      <td class="img">${pic(p)}</td>
      <td>${productLine(p)}${sh ? `<div class="short">ขาด ${p.qty - got}</div> <span class="note">${esc(sh.note)}</span>` : ''}</td>
      <td class="sku">${esc(p.sku || '—')}</td><td class="q">${p.qty}</td></tr>`;
  }).join('');
  return open(`ใบหยิบ ${round.name}`, `<h1>ใบหยิบสินค้า · ${esc(round.name)}</h1>
    <p class="meta">${esc(branchName)} · ${products.length} SKU · ${pieces} ชิ้น · ${orders} ออเดอร์ · พิมพ์ ${esc(fmt(new Date().toISOString()))}</p>
    <div class="sign"><span>ผู้หยิบ: ${esc(who?.by.join(', ') ?? '')}</span><span>เริ่ม: ${esc(fmt(who?.start))}</span><span>เสร็จ: ${esc(fmt(who?.done))}</span></div>
    <table><thead><tr><th>#</th><th></th><th></th><th>สินค้า</th><th>SKU</th><th style="text-align:right">หยิบ</th></tr></thead><tbody>${rows}</tbody></table>`);
}

/** Sheet for the checker: one box per order with its items, shortages in red, a line to sign. */
export function printPack(round: Round, products: PickProduct[], orders: PackOrder[], branchName: string): boolean {
  const byKey = new Map(products.map((p) => [p.key, p]));
  const blocks = orders.map((o) => {
    const log = metaGet<OrderLog>(round.meta, `o:${o.key}`);
    const rows = [...o.items.values()].map((it) => {
      const p = byKey.get(it.key)!, sh = metaGet<Short>(round.meta, `s:${it.key}`);
      return `<tr><td class="c"><span class="box"></span></td><td class="img">${pic(p)}</td>
        <td>${productLine(p)}${sh ? `<div class="short">ของขาด (หยิบได้ ${round.picked[it.key] ?? 0}/${p.qty} ทุกออเดอร์)</div> <span class="note">${esc(sh.note)}</span>` : ''}</td>
        <td class="sku">${esc(p.sku || '—')}</td><td class="q">${it.qty}</td></tr>`;
    }).join('');
    return `<div class="order"><div class="oh"><span class="oid">${esc(o.id)}</span><span class="ch" style="background:${CH[o.platform]}">${esc(PLATFORM_LABEL[o.platform])}</span></div>
      ${o.review ? '<p class="note">ออเดอร์นี้ใน PDF มีแต่ยอดรวมหลายออเดอร์ ต้องเทียบจำนวนกับ PDF ต้นฉบับ</p>' : ''}
      <table><tbody>${rows}</tbody></table>
      <div class="chk"><span>ผู้ตรวจ: ${esc(log?.by ?? '')}</span><span>เวลา: ${esc(fmt(log?.at))}</span><span>หมายเหตุ: ${log?.short ? 'ปิดออเดอร์แบบของขาด' : ''}</span></div></div>`;
  }).join('');
  return open(`ใบตรวจแพ็ก ${round.name}`, `<h1>ใบตรวจแพ็ก · ${esc(round.name)}</h1>
    <p class="meta">${esc(branchName)} · ${orders.length} ออเดอร์ · พิมพ์ ${esc(fmt(new Date().toISOString()))}</p>${blocks}`);
}
