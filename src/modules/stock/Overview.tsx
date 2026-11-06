import { useMemo, useState, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { ChevronRight } from 'lucide-react';
import { CountUp } from '@/modules/dashboard/exec';
import { EXPIRY_DAYS, daysTo, lotLabel, lotsIn, qtyOf, statusOf, unitOf, valueOf, type SItem } from './data';
import { Thumb, baht, ease, num, useStock } from './parts';

type F = { status?: 'low' | 'out' | 'expiring'; brand?: string };

/** Stock at a glance: four numbers, what needs attention, and where the money sits. Calm, neutral, one accent colour. */
export function Overview({ onFilter }: { onFilter: (f: F) => void }) {
  const { items, branch, setBranch, branchList, open } = useStock();
  const [allBrands, setAllBrands] = useState(false);

  const s = useMemo(() => {
    const live = items.filter((i) => !branch || lotsIn(i, branch).length > 0);
    const value = live.reduce((t, i) => t + valueOf(i, branch), 0);
    const units = live.reduce((t, i) => t + qtyOf(i, branch), 0);
    const need = live.filter((i) => statusOf(i, branch) !== 'ok')
      .sort((a, b) => qtyOf(a, branch) / (a.min || 1) - qtyOf(b, branch) / (b.min || 1));
    const exp = live.flatMap((i) => lotsIn(i, branch).filter((l) => l.qty > 0 && l.expiry && daysTo(l.expiry) <= EXPIRY_DAYS).map((l) => ({ i, l })))
      .sort((a, b) => a.l.expiry!.localeCompare(b.l.expiry!));
    const brands = new Map<string, { value: number; n: number }>();
    for (const i of live) {
      const k = i.brand || 'ไม่ระบุบริษัท';
      const b = brands.get(k) ?? { value: 0, n: 0 };
      b.value += valueOf(i, branch); b.n++;
      brands.set(k, b);
    }
    const byBrand = [...brands.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.value - a.value);
    const byBranch = branchList.map((b) => ({ ...b, value: items.reduce((t, i) => t + valueOf(i, b.id), 0) })).filter((b) => b.value > 0);
    return { live, value, units, need, exp, byBrand, byBranch };
  }, [items, branch, branchList]);

  const maxBrand = s.byBrand[0]?.value || 1;
  const brands = allBrands ? s.byBrand : s.byBrand.slice(0, 8);

  return (
    <div className="space-y-4">
      {branchList.length > 1 && (
        <div className="flex items-center justify-end gap-2">
          <span className="text-sm text-[var(--ink-3)]">สาขา</span>
          <select value={branch ?? ''} onChange={(e) => setBranch(e.target.value || null)} aria-label="สาขา"
            className="h-10 rounded-xl border-0 bg-[var(--surface)] py-0 pl-3 pr-8 text-sm font-medium text-[var(--ink)] ring-1 ring-inset ring-[var(--line)] focus:ring-2 focus:ring-[var(--brand)]">
            <option value="">ทุกสาขา</option>
            {branchList.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </div>
      )}

      {/* Four numbers */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3 lg:grid-cols-4">
        <Stat i={0} label="มูลค่าค้างคลัง (ทุน)" value={s.value} fmt={(n) => baht(Math.round(n))} accent />
        <Stat i={1} label="สินค้าในคลัง" value={s.live.length} fmt={(n) => num(Math.round(n))} unit="รายการ" sub={`${num(s.units)} ชิ้น`} />
        <Stat i={2} label="ต้องเติม" value={s.need.length} fmt={(n) => num(Math.round(n))} unit="รายการ" warn={s.need.length > 0} onClick={() => onFilter({ status: 'low' })} />
        <Stat i={3} label={`หมดอายุใน ${EXPIRY_DAYS} วัน`} value={s.exp.length} fmt={(n) => num(Math.round(n))} unit="ล็อต" warn={s.exp.length > 0} onClick={() => onFilter({ status: 'expiring' })} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="ต้องเติม" count={s.need.length} more={s.need.length > 6 ? () => onFilter({ status: 'low' }) : undefined} empty="ของครบทุกตัว">
          {s.need.slice(0, 6).map((i) => {
            const q = qtyOf(i, branch);
            return <Line key={i.id} item={i} sub={`ขั้นต่ำ ${i.min} ${unitOf(i)}`} onClick={() => open(i)}
              right={<span className="num text-[15px] font-bold" style={{ color: q <= 0 ? 'var(--danger)' : '#B45309' }}>{q <= 0 ? 'หมด' : `เหลือ ${num(q)}`}</span>} />;
          })}
        </Section>

        <Section title="ใกล้หมดอายุ" count={s.exp.length} more={s.exp.length > 6 ? () => onFilter({ status: 'expiring' }) : undefined} empty="ไม่มีของใกล้หมดอายุ">
          {s.exp.slice(0, 6).map(({ i, l }) => {
            const d = daysTo(l.expiry!);
            return <Line key={l.id} item={i} sub={`${lotLabel(l)} · ${num(l.qty)} ${unitOf(i)}`} onClick={() => open(i)}
              right={<span className="num text-sm font-semibold" style={{ color: d <= 30 ? 'var(--danger)' : '#B45309' }}>{d < 0 ? 'หมดอายุแล้ว' : `อีก ${d} วัน`}</span>} />;
          })}
        </Section>
      </div>

      <div className={`grid gap-4 ${!branch && s.byBranch.length > 1 ? 'lg:grid-cols-[1.6fr_1fr]' : ''}`}>
        <Section title="ทุนค้างแยกบริษัท" count={s.byBrand.length} empty="ยังไม่มีสินค้า">
          <ul className="space-y-1">
            {brands.map((b, n) => (
              <li key={b.name}>
                <button onClick={() => onFilter({ brand: b.name === 'ไม่ระบุบริษัท' ? '' : b.name })}
                  className="grid w-full grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-[var(--bg)] sm:grid-cols-[minmax(0,12rem)_1fr_auto]">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-[var(--ink)]">{b.name}</span>
                    <span className="text-xs text-[var(--ink-3)]">{b.n} รายการ</span>
                  </span>
                  <span className="h-2 overflow-hidden rounded-full bg-[var(--bg)]">
                    <motion.span className="block h-full rounded-full bg-[var(--brand)]" style={{ opacity: 0.85 - Math.min(n, 6) * 0.08 }}
                      initial={{ width: 0 }} whileInView={{ width: `${Math.max(2, (b.value / maxBrand) * 100)}%` }} viewport={{ once: true }} transition={{ duration: 0.7, delay: n * 0.04, ease }} />
                  </span>
                  <span className="num text-right text-sm font-semibold text-[var(--ink)]">{baht(Math.round(b.value))}</span>
                </button>
              </li>
            ))}
          </ul>
          {s.byBrand.length > 8 && (
            <button onClick={() => setAllBrands((v) => !v)} className="mt-2 min-h-[40px] px-2 text-sm font-medium text-[var(--brand)]">
              {allBrands ? 'ย่อ' : `ดูทั้งหมด ${s.byBrand.length} บริษัท`}
            </button>
          )}
        </Section>

        {!branch && s.byBranch.length > 1 && (
          <Section title="ทุนค้างแยกสาขา" count={s.byBranch.length}>
            <ul className="divide-y divide-[var(--line)]">
              {s.byBranch.map((b) => (
                <li key={b.id}>
                  <button onClick={() => setBranch(b.id)} className="flex w-full items-center gap-3 px-2 py-3 text-left transition-colors hover:bg-[var(--bg)]">
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-[var(--ink)]">{b.name}</span>
                      <span className="num text-xs text-[var(--ink-3)]">{Math.round((b.value / (s.value || 1)) * 100)}% ของทั้งหมด</span>
                    </span>
                    <span className="num text-sm font-semibold text-[var(--ink)]">{baht(Math.round(b.value))}</span>
                    <ChevronRight size={16} className="text-[var(--ink-3)]" />
                  </button>
                </li>
              ))}
            </ul>
          </Section>
        )}
      </div>
    </div>
  );
}

function Stat({ i, label, value, fmt, unit, sub, accent, warn, onClick }: {
  i: number; label: string; value: number; fmt: (n: number) => string; unit?: string; sub?: string; accent?: boolean; warn?: boolean; onClick?: () => void;
}) {
  const Tag = onClick ? motion.button : motion.div;
  return (
    <Tag onClick={onClick} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05, ease, duration: 0.4 }}
      className={`min-w-0 rounded-2xl bg-[var(--surface)] p-3 text-left sm:p-4 ring-1 ring-inset ring-[var(--line)] ${onClick ? 'transition-colors hover:bg-[var(--bg)]' : ''} ${accent ? 'col-span-3 lg:col-span-1' : ''}`}>
      <p className="text-xs font-medium text-[var(--ink-3)]">{label}</p>
      <p className="num mt-1 text-xl font-bold leading-tight sm:text-2xl" style={{ color: accent ? 'var(--brand)' : warn ? '#B45309' : 'var(--ink)' }}>
        <CountUp value={value} format={fmt} />{unit && <span className="ml-1 text-xs font-normal text-[var(--ink-3)]">{unit}</span>}
      </p>
      {sub && <p className="num mt-0.5 text-xs text-[var(--ink-3)]">{sub}</p>}
    </Tag>
  );
}

function Section({ title, count, more, empty, children }: { title: string; count: number; more?: () => void; empty?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl bg-[var(--surface)] p-2 ring-1 ring-inset ring-[var(--line)] sm:p-3">
      <header className="flex items-center justify-between gap-2 px-2 pb-1 pt-1">
        <h3 className="text-[15px] font-semibold text-[var(--ink)]">{title} <span className="num font-normal text-[var(--ink-3)]">{count}</span></h3>
        {more && <button onClick={more} className="inline-flex min-h-[36px] items-center text-sm font-medium text-[var(--brand)]">ดูทั้งหมด<ChevronRight size={16} /></button>}
      </header>
      {count === 0 && empty ? <p className="px-2 py-6 text-center text-sm text-[var(--ink-3)]">{empty}</p> : children}
    </section>
  );
}

function Line({ item, sub, right, onClick }: { item: SItem; sub: string; right: ReactNode; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left transition-colors hover:bg-[var(--bg)]">
      <Thumb item={item} size={40} className="!rounded-xl" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-[var(--ink)]">{item.name}</span>
        <span className="num block truncate text-xs text-[var(--ink-3)]">{sub}</span>
      </span>
      <span className="shrink-0 text-right">{right}</span>
    </button>
  );
}
