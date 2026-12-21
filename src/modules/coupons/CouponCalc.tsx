import { useEffect, useMemo, useState } from 'react';
import { Copy, Check, Delete } from 'lucide-react';
import { supabase } from '@/lib/supabase';

/**
 * เครื่องคิดเลขคูปอง — helpers from SHOP-CONSOLE: split coupons/budget across shops, "spend X get Y off", price & margin, a discount in baht → %, and a plain calculator.
 * Shops come from the coupon web's own shop list (table coupon_records); inputs are remembered on this device.
 */
type Tab = 'split' | 'tier' | 'price' | 'baht' | 'calc';
type Tier = 'a' | 'b' | 'c' | 'x';
interface Shop { id: string; name: string; platform: string }
const TABS: { id: Tab; t: string; d: string }[] = [
  { id: 'split', t: 'กระจายคูปอง', d: 'แบ่งคูปอง/งบ/ชิ้นสินค้าให้แต่ละร้าน' },
  { id: 'tier', t: 'ครบเท่าไหร่ ลดเท่าไหร่', d: 'ลูกค้าจ่ายเท่าไหร่ · ลดจริงกี่ %' },
  { id: 'price', t: 'ตั้งราคา & มาร์จิ้น', d: 'ราคาที่ควรขาย หลังหักค่าธรรมเนียม' },
  { id: 'baht', t: 'ลดเป็นบาท → %', d: 'ลดกี่บาท ตั้งกี่ % · ขาดทุนไหม' },
  { id: 'calc', t: 'เครื่องคิดเลข', d: 'บวก ลบ คูณ หาร %' },
];
const TIER_LBL: Record<Tier, string> = { a: 'เด่น', b: 'รอง', c: 'ปกติ', x: 'ไม่ใช้' };
const PLAT: Record<string, { name: string; color: string }> = { shopee: { name: 'Shopee', color: '#ee4d2d' }, lazada: { name: 'Lazada', color: '#2b3bd4' }, tiktok: { name: 'TikTok', color: '#111827' } };
const nf = new Intl.NumberFormat('th-TH', { maximumFractionDigits: 2 });
const num = (n: number) => nf.format(n);
const money = (n: number) => `${n < 0 ? '−' : ''}฿${nf.format(Math.round(Math.abs(n)))}`;
/** baht with satang: ฿1,255.20 */
const m2 = (n: number) => `${n < 0 ? '−' : ''}฿${Math.abs(n).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (r: number, d = 1) => `${(r * 100).toFixed(d)}%`;
const ratio = (a: number, b: number) => (b ? a / b : 0);

interface St {
  tab: Tab;
  split: { mode: 'n' | 'budget' | 'pcs'; n: number; budget: number; pcs: number; off: number; min: number; wa: number; wb: number; wc: number; scope: string; tiers: Record<string, Tier> };
  tier: { min: number; type: 'b' | 'p'; off: number; cart: number };
  price: { cost: number; margin: number; coupon: number; fees: Record<string, number> };
  baht: { mode: 'cut' | 'sup'; off: number; sup: number; cost: number; price: number; fee: number; minB: number; tryPct?: number | null };
  calc: { expr: string; hist: { e: string; v: number }[] };
}
const DEFAULT: St = {
  tab: 'split',
  split: { mode: 'n', n: 300, budget: 30000, pcs: 100, off: 100, min: 0, wa: 3, wb: 2, wc: 1, scope: 'all', tiers: {} },
  tier: { min: 1099, type: 'b', off: 100, cart: 1250 },
  price: { cost: 800, margin: 15, coupon: 0, fees: { shopee: 28, lazada: 20, tiktok: 15 } },
  baht: { mode: 'cut', off: 60, sup: 100, cost: 400, price: 571, fee: 28, minB: 10 },
  calc: { expr: '1550-155', hist: [] },
};
const LS = 'aap:coupon-calc';
const load = (): St => { try { const o = JSON.parse(localStorage.getItem(LS) ?? 'null') as Partial<St> | null; return o ? { ...DEFAULT, ...o, split: { ...DEFAULT.split, ...o.split }, tier: { ...DEFAULT.tier, ...o.tier }, price: { ...DEFAULT.price, ...o.price, fees: { ...DEFAULT.price.fees, ...o.price?.fees } }, baht: { ...DEFAULT.baht, ...o.baht }, calc: { ...DEFAULT.calc, ...o.calc } } : DEFAULT; } catch { return DEFAULT; } };

/** + − × ÷ ( ) % only — nothing else is ever evaluated */
function evalExpr(expr: string): number | null {
  const raw = expr.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/,/g, '');
  if (!/^[\d+\-*/().%\s]+$/.test(raw)) return null;
  try { const r = Function(`"use strict";return (${raw.replace(/(\d+(?:\.\d+)?)%/g, '($1/100)')})`)() as number; return Number.isFinite(r) ? Math.round(r * 10000) / 10000 : null; } catch { return null; }
}

const box = 'rounded-xl bg-white p-4 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700';
const inp = 'h-10 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-base outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 dark:border-slate-600 dark:bg-slate-800';

/**
 * Number box that can be emptied: the text is kept as typed (empty = 0 for the maths), leading zeros dropped
 * (typing 100 into "0" gives 100, not 0100), and the whole value is selected on focus so typing replaces it.
 */
function NumField({ label, value, onChange, min = 0, max }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number; step?: string }) {
  const [txt, setTxt] = useState(() => (Number.isFinite(value) ? String(value) : ''));
  // follow outside changes (reset, loaded settings) but not while the box shows the same number
  useEffect(() => { setTxt((t) => (Number(t || 0) === value ? t : Number.isFinite(value) ? String(value) : '')); }, [value]);
  const change = (raw: string) => {
    let t = raw.replace(/[^\d.]/g, '');
    const dot = t.indexOf('.');
    if (dot >= 0) t = t.slice(0, dot + 1) + t.slice(dot + 1).replace(/\./g, '');
    t = t.replace(/^0+(?=\d)/, '');
    setTxt(t);
    let v = t === '' || t === '.' ? 0 : Number(t);
    if (max != null && v > max) v = max;
    if (v < min) v = min;
    onChange(v);
  };
  return (
    <label className="block text-sm">{label && <span className="mb-1 block font-semibold text-slate-600 dark:text-slate-300">{label}</span>}
      <input type="text" inputMode="decimal" autoComplete="off" value={txt} onFocus={(e) => e.currentTarget.select()} onChange={(e) => change(e.target.value)} className={inp} /></label>
  );
}
function Seg<T extends string>({ value, onChange, opts, small }: { value: T; onChange: (v: T) => void; opts: [T, string][]; small?: boolean }) {
  return (
    <div className="inline-flex flex-wrap gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
      {opts.map(([v, t]) => <button key={v} onClick={() => onChange(v)} aria-pressed={value === v} className={`rounded-md font-bold ${small ? 'px-2 py-0.5 text-xs' : 'px-3 py-1.5 text-sm'} ${value === v ? 'bg-slate-900 text-white dark:bg-emerald-600' : 'text-slate-600 hover:bg-white dark:text-slate-300'}`}>{t}</button>)}
    </div>
  );
}
function Stat({ l, v, hero, warn }: { l: string; v: React.ReactNode; hero?: boolean; warn?: boolean }) {
  return <div className={`rounded-lg p-3 ${hero ? 'bg-emerald-700 text-white' : warn ? 'bg-amber-50 text-amber-900' : 'bg-slate-50 dark:bg-slate-800'}`}><span className={`block text-xs font-semibold ${hero ? 'text-white/80' : 'text-slate-500'}`}>{l}</span><b className="text-xl tabular-nums">{v}</b></div>;
}
function Bar({ v, color }: { v: number; color: string }) {
  return <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"><div className="h-full rounded-full" style={{ width: `${Math.max(2, Math.min(1, v) * 100)}%`, background: color }} /></div>;
}

export function CouponCalc() {
  const [s, setS] = useState<St>(load);
  const [shops, setShops] = useState<Shop[]>([]);
  const [copied, setCopied] = useState(false);
  useEffect(() => { try { localStorage.setItem(LS, JSON.stringify(s)); } catch { /* private mode */ } }, [s]);
  useEffect(() => {
    void supabase.from('coupon_records').select('value').eq('store', 'shops').then(({ data }) => {
      const list = ((data ?? []) as { value: { id?: string; name?: string; platform?: string } }[]).filter((r) => r.value?.id && r.value?.name).map((r) => ({ id: r.value.id as string, name: r.value.name as string, platform: r.value.platform ?? 'shopee' }));
      setShops(list.sort((a, b) => a.name.localeCompare(b.name)));
    });
  }, []);
  const set = <K extends keyof St>(k: K, v: Partial<St[K]>) => setS((c) => ({ ...c, [k]: { ...(c[k] as object), ...(v as object) } as St[K] }));

  const split = useMemo(() => {
    const st = s.split;
    const list = shops.filter((x) => st.scope === 'all' || x.platform === st.scope);
    const w: Record<Tier, number> = { a: st.wa, b: st.wb, c: st.wc, x: 0 };
    const used = list.map((x) => { const t = st.tiers[x.id] ?? 'c'; return { x, t, w: w[t] || 0, exact: 0, q: 0 }; });
    const N = st.mode === 'n' ? Math.max(0, Math.floor(st.n)) : st.mode === 'pcs' ? Math.max(0, Math.floor(st.pcs)) : st.off > 0 ? Math.floor(st.budget / st.off) : 0;
    const W = used.reduce((a, b) => a + b.w, 0);
    for (const r of used) { r.exact = W ? (N * r.w) / W : 0; r.q = Math.floor(r.exact); }
    let left = N - used.reduce((a, b) => a + b.q, 0);
    for (const r of [...used].sort((a, b) => (b.exact - b.q) - (a.exact - a.q))) if (left > 0 && r.w) { r.q++; left--; }
    return { list, rows: used, N, budget: N * st.off, k: used.filter((r) => r.w).length, unit: st.mode === 'pcs' ? 'ชิ้น' : 'ใบ', pcs: st.mode === 'pcs' };
  }, [s.split, shops]);

  const tier = useMemo(() => {
    const st = s.tier;
    const offAt = (cart: number) => (cart < st.min ? 0 : st.type === 'p' ? (cart * st.off) / 100 : st.off);
    const ok = st.cart >= st.min, offNow = offAt(st.cart), effMin = ratio(offAt(st.min), st.min);
    return { ok, offNow, pay: st.cart - offNow, eff: ratio(offNow, st.cart), gap: Math.max(0, st.min - st.cart), effMin,
      ladder: [1, 1.25, 1.5, 2, 3].map((k) => { const cart = Math.round(st.min * k); return { cart, off: offAt(cart), eff: ratio(offAt(cart), cart) }; }),
      steps: [1, 2, 3].map((k) => ({ min: Math.round(st.min * k), off: Math.round(st.min * k * effMin) })) };
  }, [s.tier]);

  const price = useMemo(() => {
    const st = s.price, m = st.margin / 100;
    const chans = [...Object.keys(PLAT).map((p) => ({ id: p, name: PLAT[p].name, color: PLAT[p].color, f: (st.fees[p] ?? 0) / 100 })), { id: 'store', name: 'หน้าร้าน', color: '#64748b', f: 0 }];
    return chans.map((c) => { const p = Math.ceil(st.cost / Math.max(0.01, 1 - c.f - m)); const fee = p * c.f; return { ...c, price: p, fee, profit: p - fee - st.cost, profitC: (p - st.coupon) * (1 - c.f) - st.cost }; });
  }, [s.price]);

  // ลดเป็นบาท → %: profit is counted AT THE SALE with the full cost. Money the supplier gives back comes later,
  // so it never turns a losing sale into "not a loss". The platform rounds the new price up to a whole baht.
  const baht = useMemo(() => {
    const st = s.baht, cost = st.cost, price = st.price, fee = st.fee / 100, minB = st.minB;
    const want = st.mode === 'cut' ? st.off : st.sup;
    const at = (d: number) => { const p = Math.ceil(price * (1 - d / 100) - 1e-9), fe = p * fee, pr = p - cost - fe; return { d, p, cut: price - p, fe, pr, state: pr < 0 ? 'loss' as const : pr < minB - 1e-9 ? 'low' as const : 'ok' as const }; };
    const exact = price ? (want / price) * 100 : 0;
    const opts = [...new Set([Math.max(0, Math.floor(exact + 1e-9)), Math.min(99, Math.ceil(exact - 1e-9))])].map(at);
    const pick = [...opts].sort((a, b) => Math.abs(a.cut - want) - Math.abs(b.cut - want) || a.cut - b.cut)[0];
    let maxPct = 0;
    for (let d = 0; d <= 90; d++) if (at(d).state === 'ok') maxPct = d; else if (d > 0) break;
    const base = at(0), best = at(maxPct), okBase = base.state === 'ok';
    const maxCut = okBase ? Math.max(0, price - Math.ceil((cost + minB) / Math.max(0.01, 1 - fee) - 1e-9)) : 0;
    const pw = price - want, net = pw * (1 - fee), prW = net - cost;
    // the % the person tries by hand (starts at the nearest option; − / + to cut more or less)
    const tryD = Math.max(0, Math.min(99, st.tryPct ?? pick.d)), mine = at(tryD);
    return { want, exact, opts, pick, maxPct, base, best, okBase, maxCut, pw, net, prW, tryD, mine };
  }, [s.baht]);

  const calcV = evalExpr(s.calc.expr);
  const key = (k: string) => setS((c) => {
    const e = c.calc.expr;
    if (k === 'C') return { ...c, calc: { ...c.calc, expr: '' } };
    if (k === '⌫') return { ...c, calc: { ...c.calc, expr: e.slice(0, -1) } };
    if (k === '=') { const v = evalExpr(e); return v == null ? c : { ...c, calc: { expr: String(v), hist: [{ e, v }, ...c.calc.hist].slice(0, 8) } }; }
    return { ...c, calc: { ...c.calc, expr: e + k } };
  });

  const text = (): string => {
    if (s.tab === 'split') return [`กระจาย${split.pcs ? 'สินค้า' : 'คูปอง'} ${num(split.N)} ${split.unit}${s.split.off ? ` · ${money(split.budget)}` : ''}`, ...split.rows.filter((r) => r.w).sort((a, b) => b.q - a.q).map((r) => `${r.x.name}: ${num(r.q)} ${split.unit}${s.split.off ? ` (${money(r.q * s.split.off)})` : ''}`)].join('\n');
    if (s.tab === 'tier') return `ครบ ${money(s.tier.min)} ลด ${s.tier.type === 'p' ? `${s.tier.off}%` : money(s.tier.off)}\nตะกร้า ${money(s.tier.cart)} → ลูกค้าจ่าย ${money(tier.pay)} (ลดจริง ${tier.ok ? pct(tier.eff) : 'ยังไม่ถึงขั้นต่ำ'})`;
    if (s.tab === 'price') return [`ต้นทุน ${money(s.price.cost)} · กำไร ${s.price.margin}%`, ...price.map((r) => `${r.name}: ขาย ${money(r.price)} (ค่าธรรมเนียม ${pct(r.f)} · กำไร ${money(r.profit)})`)].join('\n');
    if (s.tab === 'baht') return [`${s.baht.mode === 'cut' ? 'ลด' : 'ซัพช่วย'} ${m2(baht.want)} จากราคา ${m2(s.baht.price)} = ${baht.exact.toFixed(2)}%`,
      `${m2(s.baht.price)} − ${m2(baht.want)} = ${m2(baht.pw)}`, `${m2(baht.pw)} − ค่าแพลตฟอร์ม ${s.baht.fee}% = ${m2(baht.net)}`, `${m2(baht.net)} − ทุน ${m2(s.baht.cost)} = ${baht.prW < 0 ? 'ขาดทุน' : 'กำไร'} ${m2(baht.prW)}`,
      `ถ้าตั้ง ${baht.tryD}%: ราคา ${m2(baht.mine.p)} ${baht.mine.pr < 0 ? 'ขาดทุน' : 'กำไร'} ${m2(baht.mine.pr)}`,
      baht.okBase ? `ลดได้มากสุดที่ยังได้กำไร ${m2(s.baht.minB)}: ${baht.maxPct}% (ราคา ${m2(baht.best.p)} กำไร ${m2(baht.best.pr)})` : 'ราคาเต็มก็กำไรไม่ถึงที่ตั้ง ลดไม่ได้'].join('\n');
    return `${s.calc.expr} = ${calcV ?? '–'}`;
  };
  const copy = () => { void navigator.clipboard?.writeText(text()).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1500); }); };

  const maxQ = Math.max(1, ...split.rows.map((r) => r.q));
  const maxP = Math.max(...price.map((r) => r.price));

  return (
    <div className="mx-auto max-w-5xl space-y-3">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-5" role="tablist">
        {TABS.map((t, i) => (
          <button key={t.id} role="tab" aria-selected={s.tab === t.id} onClick={() => setS((c) => ({ ...c, tab: t.id }))} className={`rounded-xl p-3 text-left ring-1 ${s.tab === t.id ? 'bg-slate-900 text-white ring-slate-900 dark:bg-emerald-700' : 'bg-white ring-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:ring-slate-700'}`}>
            <span className="font-mono text-xs text-orange-500">{String(i + 1).padStart(2, '0')}</span><b className="block text-[15px] leading-tight">{t.t}</b><small className={s.tab === t.id ? 'text-white/70' : 'text-slate-500'}>{t.d}</small>
          </button>
        ))}
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <section className={`${box} space-y-3`}>
          <h3 className="font-black">ตั้งค่า · {TABS.find((t) => t.id === s.tab)?.t}</h3>
          {s.tab === 'split' && (<>
            <Seg value={s.split.mode} onChange={(v) => set('split', { mode: v })} opts={[['n', 'จำนวนคูปอง'], ['budget', 'งบ (บาท)'], ['pcs', 'ชิ้นสินค้า']]} />
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {s.split.mode === 'n' ? <NumField label="คูปองทั้งหมด (ใบ)" value={s.split.n} onChange={(v) => set('split', { n: v })} /> : s.split.mode === 'pcs' ? <NumField label="สินค้าที่จะแบ่ง (ชิ้น)" value={s.split.pcs} onChange={(v) => set('split', { pcs: v })} /> : <NumField label="งบทั้งหมด (บาท)" value={s.split.budget} onChange={(v) => set('split', { budget: v })} />}
              <NumField label={s.split.mode === 'pcs' ? 'ลดต่อชิ้น (ไม่บังคับ)' : 'ลดต่อใบ (บาท)'} value={s.split.off} onChange={(v) => set('split', { off: v })} />
              {s.split.mode !== 'pcs' && <NumField label="ซื้อขั้นต่ำ (ไม่บังคับ)" value={s.split.min} onChange={(v) => set('split', { min: v })} />}
            </div>
            <div><span className="mb-1 block text-sm font-semibold text-slate-600">น้ำหนักต่อร้าน</span>
              <div className="grid grid-cols-3 gap-2">{([['wa', 'เด่น'], ['wb', 'รอง'], ['wc', 'ปกติ']] as const).map(([k, t]) => <NumField key={k} label={`${t} ×`} value={s.split[k]} onChange={(v) => set('split', { [k]: v })} />)}</div></div>
            <label className="block text-sm"><span className="mb-1 block font-semibold text-slate-600">ใช้ที่ร้าน</span>
              <select value={s.split.scope} onChange={(e) => set('split', { scope: e.target.value })} className={inp}><option value="all">ทุกร้าน ({shops.length} ร้าน)</option>{Object.entries(PLAT).map(([k, p]) => <option key={k} value={k}>เฉพาะ {p.name}</option>)}</select></label>
            <div className="flex gap-2 text-sm">
              <button onClick={() => set('split', { tiers: Object.fromEntries(split.list.map((x) => [x.id, 'c'])) })} className="rounded-md px-2 py-1 font-bold ring-1 ring-slate-300 hover:bg-slate-50">ใช้ทุกร้าน</button>
              <button onClick={() => set('split', { tiers: Object.fromEntries(split.list.map((x) => [x.id, 'x'])) })} className="rounded-md px-2 py-1 font-bold ring-1 ring-slate-300 hover:bg-slate-50">ล้าง (ไม่ใช้ทุกร้าน)</button>
            </div>
            {shops.length === 0 && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">ยังไม่มีร้านในเว็บคุมคูปอง — เพิ่มร้านที่หน้า "ร้านค้า & ตั้งค่า" ในเว็บคุมคูปองก่อน แล้วกลับมาที่นี่</p>}
            <div className="space-y-1.5">{split.list.map((x) => (
              <div key={x.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2 py-1.5 dark:bg-slate-800">
                <span className="flex min-w-0 items-center gap-1.5 text-sm font-semibold"><i className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: PLAT[x.platform]?.color ?? '#64748b' }} /><span className="truncate">{x.name}</span></span>
                <Seg small value={s.split.tiers[x.id] ?? 'c'} onChange={(v) => set('split', { tiers: { ...s.split.tiers, [x.id]: v } })} opts={(Object.keys(TIER_LBL) as Tier[]).map((k) => [k, TIER_LBL[k]])} />
              </div>))}</div>
          </>)}
          {s.tab === 'tier' && (<>
            <div className="grid grid-cols-2 gap-2">
              <NumField label="ซื้อครบ (บาท)" value={s.tier.min} onChange={(v) => set('tier', { min: v })} />
              <div><span className="mb-1 block text-sm font-semibold text-slate-600">ลดเป็น</span><Seg value={s.tier.type} onChange={(v) => set('tier', { type: v })} opts={[['b', 'บาท'], ['p', '%']]} /></div>
              <NumField label={s.tier.type === 'p' ? 'ลด (%)' : 'ลด (บาท)'} value={s.tier.off} onChange={(v) => set('tier', { off: v })} />
              <NumField label="ยอดในตะกร้าจริง (บาท)" value={s.tier.cart} onChange={(v) => set('tier', { cart: v })} />
            </div>
            <p className="text-sm text-slate-500">ลองเปลี่ยนยอดตะกร้า แล้วดูว่าลูกค้าได้ลดจริงกี่ % ด้านขวา</p>
          </>)}
          {s.tab === 'price' && (<>
            <div className="grid grid-cols-2 gap-2"><NumField label="ต้นทุนต่อชิ้น (บาท)" value={s.price.cost} onChange={(v) => set('price', { cost: v })} /><NumField label="กำไรที่ต้องการ (%)" value={s.price.margin} max={90} onChange={(v) => set('price', { margin: v })} /></div>
            <NumField label="ถ้าลูกค้าใช้โค้ดลด (บาท · ไม่บังคับ)" value={s.price.coupon} onChange={(v) => set('price', { coupon: v })} />
            <div><span className="mb-1 block text-sm font-semibold text-slate-600">ค่าธรรมเนียมแพลตฟอร์ม (%)</span>
              <div className="grid grid-cols-3 gap-2">{Object.entries(PLAT).map(([k, p]) => <NumField key={k} label={p.name} value={s.price.fees[k] ?? 0} max={90} onChange={(v) => set('price', { fees: { ...s.price.fees, [k]: v } })} />)}</div></div>
          </>)}
          {s.tab === 'baht' && (<>
            <Seg value={s.baht.mode} onChange={(v) => set('baht', { mode: v })} opts={[['cut', 'ลดให้ลูกค้า (บาท → %)'], ['sup', 'ซัพช่วย (บาท) → ลดได้กี่ %']]} />
            <p className="text-sm text-slate-500">{s.baht.mode === 'cut' ? 'ใส่เงินที่อยากลดต่อชิ้น ระบบบอกว่าต้องตั้งลดกี่ % และกำไรตอนขายเหลือเท่าไหร่' : 'ใส่เงินที่ซัพช่วยต่อชิ้น ระบบเช็คว่าถ้าลดเท่านั้นตอนขายขาดทุนไหม (เงินซัพได้คืนทีหลัง ไม่นับ) และลดได้มากสุดกี่ %'}</p>
            {s.baht.mode === 'cut' ? <NumField label="อยากลดให้ลูกค้า (บาท / ชิ้น)" value={s.baht.off} onChange={(v) => set('baht', { off: v, tryPct: null })} /> : <NumField label="ซัพช่วย (บาท / ชิ้น)" value={s.baht.sup} onChange={(v) => set('baht', { sup: v, tryPct: null })} />}
            <div className="grid grid-cols-2 gap-2">
              <NumField label="ทุน / ชิ้น (บาท)" value={s.baht.cost} onChange={(v) => set('baht', { cost: v })} />
              <NumField label="ราคาขายตอนนี้ (บาท)" value={s.baht.price} onChange={(v) => set('baht', { price: v })} />
              <NumField label="ค่าแพลตฟอร์ม (%)" value={s.baht.fee} max={90} onChange={(v) => set('baht', { fee: v })} />
              <NumField label="กำไรอย่างน้อย (บาท / ชิ้น)" value={s.baht.minB} onChange={(v) => set('baht', { minB: v })} />
            </div>
            <div className="flex flex-wrap gap-1 text-xs">{Object.entries(PLAT).map(([k, p]) => <button key={k} onClick={() => set('baht', { fee: s.price.fees[k] ?? 0 })} className="rounded-full px-2.5 py-1 font-bold ring-1 ring-slate-300 hover:bg-slate-50">ค่า {p.name} {s.price.fees[k] ?? 0}%</button>)}</div>
          </>)}
          {s.tab === 'calc' && (<>
            <label className="block text-sm"><span className="mb-1 block font-semibold text-slate-600">พิมพ์สูตรได้เลย เช่น 1099*0.9 หรือ 280/2800*100</span>
              <input value={s.calc.expr} onChange={(e) => set('calc', { expr: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') key('='); }} autoComplete="off" className={inp} /></label>
            <p className="text-sm text-slate-500">กด Enter หรือ = เพื่อเก็บลงประวัติ</p>
          </>)}
        </section>

        <section className={`${box} space-y-3`}>
          <div className="flex items-center justify-between gap-2"><h3 className="font-black">ผลลัพธ์</h3>
            <button onClick={copy} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm font-bold ring-1 ring-slate-300 hover:bg-slate-50">{copied ? <Check size={14} /> : <Copy size={14} />}{copied ? 'คัดลอกแล้ว' : 'คัดลอกข้อความ'}</button></div>
          {s.tab === 'split' && (<>
            <div className="grid grid-cols-2 gap-2">
              <Stat hero l={split.pcs ? 'สินค้าที่แบ่ง' : s.split.mode === 'n' ? 'คูปองทั้งหมด' : 'แบ่งได้'} v={<>{num(split.N)} <small className="text-sm">{split.unit}</small></>} />
              <Stat l={split.pcs ? (s.split.off ? 'ส่วนลดรวมที่ให้' : 'ร้านละเฉลี่ย') : 'งบทั้งหมด'} v={split.pcs && !s.split.off ? `${num(Math.round((split.N / Math.max(1, split.k)) * 10) / 10)} ชิ้น` : money(split.budget)} />
              <Stat l="ร้านที่ได้" v={`${split.k} ร้าน`} />
              {s.split.min && !split.pcs ? <Stat l="ยอดขายขั้นต่ำที่คาด" v={money(split.N * s.split.min)} /> : <Stat l={split.pcs ? 'ลดต่อชิ้น' : 'ลดต่อใบ'} v={s.split.off ? money(s.split.off) : '–'} />}
            </div>
            <div className="space-y-2">{split.rows.filter((r) => r.w).sort((a, b) => b.q - a.q).map((r) => (
              <div key={r.x.id} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-sm"><span className="flex min-w-0 items-center gap-1.5 font-bold"><i className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: PLAT[r.x.platform]?.color ?? '#64748b' }} /><span className="truncate">{r.x.name}</span><span className="rounded bg-slate-100 px-1.5 text-xs">{TIER_LBL[r.t]} ×{r.w}</span></span>
                  <span className="shrink-0 tabular-nums"><b>{num(r.q)}</b> {split.unit} <small className="text-slate-500">{s.split.off ? `${money(r.q * s.split.off)} · ` : ''}{pct(ratio(r.q, split.N), 0)}</small></span></div>
                <Bar v={r.q / maxQ} color={PLAT[r.x.platform]?.color ?? '#64748b'} />
              </div>))}
              {!split.rows.some((r) => r.w) && <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">ยังไม่ได้เลือกร้านที่จะได้รับ — กดเด่น / รอง / ปกติ ที่ร้านด้านซ้าย หรือกด "ใช้ทุกร้าน"</p>}</div>
          </>)}
          {s.tab === 'tier' && (<>
            <div className="grid grid-cols-2 gap-2">
              <Stat hero l="ลูกค้าจ่าย" v={money(tier.pay)} /><Stat l="ลดจริงของตะกร้านี้" v={tier.ok ? pct(tier.eff) : 'ยังไม่ถึง'} />
              <Stat l="ลด ณ ยอดขั้นต่ำ" v={pct(tier.effMin)} /><Stat warn={!tier.ok} l={tier.ok ? 'ลดไป' : 'ขาดอีก'} v={money(tier.ok ? tier.offNow : tier.gap)} />
            </div>
            <div><span className="mb-1 block text-sm font-semibold text-slate-600">ถ้าตะกร้าเป็น…</span>
              <div className="grid grid-cols-5 gap-1.5 text-center">{tier.ladder.map((x) => <div key={x.cart} className="rounded-lg bg-slate-50 p-1.5 dark:bg-slate-800"><span className="block text-xs text-slate-500">{money(x.cart)}</span><b className="tabular-nums">{pct(x.eff)}</b><small className="block text-xs text-slate-500">ลด {money(x.off)}</small></div>)}</div></div>
            {s.tier.type === 'b' && <div><span className="mb-1 block text-sm font-semibold text-slate-600">ขั้นบันไดที่ลดเท่ากัน {pct(tier.effMin)}</span>
              <div className="grid grid-cols-3 gap-1.5 text-center">{tier.steps.map((x, i) => <div key={i} className="rounded-lg bg-slate-50 p-1.5 dark:bg-slate-800"><span className="block text-xs text-slate-500">ขั้น {i + 1}</span><b className="tabular-nums">ครบ {num(x.min)}</b><small className="block text-xs text-slate-500">ลด {money(x.off)}</small></div>)}</div></div>}
          </>)}
          {s.tab === 'price' && (<>
            <div className="grid grid-cols-2 gap-2">
              <Stat hero l={`ราคาที่ควรขาย · ${price[0].name}`} v={money(price[0].price)} /><Stat l="ค่าธรรมเนียม" v={money(price[0].fee)} />
              <Stat l="กำไรต่อชิ้น" v={money(price[0].profit)} />
              {s.price.coupon ? <Stat warn={price[0].profitC < 0} l={`กำไรถ้าใช้โค้ดลด ${money(s.price.coupon)}`} v={money(price[0].profitC)} /> : <Stat l="ต้นทุน" v={money(s.price.cost)} />}
            </div>
            <span className="block text-sm font-semibold text-slate-600">เทียบทุกช่องทาง · มาร์จิ้น {s.price.margin}%</span>
            <div className="space-y-2">{price.map((r) => (
              <div key={r.id} className="space-y-1"><div className="flex items-center justify-between gap-2 text-sm"><span className="flex items-center gap-1.5 font-bold"><i className="h-2.5 w-2.5 rounded-full" style={{ background: r.color }} />{r.name}<span className="rounded bg-slate-100 px-1.5 text-xs font-normal">ค่าธรรมเนียม {pct(r.f)}</span></span>
                <span className="text-right tabular-nums"><b>{money(r.price)}</b><small className="block text-xs text-slate-500">กำไร {money(r.profit)}{s.price.coupon ? ` · ใช้โค้ด ${money(r.profitC)}` : ''}</small></span></div>
                <Bar v={r.price / maxP} color={r.color} /></div>))}</div>
          </>)}
          {s.tab === 'baht' && (<>
            <div className="rounded-xl bg-slate-900 p-4 text-center text-white">
              <span className="block text-sm text-slate-300">{s.baht.mode === 'cut' ? 'อยากลดให้ลูกค้า' : 'ซัพช่วย (ลดเท่าที่ซัพช่วย)'} {m2(baht.want)} จากราคา {m2(s.baht.price)}</span>
              <b className="text-4xl tabular-nums text-orange-400">{baht.exact.toFixed(2)}%</b>
              <span className="block text-xs text-slate-400">ค่าจริง · ในแพลตฟอร์มตั้งได้เป็นจำนวนเต็ม เลือกด้านล่าง</span>
            </div>
            <div className="space-y-1.5">{baht.opts.map((o) => (
              <div key={o.d} className={`flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg p-3 ring-1 ${o === baht.pick ? 'ring-2 ring-slate-900 dark:ring-emerald-500' : 'ring-slate-200'}`}>
                <b className="text-2xl tabular-nums">{o.d}%</b>
                <span className="text-sm">ลดจริง <b className="tabular-nums">{money(o.cut)}</b> · ราคาขาย <b className="tabular-nums">{money(o.p)}</b> · กำไรตอนขาย <b className={`tabular-nums ${o.pr < 0 ? 'text-red-600' : ''}`}>{m2(o.pr)}</b></span>
                <span className={`ml-auto rounded-full px-2 py-0.5 text-xs font-bold ${o.state === 'loss' ? 'bg-red-100 text-red-700' : o.state === 'low' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>{o.state === 'loss' ? 'ขาดทุน' : o.state === 'low' ? `กำไรไม่ถึง ${money(s.baht.minB)}` : 'กำไรตามเป้า'}</span>
              </div>))}</div>
            <div className={`rounded-lg p-3 ring-2 ${baht.mine.state === 'loss' ? 'ring-red-300' : baht.mine.state === 'low' ? 'ring-amber-300' : 'ring-emerald-300'}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold">ลองตั้ง % เอง</span>
                <div className="flex items-center gap-1">
                  <button aria-label="ลดน้อยลง 1%" onClick={() => set('baht', { tryPct: Math.max(0, baht.tryD - 1) })} className="h-10 w-10 rounded-lg bg-slate-100 text-xl font-black active:scale-95 dark:bg-slate-800">−</button>
                  <div className="w-20"><NumField label="" value={baht.tryD} max={99} onChange={(v) => set('baht', { tryPct: Math.round(v) })} /></div>
                  <button aria-label="ลดเพิ่ม 1%" onClick={() => set('baht', { tryPct: Math.min(99, baht.tryD + 1) })} className="h-10 w-10 rounded-lg bg-slate-100 text-xl font-black active:scale-95 dark:bg-slate-800">+</button>
                  <span className="text-lg font-bold">%</span>
                </div>
                {s.baht.tryPct != null && <button onClick={() => set('baht', { tryPct: null })} className="text-xs font-bold text-slate-500 underline">กลับไปค่าใกล้ที่สุด</button>}
                <span className={`ml-auto rounded-full px-2 py-0.5 text-xs font-bold ${baht.mine.state === 'loss' ? 'bg-red-100 text-red-700' : baht.mine.state === 'low' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>{baht.mine.state === 'loss' ? 'ขาดทุน' : baht.mine.state === 'low' ? `กำไรไม่ถึง ${money(s.baht.minB)}` : 'กำไรตามเป้า'}</span>
              </div>
              <p className="mt-2 text-sm leading-7">
                ตั้ง {baht.tryD}% → ลดจริง <b>{money(baht.mine.cut)}</b> · ราคาขาย <b>{money(baht.mine.p)}</b><br />
                {m2(baht.mine.p)} − ค่าแพลตฟอร์ม {s.baht.fee}% = <b>{m2(baht.mine.p - baht.mine.fe)}</b> − ทุน {m2(s.baht.cost)} = <b className={baht.mine.pr < 0 ? 'text-red-600' : 'text-emerald-700'}>{baht.mine.pr < 0 ? 'ขาดทุน ' : 'กำไร '}{m2(baht.mine.pr)}</b>
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3 text-sm leading-7 dark:bg-slate-800">
              <span className="block text-xs font-semibold text-slate-500">วิธีคิด (ตอนขาย ยังไม่นับเงินซัพคืน)</span>
              {m2(s.baht.price)} − {m2(baht.want)} = <b>{m2(baht.pw)}</b> <small className="text-slate-500">(ราคาขาย)</small><br />
              {m2(baht.pw)} − ค่าแพลตฟอร์ม {s.baht.fee}% = <b>{m2(baht.net)}</b> <small className="text-slate-500">(เงินที่ได้รับ)</small><br />
              {m2(baht.net)} − ทุน {m2(s.baht.cost)} = <b className={baht.prW < 0 ? 'text-red-600' : 'text-emerald-700'}>{baht.prW < 0 ? 'ขาดทุน ' : 'กำไร '}{m2(baht.prW)}</b>
            </div>
            {baht.okBase
              ? <Stat hero l={`ลดได้มากสุดที่ยังได้กำไรอย่างน้อย ${money(s.baht.minB)} (ไม่นับเงินซัพ)`} v={<>{baht.maxPct}% <small className="text-sm font-semibold">ลด {money(baht.best.cut)} · ราคา {money(baht.best.p)} · กำไร {m2(baht.best.pr)}</small></>} />
              : <Stat warn l="ราคาเต็มก็ยังกำไรไม่ถึงที่ตั้ง" v={`ไม่ลด กำไร ${m2(baht.base.pr)} · ลดไม่ได้`} />}
            {baht.okBase && <p className="text-xs text-slate-500">ถ้าลดเป็นบาท ลดได้ถึง {money(baht.maxCut)} ต่อชิ้น</p>}
            {s.baht.mode === 'sup' && s.baht.sup > 0 && <p className="text-xs text-slate-500">หลังซัพคืน {money(s.baht.sup)} (ตัวเลือกใกล้ที่สุด) กำไรรวม {m2(baht.pick.pr + s.baht.sup)} · แต่ตอนขายต้องไม่ขาดทุน จึงดูกำไรตอนขายเป็นหลัก</p>}
            <p className="text-xs text-slate-500">ราคาขายปัดขึ้นเป็นบาทเต็มเหมือนที่ Shopee คำนวณ · หักค่าแพลตฟอร์มจากราคาขายครั้งเดียว · กำไรตอนขาย = ราคาขาย − ค่าแพลตฟอร์ม − ทุนเต็ม</p>
          </>)}
          {s.tab === 'calc' && (<>
            <div className="rounded-xl bg-slate-900 p-4 text-right text-white"><span className="block min-h-5 break-all text-sm text-slate-400">{s.calc.expr || '0'}</span><b className="text-3xl tabular-nums">{calcV == null ? '–' : nf.format(calcV)}</b></div>
            <div className="grid grid-cols-4 gap-1.5">
              {['C', '⌫', '(', ')', '7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '−', '0', '.', '%', '+'].map((k) => (
                <button key={k} onClick={() => key(k)} className={`h-12 rounded-xl text-xl font-bold ring-1 ring-slate-200 active:scale-95 ${/[÷×−+]/.test(k) ? 'bg-slate-100 text-orange-600' : /[C⌫()%]/.test(k) ? 'text-slate-500' : 'bg-white'}`}>{k === '⌫' ? <Delete size={20} className="mx-auto" /> : k}</button>))}
              <button onClick={() => key('=')} className="col-span-4 h-12 rounded-xl bg-orange-600 text-xl font-black text-white active:scale-95">=</button>
            </div>
            {s.calc.hist.length > 0 && <div><span className="mb-1 block text-sm font-semibold text-slate-600">ประวัติ · แตะเพื่อใช้ต่อ</span>
              <div className="space-y-1">{s.calc.hist.map((h, i) => <button key={i} onClick={() => set('calc', { expr: h.e })} className="flex w-full justify-between rounded-lg bg-slate-50 px-3 py-1.5 text-sm hover:bg-slate-100"><span>{h.e}</span><b className="tabular-nums">= {nf.format(h.v)}</b></button>)}</div></div>}
          </>)}
        </section>
      </div>
    </div>
  );
}
