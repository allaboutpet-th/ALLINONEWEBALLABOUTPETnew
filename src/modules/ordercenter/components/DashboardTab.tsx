import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Package, AlertTriangle, Wallet, PackageCheck, CalendarCheck, ArrowRight } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { JaggedLineChart, DonutChart, BarChart } from '@/components/ui';
import { bangkokToday } from '@/lib/timezone';
import { TiltCard, CountUp, Sparkline, Delta, Panel } from '@/modules/dashboard/exec';
import type { ProblemCase, WarehouseDamage, PackingResult, DailyOrderLog, PlatformSection } from '../types';

type Tab = 'dashboard' | 'daily_orders' | 'problem_cases' | 'warehouse_damage' | 'packing_results';
type Range = '7' | '30' | '90';

const COLOR_HEX: Record<string, string> = { แดง: '#EF4444', ชมพู: '#EC4899', ม่วง: '#8B5CF6', ส้ม: '#F97316', เหลือง: '#F59E0B', เทา: '#94A3B8', ฟ้า: '#0EA5E9' };
const PLATFORM_HEX: Record<string, string> = { shopee: 'var(--brand)', lazada: 'var(--c-blue)', tiktok: 'var(--c-violet)', 'line oa': 'var(--c-green)' };

const shift = (ymd: string, n: number) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const thShort = (ymd: string) => new Date(`${ymd}T12:00:00+07:00`).toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short' });
const baht = (n: number) => `฿${Math.round(n).toLocaleString('th-TH')}`;
const int = (n: number) => Math.round(n).toLocaleString('th-TH');
export const isClosed = (s: string) => /ปิดเคส|เคลมสำเร็จ/.test(s);

export function DashboardTab({ onNavigate }: { onNavigate: (tab: Tab) => void }) {
  const today = bangkokToday();
  const [range, setRange] = useState<Range>('30');
  const [logs, setLogs] = useState<DailyOrderLog[]>([]);
  const [cases, setCases] = useState<ProblemCase[]>([]);
  const [damages, setDamages] = useState<WarehouseDamage[]>([]);
  const [packs, setPacks] = useState<PackingResult[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const [l, c, d, p] = await Promise.all([
        supabase.from('oc_daily_order_logs').select('*').order('log_date'),
        supabase.from('oc_problem_cases').select('*').order('case_date', { ascending: false }),
        supabase.from('oc_warehouse_damages').select('*'),
        supabase.from('oc_packing_results').select('*'),
      ]);
      setLogs((l.data ?? []) as DailyOrderLog[]);
      setCases((c.data ?? []) as ProblemCase[]);
      setDamages((d.data ?? []) as WarehouseDamage[]);
      setPacks((p.data ?? []) as PackingResult[]);
      setLoading(false);
    })();
  }, []);

  const n = Number(range);
  const from = shift(today, -(n - 1));
  const prevFrom = shift(from, -n);
  // One total per day (several logs for one day are summed, e.g. per branch).
  const perDay = new Map<string, number>();
  for (const l of logs) perDay.set(l.log_date, (perDay.get(l.log_date) ?? 0) + Number(l.total_orders || 0));
  const days = Array.from({ length: n }, (_, i) => shift(from, i));
  const series = days.map((d) => perDay.get(d) ?? 0);
  const rangeTotal = series.reduce((a, b) => a + b, 0);
  const prevTotal = Array.from({ length: n }, (_, i) => perDay.get(shift(prevFrom, i)) ?? 0).reduce((a, b) => a + b, 0);
  const todayOrders = perDay.get(today) ?? 0;

  const platform = new Map<string, number>();
  for (const l of logs) {
    if (l.log_date < from || l.log_date > today) continue;
    for (const s of ((l.platform_data as { sections?: PlatformSection[] })?.sections ?? [])) {
      const v = s.tables.reduce((t, tb) => t + tb.data.stores.reduce((u, st) => u + st.counts.reduce((w, x) => w + (x || 0), 0), 0), 0);
      platform.set(s.name, (platform.get(s.name) ?? 0) + v);
    }
  }

  const inRange = cases.filter((c) => c.case_date >= from);
  const open = cases.filter((c) => !isClosed(c.claim_status));
  const byType = new Map<string, number>();
  for (const c of inRange) { const k = c.request_type || 'ไม่ระบุ'; byType.set(k, (byType.get(k) ?? 0) + 1); }
  const types = [...byType.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  const typeMax = Math.max(1, ...types.map((t) => t[1]));

  const unpaid = damages.filter((d) => /ยังไม่/.test(d.payment_status));
  const unpaidSum = unpaid.reduce((t, d) => t + Number(d.damage_amount || 0), 0);
  const waiting = packs.filter((p) => /รอ/.test(p.status));

  const months = new Map<string, { paid: number; unpaid: number }>();
  for (const d of damages) {
    const m = d.damage_date.slice(0, 7);
    const e = months.get(m) ?? { paid: 0, unpaid: 0 };
    if (/ยังไม่/.test(d.payment_status)) e.unpaid += Number(d.damage_amount || 0); else e.paid += Number(d.damage_amount || 0);
    months.set(m, e);
  }
  const monthRows = [...months.entries()].sort().slice(-6);

  const kpis = [
    { label: `ออเดอร์ ${n} วัน`, value: rangeTotal, fmt: int, delta: prevTotal ? ((rangeTotal - prevTotal) / prevTotal) * 100 : null, icon: Package, go: 'daily_orders' as Tab, head: true },
    { label: 'ออเดอร์วันนี้', value: todayOrders, fmt: int, sub: todayOrders ? undefined : 'ยังไม่ได้บันทึก', icon: CalendarCheck, go: 'daily_orders' as Tab },
    { label: 'เคสที่ยังไม่ปิด', value: open.length, fmt: int, sub: `ทั้งหมด ${int(cases.length)} เคส`, icon: AlertTriangle, go: 'problem_cases' as Tab },
    { label: 'ค่าเสียหายค้างจ่าย', value: unpaidSum, fmt: baht, sub: `${unpaid.length} รายการ`, icon: Wallet, go: 'warehouse_damage' as Tab },
    { label: 'แพ็คกระป๋องรอคำตอบ', value: waiting.length, fmt: int, sub: `จาก ${packs.length} ออเดอร์`, icon: PackageCheck, go: 'packing_results' as Tab },
  ];

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="flex justify-end">
        <div className="flex gap-1 rounded-full bg-[var(--surface)] p-1 shadow-[inset_0_0_0_1px_var(--line)]">
          {(['7', '30', '90'] as Range[]).map((r) => (
            <button key={r} onClick={() => setRange(r)} aria-pressed={range === r} className={`relative min-h-[38px] rounded-full px-4 text-sm font-semibold ${range === r ? 'text-white' : 'text-[var(--ink-2)]'}`}>
              {range === r && <motion.span layoutId="oc-range" className="absolute inset-0 rounded-full" style={{ background: 'var(--brand-grad)' }} />}
              <span className="relative">{r} วัน</span>
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
        {kpis.map((k, i) => (
          <TiltCard key={k.label} delay={i * 0.05} onClick={() => onNavigate(k.go)}
            className={`rounded-[24px] p-4 ${k.head ? 'col-span-2 text-white shadow-[0_18px_40px_rgb(var(--brand-rgb)/.3)] lg:col-span-1' : 'm-card'} ${i === 4 ? 'col-span-2 lg:col-span-1' : ''}`}>
            {k.head && <span aria-hidden className="absolute inset-0" style={{ background: 'linear-gradient(150deg,#1F2430,#2B3142 55%,var(--brand-600))' }} />}
            <div className="relative">
              <div className="flex items-start justify-between gap-2">
                <p className={`text-sm font-medium ${k.head ? 'text-white/75' : 'text-[var(--ink-2)]'}`}>{k.label}</p>
                <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${k.head ? 'bg-white/15' : 'bg-[var(--brand-50)] text-[var(--brand)]'}`}><k.icon size={18} /></span>
              </div>
              <p className={`num mt-2 whitespace-nowrap text-[clamp(22px,5vw,30px)] font-extrabold leading-none ${k.head ? '' : 'text-[var(--ink)]'}`}>
                {loading ? '–' : <CountUp value={k.value} format={k.fmt} />}
              </p>
              <div className="mt-2 min-h-[22px] text-xs">
                {k.head ? <Delta pct={k.delta ?? null} label="vs ช่วงก่อน" onDark /> : <span className="text-[var(--ink-3)]">{k.sub}</span>}
              </div>
              {k.head && !loading && <div className="mt-2"><Sparkline values={series} color="#fff" height={40} /></div>}
            </div>
          </TiltCard>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-12">
        <Panel eyebrow="Orders" title="ออเดอร์รายวัน" className="lg:col-span-8"
          action={<button onClick={() => onNavigate('daily_orders')} className="inline-flex min-h-[36px] items-center gap-1 text-sm font-semibold text-[var(--link)]">ดูรายวัน <ArrowRight size={15} /></button>}>
          {loading ? <div className="h-[260px] animate-pulse rounded-2xl bg-[var(--bg)]" />
            : rangeTotal === 0 ? <Empty text='ยังไม่มีบันทึกออเดอร์ในช่วงนี้ — ไปที่ "บันทึกออเดอร์รายวัน" แล้วกด "ซิงก์ทั้งเดือน"' />
            : <JaggedLineChart data={days.map((d, i) => ({ label: thShort(d), value: series[i] }))} color="var(--brand)" height={260} valueFormatter={(v) => `${int(v)} ออเดอร์`} metricLabel="ออเดอร์" />}
        </Panel>
        <Panel eyebrow="Platforms" title="แยกตามแพลตฟอร์ม" className="lg:col-span-4" delay={0.05}>
          {platform.size === 0 ? <Empty text="ยังไม่มีข้อมูลในช่วงนี้" />
            : <DonutChart data={[...platform.entries()].filter(([, v]) => v > 0).map(([k, v]) => ({ label: k, value: v, color: PLATFORM_HEX[k.toLowerCase()] ?? 'var(--c-teal)' }))}
                centerLabel="ออเดอร์" centerValue={int([...platform.values()].reduce((a, b) => a + b, 0))} valueFormatter={(v) => `${int(v)} ออเดอร์`} />}
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-12">
        <Panel eyebrow="Cases" title={`ประเภทเคส ${n} วัน`} className="lg:col-span-5">
          {types.length === 0 ? <Empty text="ไม่มีเคสในช่วงนี้" /> : (
            <ol className="space-y-3">
              {types.map(([t, v], i) => (
                <li key={t}>
                  <div className="flex items-start justify-between gap-3 text-sm">
                    <span className="break-words font-medium text-[var(--ink)]">{t}</span>
                    <span className="num shrink-0 font-bold text-[var(--ink)]">{v}</span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-[var(--bg)]">
                    <motion.div className="h-full rounded-full" style={{ background: 'var(--brand-grad)' }} initial={{ width: 0 }} whileInView={{ width: `${(v / typeMax) * 100}%` }} viewport={{ once: true }} transition={{ delay: i * 0.06, duration: 0.7 }} />
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Panel>
        <Panel eyebrow="Open cases" title="เคสที่ยังไม่ปิดล่าสุด" className="lg:col-span-7" delay={0.05}
          action={<button onClick={() => onNavigate('problem_cases')} className="inline-flex min-h-[36px] items-center gap-1 text-sm font-semibold text-[var(--link)]">ดูทั้งหมด <ArrowRight size={15} /></button>}>
          {open.length === 0 ? <Empty text="ไม่มีเคสค้าง เยี่ยมมาก" /> : (
            <ul className="divide-y divide-[var(--line)]">
              {open.slice(0, 6).map((c) => (
                <li key={c.id}>
                  <button onClick={() => onNavigate('problem_cases')} className="flex w-full items-start gap-3 py-3 text-left">
                    <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: COLOR_HEX[c.request_type_color] ?? 'var(--brand)' }} />
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-sm font-semibold text-[var(--ink)]">{c.product_name || c.order_number || '—'}</span>
                      <span className="block break-words text-xs text-[var(--ink-3)]">{thShort(c.case_date)} · {c.platform} · {c.request_type}</span>
                    </span>
                    {c.claim_status && <span className="shrink-0 rounded-lg bg-amber-500/15 px-2 py-1 text-xs font-semibold text-amber-700 dark:text-amber-400">{c.claim_status.split(',')[0]}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel eyebrow="Warehouse damage" title="ค่าเสียหายคลังรายเดือน"
        action={<button onClick={() => onNavigate('warehouse_damage')} className="inline-flex min-h-[36px] items-center gap-1 text-sm font-semibold text-[var(--link)]">ดูรายการ <ArrowRight size={15} /></button>}>
        {monthRows.length === 0 ? <Empty text="ยังไม่มีค่าเสียหาย" />
          : <BarChart height={220} valueFormatter={baht} data={monthRows.map(([m, v]) => ({
              label: new Date(`${m}-15T12:00:00+07:00`).toLocaleDateString('th-TH', { month: 'short', year: '2-digit' }),
              values: [{ name: 'จ่ายแล้ว', value: v.paid, color: 'var(--c-green)' }, { name: 'ยังไม่จ่าย', value: v.unpaid, color: '#E5383B' }],
            }))} />}
      </Panel>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="rounded-2xl bg-[var(--bg)] px-4 py-10 text-center text-sm text-[var(--ink-3)]">{text}</p>;
}
