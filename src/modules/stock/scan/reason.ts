/**
 * What a stock_movements reason says. Scans write it as
 *   "ยิงเบิก · Shopee · ล็อตใหม่ · นิด · เคาต์เตอร์ Store · ชีต · #1763700000"
 * a cancelled scan gets "ยกเลิก(n) โดย … · " in front, the row that put the stock back is "คืนจากยกเลิก · โดย … · <scan reason>",
 * and imported history ends in "นำเข้า[file.xlsx]".
 */
export function parseReason(reason: string | null) {
  // "คืนจากยกเลิก · โดย นิด · ยิงเบิก · …" = the row that put stock back after a cancel
  const r = (reason ?? '').match(/^(คืนจากยกเลิก|หักจากยกเลิก)(?: · โดย ([^·]+?))? · /);
  const body = r ? (reason ?? '').slice(r[0].length) : reason ?? '';
  const c = body.match(/^ยกเลิก\((\d+)\)(?: โดย ([^·]+?))? · /);
  const parts = body.slice(c ? c[0].length : 0).split(' · ').map((s) => s.trim());
  const file = parts.find((p) => p.startsWith('นำเข้า['))?.slice(7, -1) ?? '';
  const lot = parts.find((p) => p.startsWith('ล็อต'))?.slice(4) ?? '';
  const counter = parts.find((p) => p.startsWith('เคาต์เตอร์ '))?.slice(11) ?? '';
  const viaSheet = parts.includes('ชีต');
  const rest = parts.slice(2).filter((p) => !p.startsWith('ล็อต') && !p.startsWith('นำเข้า[') && !/^#\d+$/.test(p) && !p.startsWith('เคาต์เตอร์ ') && p !== 'ชีต');
  return { ch: parts[1] && parts[1] !== '-' ? parts[1] : '', lot, who: rest[0] ?? '', file, scan: /^ยิง/.test(parts[0] ?? ''), counter, viaSheet, cancelled: c ? Number(c[1]) : 0, cancelledBy: c?.[2]?.trim() ?? '', back: !!r, backBy: r?.[2]?.trim() ?? '', reason: r?.[1] ?? '' };
}

