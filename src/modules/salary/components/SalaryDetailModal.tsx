import { Modal, Button, Badge } from '@/components/ui';
import { Lock, QrCode, Wallet, TrendingDown, TrendingUp, X, CheckCircle, CalendarDays } from 'lucide-react';
import { useState, useEffect } from 'react';
import type { SalaryRecord, Profile, AttendanceRecord } from '@/lib/types';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { formatBangkokTime, formatBangkokDate, formatDuration } from '@/lib/timezone';

interface SalaryDetailModalProps {
  record: SalaryRecord & { profile?: Profile };
  onClose: () => void;
  canEdit: boolean;
  onUpdated: () => void;
}

export function SalaryDetailModal({ record, onClose, canEdit, onUpdated }: SalaryDetailModalProps) {
  const { user } = useAuth();
  const [zoomQR, setZoomQR] = useState(false);
  const [locking, setLocking] = useState(false);
  const [lockError, setLockError] = useState('');
  const [markingPaid, setMarkingPaid] = useState(false);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [showAttendance, setShowAttendance] = useState(false);

  const totalDeductions = Number(record.late_deduction) + Number(record.early_leave_deduction) + Number(record.advance_deduction) + Number(record.loan_deduction);
  const totalAdditions = Number(record.base_salary) + Number(record.ot_pay);

  const qrCodeUrl = record.profile?.qr_code_url ?? null;

  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from('attendance')
        .select('*')
        .eq('user_id', record.user_id)
        .gte('check_in_at', `${record.period_start}T00:00:00`)
        .lte('check_in_at', `${record.period_end}T23:59:59`)
        .order('check_in_at', { ascending: true });
      if (data) setAttendance(data as AttendanceRecord[]);
    })();
  }, [record.user_id, record.period_start, record.period_end]);

  const handleMarkPaid = async () => {
    setMarkingPaid(true);
    setLockError('');
    const { error } = await supabase.from('salary_records').update({
      status: 'paid',
      paid_at: new Date().toISOString(),
    }).eq('id', record.id);
    if (error) {
      setLockError(`ทำเครื่องหมายจ่ายแล้วไม่สำเร็จ: ${error.message}`);
    } else {
      onUpdated();
      onClose();
    }
    setMarkingPaid(false);
  };

  const handleLock = async () => {
    if (!confirm('ล็อคงวดนี้? หลังล็อคจะไม่สามารถแก้ไขได้อีก')) return;
    setLocking(true);
    setLockError('');
    const { error } = await supabase.from('salary_records').update({
      is_locked: true,
      status: 'locked',
      calculated_by: user?.id,
    }).eq('id', record.id);

    if (error) {
      setLockError(`ล็อคไม่สำเร็จ: ${error.message}`);
    } else {
      await supabase.rpc('log_audit', {
        p_table_name: 'salary_records', p_record_id: record.id, p_action: 'lock',
        p_old_value: JSON.stringify({ is_locked: false }), p_new_value: JSON.stringify({ is_locked: true }),
      });
      onUpdated();
      onClose();
    }
    setLocking(false);
  };

  return (
    <>
      <Modal
        open={!zoomQR}
        onClose={onClose}
        title="รายละเอียดเงินเดือน"
        subtitle={`${record.employee_name ?? record.profile?.full_name ?? ''} · ${record.period_start} ถึง ${record.period_end}`}
        size="lg"
        footer={
          <>
            <Button variant="tertiary" onClick={onClose}>ปิด</Button>
            {canEdit && !record.is_locked && record.status !== 'paid' && (
              <Button variant="secondary" onClick={handleMarkPaid} loading={markingPaid} leftIcon={<CheckCircle className="h-4 w-4 text-success-600" />} className="text-success-700 border-success-200 hover:bg-success-50">
                ทำเครื่องหมายจ่ายแล้ว
              </Button>
            )}
            {canEdit && !record.is_locked && (
              <Button variant="danger" onClick={handleLock} loading={locking} leftIcon={<Lock className="h-4 w-4" />}>
                ล็อคงวด
              </Button>
            )}
          </>
        }
      >
        <div className="space-y-5">
          {/* Employee info */}
          <div className="flex items-center justify-between rounded-card bg-surface-soft p-4">
            <div>
              <p className="text-sm font-medium text-primary-900">{record.employee_name ?? record.profile?.full_name}</p>
              <p className="font-mono text-xs text-surface-500">{record.employee_position ?? record.profile?.email}</p>
              {(record.employee_phone ?? record.profile?.phone) && <p className="font-mono text-xs text-surface-500">{record.employee_phone ?? record.profile?.phone}</p>}
            </div>
            <div className="text-right">
              <Badge tone={record.employment_type === 'daily' ? 'info' : 'primary'}>
                {record.employment_type === 'daily' ? 'รายวัน' : 'ประจำ'}
              </Badge>
              <p className="mt-1 font-mono text-xs text-surface-500">{record.work_days} วันทำงาน</p>
            </div>
          </div>

          {/* Breakdown */}
          <div className="space-y-2">
            <p className="label-mono">รายการคำนวณ</p>

            {/* Additions */}
            <div className="flex items-center gap-2 text-sm">
              <TrendingUp className="h-4 w-4 text-success-500" />
              <span className="flex-1 text-surface-600">เงินเดือนฐาน</span>
              <span className="font-mono">฿{Number(record.base_salary).toLocaleString('th-TH', { minimumFractionDigits: 2 })}</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <TrendingUp className="h-4 w-4 text-success-500" />
              <span className="flex-1 text-surface-600">ค่าล่วงเวลา (OT)</span>
              <span className="font-mono text-success-600">+฿{Number(record.ot_pay).toLocaleString('th-TH', { minimumFractionDigits: 2 })}</span>
            </div>

            {/* Deductions */}
            {Number(record.late_deduction) > 0 && (
              <div className="flex items-center gap-2 text-sm">
                <TrendingDown className="h-4 w-4 text-error-500" />
                <span className="flex-1 text-surface-600">หักมาสาย (฿10/5นาที)</span>
                <span className="font-mono text-error-600">-฿{Number(record.late_deduction).toLocaleString('th-TH', { minimumFractionDigits: 2 })}</span>
              </div>
            )}
            {Number(record.early_leave_deduction) > 0 && (
              <div className="flex items-center gap-2 text-sm">
                <TrendingDown className="h-4 w-4 text-error-500" />
                <span className="flex-1 text-surface-600">หักออกก่อนเวลา</span>
                <span className="font-mono text-error-600">-฿{Number(record.early_leave_deduction).toLocaleString('th-TH', { minimumFractionDigits: 2 })}</span>
              </div>
            )}
            {Number(record.advance_deduction) > 0 && (
              <div className="flex items-center gap-2 text-sm">
                <TrendingDown className="h-4 w-4 text-error-500" />
                <span className="flex-1 text-surface-600">หักเบิกล่วงหน้า</span>
                <span className="font-mono text-error-600">-฿{Number(record.advance_deduction).toLocaleString('th-TH', { minimumFractionDigits: 2 })}</span>
              </div>
            )}
            {Number(record.loan_deduction) > 0 && (
              <div className="flex items-center gap-2 text-sm">
                <TrendingDown className="h-4 w-4 text-error-500" />
                <span className="flex-1 text-surface-600">หักค่างวดกู้</span>
                <span className="font-mono text-error-600">-฿{Number(record.loan_deduction).toLocaleString('th-TH', { minimumFractionDigits: 2 })}</span>
              </div>
            )}

            {/* Totals */}
            <div className="border-t border-surface-100 pt-2">
              <div className="flex justify-between text-xs text-surface-500">
                <span>รวมรายได้</span>
                <span className="font-mono">฿{totalAdditions.toLocaleString('th-TH', { minimumFractionDigits: 2 })}</span>
              </div>
              <div className="flex justify-between text-xs text-surface-500">
                <span>รวมหัก</span>
                <span className="font-mono">-฿{totalDeductions.toLocaleString('th-TH', { minimumFractionDigits: 2 })}</span>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-card bg-primary-900 p-4 text-primary-50">
              <span className="font-display text-base">ยอดสุทธิ</span>
              <span className="font-display text-2xl">฿{Number(record.net_pay).toLocaleString('th-TH', { minimumFractionDigits: 2 })}</span>
            </div>
          </div>

          {/* QR PromptPay */}
          {qrCodeUrl ? (
            <div className="flex flex-col items-center gap-2 rounded-card border border-surface-100 p-4">
              <p className="label-mono">QR Code</p>
              <div
                className="group relative cursor-pointer"
                onClick={() => setZoomQR(true)}
              >
                <img
                  src={qrCodeUrl}
                  alt="QR Code"
                  className="h-32 w-32 rounded-card border border-surface-100 object-contain bg-white p-1 transition-all duration-300 group-hover:scale-150 group-hover:shadow-xl"
                />
              </div>
              <p className="font-mono text-xs text-surface-400">คลิกเพื่อขยาย</p>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2 rounded-card border border-surface-100 p-4">
              <p className="label-mono">QR Code</p>
              <div className="flex h-32 w-32 items-center justify-center rounded-card bg-surface-soft">
                <QrCode className="h-10 w-10 text-surface-300" />
              </div>
              <p className="font-mono text-xs text-surface-400">ยังไม่ได้อัปโหลด QR Code</p>
            </div>
          )}

          {lockError && (
            <div className="flex items-center gap-2 rounded-card bg-error-50 p-3 text-sm text-error-700">
              <X className="h-4 w-4 shrink-0" />
              <span>{lockError}</span>
            </div>
          )}

          {record.is_locked && (
            <div className="flex items-center gap-2 rounded-card bg-surface-soft p-3 text-sm text-surface-500">
              <Lock className="h-4 w-4" />
              <span>งวดนี้ถูกล็อคแล้ว — ไม่สามารถแก้ไขได้</span>
            </div>
          )}

          {record.status === 'paid' && (
            <div className="flex items-center gap-2 rounded-card bg-success-50 p-3 text-sm text-success-700">
              <CheckCircle className="h-4 w-4" />
              <span>จ่ายเงินแล้ว{record.paid_at ? ` เมื่อ ${formatBangkokDate(record.paid_at)}` : ''}</span>
            </div>
          )}

          {/* Attendance breakdown */}
          <div>
            <button
              onClick={() => setShowAttendance((v) => !v)}
              className="flex w-full items-center justify-between rounded-card bg-surface-soft px-4 py-2.5 text-sm text-surface-600 transition hover:bg-surface-100"
            >
              <span className="flex items-center gap-2">
                <CalendarDays className="h-4 w-4" />
                ประวัติการทำงาน ({attendance.length} วัน)
              </span>
              <span className="font-mono text-xs text-surface-400">{showAttendance ? 'ซ่อน' : 'แสดง'}</span>
            </button>
            {showAttendance && attendance.length > 0 && (
              <div className="mt-2 max-h-80 overflow-y-auto rounded-card border border-surface-100">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-surface-soft">
                    <tr className="text-left text-surface-400">
                      <th className="px-3 py-1.5 font-mono">วันที่</th>
                      <th className="px-3 py-1.5 font-mono">เข้า</th>
                      <th className="px-3 py-1.5 font-mono">ออก</th>
                      <th className="px-3 py-1.5 font-mono">ชม.</th>
                      <th className="px-3 py-1.5 font-mono">OT</th>
                      <th className="px-3 py-1.5 font-mono text-success-600">รายได้</th>
                      <th className="px-3 py-1.5 font-mono text-error-600">หัก</th>
                      <th className="px-3 py-1.5 font-mono">สถานะ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {attendance.map((a) => {
                      const d = a.check_in_at ? new Date(a.check_in_at) : null;
                      const dateStr = d ? d.toLocaleDateString('th-TH', { day: '2-digit', month: 'short' }) : '—';
                      const lateDeduction = Math.floor(a.late_minutes / 5) * 10;
                      const isPresent = a.status === 'present' && a.check_in_at;
                      const baseRate = Number(record.base_rate_snapshot) || 0;
                      const otValue = Number(record.salary_ot_value_snapshot) || 1.5;
                      const otType = record.salary_ot_type_snapshot ?? 'multiplier';
                      const hourlyRate = record.employment_type === 'daily' ? baseRate / 8 : baseRate / 30 / 8;
                      const otPay = a.ot_minutes > 0
                        ? otType === 'fixed'
                          ? (a.ot_minutes / 60) * otValue
                          : (a.ot_minutes / 60) * hourlyRate * otValue
                        : 0;
                      const dailyBase = isPresent && record.employment_type === 'daily'
                        ? baseRate * Math.min(1, (Number(a.work_hours) || 0) / 8)
                        : 0;
                      const dailyIncome = dailyBase + otPay;
                      const earlyLeaveDeduction = a.early_leave_minutes > 0 ? (a.early_leave_minutes / 60) * hourlyRate : 0;
                      const totalDeduction = lateDeduction + earlyLeaveDeduction;
                      return (
                        <tr key={a.id} className="border-t border-surface-50 hover:bg-surface-soft/50">
                          <td className="px-3 py-1.5 text-surface-600">{dateStr}</td>
                          <td className="px-3 py-1.5 font-mono text-surface-500">{formatBangkokTime(a.check_in_at)}</td>
                          <td className="px-3 py-1.5 font-mono text-surface-500">{formatBangkokTime(a.check_out_at)}</td>
                          <td className="px-3 py-1.5 font-mono text-surface-500">{Number(a.work_hours).toFixed(1)}</td>
                          <td className="px-3 py-1.5 font-mono text-surface-500">{a.ot_minutes > 0 ? formatDuration(a.ot_minutes) : '—'}</td>
                          <td className="px-3 py-1.5 font-mono text-success-600">
                            {dailyIncome > 0 ? `+฿${dailyIncome.toLocaleString('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}` : <span className="text-surface-300">—</span>}
                          </td>
                          <td className="px-3 py-1.5 font-mono">
                            {totalDeduction > 0 ? (
                              <span className="text-error-600">-฿{totalDeduction.toLocaleString('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</span>
                            ) : <span className="text-surface-300">—</span>}
                          </td>
                          <td className="px-3 py-1.5">
                            {a.is_late ? <span className="text-warning-600">สาย {formatDuration(a.late_minutes)}</span> :
                              a.status === 'leave' ? <span className="text-primary-600">ลา</span> :
                              a.status === 'absent' ? <span className="text-error-600">ขาด</span> :
                              a.status === 'holiday' ? <span className="text-success-600">หยุด</span> :
                              <span className="text-success-600">มา</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {showAttendance && attendance.length === 0 && (
              <p className="mt-2 text-center text-xs text-surface-400">ไม่มีข้อมูลการเข้างานในงวดนี้</p>
            )}
          </div>
        </div>
      </Modal>

      {/* QR zoom lightbox */}
      {zoomQR && qrCodeUrl && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm animate-[lightboxIn_0.2s_ease-out]"
          onClick={() => setZoomQR(false)}
        >
          <button
            onClick={() => setZoomQR(false)}
            className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
            aria-label="ปิด"
          >
            <X className="h-6 w-6" />
          </button>
          <div
            className="flex flex-col items-center gap-4 animate-[lightboxIn_0.25s_ease-out]"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={qrCodeUrl}
              alt="QR Code ขยาย"
              className="max-h-[80vh] max-w-[80vw] rounded-2xl border-4 border-white bg-white p-3 shadow-2xl object-contain"
            />
            <div className="flex flex-col items-center gap-1 rounded-xl bg-white/10 px-6 py-3 backdrop-blur">
              <p className="font-display text-2xl text-white">฿{Number(record.net_pay).toLocaleString('th-TH', { minimumFractionDigits: 2 })}</p>
              <p className="text-sm text-white/70">{record.employee_name ?? record.profile?.full_name}</p>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
