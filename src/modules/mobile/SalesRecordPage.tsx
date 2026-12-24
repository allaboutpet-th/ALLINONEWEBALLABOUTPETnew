import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Store, ChevronDown, ChevronLeft, ChevronRight, Check, Receipt, Clock, Calendar, CheckCircle2, BookOpen } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useNav } from '@/components/mobile/Layout';
import { Chips, PillBars, Segmented, Sheet, Spinner } from '@/components/mobile/ui';
import { NoAccess } from '@/components/NoAccess';
import { supabase } from '@/lib/supabase';
import { saveSalesRecord } from '@/modules/sales/saveSalesRecord';
import type { SalesRecord } from '@/lib/types';
import { baht, isoDate, useSalesBranch, weekDays } from './lib';
import { PosImportCard } from './PosImportCard';
import { MissingReminder } from './MissingReminder';
import { isBuddy } from '@/lib/branchKind';

type Who = { full_name: string | null } | null;
type DailySale = SalesRecord & { branches?: { name: string } | null; creator?: Who; updater?: Who };
// Every record the account may see (RLS limits it by sales access), not only its own:
// imported and older rows have no created_by / updated_by, so an own-only filter hid them.
const SELECT = '*, branches(name), creator:profiles!created_by(full_name), updater:profiles!updated_by(full_name)';

const DAY = ['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.'];
const dt = (s: DailySale) =>
  new Date(s.updated_at || s.created_at).toLocaleString('th-TH', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const sum = (rows: DailySale[]) => rows.reduce((t, r) => t + Number(r.total_amount), 0);

/* ------------------------------------------------------------------ */
/* Tab: บันทึกยอดขาย                                                   */
/* ------------------------------------------------------------------ */
export function SalesRecordPage() {
  const { branches, access } = useAuth();
  const { go } = useNav();
  const [branchId, setBranchId] = useSalesBranch();
  const [pickBranch, setPickBranch] = useState(false);
  const [mine, setMine] = useState<DailySale[]>([]);
  const [branchWeek, setBranchWeek] = useState<DailySale[]>([]);
  const [reload, setReload] = useState(0);

  const days = useMemo(() => weekDays(new Date()), []);
  const branch = branches.find((b) => b.id === branchId);

  useEffect(() => {
    if (!branchId) return;
    supabase
      .from('sales_records')
      .select(SELECT)
      .eq('branch_id', branchId)
      .order('date', { ascending: false })
      .limit(3)
      .then(({ data }) => setMine((data ?? []) as DailySale[]));
  }, [branchId, reload]);

  useEffect(() => {
    if (!branchId) return;
    supabase
      .from('sales_records')
      .select('*')
      .eq('branch_id', branchId)
      .gte('date', isoDate(days[0]))
      .lte('date', isoDate(days[6]))
      .then(({ data }) => setBranchWeek((data ?? []) as DailySale[]));
  }, [branchId, days, reload]);

  const todayIdx = (new Date().getDay() + 6) % 7;
  const bars = days.map((d, i) => ({
    label: String(d.getDate()),
    sub: DAY[i],
    value: sum(branchWeek.filter((s) => s.date === isoDate(d))),
  }));
  const weekTotal = sum(branchWeek);
  const activeDays = bars.filter((b) => b.value > 0).length;

  if (access.sales === 'none') return <NoAccess moduleName="ยอดขาย" />;

  return (
    <div className="px-4 safe-top">
      <header className="flex items-start justify-between gap-3 pb-5 pt-6">
        <div>
          <h1 className="text-[30px] font-bold leading-tight">บันทึกยอดขาย</h1>
          <p className="mt-1 text-[16px] text-[var(--ink-2)]">บันทึกยอดหน้าร้านประจำวันของคุณ</p>
        </div>
        <button type="button" onClick={() => go('sales-import-guide')} className="m-btn-ghost mt-1 inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold text-[var(--link)]">
          <BookOpen size={17} />คู่มือ
        </button>
      </header>

      {/* Branch banner */}
      <motion.button
        whileTap={{ scale: 0.98 }}
        onClick={() => setPickBranch(true)}
        className="relative w-full overflow-hidden rounded-[22px] p-5 text-left text-white shadow-[0_10px_24px_rgb(var(--brand-rgb)/.25)]"
        style={{ background: 'var(--brand-grad)' }}
      >
        <span className="pointer-events-none absolute -right-8 -top-10 h-36 w-36 rounded-full bg-white/15" />
        <span className="pointer-events-none absolute -bottom-12 right-16 h-28 w-28 rounded-full bg-white/10" />
        <span className="relative flex items-center gap-3">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/20">
            <Store size={26} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm text-white/85">กำลังบันทึกให้สาขา</span>
            <span className="block truncate text-[22px] font-bold">{branch?.name || 'เลือกสาขา'}</span>
          </span>
        </span>
        <span className="relative mt-4 inline-flex min-h-[40px] items-center gap-1 rounded-full bg-white px-4 text-[15px] font-semibold text-[var(--brand)]">
          เปลี่ยนสาขา <ChevronDown size={18} />
        </span>
      </motion.button>

      {/* Record form */}
      <MissingReminder />
      <SaleForm branchId={branchId || null} canEdit={access.sales === 'full'} onSaved={() => setReload((r) => r + 1)} />
      {access.sales === 'full' && <PosImportCard fallbackBranch={branchId || null} onSaved={() => setReload((r) => r + 1)} />}

      {/* History */}
      <section className="m-card mt-5 px-4 pb-2 pt-4">
        <div className="flex items-center justify-between">
          <h2 className="text-[19px] font-semibold">ประวัติการบันทึก</h2>
          <button onClick={() => go('sales-history')} className="min-h-[44px] px-1 text-[15px] font-medium text-[var(--link)]">
            ดูทั้งหมด
          </button>
        </div>
        {mine.length === 0 ? (
          <p className="py-6 text-center text-[var(--ink-3)]">ยังไม่มีการบันทึก</p>
        ) : (
          mine.map((s) => <SaleRow key={s.id} s={s} />)
        )}
      </section>

      {/* This week */}
      <section className="m-card mt-5 p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-[19px] font-semibold">ยอดขายในสัปดาห์นี้</h2>
            <p className="text-sm text-[var(--ink-3)]">ยอดรวมของสาขา {branch?.name || '-'}</p>
          </div>
          <button onClick={() => go('sales-stats')} className="min-h-[44px] shrink-0 px-1 text-[15px] font-medium text-[var(--link)]">
            ดูทั้งหมด
          </button>
        </div>
        <div className="my-4 grid grid-cols-2 gap-3">
          <div>
            <p className="text-sm text-[var(--ink-2)]">ยอดขายทั้งหมด</p>
            <p className="num text-[20px] font-bold">{baht(weekTotal)}</p>
          </div>
          <div>
            <p className="text-sm text-[var(--ink-2)]">เฉลี่ยต่อวัน</p>
            <p className="num text-[20px] font-bold">{baht(activeDays ? weekTotal / activeDays : 0)}</p>
          </div>
        </div>
        <PillBars data={bars} highlight={todayIdx} height={130} />
      </section>

      <Sheet open={pickBranch} onClose={() => setPickBranch(false)} title="เลือกสาขาที่จะบันทึก">
        <p className="-mt-2 mb-3 text-sm text-[var(--ink-2)]">ระบบจะจำสาขานี้ไว้ให้บัญชีของคุณ</p>
        <div className="space-y-2">
          {branches.filter((b) => b.is_active && !isBuddy(b)).map((b) => (
            <button
              key={b.id}
              onClick={() => {
                setBranchId(b.id);
                setPickBranch(false);
              }}
              className={`flex min-h-[56px] w-full items-center gap-3 rounded-2xl px-4 text-left ${b.id === branchId ? 'bg-[var(--brand-50)] text-[var(--brand-600)]' : 'bg-[var(--bg)] text-[var(--ink)]'}`}
            >
              <span className="flex-1 font-semibold">{b.name}</span>
              {b.id === branchId && <Check size={20} />}
            </button>
          ))}
        </div>
      </Sheet>
    </div>
  );
}

function SaleForm({ branchId, canEdit, onSaved }: { branchId: string | null; canEdit: boolean; onSaved: () => void }) {
  const { user } = useAuth();
  const blank = { date: isoDate(new Date()), storefront: '', line: '', line_oa: '', bills: '', note: '' };
  const [f, setF] = useState(blank);
  const [target, setTarget] = useState(0);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Same rule as the desktop form: reuse the branch's latest target.
  useEffect(() => {
    if (!branchId) return;
    supabase
      .from('sales_records')
      .select('target_amount')
      .eq('branch_id', branchId)
      .order('date', { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data }) => setTarget(Number((data as { target_amount: number } | null)?.target_amount) || 0));
  }, [branchId]);

  const n = (v: string) => parseFloat(v) || 0;
  const total = n(f.storefront) + n(f.line) + n(f.line_oa);
  const bills = parseInt(f.bills) || 0;
  const pct = target > 0 ? (total / target) * 100 : 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !branchId || total <= 0 || saving) return;
    setSaving(true);
    setMsg(null);
    try {
      await saveSalesRecord({
        branch_id: branchId,
        date: f.date,
        total_amount: total,
        bill_count: bills,
        amount_storefront: n(f.storefront),
        amount_line_branch: n(f.line),
        amount_line_oa: n(f.line_oa),
        target_amount: target,
        note: f.note || null,
        created_by: user.id,
        updated_by: user.id,
      });
      setF(blank);
      setMsg({ ok: true, text: `บันทึกแล้ว ${baht(total)}` });
      onSaved();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ' });
    }
    setSaving(false);
  };

  const money = (key: 'storefront' | 'line' | 'line_oa', label: string) => (
    <label className="block">
      <span className="mb-1 block text-sm text-[var(--ink-2)]">{label}</span>
      <span className="relative block">
        <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--ink-3)]">฿</span>
        <input
          inputMode="decimal"
          type="number"
          min="0"
          step="0.01"
          value={f[key]}
          onChange={(e) => setF({ ...f, [key]: e.target.value })}
          className="m-input num !pl-9"
          placeholder="0.00"
        />
      </span>
    </label>
  );

  if (!canEdit) {
    return <p className="m-card mt-5 p-4 text-sm text-[var(--ink-2)]">บัญชีนี้ดูยอดขายได้อย่างเดียว ไม่มีสิทธิ์บันทึก</p>;
  }

  return (
    <form onSubmit={submit} className="m-card mt-5 space-y-4 p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[19px] font-semibold text-[var(--ink)]">บันทึกยอดวันนี้</h2>
        <input
          type="date"
          value={f.date}
          onChange={(e) => setF({ ...f, date: e.target.value })}
          aria-label="วันที่ขาย"
          className="min-h-[40px] rounded-full border-0 bg-[var(--bg)] px-3 text-sm font-medium text-[var(--ink)] outline-none focus:ring-0"
        />
      </div>
      <div className="grid grid-cols-1 gap-3 min-[380px]:grid-cols-2">
        {money('storefront', 'หน้าร้าน')}
        {money('line', 'LINE สาขา')}
        {money('line_oa', 'LINE OA')}
        <label className="block">
          <span className="mb-1 block text-sm text-[var(--ink-2)]">จำนวนบิล</span>
          <input inputMode="numeric" type="number" min="0" value={f.bills} onChange={(e) => setF({ ...f, bills: e.target.value })} className="m-input num" placeholder="0" />
        </label>
      </div>
      <input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} className="m-input" placeholder="หมายเหตุ (ถ้ามี)" />

      <div className="rounded-2xl bg-[var(--bg)] p-4">
        <div className="flex items-baseline justify-between">
          <span className="text-sm text-[var(--ink-2)]">ยอดรวม</span>
          <span className="num text-[26px] font-extrabold text-[var(--brand)]">{baht(total)}</span>
        </div>
        <div className="mt-1 flex justify-between text-sm text-[var(--ink-2)]">
          <span>เฉลี่ย/บิล <b className="num text-[var(--ink)]">{baht(bills ? total / bills : 0)}</b></span>
          {target > 0 && (
            <span>
              เป้า <b className={`num ${pct >= 100 ? 'text-[var(--success)]' : 'text-[var(--ink)]'}`}>{pct.toFixed(0)}%</b>
            </span>
          )}
        </div>
        {target > 0 && (
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--surface)]">
            <motion.div className="h-full rounded-full" style={{ background: pct >= 100 ? 'var(--success)' : 'var(--brand-grad)' }} animate={{ width: `${Math.min(pct, 100)}%` }} />
          </div>
        )}
      </div>

      {msg && (
        <p role="status" className={`flex items-center gap-2 rounded-2xl px-4 py-3 text-sm ${msg.ok ? 'bg-green-50 text-[var(--success)]' : 'bg-red-50 text-[var(--danger)]'}`}>
          {msg.ok && <CheckCircle2 size={18} />} {msg.text}
        </p>
      )}

      <button type="submit" disabled={total <= 0 || saving || !branchId} className="m-btn h-[52px] w-full text-[17px]">
        {saving ? 'กำลังบันทึก…' : 'บันทึกยอดขาย'}
      </button>
      <p className="text-center text-xs text-[var(--ink-3)]">1 สาขาต่อวันมีได้ 1 รายการ บันทึกซ้ำวันเดิมจะอัปเดตยอดเดิม</p>
    </form>
  );
}

function SaleRow({ s }: { s: DailySale }) {
  return (
    <div className="flex items-start gap-3 border-b border-[var(--line)] py-4 last:border-0">
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[var(--brand-50)] text-[var(--brand)]">
        <Receipt size={22} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p className="truncate text-[16px] font-semibold">
            ยอดขาย {s.branches?.name || ''} · {new Date(s.date).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' })}
          </p>
          <p className="num shrink-0 text-[16px] font-bold text-[var(--success)]">+{baht(Number(s.total_amount))}</p>
        </div>
        <p className="mt-1 flex items-center gap-1.5 text-sm text-[var(--ink-3)]">
          <Clock size={14} /> {dt(s)} · {s.bill_count || 0} บิล
        </p>
        {(s.updater?.full_name || s.creator?.full_name) && (
          <p className="mt-0.5 truncate text-sm text-[var(--ink-3)]">บันทึกโดย {s.updater?.full_name || s.creator?.full_name}</p>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* ประวัติการบันทึก (all visible records, filter by branch)             */
/* ------------------------------------------------------------------ */
export function SalesHistoryPage() {
  const { branches } = useAuth();
  const [branchId] = useSalesBranch();
  const [filter, setFilter] = useState<string | null>(null);
  const [rows, setRows] = useState<DailySale[] | null>(null);
  const current = filter ?? (branchId || 'all');

  useEffect(() => {
    setRows(null);
    let q = supabase.from('sales_records').select(SELECT).order('date', { ascending: false }).limit(200);
    if (current !== 'all') q = q.eq('branch_id', current);
    q.then(({ data }) => setRows((data ?? []) as DailySale[]));
  }, [current]);

  return (
    <div className="mx-auto max-w-screen-sm">
      <Chips value={current} onChange={setFilter} options={[{ value: 'all', label: 'ทุกสาขา' }, ...branches.map((b) => ({ value: b.id, label: b.name }))]} />
      {rows === null ? (
        <Spinner />
      ) : (
        <>
          <div className="m-card mt-4 flex items-center justify-between p-4">
            <span className="text-[var(--ink-2)]">{rows.length} รายการ</span>
            <span className="num text-[20px] font-bold">{baht(sum(rows))}</span>
          </div>
          <div className="m-card mt-3 px-4">
            {rows.length === 0 ? <p className="py-10 text-center text-[var(--ink-3)]">ยังไม่มีการบันทึก</p> : rows.map((s) => <SaleRow key={s.id} s={s} />)}
          </div>
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* ยอดขายทั้งหมด (all visible records, weekly / monthly, by branch)      */
/* ------------------------------------------------------------------ */
export function SalesStatsPage() {
  const { branches } = useAuth();
  const [mode, setMode] = useState<'week' | 'month'>('week');
  const [anchor, setAnchor] = useState(new Date());
  const [branch, setBranch] = useState('all');
  const [rows, setRows] = useState<DailySale[] | null>(null);

  const days = useMemo(() => {
    if (mode === 'week') return weekDays(anchor);
    const n = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0).getDate();
    return Array.from({ length: n }, (_, i) => new Date(anchor.getFullYear(), anchor.getMonth(), i + 1));
  }, [mode, anchor]);
  const from = isoDate(days[0]);
  const to = isoDate(days[days.length - 1]);

  useEffect(() => {
    setRows(null);
    let q = supabase.from('sales_records').select(SELECT).gte('date', from).lte('date', to);
    if (branch !== 'all') q = q.eq('branch_id', branch);
    q.then(({ data }) => setRows((data ?? []) as DailySale[]));
  }, [branch, from, to]);

  const shift = (dir: number) =>
    setAnchor((a) => (mode === 'week' ? new Date(a.getFullYear(), a.getMonth(), a.getDate() + dir * 7) : new Date(a.getFullYear(), a.getMonth() + dir, 1)));

  const data = rows || [];
  const total = sum(data);
  const active = new Set(data.map((r) => r.date)).size;
  const todayStr = isoDate(new Date());
  const bars = days.map((d, i) => ({
    label: String(d.getDate()),
    sub: mode === 'week' ? DAY[i] : undefined,
    value: sum(data.filter((r) => r.date === isoDate(d))),
  }));
  const label =
    mode === 'week'
      ? `${days[0].getDate()} ${days[0].toLocaleDateString('th-TH', { month: 'short' })} – ${days[6].toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' })}`
      : anchor.toLocaleDateString('th-TH', { month: 'long', year: 'numeric' });
  const channels = [
    { label: 'หน้าร้าน', key: 'amount_storefront' as const, color: '#FF6A13' },
    { label: 'LINE สาขา', key: 'amount_line_branch' as const, color: '#12A150' },
    { label: 'LINE OA', key: 'amount_line_oa' as const, color: '#2F7CF6' },
  ];

  return (
    <div className="mx-auto max-w-screen-sm space-y-4">
      <div className="-mx-4 -mt-4 rounded-b-[28px] px-4 pb-16 pt-4" style={{ background: 'var(--brand-grad)' }}>
        <div className="rounded-full bg-white/25 p-1">
          <Segmented value={mode} onChange={(m) => { setMode(m); setAnchor(new Date()); }} options={[{ value: 'week', label: 'รายสัปดาห์' }, { value: 'month', label: 'รายเดือน' }]} />
        </div>
      </div>

      <div className="m-card -mt-14 p-4">
        <div className="flex items-center gap-1">
          <button onClick={() => shift(-1)} aria-label="ก่อนหน้า" className="grid h-11 w-11 place-items-center rounded-full active:bg-black/5">
            <ChevronLeft size={22} />
          </button>
          <p className="flex-1 text-center text-[16px] font-semibold">{label}</p>
          <button onClick={() => shift(1)} aria-label="ถัดไป" className="grid h-11 w-11 place-items-center rounded-full active:bg-black/5">
            <ChevronRight size={22} />
          </button>
        </div>
        <div className="my-4 grid grid-cols-2 gap-3">
          <div>
            <p className="text-sm text-[var(--ink-2)]">ยอดขายทั้งหมด</p>
            <p className="num text-[20px] font-bold">{baht(total)}</p>
          </div>
          <div>
            <p className="text-sm text-[var(--ink-2)]">เฉลี่ยต่อวัน</p>
            <p className="num text-[20px] font-bold">{baht(active ? total / active : 0)}</p>
          </div>
        </div>
        {rows === null ? <Spinner className="!py-12" /> : <PillBars data={bars} highlight={days.findIndex((d) => isoDate(d) === todayStr)} height={mode === 'week' ? 180 : 140} />}
      </div>

      <div>
        <p className="mb-2 flex items-center gap-1.5 px-1 text-sm font-semibold text-[var(--ink-2)]">
          <Calendar size={16} /> สาขา
        </p>
        <Chips value={branch} onChange={setBranch} options={[{ value: 'all', label: 'ทุกสาขา' }, ...branches.map((b) => ({ value: b.id, label: b.name }))]} />
      </div>

      <section>
        <h2 className="mb-1 px-1 text-[19px] font-semibold">แยกตามช่องทาง</h2>
        <div className="m-card px-4">
          {channels.map((c) => {
            const v = data.reduce((t, r) => t + (Number(r[c.key]) || 0), 0);
            const count = data.filter((r) => Number(r[c.key]) > 0).length;
            return (
              <div key={c.key} className="flex items-center gap-3 border-b border-[var(--line)] py-4 last:border-0">
                <span className="grid h-12 w-12 place-items-center rounded-full text-white" style={{ background: c.color }}>
                  <Receipt size={22} />
                </span>
                <div className="flex-1">
                  <p className="text-[16px]">{c.label}</p>
                  <p className="text-sm text-[var(--ink-3)]">{count} รายการ</p>
                </div>
                <div className="text-right">
                  <p className="num text-[16px] font-semibold">{baht(v)}</p>
                  <p className="num text-sm text-[var(--ink-3)]">{total ? ((v / total) * 100).toFixed(0) : 0} %</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
