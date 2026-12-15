import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, Store, CalendarDays, Receipt, TrendingUp, Package } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { Chips, Spinner } from '@/components/mobile/ui';
import { baht } from './lib';

/**
 * ดูออเดอร์หน้าร้าน: the storefront orders kept in the coupon web (coupon_records · datasets "store|<shop>|<date>"),
 * readable outside it. One tab per month like sheets; per-branch overview; day × branch table; a day's order lines.
 */
type Row = { id?: string; name: string; unit?: string; qty: number; amount: number; bills?: number };
type Day = { shopId: string; date: string; fileName?: string; rows: Row[]; net: number; bills: number; discount: number; payments: Record<string, number> };

const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0);
const TH_M = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const monthLabel = (ym: string) => `${TH_M[Number(ym.slice(5, 7)) - 1]} ${String(Number(ym.slice(0, 4)) + 543).slice(2)}`;
const dayLabel = (d: string) => {
  const t = new Date(`${d}T12:00:00`);
  return `${['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'][t.getDay()]} ${t.getDate()}`;
};
const fmt = (v: number) => v.toLocaleString('th-TH', { maximumFractionDigits: 0 });

function toDay(v: Record<string, unknown>): Day | null {
  if (!v || v.kind !== 'store' || typeof v.date !== 'string') return null;
  const s = (v.summary ?? {}) as Record<string, unknown>;
  const rows = (Array.isArray(v.rows) ? v.rows : []).map((r: Record<string, unknown>) => ({
    id: String(r.id ?? r.code ?? ''), name: String(r.name ?? r.id ?? '-'), unit: r.unit && String(r.unit).trim() !== '-' ? String(r.unit) : '', qty: n(r.qty), amount: n(r.amount), bills: n(r.bills),
  }));
  const net = s.net != null ? n(s.net) : rows.reduce((t, r) => t + r.amount, 0);
  return { shopId: String(v.shopId ?? ''), date: v.date, fileName: v.fileName ? String(v.fileName) : undefined, rows, net, bills: n(s.bills), discount: n(s.discount), payments: (s.payments ?? {}) as Record<string, number> };
}

export function StoreOrdersPage() {
  const [months, setMonths] = useState<string[] | null>(null);
  const [month, setMonth] = useState('');
  const [names, setNames] = useState<Record<string, string>>({});
  const [days, setDays] = useState<Day[] | null>(null);
  const [err, setErr] = useState('');
  const [shop, setShop] = useState('all');
  const [pick, setPick] = useState('');
  const [q, setQ] = useState('');
  const detail = useRef<HTMLElement>(null);
  // phone: the order list sits under the table, so bring it into view when a day is picked
  useEffect(() => { if (pick && window.innerWidth < 1024) detail.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [pick]);

  // month tabs (from keys only) + coupon web branch names
  useEffect(() => {
    (async () => {
      const [k, s] = await Promise.all([
        supabase.from('coupon_records').select('key').eq('store', 'datasets').like('key', 'store|%'),
        supabase.from('coupon_records').select('value').eq('store', 'meta').eq('key', 'settings').maybeSingle(),
      ]);
      if (k.error) { setErr(k.error.message); setMonths([]); return; }
      const ms = [...new Set(((k.data ?? []) as { key: string }[]).map((r) => r.key.split('|')[2]?.slice(0, 7)).filter((x): x is string => /^\d{4}-\d{2}$/.test(x ?? '')))].sort().reverse();
      const brs = ((((s.data as { value?: { value?: { branches?: { id: string; name: string }[] } } } | null)?.value?.value?.branches) ?? []));
      setNames(Object.fromEntries(brs.map((b) => [b.id, b.name])));
      setMonths(ms);
      setMonth((m) => m || ms[0] || '');
    })();
  }, []);

  useEffect(() => {
    if (!month) return;
    setDays(null); setPick('');
    supabase.from('coupon_records').select('value').eq('store', 'datasets').like('key', `store|%|${month}-%`).then(({ data, error }) => {
      if (error) { setErr(error.message); setDays([]); return; }
      setDays(((data ?? []) as { value: Record<string, unknown> }[]).map((r) => toDay(r.value)).filter((d): d is Day => !!d && d.date.startsWith(month)).sort((a, b) => a.date.localeCompare(b.date)));
    });
  }, [month]);

  const name = (id: string) => names[id] ?? id.replace(/^br-/, '');
  const shops = useMemo(() => [...new Set((days ?? []).map((d) => d.shopId))].sort((a, b) => name(a).localeCompare(name(b), 'th')), [days, names]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (shop !== 'all' && days && !shops.includes(shop)) setShop('all'); }, [shops, shop, days]);
  const shown = (days ?? []).filter((d) => shop === 'all' || d.shopId === shop);
  const dates = [...new Set(shown.map((d) => d.date))];

  const overview = shops.map((id) => {
    const ds = (days ?? []).filter((d) => d.shopId === id);
    const net = ds.reduce((t, d) => t + d.net, 0), bills = ds.reduce((t, d) => t + d.bills, 0);
    return { id, net, bills, days: ds.length, discount: ds.reduce((t, d) => t + d.discount, 0), best: ds.reduce<Day | null>((b, d) => (!b || d.net > b.net ? d : b), null) };
  });
  const all = { net: overview.reduce((t, o) => t + o.net, 0), bills: overview.reduce((t, o) => t + o.bills, 0) };
  const maxNet = Math.max(1, ...overview.map((o) => o.net));

  // order lines: the picked day, or the whole month when no day is picked
  const lines = useMemo(() => {
    const src = shown.filter((d) => !pick || d.date === pick);
    const m = new Map<string, Row & { shops: Set<string> }>();
    for (const d of src) for (const r of d.rows) {
      const k = r.id || r.name;
      const it = m.get(k) ?? { ...r, qty: 0, amount: 0, bills: 0, shops: new Set<string>() };
      it.qty += r.qty; it.amount += r.amount; it.bills = (it.bills ?? 0) + (r.bills ?? 0); it.shops.add(d.shopId);
      m.set(k, it);
    }
    const t = q.trim().toLowerCase();
    return [...m.values()].filter((r) => !t || r.name.toLowerCase().includes(t) || (r.id ?? '').toLowerCase().includes(t)).sort((a, b) => b.amount - a.amount);
  }, [shown, pick, q]);
  const pickDays = shown.filter((d) => d.date === pick);
  const pays = pickDays.reduce<Record<string, number>>((t, d) => { for (const [k, v] of Object.entries(d.payments)) t[k] = (t[k] ?? 0) + n(v); return t; }, {});

  if (months === null) return <Spinner className="min-h-[60dvh]" />;

  return (
    <div className="mx-auto max-w-6xl space-y-4 px-4 pb-10 pt-4">
      <header>
        <h1 className="text-[26px] font-bold leading-tight lg:text-[30px]">ดูออเดอร์หน้าร้าน</h1>
        <p className="mt-1 text-[15px] text-[var(--ink-2)]">ออเดอร์จากไฟล์เครื่องขายที่สาขานำเข้า · ข้อมูลเดียวกับเว็บคุมคูปอง หัวข้อยอดขายหน้าร้าน</p>
      </header>

      {err && <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-[var(--danger)]">โหลดข้อมูลไม่ได้: {err}</p>}
      {!months.length && !err && (
        <div className="m-card p-6 text-center text-[var(--ink-3)]">ยังไม่มีออเดอร์หน้าร้าน · นำเข้าไฟล์ได้ที่หน้าบันทึกยอดขาย</div>
      )}

      {months.length > 0 && (
        <>
          {/* month sheets */}
          <div className="-mx-4 overflow-x-auto px-4">
            <div className="flex w-max gap-1 border-b border-[var(--line)]">
              {months.map((m) => (
                <button key={m} type="button" onClick={() => setMonth(m)}
                  className={`rounded-t-xl px-4 py-2 text-[15px] font-semibold ${m === month ? 'bg-[var(--surface)] text-[var(--brand-600)] shadow-[inset_0_-3px_0_var(--brand)]' : 'text-[var(--ink-3)] hover:text-[var(--ink)]'}`}>
                  {monthLabel(m)}
                </button>
              ))}
            </div>
          </div>

          {days === null ? <Spinner /> : (
            <>
              {/* overview by branch */}
              <section className="space-y-2">
                <h2 className="flex flex-wrap items-baseline justify-between gap-x-3 text-[17px] font-bold">
                  ภาพรวมตามสาขา · {monthLabel(month)}
                  <span className="text-sm font-semibold text-[var(--ink-2)]">รวม <b className="num text-[var(--ink)]">{baht(all.net)}</b> · {fmt(all.bills)} บิล</span>
                </h2>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {overview.map((o) => (
                    <button key={o.id} type="button" onClick={() => { setShop(shop === o.id ? 'all' : o.id); setPick(''); }}
                      className={`m-card p-4 text-left ${shop === o.id ? 'ring-2 ring-[var(--brand)]' : ''}`}>
                      <p className="flex items-center gap-2 font-semibold"><Store size={17} className="text-[var(--brand-600)]" />{name(o.id)}</p>
                      <p className="num mt-1 text-[22px] font-bold">{baht(o.net)}</p>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--bg)]"><div className="h-full rounded-full" style={{ width: `${(o.net / maxNet) * 100}%`, background: 'var(--brand-grad)' }} /></div>
                      <p className="mt-2 grid grid-cols-3 gap-1 text-xs text-[var(--ink-3)]">
                        <span><b className="num block text-sm text-[var(--ink)]">{fmt(o.bills)}</b>บิล</span>
                        <span><b className="num block text-sm text-[var(--ink)]">{o.days}</b>วันที่มีข้อมูล</span>
                        <span><b className="num block text-sm text-[var(--ink)]">{fmt(o.days ? o.net / o.days : 0)}</b>เฉลี่ย/วัน</span>
                      </p>
                      <p className="mt-1 text-xs text-[var(--ink-3)]">
                        เฉลี่ย/บิล {fmt(o.bills ? o.net / o.bills : 0)} · ส่วนลด {fmt(o.discount)}{o.best ? ` · ขายดีสุด ${dayLabel(o.best.date)} (${fmt(o.best.net)})` : ''}
                      </p>
                    </button>
                  ))}
                </div>
              </section>

              <Chips value={shop} onChange={(v) => { setShop(v); setPick(''); }} options={[{ value: 'all', label: 'ทุกสาขา' }, ...shops.map((s) => ({ value: s, label: name(s) }))]} />

              <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:items-start">
                {/* day × branch */}
                <section className="m-card overflow-hidden">
                  <h2 className="flex items-center gap-2 px-4 pt-4 text-[17px] font-bold"><CalendarDays size={18} />ยอดรายวัน</h2>
                  <p className="px-4 text-xs text-[var(--ink-3)]">กดที่วันเพื่อดูออเดอร์ของวันนั้น</p>
                  <div className="mt-2 max-h-[560px] overflow-auto">
                    <table className="w-full text-sm">
                      <thead className="sticky top-0 bg-[var(--surface)] text-[var(--ink-3)]">
                        <tr className="border-b border-[var(--line)]">
                          <th className="px-4 py-2 text-left font-semibold">วัน</th>
                          {(shop === 'all' ? shops : [shop]).map((s) => <th key={s} className="whitespace-nowrap px-2 py-2 text-right font-semibold">{name(s)}</th>)}
                          {shop === 'all' && shops.length > 1 && <th className="px-4 py-2 text-right font-semibold">รวม</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {dates.map((dt) => {
                          const on = dt === pick;
                          const cols = shop === 'all' ? shops : [shop];
                          const row = cols.map((s) => shown.find((d) => d.date === dt && d.shopId === s));
                          return (
                            <tr key={dt} onClick={() => setPick(on ? '' : dt)} className={`cursor-pointer border-b border-[var(--line)] last:border-0 ${on ? 'bg-[var(--brand-50)]' : 'hover:bg-[var(--bg)]'}`}>
                              <td className="whitespace-nowrap px-4 py-2 font-semibold">{dayLabel(dt)}</td>
                              {row.map((d, i) => <td key={cols[i]} className="num px-2 py-2 text-right">{d ? fmt(d.net) : <span className="text-[var(--ink-3)]">–</span>}</td>)}
                              {shop === 'all' && shops.length > 1 && <td className="num px-4 py-2 text-right font-semibold">{fmt(row.reduce((t, d) => t + (d?.net ?? 0), 0))}</td>}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>

                {/* order lines */}
                <section ref={detail} className="m-card scroll-mt-16 p-4">
                  <h2 className="flex items-center gap-2 text-[17px] font-bold">
                    <Receipt size={18} />{pick ? `ออเดอร์ ${dayLabel(pick)} ${monthLabel(month)}` : `สินค้าขายทั้งเดือน ${monthLabel(month)}`}
                  </h2>
                  <p className="text-xs text-[var(--ink-3)]">{shop === 'all' ? 'ทุกสาขา' : name(shop)}{pick ? '' : ' · กดวันในตารางเพื่อดูทีละวัน'}</p>
                  {pick && (
                    <div className="mt-2 space-y-1 rounded-xl bg-[var(--bg)] p-3 text-sm">
                      {pickDays.map((d) => (
                        <p key={d.shopId} className="flex justify-between gap-2"><span className="min-w-0">{name(d.shopId)} · {fmt(d.bills)} บิล{d.discount ? ` · ส่วนลด ${fmt(d.discount)}` : ''}</span><b className="num shrink-0 whitespace-nowrap">{baht(d.net)}</b></p>
                      ))}
                      {Object.keys(pays).length > 0 && <p className="text-xs text-[var(--ink-3)]">{Object.entries(pays).map(([k, v]) => `${k} ${fmt(v)}`).join(' · ')}</p>}
                      <button type="button" onClick={() => setPick('')} className="text-xs font-semibold text-[var(--link)]">ดูทั้งเดือน</button>
                    </div>
                  )}
                  <label className="relative mt-3 block">
                    <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-3)]" />
                    <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาสินค้า / รหัส" className="m-input !h-10 w-full !pl-9 text-sm" />
                  </label>
                  <p className="mt-2 flex items-center gap-1 text-xs text-[var(--ink-3)]"><Package size={13} />{lines.length} รายการ · รวมตามรายการ {baht(lines.reduce((t, r) => t + r.amount, 0))} (ก่อนหักส่วนลดท้ายบิล)</p>
                  <div className="mt-1 max-h-[480px] overflow-auto">
                    <table className="w-full text-sm">
                      <thead className="sticky top-0 bg-[var(--surface)] text-[var(--ink-3)]">
                        <tr className="border-b border-[var(--line)]">
                          <th className="py-1.5 text-left font-semibold">สินค้า</th>
                          <th className="px-2 py-1.5 text-right font-semibold">จำนวน</th>
                          <th className="py-1.5 text-right font-semibold">ยอด</th>
                        </tr>
                      </thead>
                      <tbody>
                        {lines.slice(0, 300).map((r) => (
                          <tr key={r.id || r.name} className="border-b border-[var(--line)] last:border-0">
                            <td className="py-1.5 pr-2">
                              <span className="block leading-snug">{r.name}</span>
                              <span className="block text-xs text-[var(--ink-3)]">{r.id}{r.bills ? ` · ${r.bills} บิล` : ''}{shop === 'all' && r.shops.size > 1 ? ` · ${r.shops.size} สาขา` : ''}</span>
                            </td>
                            <td className="num whitespace-nowrap px-2 py-1.5 text-right">{r.qty.toLocaleString('th-TH', { maximumFractionDigits: 2 })} {r.unit}</td>
                            <td className="num whitespace-nowrap py-1.5 text-right font-semibold">{fmt(r.amount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {lines.length > 300 && <p className="py-2 text-center text-xs text-[var(--ink-3)]">แสดง 300 รายการแรก · ค้นหาเพื่อดูรายการอื่น</p>}
                    {!lines.length && <p className="py-6 text-center text-sm text-[var(--ink-3)]">ไม่มีรายการ</p>}
                  </div>
                </section>
              </div>
              <p className="flex items-center gap-1 text-xs text-[var(--ink-3)]"><TrendingUp size={13} />ยอดคือยอดขายสุทธิตามไฟล์เครื่องขาย (หักส่วนลดบิลแล้ว)</p>
            </>
          )}
        </>
      )}
    </div>
  );
}
