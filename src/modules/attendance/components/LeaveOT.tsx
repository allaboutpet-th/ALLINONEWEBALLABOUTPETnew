import { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import { Plus, CalendarDays, Clock, Repeat } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Button, Modal } from '@/components/ui';
import { Section, PrimaryBtn, StatusPill, DateTile, Empty, Loading, Item, Tag, thaiDate } from './kit';
import type { LeaveRequest, OTRequest, WeeklyOff } from '@/lib/types';

const LEAVE_TYPES = [
  { key: 'sick' as const, label: 'ลาป่วย', tone: 'danger' as const },
  { key: 'personal' as const, label: 'ลากิจ', tone: 'info' as const },
  { key: 'vacation' as const, label: 'ลาพักร้อน', tone: 'ok' as const },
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


  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-2">
        <Section icon={<CalendarDays size={22} />} title="คำขอลา" sub="ลาป่วย / ลากิจ / ลาพักร้อน" action={<PrimaryBtn onClick={() => setLeaveModalOpen(true)} icon={<Plus size={16} />}>ขอลา</PrimaryBtn>}>
          {loading ? <Loading /> : leaveReqs.length === 0 ? (
            <Empty icon={<CalendarDays size={28} />} title="ยังไม่มีคำขอลา" />
          ) : (
            <ul className="divide-y divide-[var(--line)]">
              {leaveReqs.map((lr, i) => {
                const lt = LEAVE_TYPES.find((t) => t.key === lr.leave_type);
                return (
                  <Item key={lr.id} i={i}>
                    <DateTile date={lr.start_date} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Tag tone={lt?.tone ?? 'muted'}>{lt?.label}</Tag>
                        <span className="num text-sm font-semibold text-[var(--ink)]">
                          {thaiDate(lr.start_date)}{lr.end_date !== lr.start_date ? ` – ${thaiDate(lr.end_date)}` : ''}
                        </span>
                      </div>
                      {lr.reason && <p className="mt-0.5 truncate text-sm text-[var(--ink-3)]">{lr.reason}</p>}
                    </div>
                    <StatusPill status={lr.status} />
                  </Item>
                );
              })}
            </ul>
          )}
        </Section>

        <Section icon={<Clock size={22} />} title="คำขอ OT" sub="ทำงานล่วงเวลา" action={<PrimaryBtn onClick={() => setOtModalOpen(true)} icon={<Plus size={16} />}>ขอ OT</PrimaryBtn>}>
          {loading ? <Loading /> : otReqs.length === 0 ? (
            <Empty icon={<Clock size={28} />} title="ยังไม่มีคำขอ OT" />
          ) : (
            <ul className="divide-y divide-[var(--line)]">
              {otReqs.map((ot, i) => (
                <Item key={ot.id} i={i}>
                  <DateTile date={ot.date} />
                  <div className="min-w-0 flex-1">
                    <p className="num font-semibold text-[var(--ink)]">{ot.start_time.slice(0, 5)} – {ot.end_time.slice(0, 5)}</p>
                    {ot.reason && <p className="mt-0.5 truncate text-sm text-[var(--ink-3)]">{ot.reason}</p>}
                  </div>
                  <StatusPill status={ot.status} />
                </Item>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <Section icon={<Repeat size={22} />} title="วันหยุดประจำสัปดาห์" sub="แตะวันที่หยุดเป็นประจำทุกสัปดาห์">
        <div className="grid grid-cols-7 gap-1.5 p-4 sm:gap-2">
          {WEEKDAYS.map((d) => {
            const active = weeklyOffs.some((w) => w.day_of_week === d.key);
            return (
              <button
                key={d.key}
                onClick={() => toggleWeeklyOff(d.key)}
                aria-pressed={active}
                className={`relative flex min-h-[64px] flex-col items-center justify-center rounded-2xl text-sm font-semibold transition-colors ${active ? 'text-white' : 'bg-[var(--bg)] text-[var(--ink-2)] hover:text-[var(--ink)]'}`}
              >
                {active && <motion.span layoutId={`wo-${d.key}`} className="absolute inset-0 rounded-2xl shadow-[0_8px_18px_rgb(var(--brand-rgb)/.28)]" style={{ background: 'var(--brand-grad)' }} initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} />}
                <span className="relative text-base sm:hidden">{d.label.slice(0, 2)}</span>
                <span className="relative hidden sm:inline">{d.label}</span>
                <span className="relative mt-0.5 text-[11px] font-medium opacity-80">{active ? 'หยุด' : 'ทำงาน'}</span>
              </button>
            );
          })}
        </div>
      </Section>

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
                  className={`min-h-[44px] flex-1 rounded-pill px-3 text-sm font-semibold transition ${
                    leaveType === t.key ? 'bg-[var(--brand)] text-white shadow-sm' : 'bg-surface-100 text-surface-500 hover:bg-surface-200'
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
