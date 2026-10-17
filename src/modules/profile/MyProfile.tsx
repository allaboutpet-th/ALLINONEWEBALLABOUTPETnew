import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Card, CardBody, Button, Badge } from '@/components/ui';
import {
  User as UserIcon, Camera, Save, Building2, Phone, Calendar,
  Briefcase, Wallet, Video, Upload, Check, AlertCircle, Clock, QrCode, Lock,
} from 'lucide-react';
import type { Branch, SalaryPayType, SalaryOTType } from '@/lib/types';

export function MyProfile() {
  const { profile, roles, branches, refreshProfile, userBranchIds } = useAuth();
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [position, setPosition] = useState('');
  const [birthday, setBirthday] = useState('');
  const [bankAccount, setBankAccount] = useState('');
  const [branchId, setBranchId] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarType, setAvatarType] = useState<'image' | 'video'>('image');
  const [salaryPayType, setSalaryPayType] = useState<SalaryPayType>('monthly');
  const [salaryOtType, setSalaryOtType] = useState<SalaryOTType | ''>('');
  const [salaryOtValue, setSalaryOtValue] = useState('1.5');
  const [baseSalaryRate, setBaseSalaryRate] = useState('15000');
  const [qrCodeUrl, setQrCodeUrl] = useState<string | null>(null);
  const [pendingQrFile, setPendingQrFile] = useState<File | null>(null);
  const [pendingQrPreview, setPendingQrPreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadingQr, setUploadingQr] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [showPasswordSection, setShowPasswordSection] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const qrInputRef = useRef<HTMLInputElement>(null);

  const availableBranches: Branch[] = userBranchIds
    ? branches.filter((b) => userBranchIds.includes(b.id))
    : branches;

  useEffect(() => {
    if (!profile) return;
    setFullName(profile.full_name);
    setPhone(profile.phone ?? '');
    setPosition(profile.position ?? '');
    setBirthday(profile.birthday ?? '');
    setBankAccount(profile.bank_account ?? '');
    setBranchId(profile.default_branch_id ?? '');
    setAvatarUrl(profile.avatar_url);
    setSalaryPayType(profile.salary_pay_type ?? 'monthly');
    setSalaryOtType(profile.salary_ot_type ?? '');
    setSalaryOtValue(String(profile.salary_ot_value ?? 1.5));
    setBaseSalaryRate(String(profile.base_salary_rate ?? 15000));
    setQrCodeUrl(profile.qr_code_url ?? null);
    if (profile.avatar_url) {
      setAvatarType(profile.avatar_url.match(/\.(mp4|webm|mov)$/i) ? 'video' : 'image');
    }
  }, [profile]);

  const handleFileSelect = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !profile) return;

    const isVideo = file.type.startsWith('video/');
    const maxSize = isVideo ? 15 * 1024 * 1024 : 5 * 1024 * 1024;
    if (file.size > maxSize) {
      setError(`ไฟล์ใหญ่เกินไป (สูงสุด ${isVideo ? '15' : '5'}MB)`);
      return;
    }

    setUploading(true);
    setError(null);
    try {
      const ext = file.name.split('.').pop() || (isVideo ? 'mp4' : 'jpg');
      const fileName = `${profile.id}/avatar.${ext}`;

      const { data: existingFiles } = await supabase.storage
        .from('avatars')
        .list(profile.id);
      if (existingFiles) {
        for (const f of existingFiles) {
          if (f.name.startsWith('avatar.')) {
            await supabase.storage.from('avatars').remove([`${profile.id}/${f.name}`]);
          }
        }
      }

      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(fileName, file, { upsert: true });

      if (uploadError) throw uploadError;

      const { data: urlData } = supabase.storage
        .from('avatars')
        .getPublicUrl(fileName);

      const url = `${urlData.publicUrl}?t=${Date.now()}`;
      setAvatarUrl(url);
      setAvatarType(isVideo ? 'video' : 'image');

      const { error: profileUpdateError } = await supabase
        .from('profiles')
        .update({ avatar_url: url })
        .eq('id', profile.id);
      if (profileUpdateError) throw profileUpdateError;
      await refreshProfile();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'อัปโหลดไม่สำเร็จ');
    } finally {
      setUploading(false);
    }
  }, [profile, refreshProfile]);

  const handleQrSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setError('QR Code ต้องเป็นไฟล์รูปภาพ (JPG, PNG)');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('ไฟล์ QR Code ใหญ่เกินไป (สูงสุด 5MB)');
      return;
    }

    setError(null);
    setPendingQrFile(file);
    const reader = new FileReader();
    reader.onload = () => setPendingQrPreview(reader.result as string);
    reader.readAsDataURL(file);
  }, []);

  const uploadQrCode = async (): Promise<string | null> => {
    if (!profile || !pendingQrFile) return qrCodeUrl;

    setUploadingQr(true);
    try {
      const ext = pendingQrFile.name.split('.').pop() || 'png';
      const fileName = `${profile.id}/qr-code.${ext}`;

      const { data: existingFiles } = await supabase.storage
        .from('avatars')
        .list(profile.id);
      if (existingFiles) {
        for (const f of existingFiles) {
          if (f.name.startsWith('qr-code.')) {
            await supabase.storage.from('avatars').remove([`${profile.id}/${f.name}`]);
          }
        }
      }

      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(fileName, pendingQrFile, { upsert: true });

      if (uploadError) throw uploadError;

      const { data: urlData } = supabase.storage
        .from('avatars')
        .getPublicUrl(fileName);

      return `${urlData.publicUrl}?t=${Date.now()}`;
    } finally {
      setUploadingQr(false);
    }
  };

  const validate = (): string[] => {
    const errors: string[] = [];
    if (!fullName.trim()) errors.push('ชื่อ-นามสกุล ต้องไม่ว่าง');
    if (phone && !/^[0-9+\-\s]+$/.test(phone)) errors.push('เบอร์โทรศัพท์ รูปแบบไม่ถูกต้อง');
    if (baseSalaryRate && (isNaN(parseFloat(baseSalaryRate)) || parseFloat(baseSalaryRate) < 0))
      errors.push('อัตราเงินเดือนพื้นฐาน ต้องเป็นตัวเลขที่ไม่ติดลบ');
    if (salaryOtValue && (isNaN(parseFloat(salaryOtValue)) || parseFloat(salaryOtValue) < 0))
      errors.push('อัตรา OT ต้องเป็นตัวเลขที่ไม่ติดลบ');
    return errors;
  };

  const handleSave = async () => {
    if (!profile) return;

    const errors = validate();
    if (errors.length > 0) {
      setValidationErrors(errors);
      setError(null);
      return;
    }
    setValidationErrors([]);

    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      let finalQrUrl = qrCodeUrl;
      if (pendingQrFile) {
        finalQrUrl = await uploadQrCode();
      }

      const { error: updateError } = await supabase
        .from('profiles')
        .update({
          full_name: fullName,
          phone: phone || null,
          position: position || null,
          birthday: birthday || null,
          bank_account: bankAccount || null,
          default_branch_id: branchId || null,
          employment_type: salaryPayType,
          salary_pay_type: salaryPayType,
          salary_ot_type: salaryOtType || null,
          salary_ot_value: parseFloat(salaryOtValue) || 1.5,
          base_salary_rate: parseFloat(baseSalaryRate) || 15000,
          qr_code_url: finalQrUrl,
        })
        .eq('id', profile.id);

      if (updateError) throw updateError;

      setQrCodeUrl(finalQrUrl);
      setPendingQrFile(null);
      setPendingQrPreview(null);
      await refreshProfile();
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ';
      setError(`บันทึกไม่สำเร็จ: ${msg}`);
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async () => {
    if (!profile) return;
    setPasswordError(null);
    setPasswordSuccess(false);

    if (newPassword.length < 6) {
      setPasswordError('รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('รหัสผ่านใหม่และยืนยันรหัสผ่านไม่ตรงกัน');
      return;
    }

    setPasswordLoading(true);
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: profile.email,
        password: currentPassword,
      });
      if (signInError) {
        setPasswordError('รหัสผ่านปัจจุบันไม่ถูกต้อง');
        return;
      }

      const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
      if (updateError) throw updateError;

      setPasswordSuccess(true);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setTimeout(() => { setPasswordSuccess(false); setShowPasswordSection(false); }, 3000);
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : 'เปลี่ยนรหัสผ่านไม่สำเร็จ');
    } finally {
      setPasswordLoading(false);
    }
  };

  if (!profile) return null;

  const initials = profile.full_name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  const displayedQr = pendingQrPreview ?? qrCodeUrl;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1">
        <p className="label-mono">บัญชี</p>
        <h2 className="section-heading">โปรไฟล์<span className="font-display">ของฉัน</span></h2>
        <p className="text-sm text-surface-500">แก้ไขข้อมูลส่วนตัวของคุณ</p>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-card bg-error-50 px-4 py-3 text-sm text-error-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {validationErrors.length > 0 && (
        <div className="flex flex-col gap-1 rounded-card bg-warning-50 px-4 py-3 text-sm text-warning-700">
          <div className="flex items-center gap-2 font-medium">
            <AlertCircle className="h-4 w-4 shrink-0" />
            กรุณาตรวจสอบข้อมูลต่อไปนี้:
          </div>
          <ul className="ml-6 list-disc">
            {validationErrors.map((e, i) => <li key={i}>{e}</li>)}
          </ul>
        </div>
      )}

      {saved && (
        <div className="flex items-center gap-2 rounded-card bg-success-50 px-4 py-3 text-sm text-success-700">
          <Check className="h-4 w-4 shrink-0" />
          <span>บันทึกข้อมูลสำเร็จ — ข้อมูลอัปเดตทุกที่แล้ว</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Avatar section */}
        <Card animate className="lg:col-span-1">
          <CardBody>
            <h3 className="font-display text-lg text-primary-900">รูปโปรไฟล์</h3>
            <p className="mt-1 text-xs text-surface-500">รูปภาพหรือวิดีโอสั้น (สูงสุด 15MB สำหรับวิดีโอ, 5MB สำหรับรูป)</p>

            <div className="mt-4 flex flex-col items-center gap-4">
              <div className="relative">
                {avatarUrl && avatarType === 'video' ? (
                  <video src={avatarUrl} autoPlay loop muted playsInline className="h-32 w-32 rounded-full object-cover border-4 border-surface-100" />
                ) : avatarUrl ? (
                  <img src={avatarUrl} alt={profile.full_name} className="h-32 w-32 rounded-full object-cover border-4 border-surface-100" />
                ) : (
                  <div className="flex h-32 w-32 items-center justify-center rounded-full bg-primary-900 font-display text-3xl text-white border-4 border-surface-100">
                    {initials || <UserIcon className="h-10 w-10" />}
                  </div>
                )}
                {uploading && (
                  <div className="absolute inset-0 flex items-center justify-center rounded-full bg-primary-900/60">
                    <div className="h-6 w-6 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  </div>
                )}
              </div>

              <input ref={fileInputRef} type="file" accept="image/*,video/mp4,video/webm,video/quicktime" onChange={handleFileSelect} className="hidden" />
              <Button variant="secondary" onClick={() => fileInputRef.current?.click()} leftIcon={uploading ? <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" /> : <Camera className="h-4 w-4" />} disabled={uploading}>
                {uploading ? 'กำลังอัปโหลด...' : 'เปลี่ยนรูป/วิดีโอ'}
              </Button>
            </div>

            <div className="mt-6 space-y-2 border-t border-surface-100 pt-4">
              <div className="flex items-center gap-2 text-sm">
                <Briefcase className="h-4 w-4 text-surface-400" />
                <span className="text-surface-500">ตำแหน่ง:</span>
                <span className="text-primary-900">{profile.position || '—'}</span>
              </div>
              <div className="flex items-center gap-2 text-sm">
                <Wallet className="h-4 w-4 text-surface-400" />
                <span className="text-surface-500">ประเภทจ้าง:</span>
                <span className="text-primary-900">{profile.employment_type === 'monthly' ? 'ประจำ' : 'รายวัน'}</span>
              </div>
              <div className="flex items-start gap-2 text-sm">
                <span className="text-surface-500 shrink-0">บทบาท:</span>
                <div className="flex flex-wrap gap-1">
                  {roles.length > 0 ? roles.map((r) => (
                    <span key={r.id} className="rounded-pill bg-primary-50 px-2 py-0.5 font-mono text-[10px] text-primary-700">{r.name}</span>
                  )) : <span className="text-surface-400">—</span>}
                </div>
              </div>
            </div>
          </CardBody>
        </Card>

        {/* Edit form */}
        <Card animate className="lg:col-span-2">
          <CardBody>
            <h3 className="font-display text-lg text-primary-900">ข้อมูลส่วนตัว</h3>
            <p className="mt-1 text-xs text-surface-500">เมื่อบันทึกแล้ว ข้อมูลจะอัปเดตทุกที่ที่แสดงโปรไฟล์</p>

            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-surface-600">ชื่อ-นามสกุล <span className="text-error-500">*</span></label>
                <input type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} className="input-field" placeholder="ชื่อ-นามสกุล" />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-surface-600">อีเมล</label>
                <input type="email" value={profile.email} disabled className="input-field bg-surface-100 text-surface-400" />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-surface-600 flex items-center gap-1"><Phone className="h-3.5 w-3.5 text-surface-400" /> เบอร์โทรศัพท์</label>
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
                <label className="mb-1.5 block text-sm font-medium text-surface-600 flex items-center gap-1"><Building2 className="h-3.5 w-3.5 text-surface-400" /> สาขาที่สังกัด</label>
                <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className="input-field">
                  <option value="">— ไม่ระบุ —</option>
                  {availableBranches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-sm font-medium text-surface-600 flex items-center gap-1"><Wallet className="h-3.5 w-3.5 text-surface-400" /> เลขบัญชีธนาคาร</label>
                <input type="text" value={bankAccount} onChange={(e) => setBankAccount(e.target.value)} className="input-field" placeholder="xxx-x-x-x" />
              </div>
            </div>

            {/* QR Code section */}
            <div className="mt-6 border-t border-surface-100 pt-4">
              <h4 className="mb-1 font-display text-sm text-primary-900 flex items-center gap-2">
                <QrCode className="h-4 w-4" /> QR Code พร้อมเพย์ / บัญชีรับเงิน
              </h4>
              <p className="mb-3 text-xs text-surface-400">อัปโหลดรูป QR Code พร้อมเพย์หรือบัญชีธนาคาร (JPG, PNG ไม่เกิน 5MB)</p>

              <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                <div className="flex shrink-0 flex-col items-center gap-2">
                  <div className="flex h-32 w-32 items-center justify-center rounded-2xl border-2 border-dashed border-surface-200 bg-surface-soft">
                    {displayedQr ? (
                      <img src={displayedQr} alt="QR Code" className="h-full w-full rounded-2xl object-contain p-1" />
                    ) : (
                      <div className="flex flex-col items-center gap-1 text-surface-400">
                        <QrCode className="h-8 w-8" />
                        <span className="font-mono text-[10px]">ยังไม่ได้อัปโหลด</span>
                      </div>
                    )}
                  </div>
                  {uploadingQr && (
                    <div className="flex items-center gap-1.5 text-xs text-surface-500">
                      <div className="h-3 w-3 animate-spin rounded-full border-2 border-primary-900 border-t-transparent" />
                      กำลังอัปโหลด...
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  <input ref={qrInputRef} type="file" accept="image/jpeg,image/png" onChange={handleQrSelect} className="hidden" />
                  <Button variant="secondary" size="sm" onClick={() => qrInputRef.current?.click()} leftIcon={<Upload className="h-3.5 w-3.5" />}>
                    {displayedQr ? 'เปลี่ยนรูป QR Code' : 'อัปโหลด QR Code'}
                  </Button>
                  {pendingQrFile && (
                    <div className="flex items-center gap-1.5 text-xs text-success-600">
                      <Check className="h-3.5 w-3.5" />
                      เลือกไฟล์แล้ว — กดบันทึกเพื่อยืนยัน
                    </div>
                  )}
                  {qrCodeUrl && !pendingQrFile && (
                    <p className="font-mono text-[10px] text-surface-400">บันทึกแล้วในระบบ</p>
                  )}
                </div>
              </div>
            </div>

            {/* Salary settings */}
            <div className="mt-6 border-t border-surface-100 pt-4">
              <h4 className="mb-1 font-display text-sm text-primary-900 flex items-center gap-2">
                <Wallet className="h-4 w-4" /> ตั้งค่าเงินเดือน
              </h4>
              <p className="mb-3 text-xs text-surface-400">อัตราที่ตั้งไว้จะถูก snapshot ในแต่ละงวดเงินเดือน ไม่กระทบงวดที่ปิดไปแล้ว</p>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-sm font-medium text-surface-600 flex items-center gap-1">
                    <Wallet className="h-3.5 w-3.5 text-surface-400" /> อัตราเงินเดือนพื้นฐาน ({salaryPayType === 'monthly' ? 'บาท/เดือน' : 'บาท/วัน'})
                  </label>
                  <input type="number" step="100" min="0" value={baseSalaryRate} onChange={(e) => setBaseSalaryRate(e.target.value)} className="input-field" placeholder={salaryPayType === 'monthly' ? '15000' : '400'} />
                  <p className="mt-1 text-xs text-surface-400">{salaryPayType === 'monthly' ? 'บาท/เดือน' : 'บาท/วัน'}</p>
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-surface-600">ประเภทการจ่าย</label>
                  <div className="flex rounded-pill bg-surface-soft p-1">
                    {(['monthly', 'daily'] as const).map((pt) => (
                      <button key={pt} onClick={() => setSalaryPayType(pt)} className={`flex-1 rounded-pill px-4 py-2 text-xs font-medium transition ${salaryPayType === pt ? 'bg-primary-900 text-primary-50' : 'text-surface-600'}`}>
                        {pt === 'monthly' ? 'ประจำ' : 'รายวัน'}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-surface-600 flex items-center gap-1"><Clock className="h-3.5 w-3.5 text-surface-400" /> รูปแบบ OT</label>
                  <div className="flex rounded-pill bg-surface-soft p-1">
                    {(['multiplier', 'fixed'] as const).map((ot) => (
                      <button key={ot} onClick={() => setSalaryOtType(ot)} className={`flex-1 rounded-pill px-4 py-2 text-xs font-medium transition ${salaryOtType === ot ? 'bg-primary-900 text-primary-50' : 'text-surface-600'}`}>
                        {ot === 'multiplier' ? 'คูณอัตรา' : 'อัตราคงที่'}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-sm font-medium text-surface-600">
                    {salaryOtType === 'multiplier' ? 'อัตราคูณ OT (เช่น 1.5 = 1.5 เท่า)' : 'อัตรา OT คงที่ (บาท/ชม.)'}
                  </label>
                  <input type="number" step="0.1" min="0" value={salaryOtValue} onChange={(e) => setSalaryOtValue(e.target.value)} className="input-field" placeholder={salaryOtType === 'multiplier' ? '1.5' : '50'} />
                </div>
              </div>
            </div>

            <div className="mt-6 flex items-center gap-3 border-t border-surface-100 pt-4">
              <Button onClick={handleSave} disabled={saving || uploadingQr} leftIcon={saving || uploadingQr ? <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" /> : <Save className="h-4 w-4" />}>
                {saving || uploadingQr ? 'กำลังบันทึก...' : 'บันทึก'}
              </Button>
              {saved && <Badge tone="success" dot>บันทึกแล้ว</Badge>}
            </div>
          </CardBody>
        </Card>
      </div>

      {/* Change password card */}
      <Card animate>
        <CardBody>
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-lg text-primary-900 flex items-center gap-2">
                <Lock className="h-5 w-5 text-surface-400" />
                รหัสผ่าน
              </h3>
              <p className="mt-1 text-xs text-surface-500">เปลี่ยนรหัสผ่านสำหรับเข้าสู่ระบบของคุณ</p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setShowPasswordSection((v) => !v)}
            >
              {showPasswordSection ? 'ยกเลิก' : 'เปลี่ยนรหัสผ่าน'}
            </Button>
          </div>

          {showPasswordSection && (
            <div className="mt-4 border-t border-surface-100 pt-4">
              {passwordError && (
                <div className="mb-3 flex items-center gap-2 rounded-card bg-error-50 px-4 py-3 text-sm text-error-700">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{passwordError}</span>
                </div>
              )}
              {passwordSuccess && (
                <div className="mb-3 flex items-center gap-2 rounded-card bg-success-50 px-4 py-3 text-sm text-success-700">
                  <Check className="h-4 w-4 shrink-0" />
                  <span>เปลี่ยนรหัสผ่านสำเร็จ</span>
                </div>
              )}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-surface-600">รหัสผ่านปัจจุบัน</label>
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="input-field"
                    placeholder="กรอกรหัสผ่านเดิม"
                    autoComplete="current-password"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-surface-600">รหัสผ่านใหม่</label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="input-field"
                    placeholder="อย่างน้อย 6 ตัวอักษร"
                    autoComplete="new-password"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-surface-600">ยืนยันรหัสผ่านใหม่</label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="input-field"
                    placeholder="กรอกซ้ำรหัสผ่านใหม่"
                    autoComplete="new-password"
                  />
                </div>
              </div>
              <div className="mt-4">
                <Button
                  onClick={handleChangePassword}
                  disabled={passwordLoading || !currentPassword || !newPassword || !confirmPassword}
                  leftIcon={passwordLoading ? <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" /> : <Lock className="h-4 w-4" />}
                >
                  {passwordLoading ? 'กำลังบันทึก...' : 'ยืนยันเปลี่ยนรหัสผ่าน'}
                </Button>
              </div>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
