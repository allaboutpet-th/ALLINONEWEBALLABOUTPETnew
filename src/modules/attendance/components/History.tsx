import { useState, useEffect, useCallback } from 'react';
import { Trash2, Pencil, MapPin, Clock, Navigation } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, Badge, Button, Modal, EmptyState } from '@/components/ui';
import type { AttendanceRecord, Profile, Shift } from '@/lib/types';
import { formatBangkokDate, formatBangkokTime, formatDuration, toBangkokDatetimeLocal, fromBangkokDatetimeLocal } from '@/lib/timezone';

export function History() {
  const { user, access, hasRole, activeBranch } = useAuth();
  const [records, setRecords] = useState<(AttendanceRecord & { profile?: Profile })[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<AttendanceRecord | null>(null);
  const [editCheckIn, setEditCheckIn] = useState('');
  const [editCheckOut, setEditCheckOut] = useState('');
  const [saving, setSaving] = useState(false);
  const [gpsModal, setGpsModal] = useState<AttendanceRecord | null>(null);

  const [shifts, setShifts] = useState<Shift[]>([]);

  const canManageAll = access.attendance === 'full';
  const canDelete = hasRole(['owner', 'super_admin', 'admin']);

  useEffect(() => {
    supabase.from('shifts').select('*').eq('is_active', true).then(({ data }) => {
      if (data) setShifts(data as Shift[]);
    });
  }, []);

  const LATE_THRESHOLD = 5;
  const OT_THRESHOLD = 60;

  const recomputeAttendance = (checkInISO: string | null, checkOutISO: string | null, shiftId: string | null) => {
    const shift = shifts.find((s) => s.id === shiftId) ?? null;
    const result: { is_late: boolean; late_minutes: number; is_early_leave: boolean; early_leave_minutes: number; work_hours: number; ot_minutes: number } = {
      is_late: false, late_minutes: 0, is_early_leave: false, early_leave_minutes: 0, work_hours: 0, ot_minutes: 0,
    };
    if (!checkInISO || !shift) return result;
    const checkIn = new Date(checkInISO);
    const [sh, sm] = shift.start_time.split(':').map(Number);
    const shiftStart = new Date(checkIn);
    shiftStart.setHours(sh, sm, 0, 0);
    const lateDiff = (checkIn.getTime() - shiftStart.getTime()) / 60000;
    result.late_minutes = lateDiff > LATE_THRESHOLD ? Math.floor(lateDiff) : 0;
    result.is_late = result.late_minutes > 0;
    if (checkOutISO) {
      const checkOut = new Date(checkOutISO);
      result.work_hours = Math.round((checkOut.getTime() - checkIn.getTime()) / 3600000 * 100) / 100;
      const [eh, em] = shift.end_time.split(':').map(Number);
      const shiftEnd = new Date(checkOut);
      shiftEnd.setHours(eh, em, 0, 0);
      const earlyDiff = (shiftEnd.getTime() - checkOut.getTime()) / 60000;
      result.early_leave_minutes = earlyDiff > LATE_THRESHOLD ? Math.floor(earlyDiff) : 0;
      result.is_early_leave = result.early_leave_minutes > 0;
      const otDiff = (checkOut.getTime() - shiftEnd.getTime()) / 60000;
      result.ot_minutes = otDiff > OT_THRESHOLD ? Math.floor(otDiff) : 0;
    }
    return result;
  };

  const loadRecords = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    let query = supabase.from('attendance').select('*, profile:profiles(id, full_name)').order('check_in_at', { ascending: false }).limit(100);
    if (!canManageAll) {
      query = query.eq('user_id', user.id);
    } else if (activeBranch) {
      query = query.eq('branch_id', activeBranch.id);
    }
    const { data } = await query;
    if (data) setRecords(data as (AttendanceRecord & { profile?: Profile })[]);
    setLoading(false);
  }, [user, canManageAll, activeBranch]);

  useEffect(() => { loadRecords(); }, [loadRecords]);

  const openEdit = (r: AttendanceRecord) => {
    setEditing(r);
    setEditCheckIn(toBangkokDatetimeLocal(r.check_in_at));
    setEditCheckOut(toBangkokDatetimeLocal(r.check_out_at));
  };

  const saveEdit = async () => {
    if (!editing) return;
    setSaving(true);
    const newCheckIn = fromBangkokDatetimeLocal(editCheckIn);
    const newCheckOut = fromBangkokDatetimeLocal(editCheckOut);
    const computed = recomputeAttendance(newCheckIn, newCheckOut, editing.shift_id);
    const { error } = await supabase.from('attendance').update({
      check_in_at: newCheckIn,
      check_out_at: newCheckOut,
      is_late: computed.is_late,
      late_minutes: computed.late_minutes,
      is_early_leave: computed.is_early_leave,
      early_leave_minutes: computed.early_leave_minutes,
      work_hours: computed.work_hours,
      ot_minutes: computed.ot_minutes,
      gps_lat_in: editing.gps_lat_in,
      gps_lng_in: editing.gps_lng_in,
      gps_lat_out: editing.gps_lat_out,
      gps_lng_out: editing.gps_lng_out,
    }).eq('id', editing.id);
    if (!error) {
      await supabase.rpc('log_audit', {
        p_table_name: 'attendance',
        p_record_id: editing.id,
        p_action: 'update',
        p_old_value: JSON.stringify({ check_in_at: editing.check_in_at, check_out_at: editing.check_out_at, is_late: editing.is_late, late_minutes: editing.late_minutes, is_early_leave: editing.is_early_leave, early_leave_minutes: editing.early_leave_minutes, work_hours: editing.work_hours, ot_minutes: editing.ot_minutes }),
        p_new_value: JSON.stringify({ check_in_at: newCheckIn, check_out_at: newCheckOut, ...computed }),
      });
      setEditing(null);
      loadRecords();
    }
    setSaving(false);
  };

  const deleteRecord = async (r: AttendanceRecord) => {
    if (!confirm('ต้องการลบบันทึกการเข้างานนี้?')) return;
    const { error } = await supabase.from('attendance').delete().eq('id', r.id);
    if (!error) {
      await supabase.rpc('log_audit', {
        p_table_name: 'attendance', p_record_id: r.id, p_action: 'delete',
        p_old_value: JSON.stringify(r), p_new_value: null,
      });
      loadRecords();
    }
  };

  const fmtTime = (iso: string | null) => iso ? formatBangkokTime(iso) : '—';
  const fmtDate = (iso: string | null) => iso ? formatBangkokDate(iso) : '—';

  return (
    <div className="space-y-4">
      <Card animate>
        <CardBody>
          <h3 className="mb-4 font-display text-lg text-primary-900">
            ประวัติการเข้างาน {canManageAll && <span className="text-sm text-surface-500">(ทุกคน)</span>}
          </h3>

          {loading ? (
            <p className="py-8 text-center text-sm text-surface-400">กำลังโหลด...</p>
          ) : records.length === 0 ? (
            <EmptyState icon={<Clock className="h-6 w-6" />} title="ยังไม่มีบันทึก" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-surface-100 text-left">
                    {canManageAll && <th className="pb-2 pr-3 font-mono text-xs text-surface-400">พนักงาน</th>}
                    <th className="pb-2 pr-3 font-mono text-xs text-surface-400">วันที่</th>
                    <th className="pb-2 pr-3 font-mono text-xs text-surface-400">เข้า</th>
                    <th className="pb-2 pr-3 font-mono text-xs text-surface-400">ออก</th>
                    <th className="pb-2 pr-3 font-mono text-xs text-surface-400">ชม.</th>
                    <th className="pb-2 pr-3 font-mono text-xs text-surface-400">สาย</th>
                    <th className="pb-2 pr-3 font-mono text-xs text-surface-400">OT</th>
                    {canManageAll && <th className="pb-2 font-mono text-xs text-surface-400">จัดการ</th>}
                  </tr>
                </thead>
                <tbody>
                  {records.map((r) => (
                    <tr key={r.id} className="border-b border-surface-50 hover:bg-surface-soft">
                      {canManageAll && <td className="py-2.5 pr-3 text-primary-900">{r.profile?.full_name ?? '—'}</td>}
                      <td className="py-2.5 pr-3 text-surface-600">{fmtDate(r.check_in_at)}</td>
                      <td className="py-2.5 pr-3">
                        <span className="flex items-center gap-1">
                          {r.gps_lat_in != null ? (
                            <button onClick={() => setGpsModal(r)} className="text-success-500 hover:text-success-700">
                              <MapPin className="h-3 w-3" />
                            </button>
                          ) : null}
                          {fmtTime(r.check_in_at)}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3">
                        <span className="flex items-center gap-1">
                          {r.gps_lat_out != null ? (
                            <button onClick={() => setGpsModal(r)} className="text-success-500 hover:text-success-700">
                              <MapPin className="h-3 w-3" />
                            </button>
                          ) : null}
                          {fmtTime(r.check_out_at)}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-xs">{r.work_hours || '—'}</td>
                      <td className="py-2.5 pr-3">
                        {r.is_late ? <Badge tone="error" dot>{formatDuration(r.late_minutes)}</Badge> : <span className="text-surface-300">—</span>}
                      </td>
                      <td className="py-2.5 pr-3">
                        {r.ot_minutes > 0 ? <Badge tone="info" dot>{formatDuration(r.ot_minutes)}</Badge> : <span className="text-surface-300">—</span>}
                      </td>
                      {canManageAll && (
                        <td className="py-2.5">
                          <div className="flex gap-1">
                            <button onClick={() => openEdit(r)} className="rounded-pill p-1.5 text-surface-400 hover:bg-surface-100 hover:text-primary-700">
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            {canDelete && (
                              <button onClick={() => deleteRecord(r)} className="rounded-pill p-1.5 text-surface-400 hover:bg-error-50 hover:text-error-600">
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      <Modal
        open={!!editing}
        onClose={() => setEditing(null)}
        title="แก้ไขเวลาเข้า-ออก"
        subtitle={editing ? (editing as AttendanceRecord & { profile?: Profile }).profile?.full_name ?? '' : ''}
        footer={
          <>
            <Button variant="tertiary" onClick={() => setEditing(null)}>ยกเลิก</Button>
            <Button onClick={saveEdit} loading={saving}>บันทึก</Button>
          </>
        }
      >
        <div className="space-y-4">
          {editing?.shift_id && (() => { const s = shifts.find((sh) => sh.id === editing.shift_id); return s ? (
            <div className="rounded-card bg-primary-50 p-3 text-xs text-primary-800">
              กะ: <strong>{s.name}</strong> ({s.start_time.slice(0,5)}-{s.end_time.slice(0,5)} น.) — ระบบจะคำนวณ มาสาย/ออกก่อนเวลา/OT ใหม่อัตโนมัติ
            </div>
          ) : null; })()}
          {!editing?.shift_id && (
            <div className="rounded-card bg-warning-50 p-3 text-xs text-warning-800">
              ไม่มีกะผูกกับรายการนี้ — ระบบจะไม่คำนวณ มาสาย/ออกก่อนเวลา/OT (แอดมินควรตรวจสอบ)
            </div>
          )}
          <div>
            <label className="label-mono">เวลาเข้า</label>
            <input type="datetime-local" value={editCheckIn} onChange={(e) => setEditCheckIn(e.target.value)} className="input-field mt-1" />
          </div>
          <div>
            <label className="label-mono">เวลาออก</label>
            <input type="datetime-local" value={editCheckOut} onChange={(e) => setEditCheckOut(e.target.value)} className="input-field mt-1" />
          </div>
        </div>
      </Modal>

      {gpsModal && (
        <Modal open onClose={() => setGpsModal(null)} title="ตำแหน่ง GPS"
          subtitle={(gpsModal as AttendanceRecord & { profile?: Profile }).profile?.full_name ?? ''}
          footer={<Button variant="tertiary" onClick={() => setGpsModal(null)}>ปิด</Button>}>
          <div className="space-y-4">
            {gpsModal.gps_lat_in != null && gpsModal.gps_lng_in != null && (
              <div className="rounded-card border border-surface-200 p-3">
                <p className="label-mono mb-1">เช็คอิน</p>
                <p className="font-mono text-xs text-surface-600">{gpsModal.gps_lat_in.toFixed(6)}, {gpsModal.gps_lng_in.toFixed(6)}</p>
                <a href={`https://www.google.com/maps?q=${gpsModal.gps_lat_in},${gpsModal.gps_lng_in}`} target="_blank" rel="noopener noreferrer"
                  className="mt-2 inline-flex items-center gap-1.5 text-xs text-primary-700 hover:text-primary-900">
                  <Navigation className="h-3 w-3" /> เปิดใน Google Maps
                </a>
              </div>
            )}
            {gpsModal.gps_lat_out != null && gpsModal.gps_lng_out != null && (
              <div className="rounded-card border border-surface-200 p-3">
                <p className="label-mono mb-1">เช็คเอาท์</p>
                <p className="font-mono text-xs text-surface-600">{gpsModal.gps_lat_out.toFixed(6)}, {gpsModal.gps_lng_out.toFixed(6)}</p>
                <a href={`https://www.google.com/maps?q=${gpsModal.gps_lat_out},${gpsModal.gps_lng_out}`} target="_blank" rel="noopener noreferrer"
                  className="mt-2 inline-flex items-center gap-1.5 text-xs text-primary-700 hover:text-primary-900">
                  <Navigation className="h-3 w-3" /> เปิดใน Google Maps
                </a>
              </div>
            )}
            {gpsModal.gps_lat_in == null && gpsModal.gps_lat_out == null && (
              <p className="text-sm text-surface-400">ไม่มีข้อมูล GPS</p>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
