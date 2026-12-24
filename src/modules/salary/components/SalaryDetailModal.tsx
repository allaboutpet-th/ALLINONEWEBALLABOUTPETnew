import { useEffect, useState } from 'react';
import { CheckCircle, Lock, QrCode, Wallet, AlertCircle } from 'lucide-react';
import { Modal, Button } from '@/components/ui';
import type { SalaryRecord, Profile } from '@/lib/types';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { formatBangkokDate } from '@/lib/timezone';
import type { PayResult } from '../payRules';
import { loadPay, monthRange } from '../payData';
import { Breakdown, DeductionList, PayCalendar, StatusPill, baht, payRows } from '../ui';

interface Props {
  record: SalaryRecord & { profile?: Profile };
  onClose: () => void;
  canEdit: boolean;
  onUpdated: () => void;
}

/** One saved payslip: numbers as saved, plus the month calendar it came from. */
export function SalaryDetailModal({ record: r, onClose, canEdit, onUpdated }: Props) {
  const { user } = useAuth();
  const [pay, setPay] = useState<PayResult | null>(null);
  const [busy, setBusy] = useState<'paid' | 'lock' | null>(null);
  const [error, setError] = useState('');
  const [zoom, setZoom] = useState(false);
  const ym = r.period_start.slice(0, 7);
  const qr = r.profile?.qr_code_url ?? null;
  const payType = r.salary_pay_type_snapshot ?? r.employment_type;

  useEffect(() => {
    // Rates from the record's snapshot, so the calendar matches the saved numbers.
    loadPay(r.user_id, { salary_pay_type: payType, base_salary_rate: r.base_rate_snapshot, salary_ot_type: r.salary_ot_type_snapshot, salary_ot_value: r.salary_ot_value_snapshot }, ym, r.id)
      .then(setPay);
  }, [r.id, r.user_id, ym, payType, r.base_rate_snapshot, r.salary_ot_type_snapshot, r.salary_ot_value_snapshot]);

  const update = async (kind: 'paid' | 'lock') => {
    if (kind === 'lock' && !confirm('ล็อกงวดนี้? หลังล็อกจะแก้ไขหรือคำนวณทับไม่ได้อีก')) return;
    setBusy(kind); setError('');
    const patch = kind === 'paid' ? { status: 'paid', paid_at: new Date().toISOString() } : { is_locked: true, status: 'locked', calculated_by: user?.id };
    const { error: e } = await supabase.from('salary_records').update(patch).eq('id', r.id);
    if (e) { setError(e.message); setBusy(null); return; }
    if (kind === 'lock') {
      await supabase.rpc('log_audit', { p_table_name: 'salary_records', p_record_id: r.id, p_action: 'lock', p_old_value: JSON.stringify({ is_locked: false }), p_new_value: JSON.stringify({ is_locked: true }) });
    }
    onUpdated(); onClose();
  };

  const n = (v: unknown) => Number(v) || 0;
  return (
    <>
      <Modal open={!zoom} onClose={onClose} size="lg" icon={<Wallet size={20} />}
        title={r.employee_name ?? r.profile?.full_name ?? 'สลิปเงินเดือน'}
        subtitle={`${monthRange(ym).label} · ${payType === 'daily' ? 'รายวัน' : 'รายเดือน'} · ${r.work_days} วันทำงาน`}
        footer={<>
          <Button variant="tertiary" onClick={onClose}>ปิด</Button>
          {canEdit && !r.is_locked && r.status !== 'paid' && <Button variant="secondary" onClick={() => update('paid')} loading={busy === 'paid'} leftIcon={<CheckCircle size={16} />}>จ่ายแล้ว</Button>}
          {canEdit && !r.is_locked && <Button variant="danger" onClick={() => update('lock')} loading={busy === 'lock'} leftIcon={<Lock size={16} />}>ล็อกงวด</Button>}
        </>}>
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill status={r.is_locked ? 'locked' : r.status} />
            {r.status === 'paid' && r.paid_at && <span className="text-xs text-[var(--ink-3)]">จ่ายเมื่อ {formatBangkokDate(r.paid_at)}</span>}
            {r.base_rate_snapshot != null && <span className="text-xs text-[var(--ink-3)]">อัตรา {baht(n(r.base_rate_snapshot))}{payType === 'daily' ? '/วัน' : '/เดือน'}</span>}
          </div>
          {error && <p className="flex items-center gap-2 rounded-2xl bg-red-500/10 p-3 text-sm text-[var(--danger)]"><AlertCircle size={16} />{error}</p>}

          <div className="grid gap-4 md:grid-cols-[1fr_11rem]">
            <div className="rounded-2xl p-4 ring-1 ring-inset ring-[var(--line)]">
              <Breakdown net={n(r.net_pay)} rows={payRows({ payType, base: n(r.base_salary), ot: n(r.ot_pay), late: n(r.late_deduction), early: n(r.early_leave_deduction), advance: n(r.advance_deduction), loan: n(r.loan_deduction) })} />
            </div>
            <button onClick={() => qr && setZoom(true)} disabled={!qr} className="flex flex-col items-center justify-center gap-2 rounded-2xl p-4 ring-1 ring-inset ring-[var(--line)] transition enabled:hover:bg-[var(--bg)]">
              {qr ? <img src={qr} alt="QR รับเงิน" className="h-32 w-32 rounded-xl bg-white object-contain p-1" /> : <QrCode size={40} className="text-[var(--ink-3)]" />}
              <span className="text-xs text-[var(--ink-3)]">{qr ? 'แตะเพื่อขยาย QR' : 'ยังไม่มี QR รับเงิน'}</span>
            </button>
          </div>

          <div className="rounded-2xl p-3 ring-1 ring-inset ring-[var(--line)] sm:p-4">
            <p className="mb-2 font-bold text-[var(--ink)]">ปฏิทินการทำงาน</p>
            <PayCalendar ym={ym} days={pay?.days ?? []} drawn={pay?.drawn} />
          </div>
          {pay && (
            <div className="rounded-2xl p-3 ring-1 ring-inset ring-[var(--line)] sm:p-4">
              <p className="mb-2 font-bold text-[var(--ink)]">รายการที่โดนหัก</p>
              <DeductionList pay={pay} />
            </div>
          )}
        </div>
      </Modal>
      {zoom && qr && (
        <div className="fixed inset-0 z-[80] grid place-items-center bg-black/70 p-6" onClick={() => setZoom(false)}>
          <img src={qr} alt="QR รับเงิน" className="max-h-[80vh] max-w-full rounded-2xl bg-white p-3" />
        </div>
      )}
    </>
  );
}
