// Cell colours taken from the shop's Google Sheet (stock workbook): each product's count-cell colour,
// each formula header's colour and each company title's colour. Staff-picked colours still win.
import L from './sheetLayout.json';

type Layout = { t: string[]; f: string[]; m: Record<string, number[]>; pc: Record<string, string>; fc: Record<string, string>; tc: Record<string, string> };
const S = L as unknown as Layout;
const norm = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();
const formIx = new Map(S.f.map((f, k) => [norm(f), String(k)]));
const tabIx = new Map(S.t.map((t, k) => [norm(t), String(k)]));

// barcodes match with or without leading zeros (the sheet writes Hill's as 052742…, the web often as 52742…)
const z = (c: string) => c.trim().replace(/^0+/, '');
const byCode = new Map<string, string>();
for (const b of Object.keys(S.m)) if (!byCode.has(z(b))) byCode.set(z(b), b);
const key = (codes: (string | null | undefined)[]) => { for (const c of codes) { const k = c && (S.m[c.trim()] ? c.trim() : byCode.get(z(c))); if (k) return k; } return ''; };

export const sheetProductColor = (codes: (string | null | undefined)[]) => S.pc[key(codes)] ?? '';
/** a formula header's colour inside one tab (the same name can be coloured differently in another tab) */
export const sheetFormulaColor = (tab: string, f: string) => S.fc[`${tabIx.get(norm(tab)) ?? ''}|${formIx.get(norm(f)) ?? ''}`] ?? '';
export const sheetCompanyColor = (co: string) => S.tc[tabIx.get(norm(co)) ?? ''] ?? '';

// Where the product sits in the sheet: its formula header and its place in the tab (top-left → bottom-right).
const entry = (codes: (string | null | undefined)[]) => S.m[key(codes)] ?? null;
export const sheetFormulaOf = (codes: (string | null | undefined)[]) => { const e = entry(codes); return e && e[1] >= 0 ? S.f[e[1]] : ''; };
export const sheetOrdOf = (codes: (string | null | undefined)[]) => entry(codes)?.[2] ?? null;
/** the sheet tab (= company) the product sits in */
export const sheetTabOf = (codes: (string | null | undefined)[]) => { const e = entry(codes); return e ? S.t[e[0]] : ''; };
