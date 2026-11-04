import { useState } from 'react';
import { motion } from 'framer-motion';
import { AlertCircle, Calculator, Check, Lock, Search } from 'lucide-react';
import { Modal, Button } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import type { Profile } from '@/lib/types';
import type { PayResult } from '../payRules';
import { loadPay, monthRange } from '../payData';
import { Breakdown, DeductionList, PayCalendar, baht, payRows } from '../ui';

interface Props {
  periodMonth: string;
  profiles: Profile[];
  onClose: () => void;
  onCalculated: () => void;
}

interface Row { profile: Profile; pay: PayResult; recordId: string | null; locked: boolean }

export function CalculateSalary({ periodMonth, profiles, onClose, onCalculated }: Props) {
  const { user, activeBranch } = useAuth();
  const { start, end, label } = monthRange(periodMonth);
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState<'calc' | 'save' | null>(null);
  const [current, setCurrent] = useState('');
  const [progress, setProgress] = useState(0);
  const [pick, setPick] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [error, setError] = useState('');

  const calculate = async () => {
    setBusy('calc'); setError(''); setProgress(0);
    const { data: existing } = await supabase.from('salary_records').select('id, user_id, is_locked').eq('period_start', start);
    const rec = new Map(((existing ?? []) as { id: string; user_id: string; is_locked: boolean }[]).map((r) => [r.user_id, r]));
    const out: Row[] = [];
    for (let i = 0; i < profiles.length; i++) {
      const p = profiles[i];
      setCurrent(p.full_name);
      const r = rec.get(p.id);
      out.push({ profile: p, pay: await loadPay(p.id, p, periodMonth, r?.id), recordId: r?.id ?? null, locked: !!r?.is_locked });
      setProgress(((i + 1) / profiles.length) * 100);
    }
    setRows(out);
    setPick(out[0]?.profile.id ?? null);
    setBusy(null);
  };

  const saveAll = async () => {
    setBusy('save'); setError('');
    let saved = 0;
    try {
      for (const { profile: p, pay, recordId, locked } of rows) {
        if (locked) continue;
        const payload = {
          base_salary: pay.base, ot_pay: pay.ot, late_deduction: pay.late, early_leave_deduction: pay.early,
          advance_deduction: pay.advance, loan_deduction: pay.loan, net_pay: pay.net, work_days: pay.workDays,
          status: 'calculated', calculated_at: new Date().toISOString(), calculated_by: user?.id,
          employee_name: p.full_name, employee_position: p.position, employee_phone: p.phone, employee_email: p.email,
          salary_pay_type_snapshot: pay.payType, salary_ot_type_snapshot: pay.otType, salary_ot_value_snapshot: pay.otValue, base_rate_snapshot: pay.baseRate,
        };
        const res = recordId
          ? await supabase.from('salary_records').update(payload).eq('id', recordId).select('id').single()
          : await supabase.from('salary_records').insert({ user_id: p.id, branch_id: activeBranch?.id ?? null, period_start: start, period_end: end, employment_type: p.employment_type, ...payload }).select('id').single();
        if (res.error) throw new Error(`${p.full_name}: ${res.error.message}`);
        const id = (res.data as { id: string }).id;
        // Tie the installments to this record so next month does not deduct them again.
        const mark = { status: 'deducted', salary_record_id: id, deducted_at: new Date().toISOString() };
        if (pay.advanceIds.length) await supabase.from('advance_installments').update(mark).in('id', pay.advanceIds);
        if (pay.loanIds.length) await supabase.from('loan_installments').update(mark).in('id', pay.loanIds);
        saved++;
      }
      onCalculated();
      onClose();
    } catch (e) {
      setError(`บันทึกได้ ${saved}/${rows.length} คน · ${e instanceof Error ? e.message : 'เกิดข้อผิดพลาด'}`);
    } finally {
      setBusy(null);
    }
  };

  const sel = rows.find((r) => r.profile.id === pick);
  const shown = rows.filter((r) => r.profile.full_name.toLowerCase().includes(q.toLowerCase()));
  const total = rows.reduce((s, r) => s + r.pay.net, 0);

  return (
    <Modal open onClose={onClose} title="คำนวณเงินเดือน" subtitle={`งวด ${label}`} icon={<Calculator size={20} />} size="xl"
      footer={<>
        <Button variant="tertiary" onClick={onClose}>ยกเลิก</Button>
        {rows.length === 0
          ? <Button onClick={calculate} loading={busy === 'calc'} leftIcon={<Calculator size={16} />}>เริ่มคำนวณ {profiles.length} คน</Button>
          : <Button onClick={saveAll} loading={busy === 'save'} leftIcon={<Check size={16} />}>บันทึกทั้งหมด · {baht(total)}</Button>}
      </>}>
      {error && <p className="mb-3 flex items-center gap-2 rounded-2xl bg-red-500/10 p-3 text-sm text-[var(--danger)]"><AlertCircle size={16} />{error}</p>}

      {busy === 'calc' ? (
        <div className="py-10 text-center">
          <div className="mx-auto h-2 max-w-sm overflow-hidden rounded-full bg-[var(--line)]">
            <motion.div className="h-full rounded-full" style={{ background: 'var(--brand-grad)' }} animate={{ width: `${progress}%` }} transition={{ ease: 'easeOut' }} />
          </div>
          <p className="num mt-3 text-sm font-semibold text-[var(--ink)]">{Math.round(progress)}%</p>
          <motion.p key={current} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="text-sm text-[var(--ink-3)]">กำลังคิดของ {current}</motion.p>
        </div>
      ) : rows.length === 0 ? (
        <div className="py-8 text-center">
          <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-[var(--brand-50)] text-[var(--brand)]"><Calculator size={28} /></div>
          <p className="mt-3 font-bold text-[var(--ink)]">คิดเงินเดือน {profiles.length} คน จากการเช็คอินเดือน{label}</p>
          <p className="mt-1 text-sm text-[var(--ink-3)]">นับเฉพาะ OT ที่อนุมัติแล้ว · หักงวดเบิก/สินเชื่อที่อนุมัติแล้วและถึงกำหนด · คนที่ล็อกแล้วจะข้าม</p>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[18rem_1fr]">
          <div className="min-w-0">
            <label className="relative block">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-3)]" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาชื่อ" className="input-field pl-9" />
            </label>
            <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto lg:max-h-[28rem] lg:flex-col lg:overflow-y-auto">
              {shown.map((r, i) => (
                <motion.button key={r.profile.id} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.03 }}
                  onClick={() => setPick(r.profile.id)}
                  className={`flex min-w-[12rem] shrink-0 items-center gap-3 rounded-2xl p-3 text-left ring-1 ring-inset transition lg:min-w-0 ${pick === r.profile.id ? 'bg-[var(--brand-50)] ring-[var(--brand)]' : 'ring-[var(--line)] hover:bg-[var(--bg)]'}`}>
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--brand)] text-sm font-bold text-white">{r.profile.full_name.slice(0, 1)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-[var(--ink)]">{r.profile.full_name}</span>
                    <span className="text-xs text-[var(--ink-3)]">{r.pay.workDays} วัน · {r.pay.payType === 'daily' ? 'รายวัน' : 'รายเดือน'}</span>
                  </span>
                  <span className="num text-right text-sm font-bold text-[var(--ink)]">{r.locked ? <Lock size={14} className="ml-auto text-[var(--ink-3)]" /> : baht(r.pay.net)}</span>
                </motion.button>
              ))}
            </div>
          </div>

          {sel && (
            <motion.div key={sel.profile.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="min-w-0 space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <p className="text-lg font-bold text-[var(--ink)]">{sel.profile.full_name}</p>
                  <p className="text-sm text-[var(--ink-3)]">
                    {sel.pay.payType === 'daily' ? `รายวัน ${baht(sel.pay.baseRate)}/วัน` : `รายเดือน ${baht(sel.pay.baseRate)}`} · ชั่วโมงละ {baht(sel.pay.hourly, 2)} · OT {sel.pay.otType === 'fixed' ? `${baht(sel.pay.otValue)}/ชม.` : `${sel.pay.otValue} เท่า`}
                  </p>
                </div>
                {sel.locked && <span className="flex items-center gap-1 rounded-full bg-slate-500/10 px-3 py-1 text-xs font-bold text-[var(--ink-2)]"><Lock size={12} />ล็อกแล้ว ไม่บันทึกทับ</span>}
              </div>
              <div className="rounded-2xl p-3 ring-1 ring-inset ring-[var(--line)] sm:p-4"><PayCalendar ym={periodMonth} days={sel.pay.days} /></div>
              {sel.pay.otPending > 0 && <p className="rounded-2xl bg-violet-500/10 p-3 text-sm text-violet-700 dark:text-violet-300">มี OT รออนุมัติ {baht(sel.pay.otPending, 2)} ยังไม่รวมในยอด อนุมัติในหน้าเข้างานก่อนแล้วคำนวณใหม่</p>}
              <div className="rounded-2xl p-4 ring-1 ring-inset ring-[var(--line)]"><Breakdown rows={payRows(sel.pay)} net={sel.pay.net} /></div>
              <div className="rounded-2xl p-4 ring-1 ring-inset ring-[var(--line)]"><p className="mb-2 font-bold text-[var(--ink)]">รายการที่โดนหัก</p><DeductionList pay={sel.pay} /></div>
            </motion.div>
          )}
        </div>
      )}
    </Modal>
  );
}
