import { useState, useEffect } from 'react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Button, Badge } from '@/components/ui';
import { Modal } from '@/components/ui/Modal';
import {
  Save, AlertCircle, Check, Wallet, Clock, Briefcase, Building2,
  Phone, Calendar, User as UserIcon, Banknote,
} from 'lucide-react';
import type { Profile, Branch, SalaryPayType, SalaryOTType, Shift } from '@/lib/types';
import { supabase as supabaseClient } from '@/lib/supabase';

interface Props {
  user: Profile;
  branches: Branch[];
  onClose: () => void;
  onSaved: () => void;
}

export function EditUserModal({ user, branches, onClose, onSaved }: Props) {
  const { hasRole, profile: currentUser } = useAuth();
  const isSuperAdmin = hasRole(['owner', 'super_admin']);
  const isSelf = currentUser?.id === user.id;

  const [fullName, setFullName] = useState(user.full_name);
  const [phone, setPhone] = useState(user.phone ?? '');
  const [position, setPosition] = useState(user.position ?? '');
  const [birthday, setBirthday] = useState(user.birthday ?? '');
  const [bankAccount, setBankAccount] = useState(user.bank_account ?? '');
  const [branchId, setBranchId] = useState(user.default_branch_id ?? '');
  const [employmentType, setEmploymentType] = useState<'monthly' | 'daily'>(user.employment_type);
  const [salaryPayType, setSalaryPayType] = useState<SalaryPayType>(user.salary_pay_type ?? 'monthly');
  const [salaryOtType, setSalaryOtType] = useState<SalaryOTType | ''>(user.salary_ot_type ?? '');
  const [salaryOtValue, setSalaryOtValue] = useState(String(user.salary_ot_value ?? 1.5));
  const [baseSalaryRate, setBaseSalaryRate] = useState(String(user.base_salary_rate ?? 15000));
  const [usualShiftId, setUsualShiftId] = useState(user.usual_shift_id ?? '');
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  // Can see salary fields only if super admin (not for self-edit of non-admins, and system admin can see own but not others)
  const canEditSalary = isSuperAdmin;
  const canSeeSalary = isSuperAdmin || isSelf;

  useEffect(() => {
    supabaseClient.from('shifts').select('*').eq('is_active', true).order('start_time').then(({ data }) => {
      if (data) setShifts(data as Shift[]);
    });
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const updateData: Record<string, unknown> = {
        full_name: fullName,
        phone: phone || null,
        position: position || null,
        birthday: birthday || null,
        bank_account: bankAccount || null,
        default_branch_id: branchId || null,
        employment_type: employmentType,
      };

      if (canEditSalary) {
        updateData.salary_pay_type = salaryPayType;
        updateData.salary_ot_type = salaryOtType || null;
        updateData.salary_ot_value = parseFloat(salaryOtValue) || 1.5;
        updateData.base_salary_rate = parseFloat(baseSalaryRate) || 15000;
      }
      updateData.usual_shift_id = usualShiftId || null;

      const { error: updateError } = await supabase
        .from('profiles')
        .update(updateData)
        .eq('id', user.id);

      if (updateError) throw updateError;
      setSaved(true);
      setTimeout(() => {
        onSaved();
        onClose();
      }, 800);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ');
    } finally {
      setSaving(false);
    }
  };

  const initials = fullName.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();

  return (
    <Modal
      open
      onClose={onClose}
      title={`แก้ไขข้อมูล — ${user.full_name}`}
      size="lg"
      footer={
        <>
          <Button variant="tertiary" onClick={onClose}>ยกเลิก</Button>
          <Button onClick={handleSave} disabled={saving} leftIcon={saving ? <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" /> : <Save className="h-4 w-4" />}>
            {saving ? 'กำลังบันทึก...' : 'บันทึก'}
          </Button>
        </>
      }
    >
      <div className="space-y-6">
        {error && (
          <div className="flex items-center gap-2 rounded-card bg-error-50 px-4 py-3 text-sm text-error-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {saved && (
          <div className="flex items-center gap-2 rounded-card bg-success-50 px-4 py-3 text-sm text-success-700">
            <Check className="h-4 w-4 shrink-0" />
            <span>บันทึกสำเร็จ — อัตราเงินเดือนถูก snapshot ไว้ งวดเก่าไม่กระทบ</span>
          </div>
        )}

        {/* User header */}
        <div className="flex items-center gap-4 rounded-card bg-surface-soft p-4">
          {user.avatar_url ? (
            <img src={user.avatar_url} alt="" className="h-16 w-16 rounded-full object-cover" />
          ) : (
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-primary-900 font-display text-xl text-white">
              {initials || <UserIcon className="h-8 w-8" />}
            </div>
          )}
          <div>
            <p className="font-display text-lg text-primary-900">{user.email}</p>
            <div className="mt-1 flex gap-2">
              <Badge tone={user.status === 'active' ? 'success' : 'neutral'} dot>
                {user.status === 'active' ? 'ใช้งาน' : user.status === 'pending' ? 'รออนุมัติ' : 'ปิดใช้งาน'}
              </Badge>
              {isSelf && <Badge tone="info">ตัวเอง</Badge>}
              {isSuperAdmin && !isSelf && <Badge tone="primary">แก้ไขแทน</Badge>}
            </div>
          </div>
        </div>

        {/* Basic info */}
        <div>
          <h4 className="mb-3 font-display text-sm text-primary-900">ข้อมูลพื้นฐาน</h4>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-surface-600">ชื่อ-นามสกุล</label>
              <input type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} className="input-field" />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-surface-600 flex items-center gap-1"><Phone className="h-3.5 w-3.5 text-surface-400" /> เบอร์โทร</label>
              <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="input-field" placeholder="08x-xxx-xxxx" />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-surface-600 flex items-center gap-1"><Briefcase className="h-3.5 w-3.5 text-surface-400" /> ตำแหน่ง</label>
              <input type="text" value={position} onChange={(e) => setPosition(e.target.value)} className="input-field" placeholder="เช่น พนักงานขาย" />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-surface-600 flex items-center gap-1"><Calendar className="h-3.5 w-3.5 text-surface-400" /> วันเกิด</label>
              <input type="date" value={birthday} onChange={(e) => setBirthday(e.target.value)} className="input-field" />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-surface-600 flex items-center gap-1"><Building2 className="h-3.5 w-3.5 text-surface-400" /> สาขาหลัก</label>
              <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className="input-field">
                <option value="">— ไม่ระบุ —</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-surface-600 flex items-center gap-1"><Banknote className="h-3.5 w-3.5 text-surface-400" /> เลขบัญชีธนาคาร</label>
              <input type="text" value={bankAccount} onChange={(e) => setBankAccount(e.target.value)} className="input-field" placeholder="xxx-x-x-x" />
            </div>
          </div>
        </div>

        {/* Usual shift setting */}
        <div className="border-t border-surface-100 pt-4">
          <h4 className="mb-1 font-display text-sm text-primary-900 flex items-center gap-2">
            <Clock className="h-4 w-4" /> กะประจำ
          </h4>
          <p className="mb-3 text-xs text-surface-400">ตั้งกะที่พนักงานทำประจำ ระบบจะเลือกให้อัตโนมัติตอนเช็คอิน (พนักงานเปลี่ยนเองได้)</p>
          <select value={usualShiftId} onChange={(e) => setUsualShiftId(e.target.value)} className="input-field">
            <option value="">— ไม่ระบุ (ให้ระบบนับอัตโนมัติ) —</option>
            {shifts.map((s) => (
              <option key={s.id} value={s.id}>{s.name} ({s.start_time.slice(0,5)}-{s.end_time.slice(0,5)})</option>
            ))}
          </select>
        </div>

        {/* Salary settings — only visible to super admins */}
        {canSeeSalary && (
          <div className="border-t border-surface-100 pt-4">
            <h4 className="mb-1 font-display text-sm text-primary-900 flex items-center gap-2">
              <Wallet className="h-4 w-4" /> ตั้งค่าเงินเดือน
            </h4>
            <p className="mb-3 text-xs text-surface-400">
              {canEditSalary
                ? 'อัตราที่ตั้งไว้จะถูก snapshot ในแต่ละงวดเงินเดือน ไม่กระทบงวดที่ปิดไปแล้ว'
                : 'คุณเห็นเฉพาะเงินเดือนของตัวเอง ไม่สามารถแก้ไขได้'}
            </p>

            {canEditSalary ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-sm font-medium text-surface-600 flex items-center gap-1">
                    <Wallet className="h-3.5 w-3.5 text-surface-400" /> อัตราเงินเดือนพื้นฐาน ({salaryPayType === 'monthly' ? 'บาท/เดือน' : 'บาท/วัน'})
                  </label>
                  <input
                    type="number"
                    step="100"
                    min="0"
                    value={baseSalaryRate}
                    onChange={(e) => setBaseSalaryRate(e.target.value)}
                    className="input-field"
                    placeholder={salaryPayType === 'monthly' ? '15000' : '400'}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-surface-600">ประเภทการจ่าย</label>
                  <div className="flex rounded-pill bg-surface-soft p-1">
                    {(['monthly', 'daily'] as const).map((pt) => (
                      <button
                        key={pt}
                        onClick={() => { setSalaryPayType(pt); setEmploymentType(pt); }}
                        className={`flex-1 rounded-pill px-4 py-2 text-xs font-medium transition ${salaryPayType === pt ? 'bg-primary-900 text-primary-50' : 'text-surface-600'}`}
                      >
                        {pt === 'monthly' ? 'ประจำ' : 'รายวัน'}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-medium text-surface-600 flex items-center gap-1"><Clock className="h-3.5 w-3.5 text-surface-400" /> รูปแบบ OT</label>
                  <div className="flex rounded-pill bg-surface-soft p-1">
                    {(['multiplier', 'fixed'] as const).map((ot) => (
                      <button
                        key={ot}
                        onClick={() => setSalaryOtType(ot)}
                        className={`flex-1 rounded-pill px-4 py-2 text-xs font-medium transition ${salaryOtType === ot ? 'bg-primary-900 text-primary-50' : 'text-surface-600'}`}
                      >
                        {ot === 'multiplier' ? 'คูณอัตรา' : 'อัตราคงที่'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-sm font-medium text-surface-600">
                    {salaryOtType === 'multiplier' ? 'อัตราคูณ OT (เช่น 1.5 = 1.5 เท่า)' : 'อัตรา OT คงที่ (บาท/ชม.)'}
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={salaryOtValue}
                    onChange={(e) => setSalaryOtValue(e.target.value)}
                    className="input-field"
                    placeholder={salaryOtType === 'multiplier' ? '1.5' : '50'}
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="rounded-card bg-surface-soft px-4 py-3">
                  <p className="font-mono text-xs text-surface-400">อัตราเงินเดือน</p>
                  <p className="font-display text-base text-primary-900">฿{Number(baseSalaryRate).toLocaleString('th-TH')}</p>
                </div>
                <div className="rounded-card bg-surface-soft px-4 py-3">
                  <p className="font-mono text-xs text-surface-400">ประเภทการจ่าย</p>
                  <p className="font-display text-base text-primary-900">{salaryPayType === 'monthly' ? 'ประจำ' : 'รายวัน'}</p>
                </div>
                <div className="rounded-card bg-surface-soft px-4 py-3">
                  <p className="font-mono text-xs text-surface-400">รูปแบบ OT</p>
                  <p className="font-display text-base text-primary-900">
                    {salaryOtType === 'multiplier' ? `คูณ ${salaryOtValue}x` : salaryOtType === 'fixed' ? `${salaryOtValue} บาท/ชม.` : '—'}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
