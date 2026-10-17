import { useState, useCallback } from 'react';
import { Modal, Button, ProgressBar, Badge } from '@/components/ui';
import { Check, AlertCircle, QrCode, ChevronDown, ChevronUp } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { toBangkokDate, formatBangkokTime, formatDuration } from '@/lib/timezone';
import { useAuth } from '@/lib/auth';
import type { Profile, AttendanceRecord, AdvanceInstallment, LoanInstallment } from '@/lib/types';
import { Card, CardBody } from '@/components/ui';

const LATE_DEDUCTION_PER_5MIN = 10;

interface CalculateSalaryProps {
  periodMonth: string;
  profiles: Profile[];
  onClose: () => void;
  onCalculated: () => void;
}

interface CalcResult {
  profile: Profile;
  baseSalary: number;
  otPay: number;
  lateDeduction: number;
  earlyLeaveDeduction: number;
  advanceDeduction: number;
  loanDeduction: number;
  netPay: number;
  workDays: number;
  attendance: AttendanceRecord[];
  payType: string;
  baseRate: number;
  otType: string;
  otValue: number;
}

export function CalculateSalary({ periodMonth, profiles, onClose, onCalculated }: CalculateSalaryProps) {
  const { user, activeBranch } = useAuth();
  const [calculating, setCalculating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState(0);
  const [results, setResults] = useState<CalcResult[]>([]);
  const [done, setDone] = useState(false);

  const [y, m] = periodMonth.split('-').map(Number);
  const periodStart = `${y}-${String(m).padStart(2, '0')}-01`;
  const periodEnd = toBangkokDate(new Date(y, m, 0));

  const calculate = useCallback(async () => {
    setCalculating(true);
    setProgress(0);
    const calcResults: CalcResult[] = [];

    for (let i = 0; i < profiles.length; i++) {
      const p = profiles[i];

      // Fetch attendance for this period
      const { data: attData } = await supabase
        .from('attendance')
        .select('*')
        .eq('user_id', p.id)
        .gte('check_in_at', `${periodStart}T00:00:00`)
        .lte('check_in_at', `${periodEnd}T23:59:59`);

      const attendance = (attData ?? []) as AttendanceRecord[];

      // Fetch pending advance installments
      const { data: advData } = await supabase
        .from('advance_installments')
        .select('*')
        .eq('user_id', p.id)
        .eq('status', 'pending')
        .lte('due_date', periodEnd);

      const advanceInstallments = (advData ?? []) as AdvanceInstallment[];

      // Fetch pending loan installments
      const { data: loanData } = await supabase
        .from('loan_installments')
        .select('*')
        .eq('user_id', p.id)
        .eq('status', 'pending')
        .lte('due_date', periodEnd);

      const loanInstallments = (loanData ?? []) as LoanInstallment[];

      const payType = p.salary_pay_type ?? p.employment_type ?? 'monthly';
      const baseRate = Number(p.base_salary_rate) || (payType === 'daily' ? 400 : 15000);
      const otType = p.salary_ot_type ?? 'multiplier';
      const otValue = Number(p.salary_ot_value) || 1.5;

      let baseSalary = 0;
      let otPay = 0;
      let lateDeduction = 0;
      let earlyLeaveDeduction = 0;
      let workDays = 0;

      if (payType === 'daily') {
        // Daily: proportional based on actual hours vs shift hours
        for (const a of attendance) {
          if (!a.check_in_at) continue;
          workDays++;
          const workHrs = a.work_hours
            ? Number(a.work_hours)
            : a.check_out_at
              ? Math.max(0, (new Date(a.check_out_at).getTime() - new Date(a.check_in_at).getTime()) / 3600000)
              : 8;
          // Assume 8-hour shift for proportional calc
          const proportional = Math.min(1, workHrs / 8);
          baseSalary += baseRate * proportional;

          // OT pay
          const hourlyRate = baseRate / 8;
          if (otType === 'fixed') {
            otPay += (a.ot_minutes / 60) * otValue;
          } else {
            otPay += (a.ot_minutes / 60) * hourlyRate * otValue;
          }

          // Late deduction: ฿10 per 5 minutes late
          lateDeduction += Math.floor(a.late_minutes / 5) * LATE_DEDUCTION_PER_5MIN;

          // Early leave deduction: proportional
          if (a.early_leave_minutes > 0) {
            earlyLeaveDeduction += (a.early_leave_minutes / 60) * hourlyRate;
          }
        }
      } else {
        // Monthly: fixed salary / 30 * work days
        for (const a of attendance) {
          if (!a.check_in_at) continue;
          workDays++;
          const hourlyRate = baseRate / 30 / 8;
          const workHrs = a.work_hours
            ? Number(a.work_hours)
            : a.check_out_at
              ? Math.max(0, (new Date(a.check_out_at).getTime() - new Date(a.check_in_at).getTime()) / 3600000)
              : 8;
          if (otType === 'fixed') {
            otPay += (a.ot_minutes / 60) * otValue;
          } else {
            otPay += (a.ot_minutes / 60) * hourlyRate * otValue;
          }
          lateDeduction += Math.floor(a.late_minutes / 5) * LATE_DEDUCTION_PER_5MIN;
          if (a.early_leave_minutes > 0) {
            earlyLeaveDeduction += (a.early_leave_minutes / 60) * hourlyRate;
          }
        }
        baseSalary = baseRate;
      }

      const advanceDeduction = advanceInstallments.reduce((sum, a) => sum + Number(a.amount), 0);
      const loanDeduction = loanInstallments.reduce((sum, l) => sum + Number(l.amount), 0);

      const netPay = baseSalary + otPay - lateDeduction - earlyLeaveDeduction - advanceDeduction - loanDeduction;

      calcResults.push({
        profile: p,
        baseSalary: Math.round(baseSalary * 100) / 100,
        otPay: Math.round(otPay * 100) / 100,
        lateDeduction: Math.round(lateDeduction * 100) / 100,
        earlyLeaveDeduction: Math.round(earlyLeaveDeduction * 100) / 100,
        advanceDeduction,
        loanDeduction,
        netPay: Math.round(netPay * 100) / 100,
        workDays,
        attendance,
        payType,
        baseRate,
        otType,
        otValue,
      });

      setProgress(((i + 1) / profiles.length) * 100);
    }

    setResults(calcResults);
    setDone(true);
    setCalculating(false);
  }, [profiles, periodStart, periodEnd]);

  const [saveError, setSaveError] = useState('');

  const saveAll = async () => {
    setSaving(true);
    setSaveError('');
    let savedCount = 0;
    let skippedLocked = 0;
    try {
      for (const r of results) {
        const { data: existing, error: checkErr } = await supabase
          .from('salary_records')
          .select('id, is_locked')
          .eq('user_id', r.profile.id)
          .eq('period_start', periodStart)
          .maybeSingle();
        if (checkErr) {
          console.error('CalculateSalary: check existing error:', checkErr);
          throw new Error(`ตรวจสอบ ${r.profile.full_name} ไม่สำเร็จ: ${checkErr.message} (code: ${checkErr.code})`);
        }

        if (existing?.is_locked) { skippedLocked++; continue; }

        const payload = {
          base_salary: r.baseSalary,
          ot_pay: r.otPay,
          late_deduction: r.lateDeduction,
          early_leave_deduction: r.earlyLeaveDeduction,
          advance_deduction: r.advanceDeduction,
          loan_deduction: r.loanDeduction,
          net_pay: r.netPay,
          work_days: r.workDays,
          status: 'calculated',
          calculated_at: new Date().toISOString(),
          calculated_by: user?.id,
          employee_name: r.profile.full_name,
          employee_position: r.profile.position,
          employee_phone: r.profile.phone,
          employee_email: r.profile.email,
          salary_pay_type_snapshot: r.payType,
          salary_ot_type_snapshot: r.otType,
          salary_ot_value_snapshot: r.otValue,
          base_rate_snapshot: r.baseRate,
        };

        if (existing) {
          const { error: updErr } = await supabase.from('salary_records').update(payload).eq('id', existing.id);
          if (updErr) {
            console.error('CalculateSalary: update error:', updErr);
            throw new Error(`อัปเดต ${r.profile.full_name} ไม่สำเร็จ: ${updErr.message} (code: ${updErr.code})`);
          }
        } else {
          const { error: insErr } = await supabase.from('salary_records').insert({
            user_id: r.profile.id,
            branch_id: activeBranch?.id ?? null,
            period_start: periodStart,
            period_end: periodEnd,
            employment_type: r.profile.employment_type,
            ...payload,
          });
          if (insErr) {
            console.error('CalculateSalary: insert error:', insErr);
            throw new Error(`บันทึก ${r.profile.full_name} ไม่สำเร็จ: ${insErr.message} (code: ${insErr.code})`);
          }
        }
        savedCount++;
      }
      onCalculated();
      onClose();
    } catch (err) {
      setSaveError(`บันทึกไม่สำเร็จ (บันทึกแล้ว ${savedCount}/${results.length} คน): ${err instanceof Error ? err.message : 'เกิดข้อผิดพลาด'}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="คำนวณเงินเดือน"
      subtitle={`งวด ${periodStart} ถึง ${periodEnd}`}
      size="xl"
      footer={
        <>
          <Button variant="tertiary" onClick={onClose}>ยกเลิก</Button>
          {!done && <Button onClick={calculate} loading={calculating}>เริ่มคำนวณ</Button>}
          {done && <Button onClick={saveAll} loading={saving} leftIcon={<Check className="h-4 w-4" />}>บันทึกทั้งหมด</Button>}
        </>
      }
    >
      <div className="space-y-4">
        {calculating && (
          <div>
            <ProgressBar value={progress} />
            <p className="mt-2 text-center font-mono text-xs text-surface-500">กำลังคำนวณ... {Math.round(progress)}%</p>
          </div>
        )}

        {saving && (
          <div className="flex items-center justify-center gap-2 py-4 text-sm text-surface-500">
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary-600 border-t-transparent" />
            กำลังบันทึก...
          </div>
        )}

        {saveError && (
          <div className="flex items-center gap-2 rounded-card bg-error-50 p-3 text-sm text-error-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{saveError}</span>
          </div>
        )}

        {done && results.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 rounded-card bg-success-50 p-3 text-sm text-success-700">
              <Check className="h-4 w-4" />
              <span>คำนวณเสร็จสิ้น — {results.length} คน</span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {results.map((r) => (
                <SalaryCard key={r.profile.id} result={r} />
              ))}
            </div>

            <div className="flex justify-between rounded-card bg-primary-900 p-4 text-primary-50">
              <span className="font-display">รวมทั้งหมด</span>
              <span className="font-display text-xl">฿{results.reduce((s, r) => s + r.netPay, 0).toLocaleString('th-TH', { minimumFractionDigits: 2 })}</span>
            </div>
          </div>
        )}

        {!calculating && !done && (
          <div className="flex flex-col items-center gap-3 py-8 text-center">
            <AlertCircle className="h-8 w-8 text-surface-400" />
            <p className="text-sm text-surface-500">คลิก "เริ่มคำนวณ" เพื่อคำนวณเงินเดือนทั้งหมด</p>
            <p className="font-mono text-xs text-surface-400">{profiles.length} พนักงาน · งวด {periodStart}—{periodEnd}</p>
          </div>
        )}
      </div>
    </Modal>
  );
}

function SalaryCard({ result: r }: { result: CalcResult }) {
  const qrUrl = r.profile.qr_code_url ?? null;
  const [expanded, setExpanded] = useState(false);
  const totalDeductions = r.lateDeduction + r.earlyLeaveDeduction + r.advanceDeduction + r.loanDeduction;

  return (
    <Card animate>
      <CardBody>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-medium text-primary-900 truncate">{r.profile.full_name}</p>
            <div className="mt-1 flex items-center gap-1.5">
              <Badge tone={r.profile.employment_type === 'daily' ? 'info' : 'primary'}>
                {r.profile.employment_type === 'daily' ? 'รายวัน' : 'ประจำ'}
              </Badge>
              <span className="font-mono text-[10px] text-surface-400">{r.workDays} วัน</span>
            </div>
          </div>
          {qrUrl ? (
            <div className="group relative shrink-0">
              <img
                src={qrUrl}
                alt="QR"
                className="h-16 w-16 rounded-card border border-surface-100 object-contain bg-white p-0.5 transition-all duration-300 group-hover:scale-[2.5] group-hover:shadow-2xl"
              />
            </div>
          ) : (
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-card bg-surface-soft">
              <QrCode className="h-6 w-6 text-surface-300" />
            </div>
          )}
        </div>

        <div className="mt-3 space-y-1 border-t border-surface-50 pt-2">
          <div className="flex justify-between text-xs">
            <span className="text-surface-500">ฐาน</span>
            <span className="font-mono">฿{r.baseSalary.toLocaleString('th-TH')}</span>
          </div>
          <div className="flex justify-between text-xs">
            <span className="text-surface-500">OT</span>
            <span className="font-mono text-success-600">+฿{r.otPay.toLocaleString('th-TH')}</span>
          </div>
          {totalDeductions > 0 && (
            <div className="flex justify-between text-xs">
              <span className="text-surface-500">หัก</span>
              <span className="font-mono text-error-600">-฿{totalDeductions.toLocaleString('th-TH')}</span>
            </div>
          )}
        </div>

        <div className="mt-2 flex items-center justify-between rounded-card bg-primary-900 px-3 py-2">
          <span className="text-xs text-primary-300">สุทธิ</span>
          <span className="font-display text-base text-primary-50">฿{r.netPay.toLocaleString('th-TH', { minimumFractionDigits: 2 })}</span>
        </div>

        <button
          onClick={() => setExpanded((v) => !v)}
          className="mt-2 flex w-full items-center justify-center gap-1 text-xs text-surface-400 transition hover:text-primary-700"
        >
          {expanded ? <><ChevronUp className="h-3 w-3" /> ซ่อนรายละเอียด</> : <><ChevronDown className="h-3 w-3" /> ดูรายละเอียด</>}
        </button>

        {expanded && (
          <div className="mt-2 space-y-2 border-t border-surface-50 pt-2">
            <div className="rounded-card bg-surface-soft p-2.5">
              <p className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-surface-400">การหัก</p>
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-surface-500">มาสาย (฿10/5นาที)</span>
                  <span className="font-mono text-error-600">-฿{r.lateDeduction.toLocaleString('th-TH')}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-surface-500">ออกก่อนเวลา</span>
                  <span className="font-mono text-error-600">-฿{r.earlyLeaveDeduction.toLocaleString('th-TH')}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-surface-500">เบิกล่วงหน้า</span>
                  <span className="font-mono text-error-600">-฿{r.advanceDeduction.toLocaleString('th-TH')}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-surface-500">ค่างวดกู้</span>
                  <span className="font-mono text-error-600">-฿{r.loanDeduction.toLocaleString('th-TH')}</span>
                </div>
              </div>
            </div>

            <div className="rounded-card bg-surface-soft p-2.5">
              <p className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-surface-400">อัตรา</p>
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-surface-500">ประเภทจ้าง</span>
                  <span className="font-mono">{r.payType === 'daily' ? 'รายวัน' : 'ประจำ'}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-surface-500">อัตราฐาน</span>
                  <span className="font-mono">฿{r.baseRate.toLocaleString('th-TH')}</span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-surface-500">OT {r.otType === 'fixed' ? 'อัตราคงที่' : 'ตัวคูณ'}</span>
                  <span className="font-mono">{r.otType === 'fixed' ? `฿${r.otValue}` : `${r.otValue}x`}</span>
                </div>
              </div>
            </div>

            {r.attendance.length > 0 && (
              <div className="rounded-card bg-surface-soft p-2.5">
                <p className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-surface-400">ประวัติ ({r.attendance.length} วัน)</p>
                <div className="max-h-40 space-y-1 overflow-y-auto">
                  {r.attendance.map((a) => {
                    const d = a.check_in_at ? new Date(a.check_in_at) : null;
                    const dateStr = d ? d.toLocaleDateString('th-TH', { day: '2-digit', month: 'short' }) : '—';
                    return (
                      <div key={a.id} className="flex items-center justify-between text-[10px]">
                        <span className="text-surface-500">{dateStr}</span>
                        <span className="font-mono text-surface-400">{formatBangkokTime(a.check_in_at)}</span>
                        <span className="font-mono text-surface-400">{Number(a.work_hours).toFixed(1)} ชม.</span>
                        <span className="font-mono text-surface-400">{a.ot_minutes > 0 ? formatDuration(a.ot_minutes) : '—'}</span>
                        <span>
                          {a.is_late ? <span className="text-warning-600">สาย {formatDuration(a.late_minutes)}</span> :
                            a.status === 'leave' ? <span className="text-primary-600">ลา</span> :
                            a.status === 'absent' ? <span className="text-error-600">ขาด</span> :
                            a.status === 'holiday' ? <span className="text-success-600">หยุด</span> :
                            <span className="text-success-600">มา</span>}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
