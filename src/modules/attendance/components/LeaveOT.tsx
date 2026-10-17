import { useState, useEffect, useCallback } from 'react';
import { Plus, Check, X, CalendarDays, Clock, Repeat } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Button, Card, CardBody, Badge, Modal, EmptyState } from '@/components/ui';
import type { LeaveRequest, OTRequest, WeeklyOff } from '@/lib/types';

const LEAVE_TYPES = [
  { key: 'sick' as const, label: 'ลาป่วย', tone: 'error' as const },
  { key: 'personal' as const, label: 'ลากิจ', tone: 'warning' as const },
  { key: 'vacation' as const, label: 'ลาพักร้อน', tone: 'success' as const },
];

const WEEKDAYS = [
  { key: 0, label: 'อาทิตย์' },
  { key: 1, label: 'จันทร์' },
  { key: 2, label: 'อังคาร' },
  { key: 3, label: 'พุธ' },
  { key: 4, label: 'พฤหัส' },
  { key: 5, label: 'ศุกร์' },
  { key: 6, label: 'เสาร์' },
];

export function LeaveOT() {
  const { user } = useAuth();
  const [leaveReqs, setLeaveReqs] = useState<LeaveRequest[]>([]);
  const [otReqs, setOtReqs] = useState<OTRequest[]>([]);
  const [weeklyOffs, setWeeklyOffs] = useState<WeeklyOff[]>([]);
  const [loading, setLoading] = useState(true);

  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [otModalOpen, setOtModalOpen] = useState(false);

  // leave form
  const [leaveType, setLeaveType] = useState<'sick' | 'personal' | 'vacation'>('sick');
  const [leaveStart, setLeaveStart] = useState('');
  const [leaveEnd, setLeaveEnd] = useState('');
  const [leaveReason, setLeaveReason] = useState('');
  const [saving, setSaving] = useState(false);

  // OT form
  const [otDate, setOtDate] = useState('');
  const [otStart, setOtStart] = useState('');
  const [otEnd, setOtEnd] = useState('');
  const [otReason, setOtReason] = useState('');

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const [lr, ot, wo] = await Promise.all([
      supabase.from('leave_requests').select('*').eq('user_id', user.id).order('created_at', { ascending: false }),
      supabase.from('ot_requests').select('*').eq('user_id', user.id).order('created_at', { ascending: false }),
      supabase.from('weekly_offs').select('*').eq('user_id', user.id).eq('is_active', true),
    ]);
    if (lr.data) setLeaveReqs(lr.data as LeaveRequest[]);
    if (ot.data) setOtReqs(ot.data as OTRequest[]);
    if (wo.data) setWeeklyOffs(wo.data as WeeklyOff[]);
    setLoading(false);
  }, [user]);

  useEffect(() => { loadData(); }, [loadData]);

  const [formError, setFormError] = useState<string | null>(null);

  const submitLeave = async () => {
    if (!user || !leaveStart || !leaveEnd) { setFormError('กรุณากรอกวันที่ให้ครบ'); return; }
    setSaving(true);
    setFormError(null);
    const { error } = await supabase.from('leave_requests').insert({
      user_id: user.id,
      leave_type: leaveType,
      start_date: leaveStart,
      end_date: leaveEnd,
      reason: leaveReason || null,
      status: 'pending',
    });
    if (error) {
      setFormError(error.message);
      setSaving(false);
      return;
    }
    setLeaveModalOpen(false);
    setLeaveReason('');
    setLeaveStart('');
    setLeaveEnd('');
    setSaving(false);
    loadData();
  };

  const submitOT = async () => {
    if (!user || !otDate || !otStart || !otEnd) { setFormError('กรุณากรอกข้อมูลให้ครบ'); return; }
    setSaving(true);
    setFormError(null);
    const { error } = await supabase.from('ot_requests').insert({
      user_id: user.id,
      date: otDate,
      start_time: otStart,
      end_time: otEnd,
      reason: otReason || null,
      status: 'pending',
    });
    if (error) {
      setFormError(error.message);
      setSaving(false);
      return;
    }
    setOtModalOpen(false);
    setOtDate(''); setOtStart(''); setOtEnd(''); setOtReason('');
    setSaving(false);
    loadData();
  };

  const toggleWeeklyOff = async (dayOfWeek: number) => {
    if (!user) return;
    const existing = weeklyOffs.find((w) => w.day_of_week === dayOfWeek);
    if (existing) {
      await supabase.from('weekly_offs').update({ is_active: false }).eq('id', existing.id);
    } else {
      await supabase.from('weekly_offs').insert({
        user_id: user.id,
        day_of_week: dayOfWeek,
        is_active: true,
      });
    }
    loadData();
  };

  const statusTone = (s: string) => s === 'approved' ? 'success' : s === 'rejected' ? 'error' : 'warning';
  const statusLabel = (s: string) => s === 'approved' ? 'อนุมัติ' : s === 'rejected' ? 'ปฏิเสธ' : 'รออนุมัติ';

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Leave requests */}
        <Card animate>
          <CardBody>
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg text-primary-900">คำขอลา</h3>
                <p className="text-xs text-surface-500">ลาป่วย / ลากิจ / ลาพักร้อน</p>
              </div>
              <Button size="sm" onClick={() => setLeaveModalOpen(true)} leftIcon={<Plus className="h-3.5 w-3.5" />}>
                ขอลา
              </Button>
            </div>

            {loading ? (
              <p className="py-8 text-center text-sm text-surface-400">กำลังโหลด...</p>
            ) : leaveReqs.length === 0 ? (
              <EmptyState icon={<CalendarDays className="h-6 w-6" />} title="ยังไม่มีคำขอลา" />
            ) : (
              <div className="space-y-2">
                {leaveReqs.map((lr) => {
                  const lt = LEAVE_TYPES.find((t) => t.key === lr.leave_type);
                  return (
                    <div key={lr.id} className="flex items-center justify-between rounded-card bg-surface-soft p-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <Badge tone={lt?.tone ?? 'neutral'}>{lt?.label}</Badge>
                          <span className="text-sm text-primary-900">
                            {new Date(lr.start_date).toLocaleDateString('th-TH', { day: '2-digit', month: 'short' })}
                            {' — '}
                            {new Date(lr.end_date).toLocaleDateString('th-TH', { day: '2-digit', month: 'short' })}
                          </span>
                        </div>
                        {lr.reason && <p className="mt-1 text-xs text-surface-500">{lr.reason}</p>}
                      </div>
                      <Badge tone={statusTone(lr.status)} dot>{statusLabel(lr.status)}</Badge>
                    </div>
                  );
                })}
              </div>
            )}
          </CardBody>
        </Card>

        {/* OT requests */}
        <Card animate>
          <CardBody>
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg text-primary-900">คำขอ OT</h3>
                <p className="text-xs text-surface-500">ทำงานล่วงเวลา</p>
              </div>
              <Button size="sm" onClick={() => setOtModalOpen(true)} leftIcon={<Plus className="h-3.5 w-3.5" />}>
                ขอ OT
              </Button>
            </div>

            {loading ? (
              <p className="py-8 text-center text-sm text-surface-400">กำลังโหลด...</p>
            ) : otReqs.length === 0 ? (
              <EmptyState icon={<Clock className="h-6 w-6" />} title="ยังไม่มีคำขอ OT" />
            ) : (
              <div className="space-y-2">
                {otReqs.map((ot) => (
                  <div key={ot.id} className="flex items-center justify-between rounded-card bg-surface-soft p-3">
                    <div>
                      <span className="text-sm text-primary-900">
                        {new Date(ot.date).toLocaleDateString('th-TH', { day: '2-digit', month: 'short' })}
                      </span>
                      <span className="ml-2 font-mono text-xs text-surface-500">{ot.start_time}—{ot.end_time}</span>
                      {ot.reason && <p className="mt-1 text-xs text-surface-500">{ot.reason}</p>}
                    </div>
                    <Badge tone={statusTone(ot.status)} dot>{statusLabel(ot.status)}</Badge>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Weekly offs */}
      <Card animate>
        <CardBody>
          <div className="mb-4 flex items-center gap-2">
            <Repeat className="h-5 w-5 text-primary-500" />
            <div>
              <h3 className="font-display text-lg text-primary-900">วันหยุดประจำสัปดาห์</h3>
              <p className="text-xs text-surface-500">ตั้งค่าวันหยุด recurring รายสัปดาห์</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {WEEKDAYS.map((d) => {
              const active = weeklyOffs.some((w) => w.day_of_week === d.key);
              return (
                <button
                  key={d.key}
                  onClick={() => toggleWeeklyOff(d.key)}
                  className={`rounded-pill px-5 py-2.5 text-sm font-medium transition ${
                    active ? 'bg-primary-900 text-primary-50 shadow-primary-btn' : 'bg-surface-100 text-surface-500 hover:bg-surface-200'
                  }`}
                >
                  {d.label}
                </button>
              );
            })}
          </div>
        </CardBody>
      </Card>

      {/* Leave modal */}
      <Modal
        open={leaveModalOpen}
        onClose={() => setLeaveModalOpen(false)}
        title="ขอลา"
        subtitle="เลือกประเภทและช่วงวันที่"
        footer={
          <>
            <Button variant="tertiary" onClick={() => setLeaveModalOpen(false)}>ยกเลิก</Button>
            <Button onClick={submitLeave} loading={saving}>ส่งคำขอ</Button>
          </>
        }
      >
        <div className="space-y-4">
          {formError && <div className="rounded-card bg-error-50 px-4 py-2 text-sm text-error-600">{formError}</div>}
          <div>
            <label className="label-mono">ประเภทการลา</label>
            <div className="mt-1 flex gap-2">
              {LEAVE_TYPES.map((t) => (
                <button
                  key={t.key}
                  onClick={() => setLeaveType(t.key)}
                  className={`flex-1 rounded-pill px-3 py-2 text-xs font-medium transition ${
                    leaveType === t.key ? 'bg-primary-900 text-primary-50' : 'bg-surface-100 text-surface-500 hover:bg-surface-200'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label-mono">วันที่เริ่ม</label>
              <input type="date" value={leaveStart} onChange={(e) => setLeaveStart(e.target.value)} className="input-field mt-1" />
            </div>
            <div>
              <label className="label-mono">วันที่สิ้นสุด</label>
              <input type="date" value={leaveEnd} onChange={(e) => setLeaveEnd(e.target.value)} className="input-field mt-1" />
            </div>
          </div>
          <div>
            <label className="label-mono">เหตุผล</label>
            <textarea value={leaveReason} onChange={(e) => setLeaveReason(e.target.value)} rows={2} className="input-field mt-1 resize-none" placeholder="ระบุเหตุผล..." />
          </div>
        </div>
      </Modal>

      {/* OT modal */}
      <Modal
        open={otModalOpen}
        onClose={() => setOtModalOpen(false)}
        title="ขอ OT"
        subtitle="ทำงานล่วงเวลา"
        footer={
          <>
            <Button variant="tertiary" onClick={() => setOtModalOpen(false)}>ยกเลิก</Button>
            <Button onClick={submitOT} loading={saving}>ส่งคำขอ</Button>
          </>
        }
      >
        <div className="space-y-4">
          {formError && <div className="rounded-card bg-error-50 px-4 py-2 text-sm text-error-600">{formError}</div>}
          <div>
            <label className="label-mono">วันที่</label>
            <input type="date" value={otDate} onChange={(e) => setOtDate(e.target.value)} className="input-field mt-1" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label-mono">เวลาเริ่ม</label>
              <input type="time" value={otStart} onChange={(e) => setOtStart(e.target.value)} className="input-field mt-1" />
            </div>
            <div>
              <label className="label-mono">เวลาสิ้นสุด</label>
              <input type="time" value={otEnd} onChange={(e) => setOtEnd(e.target.value)} className="input-field mt-1" />
            </div>
          </div>
          <div>
            <label className="label-mono">เหตุผล</label>
            <textarea value={otReason} onChange={(e) => setOtReason(e.target.value)} rows={2} className="input-field mt-1 resize-none" placeholder="ระบุเหตุผล..." />
          </div>
        </div>
      </Modal>
    </div>
  );
}
