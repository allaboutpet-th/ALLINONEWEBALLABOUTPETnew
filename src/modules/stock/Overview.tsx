import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, Building2, CalendarClock, ChevronRight, Layers, PackageX, Warehouse } from 'lucide-react';
import { CountUp, Panel } from '@/modules/dashboard/exec';
import { EXPIRY_DAYS, daysTo, lotLabel, lotsIn, nearestExpiry, qtyOf, statusOf, unitOf, valueOf, type SItem } from './data';
import { BranchChips, ExpiryChip, Thumb, baht, ease, num, useStock } from './parts';

/** Stock dashboard: value held (at cost), what is running low, what expires soon, and value by company. */
export function Overview({ onFilter }: { onFilter: (f: { status?: 'low' | 'out' | 'expiring'; brand?: string }) => void }) {
  const { items, branch, setBranch, branchList, open } = useStock();
  const [brandOpen, setBrandOpen] = useState(false);

  const s = useMemo(() => {
    const live = items.filter((i) => lotsIn(i, branch).length > 0 || !branch);
    const value = live.reduce((t, i) => t + valueOf(i, branch), 0);
    const units = live.reduce((t, i) => t + qtyOf(i, branch), 0);
    const low = live.filter((i) => statusOf(i, branch) === 'low').sort((a, b) => qtyOf(a, branch) / (a.min || 1) - qtyOf(b, branch) / (b.min || 1));
    const out = live.filter((i) => statusOf(i, branch) === 'out');
    const expLots = live.flatMap((i) => lotsIn(i, branch).filter((l) => l.qty > 0 && l.expiry && daysTo(l.expiry) <= EXPIRY_DAYS).map((l) => ({ i, l })))
      .sort((a, b) => a.l.expiry!.localeCompare(b.l.expiry!));
    const brands = new Map<string, { value: number; units: number; n: number }>();
    for (const i of live) {
      const k = i.brand || 'ไม่ระบุบริษัท';
      const b = brands.get(k) ?? { value: 0, units: 0, n: 0 };
      b.value += valueOf(i, branch); b.units += qtyOf(i, branch); b.n++;
      brands.set(k, b);
    }
    const byBrand = [...brands.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.value - a.value);
    const byBranch = branchList.map((b) => ({ ...b, value: items.reduce((t, i) => t + valueOf(i, b.id), 0), units: items.reduce((t, i) => t + qtyOf(i, b.id), 0) })).filter((b) => b.value > 0 || b.units > 0);
    const lots = live.reduce((t, i) => t + lotsIn(i, branch).filter((l) => l.qty > 0).length, 0);
    return { live, value, units, low, out, expLots, byBrand, byBranch, lots };
  }, [items, branch, branchList]);

  const maxBrand = s.byBrand[0]?.value || 1;
  const brands = brandOpen ? s.byBrand : s.byBrand.slice(0, 6);
  const ticker = [...s.out.map((i) => ({ i, t: 'หมดแล้ว', c: 'var(--danger)' })), ...s.low.map((i) => ({ i, t: `เหลือ ${qtyOf(i, branch)}`, c: '#D97706' })),
    ...s.expLots.slice(0, 10).map(({ i, l }) => ({ i, t: `หมดอายุ${daysTo(l.expiry!) < 0 ? 'แล้ว' : ` อีก ${daysTo(l.expiry!)} วัน`}`, c: 'var(--danger)' }))];

  return (
    <div className="space-y-4">
      <BranchChips id="ov" value={branch} onChange={setBranch} allowAll />

      {/* Hero: value held at cost */}
      <motion.section initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ ease, duration: 0.6 }}
        className="relative overflow-hidden rounded-[28px] p-5 text-white shadow-[0_24px_60px_-20px_rgb(var(--brand-rgb)/.6)] sm:p-7" style={{ background: 'var(--brand-grad)' }}>
        <Cubes />
        <p className="relative text-sm font-semibold text-white/80">มูลค่าค้างคลัง (ราคาทุน)</p>
        <p className="num relative mt-1 text-[40px] font-black leading-none tracking-tight sm:text-[56px]"><CountUp value={s.value} format={(n) => baht(Math.round(n))} /></p>
        <div className="relative mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { k: 'สินค้า', v: s.live.length, u: 'รายการ' },
            { k: 'จำนวนรวม', v: s.units, u: 'ชิ้น' },
            { k: 'ล็อตที่มีของ', v: s.lots, u: 'ล็อต' },
            { k: 'ต้องดูแล', v: s.low.length + s.out.length + s.expLots.length, u: 'จุด' },
          ].map((c, n) => (
            <motion.div key={c.k} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + n * 0.06, ease }}
              className="rounded-2xl bg-white/15 p-3 backdrop-blur-sm">
              <p className="text-xs text-white/75">{c.k}</p>
              <p className="num text-xl font-extrabold"><CountUp value={c.v} format={(x) => num(Math.round(x))} /> <span className="text-xs font-semibold text-white/70">{c.u}</span></p>
            </motion.div>
          ))}
        </div>
      </motion.section>

      {/* Running alert ticker */}
      {ticker.length > 0 && (
        <div className="marquee-pause m-card relative overflow-hidden py-2.5" aria-label="แจ้งเตือนสต็อก">
          <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-10 bg-gradient-to-r from-[var(--surface)] to-transparent" />
          <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-10 bg-gradient-to-l from-[var(--surface)] to-transparent" />
          <div className="animate-marquee flex w-max gap-3 motion-reduce:animate-none" style={{ animationDuration: `${Math.max(20, ticker.length * 5)}s` }}>
            {[...ticker, ...ticker].map((t, n) => (
              <button key={n} onClick={() => open(t.i)} aria-hidden={n >= ticker.length} tabIndex={n >= ticker.length ? -1 : 0}
                className="flex shrink-0 items-center gap-2 rounded-full bg-[var(--bg)] py-1 pl-1 pr-3 text-sm">
                <Thumb item={t.i} size={28} className="!rounded-full" />
                <span className="max-w-[14rem] truncate font-semibold text-[var(--ink)]">{t.i.name}</span>
                <span className="font-bold" style={{ color: t.c }}>{t.t}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Value by company */}
        <Panel eyebrow="ค้างคลังตามบริษัท" title={<><Building2 size={18} className="text-[var(--brand)]" />ทุนจมอยู่กับบริษัทไหน</>} className="lg:row-span-2">
          {s.byBrand.length === 0 ? <p className="py-6 text-center text-sm text-[var(--ink-3)]">ยังไม่มีสินค้า</p> : (
            <ul className="space-y-2.5">
              {brands.map((b, n) => (
                <li key={b.name}>
                  <button onClick={() => onFilter({ brand: b.name === 'ไม่ระบุบริษัท' ? '' : b.name })} className="group w-full text-left">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-2 font-semibold text-[var(--ink)]">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: `hsl(${(n * 47) % 360} 70% 52%)` }} />
                        <span className="truncate">{b.name}</span>
                        <span className="shrink-0 text-xs font-normal text-[var(--ink-3)]">{b.n} รายการ · {num(b.units)} ชิ้น</span>
                      </span>
                      <span className="num shrink-0 font-extrabold text-[var(--ink)]">{baht(Math.round(b.value))}</span>
                    </div>
                    <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-[var(--bg)]">
                      <motion.div className="h-full rounded-full group-hover:brightness-110" style={{ background: `hsl(${(n * 47) % 360} 70% 52%)` }}
                        initial={{ width: 0 }} whileInView={{ width: `${(b.value / maxBrand) * 100}%` }} viewport={{ once: true }} transition={{ delay: 0.1 + n * 0.05, duration: 0.8, ease }} />
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {s.byBrand.length > 6 && <button onClick={() => setBrandOpen((v) => !v)} className="mt-3 min-h-[40px] text-sm font-semibold text-[var(--brand)]">{brandOpen ? 'ย่อ' : `ดูทั้งหมด ${s.byBrand.length} บริษัท`}</button>}
        </Panel>

        {/* Low / out */}
        <Panel eyebrow="สต็อกต่ำ" title={<><AlertTriangle size={18} className="text-amber-500" />ใกล้หมด {s.low.length} · หมด {s.out.length}</>}
          action={(s.low.length + s.out.length) > 0 && <button onClick={() => onFilter({ status: 'low' })} className="inline-flex min-h-[36px] items-center text-sm font-semibold text-[var(--brand)]">ทั้งหมด<ChevronRight size={16} /></button>}>
          <AlertList rows={[...s.out, ...s.low].slice(0, 6).map((i) => ({ i, right: <QtyLeft item={i} branch={branch} /> }))} empty="ของครบทุกตัว" icon={<PackageX size={22} />} />
        </Panel>

        {/* Expiring */}
        <Panel eyebrow={`หมดอายุภายใน ${EXPIRY_DAYS} วัน`} title={<><CalendarClock size={18} className="text-[var(--danger)]" />ใกล้หมดอายุ {s.expLots.length} ล็อต</>}
          action={s.expLots.length > 0 && <button onClick={() => onFilter({ status: 'expiring' })} className="inline-flex min-h-[36px] items-center text-sm font-semibold text-[var(--brand)]">ทั้งหมด<ChevronRight size={16} /></button>}>
          <AlertList rows={s.expLots.slice(0, 6).map(({ i, l }) => ({
            i, sub: `${lotLabel(l)} · ${num(l.qty)} ${unitOf(i)}`, right: <ExpiryChip date={l.expiry} />,
          }))} empty="ไม่มีของใกล้หมดอายุ" icon={<CalendarClock size={22} />} />
        </Panel>
      </div>

      {!branch && s.byBranch.length > 1 && (
        <Panel eyebrow="แยกสาขา" title={<><Warehouse size={18} className="text-[var(--brand)]" />ค้างคลังแต่ละสาขา</>}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {s.byBranch.map((b, n) => (
              <motion.button key={b.id} onClick={() => setBranch(b.id)} whileHover={{ y: -3 }} initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: n * 0.05, ease }}
                className="rounded-2xl bg-[var(--bg)] p-4 text-left ring-1 ring-inset ring-[var(--line)]">
                <p className="font-bold text-[var(--ink)]">{b.name}</p>
                <p className="num mt-1 text-2xl font-black text-[var(--ink)]">{baht(Math.round(b.value))}</p>
                <p className="num text-xs text-[var(--ink-3)]">{num(b.units)} ชิ้น · {Math.round((b.value / (s.value || 1)) * 100)}% ของทั้งหมด</p>
              </motion.button>
            ))}
          </div>
        </Panel>
      )}

      {/* Most value held, as a lot-aware leaderboard */}
      <Panel eyebrow="ทุนจมมากสุด" title={<><Layers size={18} className="text-[var(--brand)]" />10 อันดับมูลค่าค้างคลัง</>}>
        <ol className="divide-y divide-[var(--line)]">
          {[...s.live].sort((a, b) => valueOf(b, branch) - valueOf(a, branch)).slice(0, 10).filter((i) => valueOf(i, branch) > 0).map((i, n) => (
            <li key={i.id}>
              <button onClick={() => open(i)} className="flex w-full items-center gap-3 py-2.5 text-left">
                <span className="num w-6 text-center text-sm font-black text-[var(--ink-3)]">{n + 1}</span>
                <Thumb item={i} size={40} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-[var(--ink)]">{i.name}</span>
                  <span className="text-xs text-[var(--ink-3)]">{num(qtyOf(i, branch))} {unitOf(i)} · {lotsIn(i, branch).filter((l) => l.qty > 0).length} ล็อต{nearestExpiry(i, branch) ? ` · หมดอายุเร็วสุด ${nearestExpiry(i, branch)}` : ''}</span>
                </span>
                <span className="num font-extrabold text-[var(--ink)]">{baht(Math.round(valueOf(i, branch)))}</span>
              </button>
            </li>
          ))}
        </ol>
      </Panel>
    </div>
  );
}

function QtyLeft({ item, branch }: { item: SItem; branch: string | null }) {
  const q = qtyOf(item, branch);
  return <span className="num text-right"><span className="block font-extrabold" style={{ color: q <= 0 ? 'var(--danger)' : '#D97706' }}>{num(q)}</span><span className="text-[11px] text-[var(--ink-3)]">ขั้นต่ำ {item.min}</span></span>;
}

function AlertList({ rows, empty, icon }: { rows: { i: SItem; sub?: string; right: React.ReactNode }[]; empty: string; icon: React.ReactNode }) {
  const { open } = useStock();
  if (!rows.length) return <div className="flex items-center gap-3 rounded-2xl bg-emerald-500/10 p-4 text-emerald-700 dark:text-emerald-300">{icon}<span className="font-semibold">{empty}</span></div>;
  return (
    <ul className="space-y-1">
      {rows.map(({ i, sub, right }, n) => (
        <motion.li key={`${i.id}-${n}`} initial={{ opacity: 0, x: -8 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ delay: n * 0.04, ease }}>
          <button onClick={() => open(i)} className="flex w-full items-center gap-3 rounded-2xl p-2 text-left transition hover:bg-[var(--bg)]">
            <Thumb item={i} size={44} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold text-[var(--ink)]">{i.name}</span>
              <span className="text-xs text-[var(--ink-3)]">{sub ?? `${i.brand || '—'} · SKU ${i.sku || '—'}`}</span>
            </span>
            {right}
          </button>
        </motion.li>
      ))}
    </ul>
  );
}

/** Slowly turning isometric boxes in the hero (pure CSS transforms; still under reduced motion). */
function Cubes() {
  return (
    <div aria-hidden className="pointer-events-none absolute -right-6 -top-6 h-48 w-48 opacity-30 sm:right-6 sm:top-4 sm:opacity-40" style={{ perspective: 600 }}>
      {[0, 1, 2].map((n) => (
        <motion.div key={n} className="absolute rounded-2xl border-2 border-white/70 bg-white/10"
          style={{ width: 70 - n * 12, height: 70 - n * 12, left: 30 + n * 46, top: 20 + (n % 2) * 60, transformStyle: 'preserve-3d' }}
          animate={{ rotateX: [20, 40, 20], rotateY: [0, 360], y: [0, -10, 0] }}
          transition={{ duration: 14 + n * 4, repeat: Infinity, ease: 'linear' }} />
      ))}
    </div>
  );
}
