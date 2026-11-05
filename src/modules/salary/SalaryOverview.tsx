import { useState, useEffect, useCallback, useMemo } from 'react';
import { motion } from 'framer-motion';
import { Search, Calculator, Users, CheckCircle, Lock, ChevronRight, Wallet } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Avatar, Button } from '@/components/ui';
import type { SalaryRecord, Profile } from '@/lib/types';
import { SalaryDetailModal } from './components/SalaryDetailModal';
import { CalculateSalary } from './components/CalculateSalary';
import { monthRange, thisMonth } from './payData';
import { MonthStepper, NetHero, Skeleton, StatusPill, baht } from './ui';

type Rec = SalaryRecord & { profile?: Profile };
const PROFILE_COLS = 'id, full_name, avatar_url, email, phone, employment_type, position, status, qr_code_url, salary_pay_type, salary_ot_type, salary_ot_value, base_salary_rate';

/** Payroll for the people who run it: whole team, calculate, pay, lock. */
export function SalaryOverview() {
  const { activeBranch } = useAuth();
  const [ym, setYm] = useState(thisMonth);
  const [records, setRecords] = useState<Rec[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Rec | null>(null);
  const [calc, setCalc] = useState(false);
  const { start, end, label } = monthRange(ym);

  const load = useCallback(async () => {
    setLoading(true);
    let sr = supabase.from('salary_records').select(`*, profile:profiles!salary_records_user_id_fkey(${PROFILE_COLS})`)
      .gte('period_start', start).lte('period_end', end).order('net_pay', { ascending: false });
    if (activeBranch) sr = sr.eq('branch_id', activeBranch.id);
    // Rate columns are needed: without them everyone falls back to the default rate.
    const [a, b] = await Promise.all([sr, supabase.from('profiles').select('*').eq('status', 'active').order('full_name')]);
    if (a.error) console.error('salary_records', a.error);
    setRecords((a.data ?? []) as Rec[]);
    // Accounts switched off for check-in (shop/test accounts) are not paid either.
    setProfiles(((b.data ?? []) as Profile[]).filter((p) => p.track_attendance !== false));
    setLoading(false);
  }, [start, end, activeBranch]);

  useEffect(() => { load(); }, [load]);

  const shown = useMemo(() => records.filter((r) => (r.employee_name ?? r.profile?.full_name ?? '').toLowerCase().includes(search.toLowerCase())), [records, search]);
  const sum = (k: keyof SalaryRecord) => records.reduce((s, r) => s + (Number(r[k]) || 0), 0);
  const deductions = sum('late_deduction') + sum('early_leave_deduction') + sum('advance_deduction') + sum('loan_deduction');
  const paid = records.filter((r) => r.status === 'paid' || r.is_locked).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <MonthStepper value={ym} onChange={setYm} />
        <Button onClick={() => setCalc(true)} leftIcon={<Calculator size={16} />}>คำนวณเงินเดือน</Button>
      </div>

      {loading ? <Skeleton rows={4} /> : (
        <>
          <NetHero eyebrow={`ยอดจ่ายสุทธิ · ${label}`} value={sum('net_pay')}
            note={records.length ? `${records.length} คน · จ่ายแล้ว ${paid}/${records.length}` : 'ยังไม่ได้คำนวณงวดนี้'}
            chips={[
              { label: 'ค่าแรง/เงินเดือน', value: baht(sum('base_salary')) },
              { label: 'OT', value: baht(sum('ot_pay')) },
              { label: 'รวมหัก', value: baht(deductions) },
              { label: 'ล็อกแล้ว', value: `${records.filter((r) => r.is_locked).length} คน` },
            ]} />

          <div className="grid grid-cols-3 gap-3">
            {[
              { icon: <Users size={18} />, label: 'พนักงาน', value: `${records.length}/${profiles.length}` },
              { icon: <CheckCircle size={18} />, label: 'จ่ายแล้ว', value: String(records.filter((r) => r.status === 'paid').length) },
              { icon: <Lock size={18} />, label: 'ล็อก', value: String(records.filter((r) => r.is_locked).length) },
            ].map((k, i) => (
              <motion.div key={k.label} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 + i * 0.06 }} className="m-card p-3 sm:p-4">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-[var(--brand-50)] text-[var(--brand)]">{k.icon}</span>
                <p className="mt-2 text-xs text-[var(--ink-3)]">{k.label}</p>
                <p className="num text-xl font-extrabold text-[var(--ink)]">{k.value}</p>
              </motion.div>
            ))}
          </div>

          <div className="m-card p-3 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[17px] font-bold text-[var(--ink)]">สลิปรายคน</h3>
              <label className="relative w-full sm:w-64">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-3)]" />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ค้นหาพนักงาน" className="input-field pl-9" />
              </label>
            </div>

            {shown.length === 0 ? (
              <div className="py-12 text-center">
                <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[var(--brand-50)] text-[var(--brand)]"><Wallet size={26} /></div>
                <p className="mt-3 font-bold text-[var(--ink)]">{records.length ? 'ไม่พบชื่อนี้' : `งวด${label} ยังไม่ได้คำนวณ`}</p>
                {!records.length && <Button className="mt-3" onClick={() => setCalc(true)} leftIcon={<Calculator size={16} />}>เริ่มคำนวณ</Button>}
              </div>
            ) : (
              <ul className="mt-3 divide-y divide-[var(--line)]">
                {shown.map((r, i) => {
                  const ded = Number(r.late_deduction) + Number(r.early_leave_deduction) + Number(r.advance_deduction) + Number(r.loan_deduction);
                  const name = r.employee_name ?? r.profile?.full_name ?? '—';
                  return (
                    <motion.li key={r.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.03, 0.4) }}>
                      <button onClick={() => setSelected(r)} className="group flex w-full items-center gap-3 rounded-xl px-1 py-3 text-left transition hover:bg-[var(--bg)] sm:px-2">
                        <Avatar src={r.profile?.avatar_url} name={name} size={40} />
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold text-[var(--ink)]">{name}</span>
                          <span className="text-xs text-[var(--ink-3)]">{(r.salary_pay_type_snapshot ?? r.employment_type) === 'daily' ? 'รายวัน' : 'รายเดือน'} · {r.work_days} วัน · OT {baht(Number(r.ot_pay))}{ded > 0 ? ` · หัก ${baht(ded)}` : ''}</span>
                        </span>
                        <span className="flex shrink-0 flex-col items-end gap-1">
                          <span className="num font-extrabold text-[var(--ink)]">{baht(Number(r.net_pay), 2)}</span>
                          <StatusPill status={r.is_locked ? 'locked' : r.status} />
                        </span>
                        <ChevronRight size={18} className="shrink-0 text-[var(--ink-3)] transition group-hover:translate-x-0.5" />
                      </button>
                    </motion.li>
                  );
                })}
              </ul>
            )}
          </div>
        </>
      )}

      {selected && <SalaryDetailModal record={selected} onClose={() => setSelected(null)} canEdit onUpdated={load} />}
      {calc && <CalculateSalary periodMonth={ym} profiles={profiles} onClose={() => setCalc(false)} onCalculated={load} />}
    </div>
  );
}
