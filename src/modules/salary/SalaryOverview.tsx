import { useState, useEffect, useCallback, useMemo } from 'react';
import { Search, Wallet, Users, Plus, Lock, Eye, Calculator } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { toBangkokDate } from '@/lib/timezone';
import { Card, CardBody, Badge, StatCard, Button, EmptyState, ProgressBar } from '@/components/ui';
import type { SalaryRecord, Profile, AttendanceRecord } from '@/lib/types';
import { SalaryDetailModal } from './components/SalaryDetailModal';
import { CalculateSalary } from './components/CalculateSalary';

const LATE_DEDUCTION_PER_5MIN = 10;

export function SalaryOverview() {
  const { activeBranch, access, profile, hasRole } = useAuth();
  const [records, setRecords] = useState<(SalaryRecord & { profile?: Profile })[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'card' | 'table'>('card');
  const [selectedRecord, setSelectedRecord] = useState<(SalaryRecord & { profile?: Profile }) | null>(null);
  const [showCalculate, setShowCalculate] = useState(false);

  // period selection
  const [periodMonth, setPeriodMonth] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });

  const canEdit = access.salary === 'full';
  const isPrivileged = canEdit || hasRole(['owner', 'super_admin']);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [y, m] = periodMonth.split('-').map(Number);
    const periodStart = `${y}-${String(m).padStart(2, '0')}-01`;
    const periodEnd = toBangkokDate(new Date(y, m, 0));

    let srQuery = supabase.from('salary_records')
      .select('*, profile:profiles!salary_records_user_id_fkey(id, full_name, email, phone, employment_type, position, status, qr_code_url, bank_account, salary_pay_type, salary_ot_type, salary_ot_value, base_salary_rate)')
      .gte('period_start', periodStart)
      .lte('period_end', periodEnd)
      .order('created_at', { ascending: false });

    let profQuery = supabase.from('profiles').select('id, full_name, email, phone, employment_type, position, status').eq('status', 'active');

    if (!isPrivileged && profile) {
      srQuery = srQuery.eq('user_id', profile.id);
      profQuery = profQuery.eq('id', profile.id);
    }

    if (activeBranch && isPrivileged) {
      srQuery = srQuery.eq('branch_id', activeBranch.id);
    }

    const [sr, prof] = await Promise.all([srQuery, profQuery]);

    if (sr.error) {
      console.error('SalaryOverview: query error:', sr.error);
    }
    if (prof.error) {
      console.error('SalaryOverview: profiles query error:', prof.error);
    }

    if (sr.data) setRecords(sr.data as (SalaryRecord & { profile?: Profile })[]);
    if (prof.data) setProfiles(prof.data as Profile[]);
    setLoading(false);
  }, [periodMonth, activeBranch, isPrivileged, profile]);

  useEffect(() => { loadData(); }, [loadData]);

  const filtered = useMemo(() => {
    if (!search) return records;
    return records.filter((r) =>
      r.profile?.full_name?.toLowerCase().includes(search.toLowerCase()) ?? false,
    );
  }, [records, search]);

  const totalPay = useMemo(() => records.reduce((sum, r) => sum + Number(r.net_pay), 0), [records]);
  const employeeCount = useMemo(() => new Set(records.map((r) => r.user_id)).size, [records]);

  const monthLabel = useMemo(() => {
    const [y, m] = periodMonth.split('-').map(Number);
    const months = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
    return `${months[m - 1]} ${y + 543}`;
  }, [periodMonth]);

  return (
    <div className="space-y-6">
      {/* Period + summary */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <label className="label-mono">เลือกงวด</label>
          <input
            type="month"
            value={periodMonth}
            onChange={(e) => setPeriodMonth(e.target.value)}
            className="input-field mt-1"
          />
        </div>
        {canEdit && (
          <Button onClick={() => setShowCalculate(true)} leftIcon={<Calculator className="h-4 w-4" />}>
            คำนวณเงินเดือน
          </Button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard label="ยอดจ่ายรวม" value={`฿${totalPay.toLocaleString('th-TH', { minimumFractionDigits: 2 })}`} hint={monthLabel} icon={<Wallet className="h-5 w-5" />} animate />
        <StatCard label="จำนวนพนักงาน" value={String(employeeCount)} hint="คน" icon={<Users className="h-5 w-5" />} animate />
        <StatCard label="งวดที่ล็อคแล้ว" value={String(records.filter((r) => r.is_locked).length)} hint="งวด" icon={<Lock className="h-5 w-5" />} variant="dark" animate />
      </div>

      {/* Search + view toggle */}
      <div className="flex items-center justify-between gap-4">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-surface-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหาพนักงาน..."
            className="input-field pl-9"
          />
        </div>
        <div className="flex rounded-pill bg-surface-soft p-1">
          {(['card', 'table'] as const).map((v) => (
            <button
              key={v}
              onClick={() => setViewMode(v)}
              className={`rounded-pill px-4 py-1.5 text-xs font-medium transition ${
                viewMode === v ? 'bg-primary-900 text-primary-50 shadow-primary-btn' : 'text-surface-600 hover:text-primary-700'
              }`}
            >
              {v === 'card' ? 'การ์ด' : 'ตาราง'}
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="flex justify-center py-16">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" />
        </div>
      ) : filtered.length === 0 ? (
        <Card><EmptyState icon={<Wallet className="h-8 w-8" />} title="ยังไม่มีข้อมูลเงินเดือน" description={`งวด ${monthLabel} ยังไม่มีการคำนวณ`} action={canEdit ? <Button onClick={() => setShowCalculate(true)} leftIcon={<Plus className="h-4 w-4" />}>เริ่มคำนวณ</Button> : undefined} /></Card>
      ) : viewMode === 'card' ? (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((r) => (
            <Card key={r.id} animate hover>
              <CardBody>
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-sm font-medium text-primary-900">{r.employee_name ?? r.profile?.full_name ?? '—'}</p>
                    <p className="mt-0.5 font-mono text-xs text-surface-500">
                      {r.employment_type === 'daily' ? 'รายวัน' : 'ประจำ'} · {r.work_days} วัน
                    </p>
                  </div>
                  {r.is_locked ? <Badge tone="neutral" dot>ล็อคแล้ว</Badge> : <Badge tone={r.status === 'paid' ? 'success' : 'warning'} dot>{r.status === 'paid' ? 'จ่ายแล้ว' : r.status === 'calculated' ? 'คำนวณแล้ว' : 'ร่าง'}</Badge>}
                </div>

                <div className="mt-4 space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-surface-500">เงินฐาน</span>
                    <span className="font-mono">฿{Number(r.base_salary).toLocaleString('th-TH')}</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-surface-500">OT</span>
                    <span className="font-mono text-success-600">+฿{Number(r.ot_pay).toLocaleString('th-TH')}</span>
                  </div>
                  {(Number(r.late_deduction) > 0 || Number(r.early_leave_deduction) > 0 || Number(r.advance_deduction) > 0 || Number(r.loan_deduction) > 0) && (
                    <div className="flex justify-between text-xs">
                      <span className="text-surface-500">หัก</span>
                      <span className="font-mono text-error-600">
                        -฿{(Number(r.late_deduction) + Number(r.early_leave_deduction) + Number(r.advance_deduction) + Number(r.loan_deduction)).toLocaleString('th-TH')}
                      </span>
                    </div>
                  )}
                  <div className="border-t border-surface-100 pt-1.5">
                    <div className="flex justify-between">
                      <span className="text-sm font-medium text-primary-900">สุทธิ</span>
                      <span className="font-display text-lg text-primary-900">฿{Number(r.net_pay).toLocaleString('th-TH', { minimumFractionDigits: 2 })}</span>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex gap-2">
                  <Button size="sm" variant="secondary" fullWidth onClick={() => setSelectedRecord(r)} leftIcon={<Eye className="h-3.5 w-3.5" />}>รายละเอียด</Button>
                  {canEdit && !r.is_locked && (
                    <Button size="sm" variant="tertiary" onClick={() => setSelectedRecord(r)}>แก้ไข</Button>
                  )}
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      ) : (
        <Card animate>
          <CardBody>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-surface-100 text-left">
                    <th className="pb-2 pr-3 font-mono text-xs text-surface-400">พนักงาน</th>
                    <th className="pb-2 pr-3 font-mono text-xs text-surface-400">ประเภท</th>
                    <th className="pb-2 pr-3 font-mono text-xs text-surface-400">วันทำงาน</th>
                    <th className="pb-2 pr-3 font-mono text-xs text-surface-400">ฐาน</th>
                    <th className="pb-2 pr-3 font-mono text-xs text-surface-400">OT</th>
                    <th className="pb-2 pr-3 font-mono text-xs text-surface-400">หัก</th>
                    <th className="pb-2 pr-3 font-mono text-xs text-surface-400">สุทธิ</th>
                    <th className="pb-2 font-mono text-xs text-surface-400">สถานะ</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((r) => (
                    <tr key={r.id} className="cursor-pointer border-b border-surface-50 hover:bg-surface-soft" onClick={() => setSelectedRecord(r)}>
                      <td className="py-2.5 pr-3 text-primary-900">{r.employee_name ?? r.profile?.full_name ?? '—'}</td>
                      <td className="py-2.5 pr-3 text-surface-500">{r.employment_type === 'daily' ? 'รายวัน' : 'ประจำ'}</td>
                      <td className="py-2.5 pr-3 font-mono text-xs">{r.work_days}</td>
                      <td className="py-2.5 pr-3 font-mono text-xs">฿{Number(r.base_salary).toLocaleString('th-TH')}</td>
                      <td className="py-2.5 pr-3 font-mono text-xs text-success-600">฿{Number(r.ot_pay).toLocaleString('th-TH')}</td>
                      <td className="py-2.5 pr-3 font-mono text-xs text-error-600">-฿{(Number(r.late_deduction) + Number(r.early_leave_deduction) + Number(r.advance_deduction) + Number(r.loan_deduction)).toLocaleString('th-TH')}</td>
                      <td className="py-2.5 pr-3 font-display text-base">฿{Number(r.net_pay).toLocaleString('th-TH')}</td>
                      <td className="py-2.5">
                        {r.is_locked ? <Badge tone="neutral" dot>ล็อค</Badge> : <Badge tone={r.status === 'paid' ? 'success' : 'warning'} dot>{r.status === 'paid' ? 'จ่ายแล้ว' : 'คำนวณ'}</Badge>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardBody>
        </Card>
      )}

      {/* Detail modal */}
      {selectedRecord && (
        <SalaryDetailModal
          record={selectedRecord}
          onClose={() => setSelectedRecord(null)}
          canEdit={canEdit}
          onUpdated={loadData}
        />
      )}

      {/* Calculate modal */}
      {showCalculate && (
        <CalculateSalary
          periodMonth={periodMonth}
          profiles={profiles}
          onClose={() => setShowCalculate(false)}
          onCalculated={loadData}
        />
      )}
    </div>
  );
}
