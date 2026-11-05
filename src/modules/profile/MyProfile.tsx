import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui';
import { AnimatePresence, motion, MotionConfig, useMotionValue, useReducedMotion, useSpring } from 'framer-motion';
import { Section } from '@/modules/attendance/components/kit';
import {
  User as UserIcon, Camera, Save, Building2, Phone, Calendar,
  Briefcase, Wallet, Upload, Check, AlertCircle, Clock, QrCode, Lock,
} from 'lucide-react';
import type { Branch, SalaryPayType, SalaryOTType } from '@/lib/types';

export function MyProfile() {
  const { profile, roles, branches, refreshProfile, userBranchIds, access } = useAuth();
  // Only people who run payroll or users may change pay settings; the database enforces the same rule.
  const canSetPay = access.user_management === 'full' || access.salary === 'full';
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
          ...(canSetPay ? {
            employment_type: salaryPayType,
            salary_pay_type: salaryPayType,
            salary_ot_type: salaryOtType || null,
            salary_ot_value: parseFloat(salaryOtValue) || 1.5,
            base_salary_rate: parseFloat(baseSalaryRate) || 15000,
          } : {}),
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

  // First letter with its tone/vowel marks (and a leading Thai vowel's consonant), e.g. วนพล → ว, เอ → เอ.
  const initials = (profile.full_name.trim().match(/^[เแโใไ]?.[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]*/u)?.[0] ?? '').toUpperCase();
  const displayedQr = pendingQrPreview ?? qrCodeUrl;

  const branchName = availableBranches.find((b) => b.id === branchId)?.name;
  const field = (label: string, icon: React.ReactNode, input: React.ReactNode, full = false) => (
    <label className={`block ${full ? 'sm:col-span-2' : ''}`}>
      <span className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-[var(--ink-2)]">{icon}{label}</span>
      {input}
    </label>
  );
  const seg = <T extends string>(id: string, value: T | '', options: { v: T; label: string }[], onChange: (v: T) => void) => (
    <div className="flex rounded-full bg-[var(--bg)] p-1" role="radiogroup">
      {options.map((o) => (
        <button key={o.v} type="button" role="radio" aria-checked={value === o.v} onClick={() => onChange(o.v)}
          className={`relative min-h-[40px] flex-1 rounded-full text-sm font-semibold transition-colors ${value === o.v ? 'text-white' : 'text-[var(--ink-2)]'}`}>
          {value === o.v && <motion.span layoutId={`seg-${id}`} className="absolute inset-0 rounded-full" style={{ background: 'var(--brand-grad)' }} transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  );

  return (
    <MotionConfig reducedMotion="user">
    <div className="space-y-4 pb-24 sm:space-y-5">
      {/* Hero with a gentle 3D tilt */}
      <TiltHero>
        <div className="relative flex flex-col items-center gap-4 p-6 text-center text-white sm:flex-row sm:p-8 sm:text-left">
          <div className="relative" style={{ transform: 'translateZ(40px)' }}>
            <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 20 }}
              className="relative h-28 w-28 overflow-hidden rounded-full ring-4 ring-white/40 shadow-[0_12px_30px_rgba(0,0,0,.25)] sm:h-32 sm:w-32">
              {avatarUrl && avatarType === 'video' ? (
                <video src={avatarUrl} autoPlay loop muted playsInline className="h-full w-full object-cover" />
              ) : avatarUrl ? (
                <img src={avatarUrl} alt={profile.full_name} className="h-full w-full object-cover" />
              ) : (
                <div className="grid h-full w-full place-items-center bg-white/20 text-4xl font-bold">{initials || <UserIcon className="h-10 w-10" />}</div>
              )}
              {uploading && <div className="absolute inset-0 grid place-items-center bg-black/40"><div className="h-7 w-7 animate-spin rounded-full border-2 border-white border-t-transparent" /></div>}
            </motion.div>
            <input ref={fileInputRef} type="file" accept="image/*,video/mp4,video/webm,video/quicktime" onChange={handleFileSelect} className="hidden" />
            <button onClick={() => fileInputRef.current?.click()} disabled={uploading} aria-label="เปลี่ยนรูปหรือวิดีโอโปรไฟล์"
              className="absolute -bottom-1 -right-1 grid h-11 w-11 place-items-center rounded-full bg-[#fff] text-[var(--brand)] shadow-lg transition active:scale-90 disabled:opacity-60">
              <Camera className="h-5 w-5" />
            </button>
          </div>
          <div className="min-w-0 flex-1" style={{ transform: 'translateZ(24px)' }}>
            <p className="text-sm text-white/80">โปรไฟล์ของฉัน</p>
            <h2 className="truncate text-2xl font-bold sm:text-3xl">{fullName || profile.full_name}</h2>
            <p className="mt-0.5 truncate text-white/85">{position || 'ยังไม่ระบุตำแหน่ง'}{branchName ? ` · ${branchName}` : ''}</p>
            <div className="mt-3 flex flex-wrap justify-center gap-1.5 sm:justify-start">
              {roles.map((r) => <span key={r.id} className="rounded-full bg-white/20 px-3 py-1 text-xs font-semibold backdrop-blur">{r.name}</span>)}
              <span className="rounded-full bg-white/20 px-3 py-1 text-xs font-semibold backdrop-blur">{profile.employment_type === 'monthly' ? 'พนักงานประจำ' : 'รายวัน'}</span>
            </div>
          </div>
        </div>
        <p className="relative px-6 pb-4 text-center text-xs text-white/70 sm:px-8 sm:text-left">รูปหรือวิดีโอสั้น · รูปไม่เกิน 5MB · วิดีโอไม่เกิน 15MB</p>
      </TiltHero>

      <AnimatePresence>
        {(error || validationErrors.length > 0) && (
          <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} role="alert"
            className="flex gap-3 rounded-2xl bg-red-500/10 p-4 text-sm text-[var(--danger)]">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              {error && <p>{error}</p>}
              {validationErrors.length > 0 && <ul className="list-disc pl-4">{validationErrors.map((e, i) => <li key={i}>{e}</li>)}</ul>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-2">
        <Section icon={<UserIcon size={22} />} title="ข้อมูลส่วนตัว" sub="บันทึกแล้วอัปเดตทุกที่ที่แสดงโปรไฟล์" className="lg:col-span-2">
          <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 sm:p-5">
            {field('ชื่อ-นามสกุล *', null, <input type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} className="m-input" placeholder="ชื่อ-นามสกุล" />)}
            {field('อีเมล', null, <input type="email" value={profile.email} disabled className="m-input opacity-60" />)}
            {field('เบอร์โทรศัพท์', <Phone className="h-4 w-4" />, <input type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="m-input num" placeholder="08x-xxx-xxxx" />)}
            {field('ตำแหน่ง', <Briefcase className="h-4 w-4" />, <input type="text" value={position} onChange={(e) => setPosition(e.target.value)} className="m-input" placeholder="เช่น พนักงานขาย" />)}
            {field('วันเกิด', <Calendar className="h-4 w-4" />, <input type="date" value={birthday} onChange={(e) => setBirthday(e.target.value)} className="m-input num" />)}
            {field('สาขาที่สังกัด', <Building2 className="h-4 w-4" />, (
              <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className="m-input">
                <option value="">— ไม่ระบุ —</option>
                {availableBranches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            ))}
          </div>
        </Section>

        <Section icon={<QrCode size={22} />} title="บัญชีรับเงิน" sub="เลขบัญชีและ QR พร้อมเพย์">
          <div className="space-y-4 p-4 sm:p-5">
            {field('เลขบัญชีธนาคาร', <Wallet className="h-4 w-4" />, <input type="text" inputMode="numeric" value={bankAccount} onChange={(e) => setBankAccount(e.target.value)} className="m-input num" placeholder="xxx-x-xxxxx-x" />)}
            <div className="flex items-center gap-4">
              <button type="button" onClick={() => qrInputRef.current?.click()} aria-label="อัปโหลด QR Code"
                className="group relative grid h-32 w-32 shrink-0 place-items-center overflow-hidden rounded-3xl border-2 border-dashed border-[var(--line)] bg-[var(--bg)] transition hover:border-[var(--brand)]">
                {displayedQr ? <img src={displayedQr} alt="QR Code" className="h-full w-full object-contain p-2" /> : (
                  <span className="flex flex-col items-center gap-1 text-[var(--ink-3)] group-hover:text-[var(--brand)]"><QrCode className="h-8 w-8" /><span className="text-xs">แตะเพื่ออัปโหลด</span></span>
                )}
                {uploadingQr && <span className="absolute inset-0 grid place-items-center bg-black/30"><span className="h-6 w-6 animate-spin rounded-full border-2 border-white border-t-transparent" /></span>}
              </button>
              <input ref={qrInputRef} type="file" accept="image/jpeg,image/png" onChange={handleQrSelect} className="hidden" />
              <div className="min-w-0 space-y-2 text-sm">
                <Button variant="secondary" size="sm" onClick={() => qrInputRef.current?.click()} leftIcon={<Upload className="h-4 w-4" />}>
                  {displayedQr ? 'เปลี่ยน QR' : 'อัปโหลด QR'}
                </Button>
                {pendingQrFile ? <p className="flex items-center gap-1.5 text-[var(--success)]"><Check className="h-4 w-4" /> เลือกแล้ว กดบันทึกเพื่อยืนยัน</p>
                  : qrCodeUrl ? <p className="text-[var(--ink-3)]">บันทึกในระบบแล้ว</p> : <p className="text-[var(--ink-3)]">JPG หรือ PNG ไม่เกิน 5MB</p>}
              </div>
            </div>
          </div>
        </Section>

        {!canSetPay ? (
          <Section icon={<Wallet size={22} />} title="เงินเดือนของฉัน" sub="หัวหน้าเป็นคนตั้ง ถ้าไม่ถูกต้องแจ้งหัวหน้า">
            <div className="grid grid-cols-2 gap-3 p-4 sm:p-5">
              {[
                ['ประเภท', salaryPayType === 'daily' ? 'รายวัน' : 'ประจำ'],
                [salaryPayType === 'daily' ? 'ค่าแรง/วัน' : 'เงินเดือน', `฿${Number(baseSalaryRate || 0).toLocaleString('th-TH')}`],
                ['OT', salaryOtType === 'fixed' ? `฿${salaryOtValue}/ชม.` : `${salaryOtValue || 1.5} เท่า`],
              ].map(([k, v]) => (
                <div key={k} className="rounded-2xl bg-[var(--bg)] px-3 py-2.5 ring-1 ring-inset ring-[var(--line)]">
                  <p className="text-xs text-[var(--ink-3)]">{k}</p>
                  <p className="num font-bold text-[var(--ink)]">{v}</p>
                </div>
              ))}
              <p className="col-span-2 flex items-center gap-1.5 text-xs text-[var(--ink-3)]"><Lock className="h-3.5 w-3.5" />แก้ได้เฉพาะผู้ดูแลระดับสูง</p>
            </div>
          </Section>
        ) : (
        <Section icon={<Wallet size={22} />} title="ตั้งค่าเงินเดือน" sub="มีผลกับงวดถัดไป ไม่แก้งวดที่ปิดแล้ว">
          <div className="space-y-4 p-4 sm:p-5">
            <div>
              <span className="mb-1.5 block text-sm font-medium text-[var(--ink-2)]">ประเภทการจ่าย</span>
              {seg('pay', salaryPayType, [{ v: 'monthly', label: 'ประจำ' }, { v: 'daily', label: 'รายวัน' }], setSalaryPayType)}
            </div>
            {field(`อัตราพื้นฐาน (${salaryPayType === 'monthly' ? 'บาท/เดือน' : 'บาท/วัน'})`, null,
              <input type="number" inputMode="decimal" step="100" min="0" value={baseSalaryRate} onChange={(e) => setBaseSalaryRate(e.target.value)} className="m-input num" placeholder={salaryPayType === 'monthly' ? '15000' : '400'} />)}
            <div>
              <span className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-[var(--ink-2)]"><Clock className="h-4 w-4" /> รูปแบบ OT</span>
              {seg('ot', salaryOtType, [{ v: 'multiplier', label: 'คูณอัตรา' }, { v: 'fixed', label: 'อัตราคงที่' }], setSalaryOtType)}
            </div>
            {field(salaryOtType === 'multiplier' ? 'อัตราคูณ OT (เช่น 1.5 เท่า)' : 'อัตรา OT คงที่ (บาท/ชม.)', null,
              <input type="number" inputMode="decimal" step="0.1" min="0" value={salaryOtValue} onChange={(e) => setSalaryOtValue(e.target.value)} className="m-input num" placeholder={salaryOtType === 'multiplier' ? '1.5' : '50'} />)}
          </div>
        </Section>
        )}

        <Section icon={<Lock size={22} />} title="รหัสผ่าน" sub="เปลี่ยนรหัสผ่านสำหรับเข้าสู่ระบบ" className="lg:col-span-2"
          action={<Button variant="secondary" size="sm" onClick={() => setShowPasswordSection((v) => !v)}>{showPasswordSection ? 'ปิด' : 'เปลี่ยนรหัสผ่าน'}</Button>}>
          <AnimatePresence initial={false}>
            {showPasswordSection && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }} className="overflow-hidden">
                <div className="space-y-4 p-4 sm:p-5">
                  {passwordError && <p role="alert" className="flex items-center gap-2 rounded-2xl bg-red-500/10 p-3 text-sm text-[var(--danger)]"><AlertCircle className="h-4 w-4 shrink-0" />{passwordError}</p>}
                  {passwordSuccess && <p className="flex items-center gap-2 rounded-2xl bg-green-500/10 p-3 text-sm text-[var(--success)]"><Check className="h-4 w-4 shrink-0" />เปลี่ยนรหัสผ่านสำเร็จ</p>}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    {field('รหัสผ่านปัจจุบัน', null, <input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className="m-input" autoComplete="current-password" />)}
                    {field('รหัสผ่านใหม่', null, <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="m-input" placeholder="อย่างน้อย 6 ตัวอักษร" autoComplete="new-password" />)}
                    {field('ยืนยันรหัสผ่านใหม่', null, <input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className="m-input" autoComplete="new-password" />)}
                  </div>
                  <Button onClick={handleChangePassword} loading={passwordLoading} disabled={!currentPassword || !newPassword || !confirmPassword} leftIcon={<Lock className="h-4 w-4" />}>
                    ยืนยันเปลี่ยนรหัสผ่าน
                  </Button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </Section>
      </div>

      {/* Sticky save bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--line)] bg-[var(--surface)]/90 px-4 pb-[max(.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-end gap-3">
          <AnimatePresence>
            {saved && (
              <motion.span initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="flex items-center gap-1.5 text-sm font-semibold text-[var(--success)]">
                <Check className="h-4 w-4" /> บันทึกแล้ว
              </motion.span>
            )}
          </AnimatePresence>
          <Button onClick={handleSave} loading={saving || uploadingQr} leftIcon={<Save className="h-4 w-4" />} className="max-sm:flex-1">
            บันทึกข้อมูล
          </Button>
        </div>
      </div>
    </div>
    </MotionConfig>
  );
}

/** Brand hero card that tilts a few degrees toward the pointer (skipped for reduced motion / touch). */
function TiltHero({ children }: { children: React.ReactNode }) {
  const rx = useMotionValue(0);
  const ry = useMotionValue(0);
  const rotateX = useSpring(rx, { stiffness: 150, damping: 15 });
  const rotateY = useSpring(ry, { stiffness: 150, damping: 15 });
  const reduce = useReducedMotion();
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reduce || e.pointerType !== 'mouse') return;
    const r = e.currentTarget.getBoundingClientRect();
    ry.set(((e.clientX - r.left) / r.width - 0.5) * 10);
    rx.set(-((e.clientY - r.top) / r.height - 0.5) * 10);
  };
  return (
    <div style={{ perspective: 1000 }}>
      <motion.div
        onPointerMove={onMove}
        onPointerLeave={() => { rx.set(0); ry.set(0); }}
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        style={{ rotateX, rotateY, transformStyle: 'preserve-3d', background: 'var(--brand-grad)' }}
        className="relative overflow-hidden rounded-[28px] shadow-[0_16px_40px_rgb(var(--brand-rgb)/.28)]"
      >
        <span className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-white/10" />
        <span className="pointer-events-none absolute -bottom-24 -left-10 h-56 w-56 rounded-full bg-white/[.07]" />
        {children}
      </motion.div>
    </div>
  );
}
